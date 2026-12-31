import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import tls from 'node:tls';
import { createServer as createViteServer } from 'vite';
import { detectJailbreakAttempt, sanitizeErrorText, XZURE_SYSTEM_INSTRUCTION } from './src/utils/guardrails.ts';
import { detectMediaPlatform, isSafeMangaImageUrl, isSafePublicUrl } from './src/utils/url.ts';
import { computeDaysUntil, evaluateSecurityHeaders } from './src/utils/toolbox.ts';
import {
  contentRatingsForAge,
  createSimpleRateLimiter,
  dedupeAndSortMusicTracks,
  isAllowedMediaContentType,
  mapMangaDexChapters,
  mapMangaDexList,
  SECURITY_HEADERS,
  translateTextFree,
  type MusicTrackItem,
} from './src/utils/mediaServices.ts';
import {
  extractOpenGraphMedia,
  extractTwitterStatusPath,
  mapFxTwitterPayload,
  mapPipedStreamsPayload,
  mapRedditPostPayload,
} from './src/utils/mediaExtract.ts';
import {
  extractPdfLinksFromHtml,
  filenameFromUrl,
  hasPdfMagicHeader,
  inspectPdfBytes,
  sanitizePdfFilename,
} from './src/utils/pdfTools.ts';
import {
  extractGeminiChatModels,
  extractYouTubeId,
  getYouTubeThumbUrl,
  parseYouTubeInitialDataHtml,
  pickBestGeminiModelId,
  sortYouTubeResultsByRelevance,
  YOUTUBE_SORT_PARAMS,
  type YouTubeSortMode,
  type YouTubeVideoItem,
} from './src/utils/youtube.ts';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
const checkRateLimit = createSimpleRateLimiter(60_000);

app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// Global security headers (hardened for A+ posture while keeping AI Studio preview iframe working)
app.use((_req, res, next) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(k, v);
  }
  next();
});

// Lightweight per-IP rate limiting on /api/* (stricter tier on proxy & AI routes)
app.use('/api', (req, res, next) => {
  const clientIp =
    String(req.headers['cf-connecting-ip'] || '') ||
    String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.ip ||
    'unknown';
  const isHeavy =
    req.path === '/chat' ||
    req.path === '/manga/translate' ||
    req.path.startsWith('/media/') ||
    req.path.startsWith('/pdf/') ||
    req.path === '/inspect' ||
    req.path === '/ssl-check';
  const result = checkRateLimit(`${clientIp}:${isHeavy ? 'heavy' : 'std'}`, isHeavy ? 35 : 160);
  if (!result.ok) {
    res.setHeader('Retry-After', String(result.retryAfterSec));
    res.status(429).json({
      error: `Terlalu banyak permintaan. Tunggu ${result.retryAfterSec} detik lalu coba lagi.`,
    });
    return;
  }
  next();
});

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
    if (parts[0] === 192 && parts[1] === 0 && parts[2] === 0) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    if (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)) return true;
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

async function fetchSafeManualRedirect(
  initialUrl: string,
  init: RequestInit,
  maxHops = 5
): Promise<{ resp: globalThis.Response; finalUrl: URL; redirectChain: Array<{ url: string; status: number }> }> {
  let currentUrl = await assertSafeRemoteUrl(initialUrl);
  const redirectChain: Array<{ url: string; status: number }> = [];
  for (let hop = 0; hop < maxHops; hop++) {
    const resp = await fetch(currentUrl.toString(), {
      ...init,
      redirect: 'manual',
    });
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) {
        return { resp, finalUrl: currentUrl, redirectChain };
      }
      redirectChain.push({ url: currentUrl.toString(), status: resp.status });
      await resp.body?.cancel().catch(() => {});
      const nextCandidate = new URL(loc, currentUrl).toString();
      currentUrl = await assertSafeRemoteUrl(nextCandidate);
      continue;
    }
    return { resp, finalUrl: currentUrl, redirectChain };
  }
  throw new Error('Terlalu banyak pengalihan (redirect) pada URL target.');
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

