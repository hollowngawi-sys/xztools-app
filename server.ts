import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import tls from 'node:tls';
import { createServer as createViteServer } from 'vite';
import { detectJailbreakAttempt, XZURE_SYSTEM_INSTRUCTION } from './src/utils/guardrails.ts';
import { detectMediaPlatform, isSafePublicUrl } from './src/utils/url.ts';
import { computeDaysUntil, evaluateSecurityHeaders } from './src/utils/toolbox.ts';
import {
  extractGeminiChatModels,
  getYouTubeThumbUrl,
  parseYouTubeInitialDataHtml,
  pickBestGeminiModelId,
  type YouTubeVideoItem,
} from './src/utils/youtube.ts';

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

// ---------------- SHARED FREE-API CACHE (10 min TTL to preserve quota) ----------------
const mediaInfoCache = new Map<string, { ts: number; data: Record<string, unknown> }>();
const MEDIA_CACHE_TTL_MS = 10 * 60 * 1000;

function readMediaCache(key: string): Record<string, unknown> | null {
  const hit = mediaInfoCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > MEDIA_CACHE_TTL_MS) {
    mediaInfoCache.delete(key);
    return null;
  }
  return hit.data;
}

function writeMediaCache(key: string, data: Record<string, unknown>) {
  if (mediaInfoCache.size > 300) {
    const oldest = mediaInfoCache.keys().next().value;
    if (oldest) mediaInfoCache.delete(oldest);
  }
  mediaInfoCache.set(key, { ts: Date.now(), data });
}

// ---------------- CEK DOMAIN (RDAP + Google DNS-over-HTTPS) ----------------
const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT'] as const;

