import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  assertPrivateLanIPv4,
  assertValidPort,
  callDirectHttp,
  checkHostStatus,
  forwardNirvanaHttp,
  scanLanPeers,
  sendPowerCommand,
  type ConnectionProtocol,
} from './server/nirvanaLan.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/lan/scan', async (_req, res) => {
    try {
      const result = await scanLanPeers(1800);
      res.json(result);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'สแกนวง LAN ไม่สำเร็จ',
      });
    }
  });

  app.post('/api/lan/status', async (req, res) => {
    try {
      const { protocol, ip, port, secret } = req.body as {
        protocol?: ConnectionProtocol;
        ip?: string;
        port?: number;
        secret?: string;
      };
      const resolvedProtocol: ConnectionProtocol =
        protocol === 'direct-http' ? 'direct-http' : 'nirvana-lan';
      const status = await checkHostStatus({
        protocol: resolvedProtocol,
        ip: ip || '',
        port,
        secret,
      });
      res.json(status);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'ไม่สามารถตรวจสอบสถานะเครื่อง PC ได้',
      });
    }
  });

  app.post('/api/lan/power', async (req, res) => {
    try {
      const { protocol, ip, port, secret, action } = req.body as {
        protocol?: ConnectionProtocol;
        ip?: string;
        port?: number;
        secret?: string;
        action?: string;
      };
      if (protocol === 'direct-http') {
        res.status(400).json({
          error: 'โหมด Direct KoboldCpp HTTP ไม่รองรับสั่งเปิด/ปิด AI ระยะไกล (รองรับเฉพาะ Nirvana LAN)',
        });
        return;
      }
      const commandResult = await sendPowerCommand({
        ip: ip || '',
        port,
        secret: secret || '',
        action: action || '',
      });
      const status = await checkHostStatus({
        protocol: 'nirvana-lan',
        ip: ip || '',
        port,
        secret,
      }).catch(() => null);
      res.json({ ...commandResult, status });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'ส่งคำสั่งเปิด/ปิด AI ไม่สำเร็จ',
      });
    }
  });

  app.post('/api/lan/chat', async (req, res) => {
    try {
      const {
        protocol,
        ip,
        port,
        secret,
        messages,
        temperature = 0.7,
        maxTokens = 512,
      } = req.body as {
        protocol?: ConnectionProtocol;
        ip?: string;
        port?: number;
        secret?: string;
        messages?: Array<{ role: string; content: string }>;
        temperature?: number;
        maxTokens?: number;
      };

      const cleanIp = assertPrivateLanIPv4(ip || '');
      const resolvedProtocol: ConnectionProtocol =
        protocol === 'direct-http' ? 'direct-http' : 'nirvana-lan';

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'กรุณาส่งข้อความอย่างน้อย 1 ข้อความ' });
        return;
      }

      const safeMessages = messages
        .filter((m) => m && typeof m.content === 'string' && ['system', 'user', 'assistant'].includes(m.role))
        .slice(-24)
        .map((m) => ({
          role: m.role,
          content: m.content.slice(0, 8000),
        }));

      if (safeMessages.length === 0) {
        res.status(400).json({ error: 'รูปแบบข้อความไม่ถูกต้อง' });
        return;
      }

      const temp = Math.max(0, Math.min(2, Number(temperature) || 0.7));
      const limit = Math.max(32, Math.min(2048, Math.round(Number(maxTokens) || 512)));

      const body = {
        messages: safeMessages,
        temperature: temp,
        max_tokens: limit,
        stream: false,
      };

      const started = Date.now();
      const result =
        resolvedProtocol === 'nirvana-lan'
          ? await forwardNirvanaHttp(
              cleanIp,
              assertValidPort(port, 47833),
              secret || '',
              'POST',
              '/v1/chat/completions',
              body,
              180000,
            )
          : await callDirectHttp(
              cleanIp,
              assertValidPort(port, 5001),
              'POST',
              '/v1/chat/completions',
              body,
              180000,
            );

      const durationMs = Date.now() - started;
      if (result.status < 200 || result.status >= 300) {
        const errPayload = result.data as { error?: { message?: string } | string; message?: string };
        const msg =
          typeof errPayload?.error === 'string'
            ? errPayload.error
            : errPayload?.error?.message || errPayload?.message || `HTTP ${result.status}`;
        res.status(502).json({ error: msg });
        return;
      }

      const payload = result.data as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { completion_tokens?: number; prompt_tokens?: number };
      };

      const reply = payload?.choices?.[0]?.message?.content?.trim() || '';
      if (!reply) {
        res.status(502).json({ error: 'ไม่ได้รับข้อความตอบกลับจาก AI บน PC' });
        return;
      }

      res.json({
        reply,
        durationMs,
        completionTokens: payload?.usage?.completion_tokens ?? null,
        promptTokens: payload?.usage?.prompt_tokens ?? null,
      });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'ส่งข้อความไม่สำเร็จ',
      });
    }
  });

  app.post('/api/lan/image', async (req, res) => {
    try {
      const {
        protocol,
        ip,
        port,
        secret,
        prompt,
        negativePrompt = '',
        width = 512,
        height = 512,
        steps = 20,
        seed = -1,
        cfgScale = 7,
      } = req.body as {
        protocol?: ConnectionProtocol;
        ip?: string;
        port?: number;
        secret?: string;
        prompt?: string;
        negativePrompt?: string;
        width?: number;
        height?: number;
        steps?: number;
        seed?: number;
        cfgScale?: number;
      };

      const cleanIp = assertPrivateLanIPv4(ip || '');
      const resolvedProtocol: ConnectionProtocol =
        protocol === 'direct-http' ? 'direct-http' : 'nirvana-lan';

      const cleanPrompt = (prompt || '').trim();
      if (!cleanPrompt) {
        res.status(400).json({ error: 'กรุณาใส่ Prompt สำหรับสร้างรูปภาพ' });
        return;
      }

      const w = Math.max(128, Math.min(1024, Math.round(Number(width) / 8) * 8 || 512));
      const h = Math.max(128, Math.min(1024, Math.round(Number(height) / 8) * 8 || 512));
      const st = Math.max(1, Math.min(60, Math.round(Number(steps) || 20)));
      const rawSeed = Math.round(Number(seed));
      const finalSeed =
        Number.isFinite(rawSeed) && rawSeed >= 0 && rawSeed <= 2147483000
          ? rawSeed
          : Math.floor(Math.random() * 2147483000);
      const cfg = Math.max(1, Math.min(20, Number(cfgScale) || 7));

      const body = {
        prompt: cleanPrompt.slice(0, 2000),
        negative_prompt: (negativePrompt || '').trim().slice(0, 1000),
        width: w,
        height: h,
        steps: st,
        seed: finalSeed,
        batch_size: 1,
        n_iter: 1,
        cfg_scale: cfg,
      };

      const started = Date.now();
      const result =
        resolvedProtocol === 'nirvana-lan'
          ? await forwardNirvanaHttp(
              cleanIp,
              assertValidPort(port, 47833),
              secret || '',
              'POST',
              '/sdapi/v1/txt2img',
              body,
              300000,
            )
          : await callDirectHttp(
              cleanIp,
              assertValidPort(port, 5001),
              'POST',
              '/sdapi/v1/txt2img',
              body,
              300000,
            );

      const durationMs = Date.now() - started;
      if (result.status < 200 || result.status >= 300) {
        const errPayload = result.data as { error?: string; message?: string };
        res.status(502).json({
          error: errPayload?.error || errPayload?.message || `HTTP ${result.status}`,
        });
        return;
      }

      const payload = result.data as { images?: string[] };
      const rawImage = payload?.images?.[0];
      if (!rawImage || typeof rawImage !== 'string') {
        res.status(502).json({ error: 'เครื่อง PC ไม่ได้ส่งข้อมูลภาพกลับมา' });
        return;
      }

      let dataUrl: string;
      if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(rawImage)) {
        dataUrl = rawImage;
      } else if (rawImage.startsWith('data:')) {
        res.status(502).json({ error: 'รูปแบบไฟล์ภาพที่ได้รับไม่รองรับ' });
        return;
      } else {
        dataUrl = `data:image/png;base64,${rawImage}`;
      }

      res.json({
        imageUrl: dataUrl,
        seed: finalSeed,
        width: w,
        height: h,
        steps: st,
        durationMs,
      });
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'สร้างรูปภาพไม่สำเร็จ',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nirvana LAN Companion listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