// ---------------- INSPECT CODE WEB (SSRF-safe manual redirect validation) ----------------
app.get('/api/inspect', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const startedAt = Date.now();
    const { resp: upstream, finalUrl } = await fetchSafeManualRedirect(rawUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS-Inspector/1.0)',
        Accept: 'text/html,application/xhtml+xml,text/plain,*/*;q=0.8',
      },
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
      url: rawUrl,
      finalUrl: finalUrl.toString(),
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

    // X / Twitter via FxTwitter public API
    if (platform === 'twitter') {
      const status = extractTwitterStatusPath(parsed.toString());
      if (status) {
        try {
          const fx = await fetch(`https://api.fxtwitter.com/${status.user}/status/${status.id}`, {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)', Accept: 'application/json' },
            signal: AbortSignal.timeout(9000),
          });
          if (fx.ok) {
            const mapped = mapFxTwitterPayload(await fx.json());
            if (mapped) {
              writeMediaCache(cacheKey, mapped);
              res.json(mapped);
              return;
            }
          }
        } catch {
          // Continue to Cobalt / OpenGraph
        }
      }
    }

    // YouTube via Piped public streams API (returns real MP4 + audio streams)
    if (platform === 'youtube') {
      const ytId = extractYouTubeId(parsed.toString());
      if (ytId) {
        const pipedHosts = [
          'https://pipedapi.kavin.rocks',
          'https://pipedapi.adminforge.de',
          'https://api.piped.private.coffee',
        ];
        for (const host of pipedHosts) {
          try {
            const pr = await fetch(`${host}/streams/${encodeURIComponent(ytId)}`, {
              headers: { 'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)', Accept: 'application/json' },
              signal: AbortSignal.timeout(8000),
            });
            if (pr.ok) {
              const mapped = mapPipedStreamsPayload(await pr.json(), ytId);
              if (mapped) {
                writeMediaCache(cacheKey, mapped);
                res.json(mapped);
                return;
              }
            }
          } catch {
            // Try next Piped host
          }
        }
      }
    }

    // Reddit public JSON media extractor
    if (/reddit\.com$/i.test(parsed.hostname)) {
      try {
        const jsonUrl = new URL(parsed.toString());
        if (!jsonUrl.pathname.endsWith('.json')) jsonUrl.pathname = jsonUrl.pathname.replace(/\/+$/, '') + '.json';
        jsonUrl.searchParams.set('raw_json', '1');
        const rr = await fetch(jsonUrl.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)', Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        });
        if (rr.ok) {
          const mapped = mapRedditPostPayload(await rr.json());
          if (mapped) {
            writeMediaCache(cacheKey, mapped);
            res.json(mapped);
            return;
          }
        }
      } catch {
        // Continue to Cobalt / OpenGraph
      }
    }

    // For Instagram, YouTube, X, Facebook, Pinterest, Threads (and TikTok final fallback): try Cobalt instances
    const cobaltEndpoints = [
      'https://api.cobalt.tools/',
      'https://cobaltapi.cjs.nz/',
      'https://cobalt-backend.canine.tools/',
    ];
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
          signal: AbortSignal.timeout(8500),
        });
        if (resp.ok) {
          const payload = (await resp.json()) as {
            status?: string;
            url?: string;
            filename?: string;
            picker?: Array<{ type?: string; url?: string; thumb?: string }>;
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
          if (payload.status === 'picker' && Array.isArray(payload.picker) && payload.picker.length) {
            const formats: MediaFormatOption[] = payload.picker
              .filter((p) => p.url && isSafePublicUrl(p.url))
              .slice(0, 8)
              .map((p, i) => ({
                id: `picker-${i}`,
                label: p.type === 'photo' ? `Foto ${i + 1} HD` : `Video ${i + 1} HD`,
                sublabel: 'Multi-slide dari tautan asli',
                ext: p.type === 'photo' ? 'bin' : 'mp4',
                qualityTag: p.type === 'photo' ? 'direct' : 'no-wm-hd',
                url: String(p.url),
              }));
            if (formats.length) {
              const out = {
                platform,
                title: `Media ${platform.toUpperCase()} (${formats.length} item)`,
                author: parsed.hostname,
                thumbnail: payload.picker[0]?.thumb || null,
                formats,
                provider: 'cobalt-picker',
              };
              writeMediaCache(cacheKey, out);
              res.json(out);
              return;
            }
          }
        }
      } catch {
        // Continue to next instance
      }
    }

    // Final public OpenGraph metadata fallback (safe manual redirect + 1 MB HTML cap)
    try {
      const { resp: ogResp, finalUrl } = await fetchSafeManualRedirect(parsed.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; facebookexternalhit/1.1)',
          Accept: 'text/html;q=0.9,*/*;q=0.5',
        },
        signal: AbortSignal.timeout(7000),
      });
      if (ogResp.ok && ogResp.body) {
        const reader = ogResp.body.getReader();
        const chunks: Uint8Array[] = [];
        let readLen = 0;
        while (readLen < 512 * 1024) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          readLen += value.byteLength;
        }
        await reader.cancel().catch(() => {});
        const merged = new Uint8Array(readLen);
        let pos = 0;
        for (const c of chunks) {
          merged.set(c, pos);
          pos += c.byteLength;
        }
        const html = new TextDecoder('utf-8', { fatal: false }).decode(merged);
        const og = extractOpenGraphMedia(html, finalUrl.toString(), platform);
        if (og) {
          writeMediaCache(cacheKey, og);
          res.json(og);
          return;
        }
      }
    } catch {
      // Fall through to honest error
    }

    res.status(502).json({
      retryClient: platform === 'tiktok' || platform === 'twitter',
      error: `Platform ${platform === 'unknown' ? parsed.hostname : platform.toUpperCase()} saat ini membatasi ekstraksi otomatis dari server cloud ini. Coba tautan publik TikTok, X/Twitter, Reddit, YouTube, atau tautan langsung ke file .mp4 / .mp3 / gambar.`,
    });
  } catch (err) {
    res.status(400).json({
      error: sanitizeErrorText(err instanceof Error ? err.message : 'Gagal membaca informasi media.'),
    });
  }
});

