import crypto from 'node:crypto';
import dgram from 'node:dgram';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';

export type ConnectionProtocol = 'nirvana-lan' | 'direct-http';

export interface DiscoveredPeer {
  id: string;
  name: string;
  address: string;
  mode: string;
  ready: boolean;
  busy: boolean;
  seenAt: string;
}

export interface ScanResult {
  peers: DiscoveredPeer[];
  localSubnets: string[];
  listenerWarning: string | null;
}

export type PowerAction =
  | 'power-on'
  | 'power-off'
  | 'select-chat-on'
  | 'select-chat-off'
  | 'select-image-on'
  | 'select-image-off';

export interface HostStatusResult {
  reachable: boolean;
  protocol: ConnectionProtocol;
  ip: string;
  port: number;
  version: string;
  aiState: string;
  chatReady: boolean;
  imageReady: boolean;
  busy: boolean;
  batchAllowed: boolean;
  powerAllowed: boolean;
  selectedServices: {
    chat: boolean;
    image: boolean;
    editable: boolean;
  };
  modelName: string | null;
}

const DISCOVERY_PORT = 47831;
const CONTROL_PORT = 47833;
const DISCOVERY_PROTOCOL_KEY = 'NirvanaHomeLAN_P006_Protocol';
const MAX_FRAME_BYTES = 24 * 1024 * 1024;
const MAX_HTTP_RESPONSE_BYTES = 10 * 1024 * 1024;
const DOTNET_EPOCH_TICKS = 621355968000000000n;

const ALLOWED_PATHS = new Set<string>([
  '/api/v1/model',
  '/v1/models',
  '/v1/chat/completions',
  '/sdapi/v1/sd-models',
  '/sdapi/v1/txt2img',
]);

function dotNetUtcTicks(): string {
  const ticks = BigInt(Date.now()) * 10000n + DOTNET_EPOCH_TICKS;
  return ticks.toString();
}

function randomNonce32(): string {
  return crypto.randomBytes(16).toString('hex');
}

function timingSafeEqualBase64(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function assertPrivateLanIPv4(rawIp: string): string {
  const ip = (rawIp || '').trim();
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!match) {
    throw new Error('กรุณาระบุ IPv4 ในวง LAN ให้ถูกต้อง (เช่น 192.168.1.50)');
  }
  const octets = match.slice(1).map((n) => Number(n));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    throw new Error('หมายเลข IPv4 ไม่ถูกต้อง');
  }
  const [a, b] = octets;
  const isRfc1918 =
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168);

  if (!isRfc1918) {
    throw new Error('อนุญาตเฉพาะ IP ภายในวง LAN ส่วนตัว (10.x, 172.16-31.x, 192.168.x) เท่านั้น');
  }
  return ip;
}

export function assertValidPort(rawPort: unknown, fallback: number): number {
  if (rawPort === undefined || rawPort === null || rawPort === '') return fallback;
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('พอร์ตต้องอยู่ระหว่าง 1 ถึง 65535');
  }
  return port;
}

function assertValidSecret(secret: string): string {
  const trimmed = (secret || '').trim();
  if (trimmed.length < 24) {
    throw new Error('Connection Key สำหรับ Nirvana LAN ต้องมีความยาวอย่างน้อย 24 ตัวอักษร');
  }
  return trimmed;
}

function getLocalLanBroadcasts(): { broadcasts: string[]; subnets: string[] } {
  const interfaces = os.networkInterfaces();
  const broadcasts = new Set<string>();
  const subnets: string[] = [];

  for (const [ifName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family !== 'IPv4' || info.internal) continue;
      const parts = info.address.split('.').map(Number);
      const mask = info.netmask.split('.').map(Number);
      if (parts.length !== 4 || mask.length !== 4) continue;
      const [a, b] = parts;
      const isPrivate =
        a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
      if (!isPrivate) continue;

      subnets.push(`${ifName}: ${info.address}`);
      const bcast = parts.map((p, idx) => (p | (~mask[idx] & 0xff)) & 0xff).join('.');
      broadcasts.add(bcast);
    }
  }

  return {
    broadcasts: Array.from(broadcasts),
    subnets,
  };
}

