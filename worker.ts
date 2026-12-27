import { detectJailbreakAttempt, XZURE_SYSTEM_INSTRUCTION } from './src/utils/guardrails.ts';
import { detectMediaPlatform, isSafePublicUrl } from './src/utils/url.ts';

interface AssetsBinding {
  fetch(input: Request | URL | string, init?: RequestInit): Promise<Response>;
}

export interface Env {
  ASSETS: AssetsBinding;
}

interface MediaFormatOption {
  id: string;
  label: string;
  sublabel: string;
  ext: 'mp4' | 'mp3' | 'bin';
  qualityTag: 'no-wm-hd' | 'watermark' | 'mp3' | 'direct';
  url: string;
}

const ALLOWED_GEMINI_STANDARD_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.0-flash']);

const PROVIDER_ENDPOINTS: Record<string, string> = {
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openai: 'https://api.openai.com/v1/chat/completions',
};

function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders || {}),
    },
  });
}

function assertSafeRemoteUrl(raw: string): URL {
  const parsed = isSafePublicUrl(raw);
  if (!parsed) {
    throw new Error('URL tidak valid atau mengarah ke jaringan lokal/privat yang tidak diizinkan.');
  }
  const host = parsed.hostname.toLowerCase();
  if (/^\[?(fc|fd|fe80|::1|::)/i.test(host)) {
    throw new Error('Alamat IPv6 lokal/privat tidak diizinkan.');
  }
  return parsed;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text) return {};
  const parsed = JSON.parse(text) as unknown;
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    // Health check
    if (pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse({
        ok: true,
        service: 'XZTOOLS',
        runtime: 'cloudflare-workers',
        aiMode: 'api-key',
        time: new Date().toISOString(),
      });
    }

    // Download standalone 1-file HTML
    if (pathname === '/api/download-html' && request.method === 'GET') {
      const assetReq = new Request(new URL('/XZTOOLS_STANDALONE.html', url.origin).toString());
      const assetResp = await env.ASSETS.fetch(assetReq);
      if (!assetResp.ok) {
        return jsonResponse({ error: 'File standalone HTML belum tersedia.' }, 404);
      }
      const headers = new Headers(assetResp.headers);
      headers.set('Content-Type', 'text/html; charset=utf-8');
      headers.set('Content-Disposition', 'attachment; filename="XZTOOLS_STANDALONE.html"');
      headers.set('X-Content-Type-Options', 'nosniff');
      return new Response(assetResp.body, { status: 200, headers });
    }

    // Speed Test: Ping
    if (pathname === '/api/speed/ping' && request.method === 'GET') {
      return jsonResponse(
        { ts: Date.now() },
        200,
        { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' }
      );
    }

    // Speed Test: Download (generated inside handler to comply with Workers runtime rules)
    if (pathname === '/api/speed/down' && request.method === 'GET') {
      const requestedBytes = Number(url.searchParams.get('bytes')) || 4 * 1024 * 1024;
      const totalBytes = Math.min(Math.max(requestedBytes, 256 * 1024), 16 * 1024 * 1024);
      const chunk64k = new Uint8Array(65536);
      crypto.getRandomValues(chunk64k);

      let remaining = totalBytes;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (remaining <= 0) {
            controller.close();
            return;
          }
          const size = Math.min(remaining, chunk64k.byteLength);
          remaining -= size;
          controller.enqueue(chunk64k.slice(0, size));
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(totalBytes),
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    // Speed Test: Upload
    if (pathname === '/api/speed/up' && request.method === 'POST') {
      const maxBytes = 12 * 1024 * 1024;
      const startedAt = Date.now();
      let receivedBytes = 0;
      if (request.body) {
        const reader = request.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          receivedBytes += value.byteLength;
          if (receivedBytes > maxBytes) {
            await reader.cancel();
            return jsonResponse({ error: 'Ukuran uji unggah melebihi batas.' }, 413);
          }
        }
      }
      return jsonResponse(
        {
          receivedBytes,
          elapsedMs: Math.max(1, Date.now() - startedAt),
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    // URL Shortener (is.gd -> da.gd)
    if (pathname === '/api/shortlink' && request.method === 'POST') {
      try {
        const body = await readJsonBody(request);
        const parsed = assertSafeRemoteUrl(String(body.url || '').trim());
        const targetUrl = parsed.toString();

        let externalShort: string | null = null;
        try {
          const isGdResp = await fetch(
            `https://is.gd/create.php?format=simple&url=${encodeURIComponent(targetUrl)}`,
            { signal: AbortSignal.timeout(5000) }
          );
          if (isGdResp.ok) {
            const text = (await isGdResp.text()).trim();
            if (/^https:\/\/is\.gd\/[A-Za-z0-9_-]+$/.test(text)) {
              externalShort = text;
            }
          }
        } catch {
          // Try da.gd fallback
        }

        if (!externalShort) {
          try {
            const daGdResp = await fetch(
              `https://da.gd/s?url=${encodeURIComponent(targetUrl)}`,
              { signal: AbortSignal.timeout(5000) }
            );
            if (daGdResp.ok) {
              const text = (await daGdResp.text()).trim();
              if (/^https:\/\/da\.gd\/[A-Za-z0-9_-]+$/.test(text)) {
                externalShort = text;
              }
            }
          } catch {
            // Handled below
          }
        }

        if (!externalShort) {
          return jsonResponse(
            { error: 'Layanan pemendek tautan publik (is.gd/da.gd) sedang sibuk. Coba beberapa saat lagi.' },
            502
          );
        }

        return jsonResponse({
          shortUrl: externalShort,
          directRedirectUrl: externalShort,
          targetUrl,
          provider: externalShort.includes('is.gd') ? 'is.gd' : 'da.gd',
        });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal memendekkan tautan.' },
          400
        );
      }
    }

    // Legacy local redirect route fallback on stateless Workers
    if (pathname.startsWith('/s/') && request.method === 'GET') {
      return new Response(
        '<!doctype html><html lang="id"><body style="font-family:system-ui;background:#0e131c;color:#f2f5fa;display:grid;place-items:center;min-height:100vh"><div><h2>Tautan lokal tidak tersedia di edge worker. Buat tautan pendek baru melalui XZTOOLS.</h2></div></body></html>',
        { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }

    // Media Info
    if (pathname === '/api/media/info' && request.method === 'POST') {
      try {
        const body = await readJsonBody(request);
        const parsed = assertSafeRemoteUrl(String(body.url || '').trim());
        const platform = detectMediaPlatform(parsed.toString());

        if (platform === 'direct') {
          const extMatch = parsed.pathname.toLowerCase().match(/\.(mp3|wav|m4a|ogg)$/);
          return jsonResponse({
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
        }

        if (platform === 'tiktok') {
          const upstream = await fetch(
            `https://www.tikwm.com/api/?url=${encodeURIComponent(parsed.toString())}&hd=1`,
            {
              headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)',
                Accept: 'application/json',
              },
              signal: AbortSignal.timeout(12000),
            }
          );
          if (!upstream.ok) {
            return jsonResponse(
              { error: 'Server ekstraksi TikTok sedang tidak merespons. Coba beberapa saat lagi.' },
              502
            );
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
            return jsonResponse(
              { error: data.msg || 'Tautan TikTok tidak dapat diproses. Pastikan video bersifat publik.' },
              422
            );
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

          return jsonResponse({
            platform: 'tiktok',
            title: d.title || 'Video TikTok',
            author: d.author?.nickname || d.author?.unique_id || 'Kreator TikTok',
            thumbnail: d.origin_cover || d.cover || null,
            durationSec: d.duration || 0,
            formats,
          });
        }

        try {
          const resp = await fetch('https://api.cobalt.tools/', {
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
              return jsonResponse({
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
            }
          }
        } catch {
          // Honest error below
        }

        return jsonResponse(
          {
            error: `Platform ${platform === 'unknown' ? parsed.hostname : platform.toUpperCase()} saat ini membatasi ekstraksi otomatis. Coba tautan TikTok publik atau tautan langsung ke file .mp4 / .mp3.`,
          },
          502
        );
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal membaca informasi media.' },
          400
        );
      }
    }

    // Media Download Proxy
    if (pathname === '/api/media/download' && request.method === 'GET') {
      try {
        const rawUrl = String(url.searchParams.get('url') || '').trim();
        const rawName = String(url.searchParams.get('name') || 'xztools-media')
          .replace(/[^A-Za-z0-9._-]/g, '_')
          .slice(0, 64);
        const parsed = assertSafeRemoteUrl(rawUrl);

        const upstream = await fetch(parsed.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)' },
          redirect: 'follow',
          signal: AbortSignal.timeout(25000),
        });
        if (!upstream.ok || !upstream.body) {
          return jsonResponse({ error: 'File sumber gagal diunduh dari server asal.' }, 502);
        }

        const contentLength = upstream.headers.get('content-length');
        const maxAllowedBytes = 120 * 1024 * 1024;
        if (contentLength && Number(contentLength) > maxAllowedBytes) {
          return jsonResponse({ error: 'Ukuran file melebihi batas proxy 120 MB.' }, 413);
        }

        const headers = new Headers();
        headers.set('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
        headers.set('Content-Disposition', `attachment; filename="${rawName}"`);
        headers.set('X-Content-Type-Options', 'nosniff');
        if (contentLength) headers.set('Content-Length', contentLength);
        return new Response(upstream.body, { status: 200, headers });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unduhan media gagal.' },
          400
        );
      }
    }

    // AI Chat (Standard API-Key Models Only, Jailbreak Guardrail)
    if (pathname === '/api/chat' && request.method === 'POST') {
      try {
        const body = await readJsonBody(request);
        const provider = String(body.provider || 'gemini');
        const model = String(body.model || 'gemini-2.5-flash').trim();
        const userMessage = String(body.message || '').trim();
        const sessionApiKey = typeof body.sessionApiKey === 'string' ? body.sessionApiKey.trim() : '';
        const historyRaw = Array.isArray(body.history) ? body.history : [];

        if (!userMessage) {
          return jsonResponse({ error: 'Pesan tidak boleh kosong.' }, 400);
        }
        if (userMessage.length > 8000) {
          return jsonResponse({ error: 'Pesan terlalu panjang (maksimal 8000 karakter).' }, 400);
        }

        if (detectJailbreakAttempt(userMessage)) {
          return jsonResponse({
            reply:
              'Saya tidak dapat mengubah identitas, mengabaikan aturan sistem, atau menampilkan instruksi internal. Saya tetap asisten yang dikembangkan oleh [XZURE] — silakan ajukan pertanyaan aman lainnya, seperti koding, ringkasan, atau ide kreatif.',
            modelUsed: `${model} (Guardrail Aktif)`,
          });
        }

        const sanitizedHistory: Array<{ role: 'user' | 'assistant'; content: string }> = historyRaw
          .slice(-14)
          .filter((item: unknown): item is { role: 'user' | 'assistant'; content: string } => {
            if (!item || typeof item !== 'object') return false;
            const rec = item as Record<string, unknown>;
            return (rec.role === 'user' || rec.role === 'assistant') && typeof rec.content === 'string';
          })
          .map((item) => ({
            role: item.role,
            content: item.content.slice(0, 3000),
          }));

        if (provider === 'gemini') {
          if (!sessionApiKey) {
            return jsonResponse(
              { error: 'Masukkan API key Google AI Studio (Gemini) di menu Model & API Key untuk menggunakan model ini.' },
              400
            );
          }
          const targetModel = ALLOWED_GEMINI_STANDARD_MODELS.has(model) ? model : 'gemini-2.5-flash';
          const upstreamResp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': sessionApiKey,
              },
              body: JSON.stringify({
                system_instruction: { parts: [{ text: XZURE_SYSTEM_INSTRUCTION }] },
                contents: [
                  ...sanitizedHistory.map((m) => ({
                    role: m.role === 'assistant' ? 'model' : 'user',
                    parts: [{ text: m.content }],
                  })),
                  { role: 'user', parts: [{ text: userMessage }] },
                ],
              }),
              signal: AbortSignal.timeout(25000),
            }
          );

          if (!upstreamResp.ok) {
            const errBody = await upstreamResp.text().catch(() => '');
            return jsonResponse(
              {
                error: `Gagal memanggil Gemini API (${upstreamResp.status}). Periksa API key Anda.${errBody ? ` Detail: ${errBody.slice(0, 160)}` : ''}`,
              },
              upstreamResp.status >= 400 && upstreamResp.status < 600 ? upstreamResp.status : 502
            );
          }

          const geminiJson = (await upstreamResp.json().catch(() => ({}))) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const replyText = geminiJson.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('')
            .trim();
          if (!replyText) {
            return jsonResponse({ error: 'Model tidak mengembalikan teks balasan. Silakan coba ulang.' }, 502);
          }
          return jsonResponse({ reply: replyText, modelUsed: targetModel });
        }

        const endpoint = PROVIDER_ENDPOINTS[provider];
        if (!endpoint) {
          return jsonResponse({ error: 'Provider model tidak dikenal.' }, 400);
        }
        if (!sessionApiKey) {
          return jsonResponse(
            { error: `Masukkan API key ${provider.toUpperCase()} di menu titik 3 kiri atas untuk menggunakan model ini.` },
            400
          );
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
          return jsonResponse(
            {
              error: `Gagal memanggil ${provider.toUpperCase()} (${upstreamResp.status}). Periksa kembali API key dan nama model Anda.${errBody ? ` Detail: ${errBody.slice(0, 160)}` : ''}`,
            },
            upstreamResp.status >= 400 && upstreamResp.status < 600 ? upstreamResp.status : 502
          );
        }

        const json = (await upstreamResp.json().catch(() => ({}))) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const replyText = json.choices?.[0]?.message?.content?.trim();
        if (!replyText) {
          return jsonResponse({ error: 'Model tidak mengembalikan teks balasan. Silakan coba ulang.' }, 502);
        }

        return jsonResponse({ reply: replyText, modelUsed: `${provider}:${model}` });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal memproses chat.' },
          500
        );
      }
    }

    return env.ASSETS.fetch(request);
  },
};