app.get('/api/media/download', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const rawName = String(req.query.name || 'xztools-media').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 64);
    const { resp: upstream } = await fetchSafeManualRedirect(rawUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)',
      },
      signal: AbortSignal.timeout(25000),
    });

    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: 'File sumber gagal diunduh dari server asal.' });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    if (!isAllowedMediaContentType(contentType)) {
      res.status(415).json({ error: 'Sumber tidak mengembalikan file media yang diizinkan (bukan video/audio/gambar).' });
      return;
    }
    const contentLength = upstream.headers.get('content-length');
    const maxAllowedBytes = 120 * 1024 * 1024; // 120 MB safety cap
    if (contentLength && Number(contentLength) > maxAllowedBytes) {
      res.status(413).json({ error: 'Ukuran file melebihi batas proxy 120 MB.' });
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${rawName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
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

// ---------------- PDF STUDIO (PUBLIC ONLY — NO DRM / AUTH / PASSWORD BYPASS) ----------------
app.get('/api/pdf/scan', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Masukkan URL PDF atau halaman web publik.' });
      return;
    }

    const { resp: upstream, finalUrl: finalUrlObj } = await fetchSafeManualRedirect(rawUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)',
        Accept: 'application/pdf, text/html;q=0.9, */*;q=0.5',
      },
      signal: AbortSignal.timeout(15000),
    });
    const finalUrl = finalUrlObj.toString();

    if (upstream.status === 401 || upstream.status === 403) {
      res.json({
        kind: 'locked',
        url: finalUrl,
        status: upstream.status,
        reason:
          'Dokumen ini memerlukan login, izin pemilik, atau berada di balik paywall. XZTOOLS tidak melewati kunci akses atau DRM tanpa izin resmi.',
      });
      return;
    }

    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: `Server sumber merespons status ${upstream.status}.` });
      return;
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const contentLength = Number(upstream.headers.get('content-length') || 0);

    // Direct PDF detection (content-type or .pdf URL with magic bytes check)
    if (contentType.includes('application/pdf') || /\.pdf(\?|$)/i.test(finalUrl)) {
      const maxInspectBytes = 2 * 1024 * 1024;
      const reader = upstream.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (total < maxInspectBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.byteLength;
      }
      await reader.cancel().catch(() => {});

      const merged = new Uint8Array(Math.min(total, maxInspectBytes));
      let pos = 0;
      for (const c of chunks) {
        const take = Math.min(c.byteLength, merged.byteLength - pos);
        if (take <= 0) break;
        merged.set(c.subarray(0, take), pos);
        pos += take;
      }

      if (hasPdfMagicHeader(merged)) {
        const info = inspectPdfBytes(merged);
        res.json({
          kind: 'pdf',
          url: finalUrl,
          filename: filenameFromUrl(finalUrl),
          sizeBytes: contentLength > 0 ? contentLength : total,
          truncatedSample: contentLength > maxInspectBytes,
          locked: info.isEncrypted,
          lockedReason: info.isEncrypted
            ? 'PDF ini terenkripsi password (/Encrypt). Anda tetap memerlukan password resmi dari pemilik dokumen untuk membukanya.'
            : null,
          pdfVersion: info.pdfVersion,
          pageCountEstimate: info.pageCountEstimate,
          hasJavaScript: info.hasJavaScript,
          hasLaunchAction: info.hasLaunchAction,
          hasForms: info.hasForms,
          title: info.title,
          author: info.author,
        });
        return;
      }
    }

    // HTML webpage PDF link extractor (publicly linked PDFs only, max 2 MB)
    const maxHtmlBytes = 2 * 1024 * 1024;
    const reader = upstream.body.getReader();
    const chunks: Uint8Array[] = [];
    let readBytes = 0;
    while (readBytes < maxHtmlBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      readBytes += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    const mergedHtml = new Uint8Array(readBytes);
    let offset = 0;
    for (const c of chunks) {
      mergedHtml.set(c, offset);
      offset += c.byteLength;
    }
    const html = new TextDecoder('utf-8', { fatal: false }).decode(mergedHtml);
    const links = extractPdfLinksFromHtml(html, finalUrl, 40);

    res.json({
      kind: 'page',
      url: finalUrl,
      count: links.length,
      items: links,
      note:
        links.length === 0
          ? 'Tidak ditemukan tautan PDF publik langsung di halaman ini. Beberapa situs memakai viewer terproteksi login/DRM yang tidak dapat diekstrak.'
          : undefined,
    });
  } catch (err) {
    res.status(400).json({
      error: sanitizeErrorText(err instanceof Error ? err.message : 'Gagal memindai tautan PDF.'),
    });
  }
});