function packDiscoveryPacket(kind: 'probe' | 'hello', payload: Record<string, unknown>, nonce: string): Buffer {
  const key = crypto.createHash('sha256').update(DISCOVERY_PROTOCOL_KEY, 'utf8').digest();
  const data = `${kind}\n${dotNetUtcTicks()}\n${nonce}\n${JSON.stringify(payload)}`;
  const mac = crypto.createHmac('sha256', key).update(data, 'utf8').digest('base64');
  return Buffer.from(JSON.stringify([data, mac]), 'utf8');
}

function unpackDiscoveryPacket(raw: Buffer): { kind: string; peer: Record<string, unknown> } | null {
  try {
    const key = crypto.createHash('sha256').update(DISCOVERY_PROTOCOL_KEY, 'utf8').digest();
    const parsed = JSON.parse(raw.toString('utf8')) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    const [data, mac] = parsed;
    if (typeof data !== 'string' || typeof mac !== 'string') return null;
    const expectedMac = crypto.createHmac('sha256', key).update(data, 'utf8').digest('base64');
    if (!timingSafeEqualBase64(expectedMac, mac)) return null;
    const parts = data.split('\n');
    if (parts.length < 4) return null;
    const kind = parts[0];
    const jsonPayload = parts.slice(3).join('\n');
    const peer = JSON.parse(jsonPayload) as Record<string, unknown>;
    return { kind, peer };
  } catch {
    return null;
  }
}

