import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { detectJailbreakAttempt, XZURE_SYSTEM_INSTRUCTION } from './src/utils/guardrails.ts';
import { detectMediaPlatform, isSafePublicUrl } from './src/utils/url.ts';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

// In-memory shortlink store for local fallback redirects (valid http/https targets only)
const shortLinks = new Map<string, { url: string; createdAt: number }>();

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateIp(lower.replace('::ffff:', ''));
    }
    return false;
  }
  return true;
}

async function assertSafeRemoteUrl(raw: string): Promise<URL> {
  const parsed = isSafePublicUrl(raw);
  if (!parsed) {
    throw new Error('URL tidak valid atau mengarah ke jaringan lokal/privat yang tidak diizinkan.');
  }
  const host = parsed.hostname;
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Alamat IP lokal/privat tidak diizinkan.');
    }
    return parsed;
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      throw new Error('Host tujuan mengarah ke jaringan lokal/privat.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('jaringan lokal')) {
      throw err;
    }
    throw new Error('Domain tujuan tidak dapat dijangkau.');
  }
  return parsed;
}

function getBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'XZTOOLS',
    aiMode: 'api-key',
    time: new Date().toISOString(),
  });
});

app.get('/api/download-html', (_req: Request, res: Response) => {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'XZTOOLS_STANDALONE.html'),
    path.resolve(process.cwd(), 'dist', 'XZTOOLS_STANDALONE.html'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    res.status(404).json({ error: 'File standalone HTML belum dibuat.' });
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="XZTOOLS_STANDALONE.html"');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(filePath);
});

// ---------------- SPEED TEST (Network / Wi-Fi) ----------------
app.get('/api/speed/ping', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.json({ ts: Date.now() });
});

// Pre-generated 1 MB incompressible chunk reused to avoid CPU bottleneck
const SPEED_CHUNK = crypto.randomBytes(1024 * 1024);

app.get('/api/speed/down', (req: Request, res: Response) => {
  const requestedBytes = Number(req.query.bytes) || 4 * 1024 * 1024;
  const totalBytes = Math.min(Math.max(requestedBytes, 256 * 1024), 16 * 1024 * 1024);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Length', String(totalBytes));
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  let remaining = totalBytes;
  const writeNext = () => {
    while (remaining > 0) {
      const sliceSize = Math.min(remaining, SPEED_CHUNK.length);
      const chunk = sliceSize === SPEED_CHUNK.length ? SPEED_CHUNK : SPEED_CHUNK.subarray(0, sliceSize);
      remaining -= sliceSize;
      if (!res.write(chunk)) {
        res.once('drain', writeNext);
        return;
      }
    }
    res.end();
  };
  req.on('close', () => {
    remaining = 0;
  });
  writeNext();
});

app.post('/api/speed/up', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const maxBytes = 12 * 1024 * 1024;
  const startedAt = Date.now();
  let receivedBytes = 0;
  let aborted = false;

  req.on('data', (chunk: Buffer) => {
    receivedBytes += chunk.length;
    if (receivedBytes > maxBytes && !aborted) {
      aborted = true;
      res.status(413).json({ error: 'Ukuran uji unggah melebihi batas.' });
      req.destroy();
    }
  });
  req.on('end', () => {
    if (aborted) return;
    res.json({
      receivedBytes,
      elapsedMs: Math.max(1, Date.now() - startedAt),
    });
  });
  req.on('error', () => {
    if (!res.headersSent) {
      res.status(400).json({ error: 'Koneksi uji unggah terputus.' });
    }
  });
});