app.get('/api/pdf/download', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const requestedName = String(req.query.name || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'URL PDF wajib diisi.' });
      return;
    }

    const { resp: upstream, finalUrl: finalUrlObj } = await fetchSafeManualRedirect(rawUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)',
        Accept: 'application/pdf, */*;q=0.5',
      },
      signal: AbortSignal.timeout(25000),
    });
    const finalUrl = finalUrlObj.toString();

    if (upstream.status === 401 || upstream.status === 403) {
      res.status(403).json({
        error: 'Dokumen ini memerlukan login, izin pemilik, atau paywall (tidak dapat diunduh tanpa akses resmi).',
      });
      return;
    }

    if (!upstream.ok || !upstream.body) {
      res.status(502).json({ error: 'File PDF gagal diambil dari server asal.' });
      return;
    }

    const maxAllowedBytes = 50 * 1024 * 1024; // 50 MB safety cap
    const contentLength = Number(upstream.headers.get('content-length') || 0);
    if (contentLength > maxAllowedBytes) {
      res.status(413).json({ error: 'Ukuran PDF melebihi batas unduh proxy 50 MB.' });
      return;
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const reader = upstream.body.getReader();
    const first = await reader.read();
    if (first.done || !first.value) {
      res.status(502).json({ error: 'Respons dari server sumber kosong.' });
      return;
    }

    const looksPdf = contentType.includes('application/pdf') || hasPdfMagicHeader(first.value);
    if (!looksPdf) {
      await reader.cancel().catch(() => {});
      res.status(415).json({
        error: 'URL tujuan tidak mengembalikan file PDF publik (kemungkinan halaman login, HTML, atau proteksi akses).',
      });
      return;
    }

    const safeName = sanitizePdfFilename(requestedName || filenameFromUrl(finalUrl));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    if (contentLength > 0) {
      res.setHeader('Content-Length', String(contentLength));
    }

    let streamed = first.value.byteLength;
    res.write(Buffer.from(first.value));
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
        error: sanitizeErrorText(err instanceof Error ? err.message : 'Unduhan PDF gagal.'),
      });
    }
  }
});

// ---------------- STREAM (YOUTUBE SEARCH — ACCURATE, UP TO 36 RESULTS, MULTI-FALLBACK) ----------------
const ytSearchCache = new Map<string, { ts: number; items: YouTubeVideoItem[] }>();
const YT_CACHE_TTL_MS = 10 * 60 * 1000;