export async function scanLanPeers(timeoutMs = 1800): Promise<ScanResult> {
  const { broadcasts, subnets } = getLocalLanBroadcasts();
  const selfId = crypto.randomBytes(16).toString('hex');
  const peersMap = new Map<string, DiscoveredPeer>();
  let listenerWarning: string | null = null;

  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

  const bindPort = async (): Promise<void> =>
    new Promise((resolve) => {
      const onError = () => {
        listenerWarning =
          'พอร์ตค้นหา UDP 47831 ถูกใช้งานโดยแอปอื่นบนเครื่องนี้ ระบบอาจไม่เห็นเครื่องที่ตอบกลับอัตโนมัติ (สามารถกรอก IP เชื่อมต่อโดยตรงได้)';
        socket.bind(0, () => resolve());
      };
      socket.once('error', onError);
      socket.bind(DISCOVERY_PORT, () => {
        socket.removeListener('error', onError);
        resolve();
      });
    });

  await bindPort();

  try {
    socket.setBroadcast(true);
    socket.on('message', (msg, rinfo) => {
      try {
        assertPrivateLanIPv4(rinfo.address);
      } catch {
        return;
      }
      const unpacked = unpackDiscoveryPacket(msg);
      if (!unpacked) return;
      const peer = unpacked.peer;
      const id = typeof peer.Id === 'string' ? peer.Id : '';
      if (!id || id === selfId) return;
      const mode = typeof peer.Mode === 'string' ? peer.Mode : 'Standalone';
      const name = typeof peer.Name === 'string' && peer.Name ? peer.Name : rinfo.address;
      peersMap.set(id, {
        id,
        name,
        address: rinfo.address,
        mode,
        ready: Boolean(peer.Ready),
        busy: Boolean(peer.Busy),
        seenAt: new Date().toISOString(),
      });
    });

    const sendProbe = () => {
      const packet = packDiscoveryPacket(
        'probe',
        {
          Id: selfId,
          Name: `Nirvana-Web-${os.hostname()}`,
          Mode: 'Boost My Power',
          Model: '',
          Hardware: '',
          Ready: false,
          Busy: false,
          Seen: new Date().toISOString(),
        },
        randomNonce32(),
      );
      const targets = [...broadcasts, '255.255.255.255'];
      for (const target of targets) {
        socket.send(packet, DISCOVERY_PORT, target, () => {});
      }
    };

    sendProbe();
    await new Promise((resolve) => setTimeout(resolve, Math.min(timeoutMs, 3500)));
  } finally {
    try {
      socket.close();
    } catch {
      // ignore socket close error
    }
  }

  return {
    peers: Array.from(peersMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    localSubnets: subnets,
    listenerWarning,
  };
}

function deriveControlKeys(secret: string): { macKey: Buffer; encKey: Buffer } {
  const secretBuf = Buffer.from(secret, 'utf8');
  const macKey = crypto.createHmac('sha256', secretBuf).update('Nirvana P013 MAC', 'utf8').digest();
  const encKey = crypto.createHmac('sha256', secretBuf).update('Nirvana P013 ENC', 'utf8').digest();
  return { macKey, encKey };
}

function packControlFrame(kind: string, body: string, nonce: string, secret: string): Buffer {
  const { macKey, encKey } = deriveControlKeys(secret);
  const plain = `${kind}\n${dotNetUtcTicks()}\n${nonce}\n${body}`;
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', encKey, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const payload = `${iv.toString('base64')}.${encrypted.toString('base64')}`;
  const mac = crypto.createHmac('sha256', macKey).update(payload, 'utf8').digest('base64');
  const jsonBytes = Buffer.from(JSON.stringify([payload, mac]), 'utf8');

  if (jsonBytes.length > MAX_FRAME_BYTES) {
    throw new Error('ขนาดข้อมูลเกินขีดจำกัดของโปรโตคอล (24 MiB)');
  }

  const header = Buffer.allocUnsafe(4);
  header.writeInt32BE(jsonBytes.length, 0);
  return Buffer.concat([header, jsonBytes]);
}

function unpackControlFrame(rawJson: Buffer, expectedNonce: string, secret: string): string {
  const { macKey, encKey } = deriveControlKeys(secret);
  const frame = JSON.parse(rawJson.toString('utf8')) as unknown;
  if (!Array.isArray(frame) || frame.length !== 2) {
    throw new Error('รูปแบบข้อมูลตอบกลับจาก PC ไม่ถูกต้อง');
  }
  const [payload, mac] = frame;
  if (typeof payload !== 'string' || typeof mac !== 'string') {
    throw new Error('รูปแบบข้อมูลตอบกลับจาก PC ไม่ถูกต้อง');
  }

  const expectedMac = crypto.createHmac('sha256', macKey).update(payload, 'utf8').digest('base64');
  if (!timingSafeEqualBase64(expectedMac, mac)) {
    throw new Error('Connection Key ไม่ตรงกับเครื่อง PC ปลายทาง');
  }

  const dotIdx = payload.indexOf('.');
  if (dotIdx <= 0) {
    throw new Error('โปรโตคอลเข้ารหัสไม่ถูกต้อง');
  }
  const iv = Buffer.from(payload.slice(0, dotIdx), 'base64');
  const cipherText = Buffer.from(payload.slice(dotIdx + 1), 'base64');
  if (iv.length !== 16 || cipherText.length === 0) {
    throw new Error('โปรโตคอลเข้ารหัสไม่ถูกต้อง');
  }

  const decipher = crypto.createDecipheriv('aes-256-cbc', encKey, iv);
  const plain = Buffer.concat([decipher.update(cipherText), decipher.final()]).toString('utf8');

  const firstNl = plain.indexOf('\n');
  const secondNl = plain.indexOf('\n', firstNl + 1);
  const thirdNl = plain.indexOf('\n', secondNl + 1);
  if (firstNl < 0 || secondNl < 0 || thirdNl < 0) {
    throw new Error('คำสั่งตอบกลับไม่สมบูรณ์');
  }

  const replyKind = plain.slice(0, firstNl);
  const replyTicks = BigInt(plain.slice(firstNl + 1, secondNl));
  const replyNonce = plain.slice(secondNl + 1, thirdNl);
  const replyBody = plain.slice(thirdNl + 1);

  if (replyNonce !== expectedNonce) {
    throw new Error('Nonce ตอบกลับไม่ตรงกัน');
  }
  const nowTicks = BigInt(Date.now()) * 10000n + DOTNET_EPOCH_TICKS;
  const diff = replyTicks > nowTicks ? replyTicks - nowTicks : nowTicks - replyTicks;
  if (diff > 15n * 60n * 10_000_000n) {
    throw new Error('เวลาเครื่อง PC และอุปกรณ์ต่างกันเกิน 15 นาที');
  }
  if (replyKind !== 'ok') {
    throw new Error(replyBody || 'เครื่อง PC ปฏิเสธคำสั่ง');
  }
  return replyBody;
}

export async function callNirvanaControl(
  rawIp: string,
  port: number,
  rawSecret: string,
  kind: string,
  body = '',
  timeoutMs = 15000,
): Promise<string> {
  const ip = assertPrivateLanIPv4(rawIp);
  const secret = assertValidSecret(rawSecret);
  const nonce = randomNonce32();
  const frame = packControlFrame(kind, body, nonce, secret);

  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: ip, port, family: 4 });
    let settled = false;
    const chunks: Buffer[] = [];
    let expectedLength: number | null = null;
    let totalBytes = 0;

    const finish = (err?: Error, result?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(result ?? '');
    };

    socket.setTimeout(timeoutMs);

    socket.on('timeout', () => {
      finish(new Error(`เชื่อมต่อ ${ip}:${port} หมดเวลา (ตรวจสอบว่า PC เปิดอยู่และอยู่ในวง LAN เดียวกัน)`));
    });

    socket.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ECONNREFUSED') {
        finish(new Error(`พอร์ต ${port} บน ${ip} ปฏิเสธการเชื่อมต่อ (เปิด Connection ON/OFF และ Firewall บน PC)`));
      } else if (err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') {
        finish(new Error(`ไม่สามารถเข้าถึง ${ip} จากเซิร์ฟเวอร์นี้ได้ (ต้องรันแอปในวง LAN เดียวกับ PC)`));
      } else {
        finish(new Error(`เชื่อมต่อ ${ip}:${port} ไม่สำเร็จ: ${err.message}`));
      }
    });

    socket.on('connect', () => {
      socket.write(frame);
    });

    socket.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_FRAME_BYTES + 4) {
        finish(new Error('ขนาดเฟรมตอบกลับเกินขีดจำกัด (24 MiB)'));
        return;
      }
      chunks.push(chunk);
      const combined = Buffer.concat(chunks, totalBytes);

      if (expectedLength === null && combined.length >= 4) {
        expectedLength = combined.readInt32BE(0);
        if (expectedLength < 1 || expectedLength > MAX_FRAME_BYTES) {
          finish(new Error('ขนาดเฟรมตอบกลับผิดปกติ'));
          return;
        }
      }

      if (expectedLength !== null && combined.length >= 4 + expectedLength) {
        const bodyBuf = combined.subarray(4, 4 + expectedLength);
        try {
          const decoded = unpackControlFrame(bodyBuf, nonce, secret);
          finish(undefined, decoded);
        } catch (err) {
          finish(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });

    socket.on('end', () => {
      if (!settled) {
        finish(new Error('การเชื่อมต่อถูกตัดก่อนได้รับคำตอบครบถ้วน (ตรวจสอบ Connection Key หรือ Firewall)'));
      }
    });
  });
}