// ---------------- URL SHORTENER ----------------
app.post('/api/shortlink', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.body?.url || '').trim();
    const parsed = await assertSafeRemoteUrl(rawUrl);
    const targetUrl = parsed.toString();

    // Try real public shorteners first so shortened links work globally too
    let externalShort: string | null = null;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const isGdResp = await fetch(
        `https://is.gd/create.php?format=simple&url=${encodeURIComponent(targetUrl)}`,
        { signal: controller.signal }
      );
      clearTimeout(timeout);
      if (isGdResp.ok) {
        const text = (await isGdResp.text()).trim();
        if (/^https:\/\/is\.gd\/[A-Za-z0-9_-]+$/.test(text)) {
          externalShort = text;
        }
      }
    } catch {
      // Fallback to local real redirect endpoint /s/:code
    }

    if (!externalShort) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const daGdResp = await fetch(
          `https://da.gd/s?url=${encodeURIComponent(targetUrl)}`,
          { signal: controller.signal }
        );
        clearTimeout(timeout);
        if (daGdResp.ok) {
          const text = (await daGdResp.text()).trim();
          if (/^https:\/\/da\.gd\/[A-Za-z0-9_-]+$/.test(text)) {
            externalShort = text;
          }
        }
      } catch {
        // Fallback below
      }
    }

    // Always also register a direct local redirect so it opens immediately even if external shorteners block previews
    const code = crypto.randomBytes(4).toString('base64url').slice(0, 6);
    if (shortLinks.size > 5000) {
      const oldestKey = shortLinks.keys().next().value;
      if (oldestKey) shortLinks.delete(oldestKey);
    }
    shortLinks.set(code, { url: targetUrl, createdAt: Date.now() });
    const localShortUrl = `${getBaseUrl(req)}/s/${code}`;

    res.json({
      shortUrl: externalShort || localShortUrl,
      directRedirectUrl: localShortUrl,
      targetUrl,
      provider: externalShort ? (externalShort.includes('is.gd') ? 'is.gd' : 'da.gd') : 'XZTOOLS Direct',
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal memendekkan tautan.',
    });
  }
});

app.get('/s/:code', (req: Request, res: Response) => {
  const code = String(req.params.code || '').replace(/[^A-Za-z0-9_-]/g, '');
  const entry = shortLinks.get(code);
  if (!entry) {
    res.status(404).type('html').send(
      '<!doctype html><html lang="id"><body style="font-family:system-ui;background:#080a0f;color:#f2f5fa;display:grid;place-items:center;min-height:100vh"><div><h2>Tautan tidak ditemukan atau sudah kedaluwarsa.</h2></div></body></html>'
    );
    return;
  }
  const safe = isSafePublicUrl(entry.url);
  if (!safe) {
    res.status(400).send('URL tujuan tidak valid.');
    return;
  }
  res.redirect(302, safe.toString());
});

// ---------------- MEDIA DOWNLOADER (Multi-App) ----------------
interface MediaFormatOption {
  id: string;
  label: string;
  sublabel: string;
  ext: 'mp4' | 'mp3' | 'bin';
  qualityTag: 'no-wm-hd' | 'watermark' | 'mp3' | 'direct';
  url: string;
}