app.get('/api/youtube/search', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || 'trending indonesia').trim().slice(0, 120) || 'trending indonesia';
    const rawSort = String(req.query.sort || 'relevance').toLowerCase();
    const sortMode: YouTubeSortMode =
      rawSort === 'date' || rawSort === 'views' || rawSort === 'long' || rawSort === 'live'
        ? rawSort
        : 'relevance';
    const cacheKey = `${sortMode}::${q.toLowerCase()}`;
    const hit = ytSearchCache.get(cacheKey);
    if (hit && Date.now() - hit.ts < YT_CACHE_TTL_MS) {
      res.json({ query: q, sort: sortMode, items: hit.items, cached: true });
      return;
    }

    let items: YouTubeVideoItem[] = [];

    // Primary: YouTube HTML primary search results (ytInitialData) with optional sort param
    try {
      const sp = YOUTUBE_SORT_PARAMS[sortMode];
      const spPart = sp ? `&sp=${sp}` : '';
      const ytResp = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}${spPart}&hl=id&gl=ID`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
            Accept: 'text/html,application/xhtml+xml',
          },
          signal: AbortSignal.timeout(9500),
        }
      );
      if (ytResp.ok) {
        const html = await ytResp.text();
        items = sortYouTubeResultsByRelevance(q, parseYouTubeInitialDataHtml(html, 36), sortMode);
      }
    } catch {
      // Fallback below
    }

    // Fallback 1: Invidious public API
    if (!items.length) {
      const invidiousHosts = ['https://inv.nadeko.net', 'https://invidious.nerdvpn.de'];
      for (const base of invidiousHosts) {
        try {
          const r = await fetch(
            `${base}/api/v1/search?q=${encodeURIComponent(q)}&type=video&sort_by=${
              sortMode === 'date' ? 'date' : sortMode === 'views' ? 'views' : 'relevance'
            }`,
            { signal: AbortSignal.timeout(6500) }
          );
          if (!r.ok) continue;
          const arr = (await r.json()) as Array<{
            videoId?: string;
            title?: string;
            author?: string;
            lengthSeconds?: number;
            viewCountText?: string;
            viewCount?: number;
            publishedText?: string;
          }>;
          if (!Array.isArray(arr)) continue;
          const mapped: YouTubeVideoItem[] = [];
          for (const it of arr) {
            if (!it.videoId || !/^[A-Za-z0-9_-]{11}$/.test(it.videoId) || !it.title) continue;
            const sec = Number(it.lengthSeconds || 0);
            mapped.push({
              id: it.videoId,
              title: it.title,
              channel: it.author || 'YouTube',
              duration: sec > 0 ? `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}` : '',
              views: it.viewCountText || (it.viewCount ? `${it.viewCount.toLocaleString('id-ID')} x ditonton` : ''),
              published: it.publishedText || '',
              thumbnail: getYouTubeThumbUrl(it.videoId),
            });
          }
          if (mapped.length) {
            items = sortYouTubeResultsByRelevance(q, mapped.slice(0, 36), sortMode);
            break;
          }
        } catch {
          // Try next host
        }
      }
    }

    // Fallback 2: public Piped API instances
    if (!items.length) {
      const pipedInstances = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de'];
      for (const base of pipedInstances) {
        try {
          const r = await fetch(
            `${base}/search?q=${encodeURIComponent(q)}&filter=videos`,
            { signal: AbortSignal.timeout(6500) }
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
                : '';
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
            items = sortYouTubeResultsByRelevance(q, mapped.slice(0, 36), sortMode);
            break;
          }
        } catch {
          // Try next Piped instance
        }
      }
    }

    if (items.length) {
      if (ytSearchCache.size > 150) {
        const oldest = ytSearchCache.keys().next().value;
        if (oldest) ytSearchCache.delete(oldest);
      }
      ytSearchCache.set(cacheKey, { ts: Date.now(), items });
    }

    res.json({ query: q, sort: sortMode, items });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal memuat daftar video YouTube.',
      items: [],
    });
  }
});

// ---------------- KOMIK / MANGA / MANHWA (MANGADEX + AUTO-TRANSLATE ID/EN) ----------------
const MANGADEX_BASE = 'https://api.mangadex.org';

app.get('/api/manga/search', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 120);
    const lang: 'id' | 'en' = String(req.query.lang || 'id') === 'en' ? 'en' : 'id';
    const typeFilter = String(req.query.type || 'all').toLowerCase();
    const sort = String(req.query.sort || 'followedCount');
    const offset = Math.max(0, Math.min(2000, Number(req.query.offset) || 0));
    const maxAge = req.query.maxAge !== undefined ? Number(req.query.maxAge) : 17;
    const ratings = contentRatingsForAge(maxAge);

    const params = new URLSearchParams();
    params.set('limit', '24');
    params.set('offset', String(offset));
    params.append('includes[]', 'cover_art');
    for (const r of ratings) {
      params.append('contentRating[]', r);
    }
    if (q) {
      params.set('title', q);
    }
    if (typeFilter === 'manhwa') params.append('originalLanguage[]', 'ko');
    else if (typeFilter === 'manga') params.append('originalLanguage[]', 'ja');
    else if (typeFilter === 'manhua') {
      params.append('originalLanguage[]', 'zh');
      params.append('originalLanguage[]', 'zh-hk');
    }

    if (sort === 'latestUploadedChapter' || sort === 'latest') params.set('order[latestUploadedChapter]', 'desc');
    else if (sort === 'rating') params.set('order[rating]', 'desc');
    else params.set('order[followedCount]', 'desc');

    const resp = await fetch(`${MANGADEX_BASE}/manga?${params.toString()}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'XZTOOLS-Reader/1.0 (https://xztools.app)',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      res.status(502).json({ error: 'Katalog komik MangaDex sedang sibuk. Coba beberapa saat lagi.' });
      return;
    }
    const json = (await resp.json()) as { data?: unknown[]; total?: number };
    const items = mapMangaDexList(Array.isArray(json.data) ? json.data : [], lang);
    res.json({ items, total: Number(json.total || items.length), offset, lang, ratings });
  } catch (err) {
    res.status(502).json({
      error: sanitizeErrorText(err instanceof Error ? err.message : 'Gagal memuat daftar komik/manhwa.'),
      items: [],
    });
  }
});