export async function callDirectHttp(
  rawIp: string,
  port: number,
  method: 'GET' | 'POST',
  path: string,
  bodyObj?: unknown,
  timeoutMs = 15000,
): Promise<{ status: number; data: unknown }> {
  const ip = assertPrivateLanIPv4(rawIp);
  if (!ALLOWED_PATHS.has(path)) {
    throw new Error('Endpoint ไม่ได้รับอนุญาต');
  }

  const payloadStr = bodyObj !== undefined ? JSON.stringify(bodyObj) : '';

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: ip,
        port,
        path,
        method,
        family: 4,
        timeout: timeoutMs,
        headers:
          method === 'POST'
            ? {
                'Content-Type': 'application/json; charset=utf-8',
                'Content-Length': Buffer.byteLength(payloadStr, 'utf8'),
              }
            : undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_HTTP_RESPONSE_BYTES) {
            req.destroy(new Error('ข้อมูลตอบกลับจาก AI มีขนาดเกิน 10 MiB'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            const json = JSON.parse(text) as unknown;
            resolve({ status: res.statusCode ?? 200, data: json });
          } catch {
            resolve({ status: res.statusCode ?? 200, data: text });
          }
        });
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error(`เชื่อมต่อ ${ip}:${port} หมดเวลา`));
    });

    req.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ECONNREFUSED') {
        reject(new Error(`ไม่พบ Local AI Server ที่ ${ip}:${port}`));
      } else if (err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') {
        reject(new Error(`ไม่สามารถเข้าถึง ${ip} จากเซิร์ฟเวอร์นี้ได้ (ต้องรันแอปในวง LAN เดียวกับ PC)`));
      } else {
        reject(new Error(err.message));
      }
    });

    if (method === 'POST' && payloadStr) {
      req.write(payloadStr, 'utf8');
    }
    req.end();
  });
}