app.get('/api/domain', async (req: Request, res: Response) => {
  try {
    const domain = String(req.query.domain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '');
    if (!domain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain)) {
      res.status(400).json({ error: 'Nama domain tidak valid.' });
      return;
    }

    const dnsPromises = DNS_TYPES.map(async (type) => {
      try {
        const r = await fetch(
          `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (!r.ok) return [];
        const j = (await r.json()) as {
          Answer?: Array<{ name?: string; type?: number; TTL?: number; data?: string }>;
        };
        return (j.Answer || []).map((a) => ({
          type,
          name: String(a.name || domain),
          data: String(a.data || ''),
          ttl: Number(a.TTL || 0),
        }));
      } catch {
        return [];
      }
    });

    const rdapPromise = (async () => {
      const enc = encodeURIComponent(domain);
      const candidates: string[] = [];
      if (domain.endsWith('.com')) candidates.push(`https://rdap.verisign.com/com/v1/domain/${enc}`);
      else if (domain.endsWith('.net')) candidates.push(`https://rdap.verisign.com/net/v1/domain/${enc}`);
      else if (domain.endsWith('.id')) candidates.push(`https://rdap.pandi.id/rdap/domain/${enc}`);
      else if (domain.endsWith('.org')) candidates.push(`https://rdap.publicinterestregistry.org/rdap/domain/${enc}`);
      candidates.push(`https://rdap.org/domain/${enc}`);

      for (const rdapUrl of candidates) {
        try {
          const r = await fetch(rdapUrl, {
            headers: {
              Accept: 'application/rdap+json, application/json',
              'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)',
            },
            signal: AbortSignal.timeout(5500),
          });
          if (!r.ok) continue;
          return (await r.json()) as {
            status?: string[];
            nameservers?: Array<{ ldhName?: string }>;
            events?: Array<{ eventAction?: string; eventDate?: string }>;
            entities?: Array<{ roles?: string[]; vcardArray?: [string, Array<[string, Record<string, unknown>, string, unknown]>] }>;
          };
        } catch {
          // Try next RDAP candidate
        }
      }
      return null;
    })();

    const [dnsGroups, rdap] = await Promise.all([Promise.all(dnsPromises), rdapPromise]);
    const dns = dnsGroups.flat();

    let registrar: string | null = null;
    if (rdap?.entities) {
      const regEnt = rdap.entities.find((e) => e.roles?.includes('registrar'));
      const fnEntry = regEnt?.vcardArray?.[1]?.find((row) => row[0] === 'fn');
      if (fnEntry && typeof fnEntry[3] === 'string') registrar = fnEntry[3];
    }

    const pickEvent = (action: string) =>
      rdap?.events?.find((ev) => ev.eventAction?.toLowerCase() === action)?.eventDate || null;

    res.json({
      domain,
      registrar,
      status: rdap?.status || [],
      createdAt: pickEvent('registration'),
      expiresAt: pickEvent('expiration'),
      updatedAt: pickEvent('last changed') || pickEvent('last update of rdap database'),
      nameservers: (rdap?.nameservers || []).map((n) => String(n.ldhName || '')).filter(Boolean),
      dns,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memeriksa domain.' });
  }
});

// ---------------- CEK IP ----------------
app.get('/api/ip', async (req: Request, res: Response) => {
  try {
    const rawQuery = String(req.query.ip || '').trim();
    const cfIp = String(req.headers['cf-connecting-ip'] || '').trim();
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    let target = rawQuery || cfIp || fwd || '';

    // Allow domain name lookup by resolving first
    if (target && !net.isIP(target) && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(target)) {
      try {
        const recs = await dns.lookup(target);
        target = recs.address;
      } catch {
        res.status(400).json({ error: 'Domain tidak dapat di-resolve menjadi IP.' });
        return;
      }
    }

    if (target && net.isIP(target) && isPrivateIp(target)) {
      target = ''; // Show public IP of current network when running on localhost
    }

    const lookupUrl = target ? `https://ipwho.is/${encodeURIComponent(target)}` : 'https://ipwho.is/';
    const resp = await fetch(lookupUrl, { signal: AbortSignal.timeout(6000) });
    if (!resp.ok) {
      res.status(502).json({ error: 'Layanan lookup IP tidak merespons.' });
      return;
    }
    const json = (await resp.json()) as {
      success?: boolean;
      message?: string;
      ip?: string;
      type?: string;
      country?: string;
      country_code?: string;
      region?: string;
      city?: string;
      latitude?: number;
      longitude?: number;
      connection?: { asn?: number; org?: string; isp?: string };
      timezone?: { id?: string };
    };
    if (json.success === false) {
      res.status(400).json({ error: json.message || 'Alamat IP tidak valid atau tidak ditemukan.' });
      return;
    }

    res.json({
      ip: json.ip || target || '—',
      type: json.type || (net.isIPv6(json.ip || '') ? 'IPv6' : 'IPv4'),
      country: json.country || '',
      countryCode: json.country_code || '',
      region: json.region || '',
      city: json.city || '',
      isp: json.connection?.isp || '',
      org: json.connection?.org || '',
      asn: json.connection?.asn ? `AS${json.connection.asn}` : '',
      timezone: json.timezone?.id || '',
      latitude: typeof json.latitude === 'number' ? json.latitude : null,
      longitude: typeof json.longitude === 'number' ? json.longitude : null,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal membaca info IP.' });
  }
});

// ---------------- INSPECT CODE WEB ----------------
app.get('/api/inspect', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const parsed = await assertSafeRemoteUrl(rawUrl);
    const startedAt = Date.now();
    const upstream = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS-Inspector/1.0)',
        Accept: 'text/html,application/xhtml+xml,text/plain,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
    });
    const elapsedMs = Math.max(1, Date.now() - startedAt);
    const maxBytes = 512 * 1024;
    const rawBuf = await upstream.arrayBuffer();
    const clipped = rawBuf.byteLength > maxBytes ? rawBuf.slice(0, maxBytes) : rawBuf;
    const html = new TextDecoder('utf-8', { fatal: false }).decode(clipped);

    const headers: Record<string, string> = {};
    upstream.headers.forEach((v, k) => {
      headers[k] = v;
    });

    res.json({
      url: parsed.toString(),
      finalUrl: upstream.url || parsed.toString(),
      status: upstream.status,
      elapsedMs,
      sizeBytes: rawBuf.byteLength,
      headers,
      html,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal mengambil kode sumber website.',
    });
  }
});