app.get('/api/manga/:id/chapters', async (req: Request, res: Response) => {
  try {
    const mangaId = String(req.params.id || '').trim();
    if (!/^[a-f0-9-]{20,64}$/i.test(mangaId)) {
      res.status(400).json({ error: 'ID komik tidak valid.' });
      return;
    }
    const lang: 'id' | 'en' = String(req.query.lang || 'id') === 'en' ? 'en' : 'id';
    const maxAge = req.query.maxAge !== undefined ? Number(req.query.maxAge) : 17;
    const ratings = contentRatingsForAge(maxAge);
    const fetchLangFeed = async (feedLang: 'id' | 'en') => {
      const p = new URLSearchParams();
      p.set('limit', '100');
      p.append('translatedLanguage[]', feedLang);
      p.append('includes[]', 'scanlation_group');
      p.set('order[chapter]', 'desc');
      for (const r of ratings) p.append('contentRating[]', r);
      const r = await fetch(`${MANGADEX_BASE}/manga/${encodeURIComponent(mangaId)}/feed?${p.toString()}`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'XZTOOLS-Reader/1.0 (https://xztools.app)',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) return [];
      const j = (await r.json()) as { data?: unknown[] };
      return Array.isArray(j.data) ? j.data : [];
    };

    const primaryRaw = await fetchLangFeed(lang);
    let chapters = mapMangaDexChapters(primaryRaw, lang);
    let usedFallback = false;

    // Auto-fallback to English (or ID if user requested EN) when requested language has 0 chapters
    if (!chapters.length) {
      const fallbackLang: 'id' | 'en' = lang === 'id' ? 'en' : 'id';
      const fallbackRaw = await fetchLangFeed(fallbackLang);
      chapters = mapMangaDexChapters(fallbackRaw, lang);
      usedFallback = chapters.length > 0;
    }

    res.json({ mangaId, requestedLang: lang, usedFallback, fallbackUsed: usedFallback, chapters });
  } catch (err) {
    res.status(502).json({
      error: sanitizeErrorText(err instanceof Error ? err.message : 'Gagal memuat daftar chapter.'),
      chapters: [],
    });
  }
});