export async function forwardNirvanaHttp(
  ip: string,
  port: number,
  secret: string,
  method: 'GET' | 'POST',
  path: string,
  bodyObj?: unknown,
  timeoutMs = 120000,
): Promise<{ status: number; data: unknown }> {
  if (!ALLOWED_PATHS.has(path)) {
    throw new Error('Endpoint ไม่ได้รับอนุญาต');
  }
  const encodedBody =
    method === 'POST' && bodyObj !== undefined
      ? Buffer.from(JSON.stringify(bodyObj), 'utf8').toString('base64')
      : '';

  const httpMsg = JSON.stringify({
    method,
    path,
    contentType: 'application/json',
    data: encodedBody,
  });

  const rawReply = await callNirvanaControl(ip, port, secret, 'http', httpMsg, timeoutMs);
  const parsed = JSON.parse(rawReply) as { status: number; contentType?: string; data?: string };
  const decodedText = parsed.data ? Buffer.from(parsed.data, 'base64').toString('utf8') : '';
  let parsedData: unknown = decodedText;
  try {
    parsedData = decodedText ? (JSON.parse(decodedText) as unknown) : {};
  } catch {
    // keep raw text
  }
  return { status: parsed.status ?? 200, data: parsedData };
}

export async function checkHostStatus(params: {
  protocol: ConnectionProtocol;
  ip: string;
  port?: number;
  secret?: string;
}): Promise<HostStatusResult> {
  const ip = assertPrivateLanIPv4(params.ip);

  if (params.protocol === 'nirvana-lan') {
    const port = assertValidPort(params.port, CONTROL_PORT);
    const secret = assertValidSecret(params.secret || '');
    const raw = await callNirvanaControl(ip, port, secret, 'status', '', 8000);
    const status = JSON.parse(raw) as {
      version?: string;
      aiState?: string;
      chat?: boolean;
      image?: boolean;
      busy?: boolean;
      batch?: boolean;
      power?: boolean;
      services?: {
        chat?: boolean;
        image?: boolean;
        editable?: boolean;
      };
    };

    return {
      reachable: true,
      protocol: 'nirvana-lan',
      ip,
      port,
      version: status.version || 'Nirvana LAN',
      aiState: status.aiState || 'UNKNOWN',
      chatReady: Boolean(status.chat),
      imageReady: Boolean(status.image),
      busy: Boolean(status.busy),
      batchAllowed: Boolean(status.batch),
      powerAllowed: Boolean(status.power),
      selectedServices: {
        chat: Boolean(status.services?.chat ?? true),
        image: Boolean(status.services?.image ?? false),
        editable: Boolean(status.services?.editable),
      },
      modelName: null,
    };
  }

  const port = assertValidPort(params.port, 5001);
  const modelRes = await callDirectHttp(ip, port, 'GET', '/api/v1/model', undefined, 5000);
  if (modelRes.status < 200 || modelRes.status >= 300) {
    throw new Error(`HTTP ${modelRes.status} จาก ${ip}:${port}`);
  }
  const modelData = modelRes.data as { result?: string };
  const modelName = typeof modelData?.result === 'string' && modelData.result !== 'ReadOnly' ? modelData.result : null;

  let imageReady = false;
  try {
    const sdRes = await callDirectHttp(ip, port, 'GET', '/sdapi/v1/sd-models', undefined, 3000);
    if (sdRes.status === 200 && Array.isArray(sdRes.data) && sdRes.data.length > 0) {
      imageReady = true;
    }
  } catch {
    imageReady = false;
  }

  return {
    reachable: true,
    protocol: 'direct-http',
    ip,
    port,
    version: 'Direct KoboldCpp',
    aiState: modelName || imageReady ? 'READY' : 'OFF',
    chatReady: Boolean(modelName),
    imageReady,
    busy: false,
    batchAllowed: true,
    powerAllowed: false,
    selectedServices: {
      chat: Boolean(modelName),
      image: imageReady,
      editable: false,
    },
    modelName,
  };
}

const ALLOWED_POWER_ACTIONS = new Set<PowerAction>([
  'power-on',
  'power-off',
  'select-chat-on',
  'select-chat-off',
  'select-image-on',
  'select-image-off',
]);

export async function sendPowerCommand(params: {
  ip: string;
  port?: number;
  secret: string;
  action: string;
}): Promise<{ queued: boolean; action: PowerAction; reply: string }> {
  const ip = assertPrivateLanIPv4(params.ip);
  const port = assertValidPort(params.port, CONTROL_PORT);
  const secret = assertValidSecret(params.secret || '');
  if (!ALLOWED_POWER_ACTIONS.has(params.action as PowerAction)) {
    throw new Error('คำสั่งควบคุม AI ไม่ถูกต้อง');
  }
  const action = params.action as PowerAction;
  const reply = await callNirvanaControl(ip, port, secret, action, '', 10000);
  return { queued: true, action, reply };
}