// ---------------- HTTP SECURITY HEADER CHECKER (SSRF-safe, manual redirect validation) ----------------
app.get('/api/security/headers', async (req: Request, res: Response) => {
  try {
    const rawInput = String(req.query.url || '').trim();
    if (!rawInput) {
      res.status(400).json({ error: 'Masukkan URL website terlebih dahulu.' });
      return;
    }
    const normalized = /^https?:\/\//i.test(rawInput) ? rawInput : `https://${rawInput}`;
    let currentUrl = await assertSafeRemoteUrl(normalized);
    let finalResp: globalThis.Response | null = null;
    const redirectChain: Array<{ url: string; status: number }> = [];
    const startedAt = Date.now();

    for (let hop = 0; hop < 5; hop++) {
      const resp = await fetch(currentUrl.toString(), {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS-SecurityCheck/1.0)',
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });
      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) {
          finalResp = resp;
          break;
        }
        redirectChain.push({ url: currentUrl.toString(), status: resp.status });
        const nextCandidate = new URL(loc, currentUrl).toString();
        currentUrl = await assertSafeRemoteUrl(nextCandidate);
        continue;
      }
      finalResp = resp;
      // Consume small body slice safely then cancel
      await resp.body?.cancel().catch(() => {});
      break;
    }

    if (!finalResp) {
      res.status(502).json({ error: 'Terlalu banyak pengalihan (redirect) pada URL target.' });
      return;
    }

    const headers: Record<string, string> = {};
    finalResp.headers.forEach((v, k) => {
      headers[k] = v;
    });
    const report = evaluateSecurityHeaders(headers);

    res.json({
      url: normalized,
      finalUrl: currentUrl.toString(),
      status: finalResp.status,
      elapsedMs: Math.max(1, Date.now() - startedAt),
      isHttps: currentUrl.protocol === 'https:',
      redirectChain,
      headers,
      ...report,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal memeriksa header keamanan URL.',
    });
  }
});