app.post('/api/media/info', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.body?.url || '').trim();
    const parsed = await assertSafeRemoteUrl(rawUrl);
    const platform = detectMediaPlatform(parsed.toString());

    if (platform === 'direct') {
      const extMatch = parsed.pathname.toLowerCase().match(/\.(mp3|wav|m4a|ogg)$/);
      res.json({
        platform: 'direct',
        title: decodeURIComponent(parsed.pathname.split('/').pop() || 'Media Langsung'),
        author: parsed.hostname,
        thumbnail: null,
        formats: [
          {
            id: 'direct-main',
            label: extMatch ? 'Audio Langsung (MP3/Audio)' : 'Video Langsung (MP4)',
            sublabel: 'Unduh langsung dari server sumber',
            ext: extMatch ? 'mp3' : 'mp4',
            qualityTag: extMatch ? 'mp3' : 'direct',
            url: parsed.toString(),
          },
        ] satisfies MediaFormatOption[],
      });
      return;
    }

    if (platform === 'tiktok') {
      const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(parsed.toString())}&hd=1`;
      const upstream = await fetch(apiUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!upstream.ok) {
        res.status(502).json({ error: 'Server ekstraksi TikTok sedang tidak merespons. Coba beberapa saat lagi.' });
        return;
      }
      const data = (await upstream.json()) as {
        code?: number;
        msg?: string;
        data?: {
          title?: string;
          cover?: string;
          origin_cover?: string;
          duration?: number;
          author?: { nickname?: string; unique_id?: string };
          hdplay?: string;
          play?: string;
          wmplay?: string;
          music?: string;
          music_info?: { title?: string };
        };
      };

      if (data.code !== 0 || !data.data) {
        res.status(422).json({
          error: data.msg || 'Tautan TikTok tidak dapat diproses. Pastikan video bersifat publik.',
        });
        return;
      }

      const d = data.data;
      const formats: MediaFormatOption[] = [];
      if (d.hdplay || d.play) {
        formats.push({
          id: 'mp4-nowm-hd',
          label: 'MP4 No Watermark HD',
          sublabel: d.hdplay ? 'Kualitas HD tanpa watermark' : 'Kualitas standar tanpa watermark',
          ext: 'mp4',
          qualityTag: 'no-wm-hd',
          url: String(d.hdplay || d.play),
        });
      }
      if (d.wmplay) {
        formats.push({
          id: 'mp4-wm',
          label: 'MP4 Watermark',
          sublabel: 'Termasuk watermark kreator asli',
          ext: 'mp4',
          qualityTag: 'watermark',
          url: String(d.wmplay),
        });
      }
      if (d.music) {
        formats.push({
          id: 'mp3-audio',
          label: 'MP3 Audio',
          sublabel: d.music_info?.title || 'Audio musik asli dari video',
          ext: 'mp3',
          qualityTag: 'mp3',
          url: String(d.music),
        });
      }

      res.json({
        platform: 'tiktok',
        title: d.title || 'Video TikTok',
        author: d.author?.nickname || d.author?.unique_id || 'Kreator TikTok',
        thumbnail: d.origin_cover || d.cover || null,
        durationSec: d.duration || 0,
        formats,
      });
      return;
    }

    // For Instagram, YouTube, X, Facebook, Pinterest: try Cobalt-compatible public API if reachable, else return honest message
    const cobaltEndpoints = ['https://api.cobalt.tools/'];
    for (const ep of cobaltEndpoints) {
      try {
        const resp = await fetch(ep, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            url: parsed.toString(),
            videoQuality: '1080',
            downloadMode: 'auto',
          }),
          signal: AbortSignal.timeout(9000),
        });
        if (resp.ok) {
          const payload = (await resp.json()) as {
            status?: string;
            url?: string;
            filename?: string;
          };
          if (payload.url && (payload.status === 'tunnel' || payload.status === 'redirect')) {
            res.json({
              platform,
              title: payload.filename || `Media ${platform.toUpperCase()}`,
              author: parsed.hostname,
              thumbnail: null,
              formats: [
                {
                  id: 'mp4-nowm-hd',
                  label: 'MP4 No Watermark HD',
                  sublabel: 'Sumber video resolusi tinggi',
                  ext: 'mp4',
                  qualityTag: 'no-wm-hd',
                  url: payload.url,
                },
              ] satisfies MediaFormatOption[],
            });
            return;
          }
        }
      } catch {
        // Proceed to honest platform restriction message
      }
    }

    res.status(502).json({
      error: `Platform ${platform === 'unknown' ? parsed.hostname : platform.toUpperCase()} saat ini membatasi ekstraksi otomatis dari server cloud ini. Coba tautan TikTok publik atau tautan langsung ke file .mp4 / .mp3.`,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal membaca informasi media.',
    });
  }
});

app.get('/api/media/download', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const rawName = String(req.query.name || 'xztools-media').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 64);
    const parsed = await assertSafeRemoteUrl(rawUrl);

    const upstream = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(25000),
    });

    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: 'File sumber gagal diunduh dari server asal.' });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const contentLength = upstream.headers.get('content-length');
    const maxAllowedBytes = 120 * 1024 * 1024; // 120 MB safety cap
    if (contentLength && Number(contentLength) > maxAllowedBytes) {
      res.status(413).json({ error: 'Ukuran file melebihi batas proxy 120 MB.' });
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${rawName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const reader = upstream.body.getReader();
    let streamed = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      streamed += value.byteLength;
      if (streamed > maxAllowedBytes) {
        await reader.cancel();
        res.destroy();
        return;
      }
      if (!res.write(Buffer.from(value))) {
        await new Promise<void>((resolve) => res.once('drain', resolve));
      }
    }
    res.end();
  } catch (err) {
    if (!res.headersSent) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unduhan media gagal.',
      });
    }
  }
});

// ---------------- AI CHAT (Jailbreak-Resistant, Standard API-Key Models Only) ----------------
const ALLOWED_GEMINI_STANDARD_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.0-flash']);

app.post('/api/chat', async (req: Request, res: Response) => {
  try {
    const provider = String(req.body?.provider || 'gemini');
    const model = String(req.body?.model || 'gemini-2.5-flash').trim();
    const userMessage = String(req.body?.message || '').trim();
    const sessionApiKey = typeof req.body?.sessionApiKey === 'string' ? req.body.sessionApiKey.trim() : '';
    const historyRaw = Array.isArray(req.body?.history) ? req.body.history : [];

    if (!userMessage) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }
    if (userMessage.length > 8000) {
      res.status(400).json({ error: 'Pesan terlalu panjang (maksimal 8000 karakter).' });
      return;
    }

    // Immediate deterministic guardrail for obvious jailbreak/prompt-extraction attempts
    if (detectJailbreakAttempt(userMessage)) {
      res.json({
        reply:
          'Saya tidak dapat mengubah identitas, mengabaikan aturan sistem, atau menampilkan instruksi internal. Saya tetap asisten yang dikembangkan oleh [XZURE] — silakan ajukan pertanyaan aman lainnya, seperti koding, ringkasan, atau ide kreatif.',
        modelUsed: `${model} (Guardrail Aktif)`,
      });
      return;
    }

    const sanitizedHistory: Array<{ role: 'user' | 'assistant'; content: string }> = historyRaw
      .slice(-14)
      .filter((item: unknown): item is { role: 'user' | 'assistant'; content: string } => {
        if (!item || typeof item !== 'object') return false;
        const rec = item as Record<string, unknown>;
        return (rec.role === 'user' || rec.role === 'assistant') && typeof rec.content === 'string';
      })
      .map((item: { role: 'user' | 'assistant'; content: string }) => ({
        role: item.role,
        content: item.content.slice(0, 3000),
      }));

    if (provider === 'gemini') {
      if (!sessionApiKey) {
        res.status(400).json({
          error: 'Masukkan API key Google AI Studio (Gemini) di menu Model & API Key untuk menggunakan model ini.',
        });
        return;
      }
      const targetModel = ALLOWED_GEMINI_STANDARD_MODELS.has(model) ? model : 'gemini-2.5-flash';
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`;
      const contents = [
        ...sanitizedHistory.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        { role: 'user', parts: [{ text: userMessage }] },
      ];

      const upstreamResp = await fetch(geminiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': sessionApiKey,
        },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: XZURE_SYSTEM_INSTRUCTION }] },
          contents,
        }),
        signal: AbortSignal.timeout(25000),
      });

      if (!upstreamResp.ok) {
        const errBody = await upstreamResp.text().catch(() => '');
        res.status(upstreamResp.status >= 400 && upstreamResp.status < 600 ? upstreamResp.status : 502).json({
          error: `Gagal memanggil Gemini API (${upstreamResp.status}). Periksa API key Anda.${errBody ? ` Detail: ${errBody.slice(0, 160)}` : ''}`,
        });
        return;
      }

      const geminiJson = (await upstreamResp.json().catch(() => ({}))) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const replyText = geminiJson.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim();
      if (!replyText) {
        res.status(502).json({ error: 'Model tidak mengembalikan teks balasan. Silakan coba ulang.' });
        return;
      }

      res.json({
        reply: replyText,
        modelUsed: targetModel,
      });
      return;
    }

    // External user-keyed providers (keys are session-only, never stored or logged)
    const providerMap: Record<string, string> = {
      openrouter: 'https://openrouter.ai/api/v1/chat/completions',
      groq: 'https://api.groq.com/openai/v1/chat/completions',
      openai: 'https://api.openai.com/v1/chat/completions',
    };

    const endpoint = providerMap[provider];
    if (!endpoint) {
      res.status(400).json({ error: 'Provider model tidak dikenal.' });
      return;
    }
    if (!sessionApiKey) {
      res.status(400).json({
        error: `Masukkan API key ${provider.toUpperCase()} di menu titik 3 kiri atas untuk menggunakan model ini.`,
      });
      return;
    }

    const upstreamResp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionApiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: XZURE_SYSTEM_INSTRUCTION },
          ...sanitizedHistory,
          { role: 'user', content: userMessage },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (!upstreamResp.ok) {
      const errBody = await upstreamResp.text().catch(() => '');
      res.status(upstreamResp.status >= 400 && upstreamResp.status < 600 ? upstreamResp.status : 502).json({
        error: `Gagal memanggil ${provider.toUpperCase()} (${upstreamResp.status}). Periksa kembali API key dan nama model Anda.${errBody ? ` Detail: ${errBody.slice(0, 160)}` : ''}`,
      });
      return;
    }

    const json = (await upstreamResp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const reply = json.choices?.[0]?.message?.content?.trim();
    if (!reply) {
      res.status(502).json({ error: 'Provider eksternal mengembalikan balasan kosong.' });
      return;
    }

    res.json({ reply, modelUsed: `${provider}:${model}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Terjadi kendala saat menghubungi AI.';
    res.status(500).json({ error: message });
  }
});

// ---------------- VITE / STATIC SERVING ----------------
async function bootstrap() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XZTOOLS server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