app.get('/api/manga/chapter/:chapterId', async (req: Request, res: Response) => {
  try {
    const chapterId = String(req.params.chapterId || '').trim();
    if (!/^[a-f0-9-]{20,64}$/i.test(chapterId)) {
      res.status(400).json({ error: 'ID chapter tidak valid.' });
      return;
    }
    const resp = await fetch(`${MANGADEX_BASE}/at-home/server/${encodeURIComponent(chapterId)}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'XZTOOLS-Reader/1.0 (https://xztools.app)',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      res.status(502).json({ error: 'Halaman chapter sedang tidak dapat diakses.' });
      return;
    }
    const json = (await resp.json()) as {
      baseUrl?: string;
      chapter?: { hash?: string; data?: string[]; dataSaver?: string[] };
    };
    const baseUrl = String(json.baseUrl || '').replace(/\/+$/, '');
    const hash = json.chapter?.hash || '';
    const files = json.chapter?.dataSaver?.length ? json.chapter.dataSaver : json.chapter?.data || [];
    const folder = json.chapter?.dataSaver?.length ? 'data-saver' : 'data';

    if (!baseUrl || !hash || !files.length) {
      res.status(404).json({ error: 'Tidak ada halaman gambar pada chapter ini.' });
      return;
    }

    const pages = files
      .map((f) => `${baseUrl}/${folder}/${hash}/${f}`)
      .filter((u) => Boolean(isSafeMangaImageUrl(u)))
      .map((u) => `/api/manga/image?url=${encodeURIComponent(u)}`);

    res.json({ chapterId, pages });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal memuat halaman komik.',
      pages: [],
    });
  }
});

// Strict allowlisted image proxy (ONLY *.mangadex.org / *.mangadex.network)
app.get('/api/manga/image', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const safe = isSafeMangaImageUrl(rawUrl);
    if (!safe) {
      res.status(403).json({ error: 'URL gambar tidak diizinkan.' });
      return;
    }
    const upstream = await fetch(safe.toString(), {
      headers: {
        Referer: 'https://mangadex.org/',
        'User-Agent': 'XZTOOLS-Reader/1.0 (https://xztools.app)',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
    });
    if (!upstream.ok || !upstream.body) {
      res.status(502).end();
      return;
    }
    const ct = upstream.headers.get('content-type') || 'image/jpeg';
    if (!ct.startsWith('image/')) {
      res.status(400).end();
      return;
    }
    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  } catch {
    res.status(502).end();
  }
});

// Free Live Translation (EN <-> ID) for Manga Titles, Synopses & Dialog Helper
app.post('/api/manga/translate', async (req: Request, res: Response) => {
  try {
    const text = String(req.body?.text || '').trim();
    const targetLang: 'id' | 'en' = String(req.body?.targetLang || 'id') === 'en' ? 'en' : 'id';
    const rawSrc = String(req.body?.sourceLang || 'auto');
    const sourceLang = (
      ['auto', 'en', 'id', 'ja', 'ko', 'zh'].includes(rawSrc) ? rawSrc : 'auto'
    ) as 'auto' | 'en' | 'id' | 'ja' | 'ko' | 'zh';
    if (!text) {
      res.status(400).json({ error: 'Teks untuk diterjemahkan kosong.' });
      return;
    }
    const result = await translateTextFree(text, targetLang, sourceLang);
    res.json({ ...result, targetLang });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menerjemahkan teks.' });
  }
});

// ---------------- MUSIK (TRENDING CHARTS & ACCURATE SEARCH — FREE, ZERO API KEY) ----------------
const musicCache = new Map<string, { ts: number; items: MusicTrackItem[] }>();
const MUSIC_CACHE_TTL_MS = 10 * 60 * 1000;

app.get('/api/music/trending', async (req: Request, res: Response) => {
  try {
    const region = String(req.query.region || 'id') === 'global' ? 'global' : 'id';
    const cacheKey = `trending::${region}`;
    const hit = musicCache.get(cacheKey);
    if (hit && Date.now() - hit.ts < MUSIC_CACHE_TTL_MS) {
      res.json({ region, items: hit.items, cached: true });
      return;
    }

    let items: MusicTrackItem[] = [];

    // Primary: Deezer Top Charts (crisp covers, accurate durations & MP3 previews)
    try {
      const dzResp = await fetch('https://api.deezer.com/chart/0/tracks?limit=25', {
        signal: AbortSignal.timeout(7000),
      });
      if (dzResp.ok && region === 'global') {
        const dz = (await dzResp.json()) as {
          data?: Array<{
            id?: number;
            title?: string;
            duration?: number;
            preview?: string;
            artist?: { name?: string };
            album?: { title?: string; cover_medium?: string; cover_big?: string };
          }>;
        };
        items = (dz.data || [])
          .filter((t) => t.title && t.artist?.name)
          .map((t) => ({
            id: `dz-${t.id}`,
            title: String(t.title),
            artist: String(t.artist?.name || 'Unknown'),
            album: String(t.album?.title || ''),
            durationSec: Number(t.duration || 0),
            coverUrl: String(t.album?.cover_big || t.album?.cover_medium || ''),
            previewUrl: t.preview || null,
            source: 'deezer' as const,
            ytQuery: `${t.title} ${t.artist?.name} official audio`,
          }));
      }
    } catch {
      // Fall through to Apple iTunes RSS
    }

    // Apple iTunes RSS Top Songs (best for Indonesia Trending!)
    if (!items.length) {
      const cc = region === 'id' ? 'id' : 'us';
      const rssResp = await fetch(
        `https://rss.applemarketingtools.com/api/v2/${cc}/music/most-played/25/songs.json`,
        { signal: AbortSignal.timeout(7000) }
      );
      if (rssResp.ok) {
        const rss = (await rssResp.json()) as {
          feed?: {
            results?: Array<{
              id?: string;
              name?: string;
              artistName?: string;
              artworkUrl100?: string;
            }>;
          };
        };
        items = (rss.feed?.results || [])
          .filter((r) => r.name && r.artistName)
          .map((r) => ({
            id: `it-${r.id}`,
            title: String(r.name),
            artist: String(r.artistName),
            album: region === 'id' ? 'Trending Indonesia' : 'Trending Global',
            durationSec: 0,
            coverUrl: String(r.artworkUrl100 || '').replace('100x100bb', '400x400bb'),
            previewUrl: null,
            source: 'itunes' as const,
            ytQuery: `${r.name} ${r.artistName} official audio`,
          }));
      }
    }

    if (items.length) {
      musicCache.set(cacheKey, { ts: Date.now(), items });
    }
    res.json({ region, items });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal memuat tangga lagu trending.',
      items: [],
    });
  }
});