// ---------------- SSL / TLS CERTIFICATE & EXPIRY INSPECTOR (Live Handshake, SSRF-safe) ----------------
app.get('/api/security/ssl', async (req: Request, res: Response) => {
  try {
    const rawDomain = String(req.query.domain || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '');

    if (!rawDomain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(rawDomain)) {
      res.status(400).json({ error: 'Nama domain tidak valid. Contoh: google.com' });
      return;
    }

    const records = await dns.lookup(rawDomain, { all: true }).catch(() => []);
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      res.status(400).json({ error: 'Domain mengarah ke alamat lokal/privat atau tidak dapat ditemukan.' });
      return;
    }
    const targetIp = records[0].address;

    const result = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const socket = tls.connect(
        {
          host: targetIp,
          servername: rawDomain,
          port: 443,
          rejectUnauthorized: false,
          minVersion: 'TLSv1',
        },
        () => {
          try {
            const cert = socket.getPeerCertificate(false);
            const protocol = socket.getProtocol() || 'Tidak diketahui';
            const cipher = socket.getCipher();
            const authorized = socket.authorized;
            const authError = socket.authorizationError ? String(socket.authorizationError) : null;
            socket.end();

            if (!cert || !Object.keys(cert).length) {
              reject(new Error('Server tidak mengirimkan sertifikat SSL/TLS.'));
              return;
            }

            const validFrom = cert.valid_from || null;
            const validTo = cert.valid_to || null;
            const daysRemaining = computeDaysUntil(validTo);
            const sanList = cert.subjectaltname
              ? cert.subjectaltname
                  .split(',')
                  .map((s) => s.trim().replace(/^DNS:/i, ''))
                  .filter(Boolean)
                  .slice(0, 30)
              : [];

            const warnings: string[] = [];
            if (!authorized) {
              warnings.push(`Sertifikat belum terpercaya penuh (${authError || 'tidak terverifikasi'}).`);
            }
            if (daysRemaining !== null && daysRemaining < 0) {
              warnings.push(`Sertifikat sudah kedaluwarsa ${Math.abs(daysRemaining)} hari yang lalu!`);
            } else if (daysRemaining !== null && daysRemaining <= 30) {
              warnings.push(`Sertifikat akan segera habis dalam ${daysRemaining} hari.`);
            }
            if (/^TLSv1(\.0|\.1)?$/i.test(protocol)) {
              warnings.push(`Protokol ${protocol} sudah usang & rentan. Upgrade ke TLS 1.2 atau TLS 1.3.`);
            }

            const issuerObj = cert.issuer as Record<string, string | string[]> | undefined;
            const subjectObj = cert.subject as Record<string, string | string[]> | undefined;
            const pickField = (obj: Record<string, string | string[]> | undefined, key: string) => {
              const val = obj?.[key];
              return Array.isArray(val) ? val.join(', ') : val || '';
            };

            resolve({
              domain: rawDomain,
              source: 'live-tls',
              authorized,
              authorizationError: authError,
              protocol,
              isProtocolDeprecated: /^TLSv1(\.0|\.1)?$/i.test(protocol),
              cipherName: cipher?.name || null,
              subjectCn: pickField(subjectObj, 'CN') || rawDomain,
              issuerOrg: pickField(issuerObj, 'O') || pickField(issuerObj, 'CN') || 'Tidak diketahui',
              issuerCn: pickField(issuerObj, 'CN') || '',
              validFrom,
              validTo,
              daysRemaining,
              expired: daysRemaining !== null ? daysRemaining < 0 : false,
              serialNumber: cert.serialNumber || null,
              fingerprint256: cert.fingerprint256 || null,
              keyBits: (cert as { bits?: number }).bits || null,
              altNames: sanList,
              warnings,
            });
          } catch (e) {
            socket.destroy();
            reject(e);
          }
        }
      );

      socket.setTimeout(9000, () => {
        socket.destroy();
        reject(new Error('Koneksi TLS ke port 443 timeout.'));
      });
      socket.on('error', (err) => {
        socket.destroy();
        reject(new Error(`Gagal membuka koneksi SSL/TLS: ${err.message}`));
      });
    });

    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal memeriksa sertifikat SSL/TLS domain.',
    });
  }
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

    const cacheKey = parsed.toString();
    const cached = readMediaCache(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    if (platform === 'tiktok') {
      let rateLimited = false;
      // Provider 1: tikwm.com
      try {
        const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(parsed.toString())}&hd=1`;
        const upstream = await fetch(apiUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)',
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(10000),
        });
        if (upstream.status === 429) {
          rateLimited = true;
        } else if (upstream.ok) {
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
          if (data.code === 0 && data.data) {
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
            if (formats.length) {
              const payload = {
                platform: 'tiktok',
                title: d.title || 'Video TikTok',
                author: d.author?.nickname || d.author?.unique_id || 'Kreator TikTok',
                thumbnail: d.origin_cover || d.cover || null,
                durationSec: d.duration || 0,
                formats,
                provider: 'tikwm',
              };
              writeMediaCache(cacheKey, payload);
              res.json(payload);
              return;
            }
          } else if (data.msg && /limit|quota|10000|too many|rate/i.test(data.msg)) {
            rateLimited = true;
          }
        }
      } catch {
        // Proceed to Provider 2
      }

      // Provider 2: tiklydown public API fallback
      try {
        const resp2 = await fetch(
          `https://api.tiklydown.eu.org/api/download?url=${encodeURIComponent(parsed.toString())}`,
          { signal: AbortSignal.timeout(10000) }
        );
        if (resp2.ok) {
          const j2 = (await resp2.json()) as {
            title?: string;
            author?: { name?: string; unique_id?: string };
            video?: { noWatermark?: string; watermark?: string; cover?: string };
            music?: { play_url?: string; title?: string };
          };
          const formats: MediaFormatOption[] = [];
          if (j2.video?.noWatermark) {
            formats.push({
              id: 'mp4-nowm-hd',
              label: 'MP4 No Watermark HD',
              sublabel: 'Kualitas tanpa watermark (tiklydown)',
              ext: 'mp4',
              qualityTag: 'no-wm-hd',
              url: j2.video.noWatermark,
            });
          }
          if (j2.video?.watermark) {
            formats.push({
              id: 'mp4-wm',
              label: 'MP4 Watermark',
              sublabel: 'Termasuk watermark kreator',
              ext: 'mp4',
              qualityTag: 'watermark',
              url: j2.video.watermark,
            });
          }
          if (j2.music?.play_url) {
            formats.push({
              id: 'mp3-audio',
              label: 'MP3 Audio',
              sublabel: j2.music.title || 'Audio musik asli',
              ext: 'mp3',
              qualityTag: 'mp3',
              url: j2.music.play_url,
            });
          }
          if (formats.length) {
            const payload = {
              platform: 'tiktok',
              title: j2.title || 'Video TikTok',
              author: j2.author?.name || j2.author?.unique_id || 'Kreator TikTok',
              thumbnail: j2.video?.cover || null,
              formats,
              provider: 'tiklydown',
            };
            writeMediaCache(cacheKey, payload);
            res.json(payload);
            return;
          }
        }
      } catch {
        // Proceed to Cobalt fallback
      }

      if (rateLimited) {
        res.status(429).json({
          code: 'RATE_LIMITED',
          retryClient: true,
          error: 'Batas harian provider publik tercapai di IP server; mencoba langsung dari perangkat Anda...',
        });
        return;
      }
    }

    // For Instagram, YouTube, X, Facebook, Pinterest (and TikTok final fallback): try Cobalt instances
    const cobaltEndpoints = ['https://api.cobalt.tools/', 'https://cobaltapi.cjs.nz/'];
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
            const out = {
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
              provider: 'cobalt',
            };
            writeMediaCache(cacheKey, out);
            res.json(out);
            return;
          }
        }
      } catch {
        // Continue to next instance
      }
    }

    res.status(502).json({
      retryClient: platform === 'tiktok',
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

// ---------------- STREAM (YOUTUBE SEARCH, NO API KEY NEEDED) ----------------
const ytSearchCache = new Map<string, { ts: number; items: YouTubeVideoItem[] }>();
const YT_CACHE_TTL_MS = 10 * 60 * 1000;

app.get('/api/youtube/search', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || 'trending indonesia').trim().slice(0, 120) || 'trending indonesia';
    const cacheKey = q.toLowerCase();
    const hit = ytSearchCache.get(cacheKey);
    if (hit && Date.now() - hit.ts < YT_CACHE_TTL_MS) {
      res.json({ query: q, items: hit.items, cached: true });
      return;
    }

    let items: YouTubeVideoItem[] = [];

    // Primary: YouTube HTML search results (ytInitialData)
    try {
      const ytResp = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=id&gl=ID`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
            Accept: 'text/html,application/xhtml+xml',
          },
          signal: AbortSignal.timeout(9000),
        }
      );
      if (ytResp.ok) {
        const html = await ytResp.text();
        items = parseYouTubeInitialDataHtml(html);
      }
    } catch {
      // Fallback to Piped instances below
    }

    // Fallback: public Piped API instances
    if (!items.length) {
      const pipedInstances = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de'];
      for (const base of pipedInstances) {
        try {
          const r = await fetch(
            `${base}/search?q=${encodeURIComponent(q)}&filter=videos`,
            { signal: AbortSignal.timeout(7000) }
          );
          if (!r.ok) continue;
          const j = (await r.json()) as {
            items?: Array<{
              url?: string;
              title?: string;
              uploaderName?: string;
              duration?: number;
              views?: number;
              uploadedDate?: string;
              thumbnail?: string;
            }>;
          };
          const mapped: YouTubeVideoItem[] = [];
          for (const it of j.items || []) {
            const match = String(it.url || '').match(/v=([A-Za-z0-9_-]{11})/);
            if (!match || !it.title) continue;
            const id = match[1];
            const sec = Number(it.duration || 0);
            const dur =
              sec > 0
                ? `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
                : 'LIVE';
            mapped.push({
              id,
              title: it.title,
              channel: it.uploaderName || 'YouTube',
              duration: dur,
              views: it.views ? `${it.views.toLocaleString('id-ID')} x ditonton` : '',
              published: it.uploadedDate || '',
              thumbnail: it.thumbnail || getYouTubeThumbUrl(id),
            });
          }
          if (mapped.length) {
            items = mapped.slice(0, 24);
            break;
          }
        } catch {
          // Try next Piped instance
        }
      }
    }

    if (items.length) {
      if (ytSearchCache.size > 120) {
        const oldest = ytSearchCache.keys().next().value;
        if (oldest) ytSearchCache.delete(oldest);
      }
      ytSearchCache.set(cacheKey, { ts: Date.now(), items });
    }

    res.json({ query: q, items });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal memuat daftar video YouTube.',
      items: [],
    });
  }
});

// ---------------- AI CHAT (Jailbreak-Resistant, Latest Non-Helium API-Key Models) ----------------
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function isSafeGeminiStandardModelId(id: string): boolean {
  return /^gemini-[a-z0-9.-]+$/i.test(id) && !/helium/i.test(id);
}

app.post('/api/gemini/models', async (req: Request, res: Response) => {
  try {
    const sessionApiKey = typeof req.body?.sessionApiKey === 'string' ? req.body.sessionApiKey.trim() : '';
    if (!sessionApiKey) {
      res.status(400).json({ error: 'API key Gemini diperlukan untuk memuat daftar model.' });
      return;
    }
    const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      headers: { 'x-goog-api-key': sessionApiKey },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      res.status(resp.status >= 400 && resp.status < 600 ? resp.status : 502).json({
        error: `Gagal memeriksa daftar model Gemini (${resp.status}).${errBody ? ` Detail: ${errBody.slice(0, 140)}` : ''}`,
      });
      return;
    }
    const data = (await resp.json()) as {
      models?: Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[] }>;
    };
    const rawModels = data.models || [];
    const models = extractGeminiChatModels(rawModels);
    const recommended = pickBestGeminiModelId(rawModels);
    res.json({ models, recommended });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat model Gemini.' });
  }
});

app.post('/api/chat', async (req: Request, res: Response) => {
  try {
    const provider = String(req.body?.provider || 'gemini');
    const model = String(req.body?.model || DEFAULT_GEMINI_MODEL).trim();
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

      let targetModel = isSafeGeminiStandardModelId(model) ? model : DEFAULT_GEMINI_MODEL;
      const contents = [
        ...sanitizedHistory.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        { role: 'user', parts: [{ text: userMessage }] },
      ];

      const callGemini = (mId: string) =>
        fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mId)}:generateContent`,
          {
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
          }
        );

      let upstreamResp = await callGemini(targetModel);

      // Auto-recover from retired/404 model IDs by querying live ListModels with user's key
      if (upstreamResp.status === 404) {
        try {
          const listResp = await fetch(
            'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
            {
              headers: { 'x-goog-api-key': sessionApiKey },
              signal: AbortSignal.timeout(8000),
            }
          );
          if (listResp.ok) {
            const listJson = (await listResp.json()) as {
              models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
            };
            const fallbackModel = pickBestGeminiModelId(listJson.models || []);
            if (fallbackModel && fallbackModel !== targetModel) {
              targetModel = fallbackModel;
              upstreamResp = await callGemini(targetModel);
            }
          }
        } catch {
          // Return original upstream error below
        }
      }

      if (!upstreamResp.ok) {
        const errBody = await upstreamResp.text().catch(() => '');
        res.status(upstreamResp.status >= 400 && upstreamResp.status < 600 ? upstreamResp.status : 502).json({
          error: `Gagal memanggil Gemini API (${upstreamResp.status}) untuk model ${targetModel}. Periksa API key atau tekan "Deteksi Model Aktif dari API Key".${errBody ? ` Detail: ${errBody.slice(0, 160)}` : ''}`,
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