app.get('/api/music/search', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (!q) {
      res.json({ query: '', items: [] });
      return;
    }
    const cacheKey = `search::${q.toLowerCase()}`;
    const hit = musicCache.get(cacheKey);
    if (hit && Date.now() - hit.ts < MUSIC_CACHE_TTL_MS) {
      res.json({ query: q, items: hit.items, cached: true });
      return;
    }

    const [dzRes, itRes] = await Promise.allSettled([
      fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=18`, {
        signal: AbortSignal.timeout(7000),
      }),
      fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=18&country=ID`,
        { signal: AbortSignal.timeout(7000) }
      ),
    ]);

    const collected: MusicTrackItem[] = [];
    if (dzRes.status === 'fulfilled' && dzRes.value.ok) {
      const dz = (await dzRes.value.json()) as {
        data?: Array<{
          id?: number;
          title?: string;
          duration?: number;
          preview?: string;
          artist?: { name?: string };
          album?: { title?: string; cover_medium?: string; cover_big?: string };
        }>;
      };
      for (const t of dz.data || []) {
        if (!t.title || !t.artist?.name) continue;
        collected.push({
          id: `dz-${t.id}`,
          title: t.title,
          artist: t.artist.name,
          album: t.album?.title || '',
          durationSec: Number(t.duration || 0),
          coverUrl: t.album?.cover_big || t.album?.cover_medium || '',
          previewUrl: t.preview || null,
          source: 'deezer',
          ytQuery: `${t.title} ${t.artist.name} official audio`,
        });
      }
    }

    if (itRes.status === 'fulfilled' && itRes.value.ok) {
      const it = (await itRes.value.json()) as {
        results?: Array<{
          trackId?: number;
          trackName?: string;
          artistName?: string;
          collectionName?: string;
          trackTimeMillis?: number;
          artworkUrl100?: string;
          previewUrl?: string;
        }>;
      };
      for (const r of it.results || []) {
        if (!r.trackName || !r.artistName) continue;
        collected.push({
          id: `it-${r.trackId}`,
          title: r.trackName,
          artist: r.artistName,
          album: r.collectionName || '',
          durationSec: Math.round(Number(r.trackTimeMillis || 0) / 1000),
          coverUrl: String(r.artworkUrl100 || '').replace('100x100bb', '400x400bb'),
          previewUrl: r.previewUrl || null,
          source: 'itunes',
          ytQuery: `${r.trackName} ${r.artistName} official audio`,
        });
      }
    }

    const items = dedupeAndSortMusicTracks(collected).slice(0, 28);
    if (items.length) {
      if (musicCache.size > 150) {
        const oldest = musicCache.keys().next().value;
        if (oldest) musicCache.delete(oldest);
      }
      musicCache.set(cacheKey, { ts: Date.now(), items });
    }
    res.json({ query: q, items });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal mencari lagu.',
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

    // Anthropic / Claude Messages API
    if (provider === 'anthropic') {
      if (!sessionApiKey) {
        res.status(400).json({
          error: 'Masukkan API key Claude (Anthropic) di menu Model & API Key untuk menggunakan model ini.',
        });
        return;
      }
      const upstreamResp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': sessionApiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system: XZURE_SYSTEM_INSTRUCTION,
          messages: [
            ...sanitizedHistory.map((m) => ({ role: m.role, content: m.content })),
            { role: 'user', content: userMessage },
          ],
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!upstreamResp.ok) {
        const errBody = await upstreamResp.text().catch(() => '');
        res.status(upstreamResp.status >= 400 && upstreamResp.status < 600 ? upstreamResp.status : 502).json({
          error: `Gagal memanggil Claude (${upstreamResp.status}). Periksa API key Anthropic dan model Anda.${errBody ? ` Detail: ${sanitizeErrorText(errBody, sessionApiKey)}` : ''}`,
        });
        return;
      }
      const antJson = (await upstreamResp.json().catch(() => ({}))) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const reply = antJson.content
        ?.filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text)
        .join('')
        .trim();
      if (!reply) {
        res.status(502).json({ error: 'Claude mengembalikan balasan kosong.' });
        return;
      }
      res.json({ reply, modelUsed: `claude:${model}` });
      return;
    }

    // External user-keyed OpenAI-compatible providers (DeepSeek, OpenAI, Groq, OpenRouter)
    const providerMap: Record<string, string> = {
      openrouter: 'https://openrouter.ai/api/v1/chat/completions',
      groq: 'https://api.groq.com/openai/v1/chat/completions',
      openai: 'https://api.openai.com/v1/chat/completions',
      deepseek: 'https://api.deepseek.com/chat/completions',
    };

    const endpoint = providerMap[provider];
    if (!endpoint) {
      res.status(400).json({ error: 'Provider model tidak dikenal.' });
      return;
    }
    if (!sessionApiKey) {
      res.status(400).json({
        error: `Masukkan API key ${provider.toUpperCase()} di menu Model & API Key untuk menggunakan model ini.`,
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
      signal: AbortSignal.timeout(30000),
    });

    if (!upstreamResp.ok) {
      const errBody = await upstreamResp.text().catch(() => '');
      res.status(upstreamResp.status >= 400 && upstreamResp.status < 600 ? upstreamResp.status : 502).json({
        error: `Gagal memanggil ${provider.toUpperCase()} (${upstreamResp.status}). Periksa kembali API key dan nama model Anda.${errBody ? ` Detail: ${sanitizeErrorText(errBody, sessionApiKey)}` : ''}`,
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
    const message = err instanceof Error ? sanitizeErrorText(err.message) : 'Terjadi kendala saat menghubungi AI.';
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
