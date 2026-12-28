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

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DNS_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT'] as const;
const ytSearchCache = new Map<string, { ts: number; items: YouTubeVideoItem[] }>();
const YT_CACHE_TTL_MS = 10 * 60 * 1000;

function isSafeGeminiStandardModelId(id: string): boolean {
  return /^gemini-[a-z0-9.-]+$/i.test(id) && !/helium/i.test(id);
}

// In-isolate 10-min cache to reduce shared-IP quota usage on public free APIs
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
  if (mediaInfoCache.size > 200) {
    const oldest = mediaInfoCache.keys().next().value;
    if (oldest) mediaInfoCache.delete(oldest);
  }
  mediaInfoCache.set(key, { ts: Date.now(), data });
}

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

function isIpv4(input: string): boolean {
  const parts = input.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d+$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function isIpv6(input: string): boolean {
  const clean = input.replace(/^\[|\]$/g, '');
  return clean.includes(':') && /^[0-9a-fA-F:]+(\.\d{1,3}){0,3}$/.test(clean);
}

function isPrivateIpAddress(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (isIpv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (isIpv6(clean)) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80')) return true;
    if (clean.startsWith('::ffff:')) {
      return isPrivateIpAddress(clean.replace('::ffff:', ''));
    }
    return false;
  }
  return false;
}

async function resolveDomainIpsViaDoh(host: string): Promise<string[]> {
  const ips: string[] = [];
  for (const type of ['A', 'AAAA'] as const) {
    try {
      const r = await fetch(
        `https://dns.google/resolve?name=${encodeURIComponent(host)}&type=${type}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (!r.ok) continue;
      const j = (await r.json()) as { Answer?: Array<{ type?: number; data?: string }> };
      for (const a of j.Answer || []) {
        const val = String(a.data || '').trim();
        if (isIpv4(val) || isIpv6(val)) ips.push(val);
      }
      if (ips.length) break;
    } catch {
      // Ignore single record type timeout
    }
  }
  return ips;
}

function assertSafeRemoteUrl(raw: string): URL {
  const parsed = isSafePublicUrl(raw);
  if (!parsed) {
    throw new Error('URL tidak valid atau mengarah ke jaringan lokal/privat yang tidak diizinkan.');
  }
  const host = parsed.hostname.toLowerCase();
  if (isPrivateIpAddress(host)) {
    throw new Error('Alamat IP lokal/privat tidak diizinkan.');
  }
  return parsed;
}

async function assertSafeRemoteUrlWithDoh(raw: string): Promise<URL> {
  const parsed = assertSafeRemoteUrl(raw);
  const host = parsed.hostname.toLowerCase();
  if (!isIpv4(host) && !isIpv6(host)) {
    const ips = await resolveDomainIpsViaDoh(host);
    if (ips.some((ip) => isPrivateIpAddress(ip))) {
      throw new Error('Host tujuan mengarah ke jaringan lokal/privat.');
    }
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

    // Cek Domain (RDAP + Google DNS-over-HTTPS)
    if (pathname === '/api/domain' && request.method === 'GET') {
      try {
        const domain = String(url.searchParams.get('domain') || '')
          .trim()
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .replace(/\/.*$/, '')
          .replace(/:\d+$/, '');
        if (!domain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain)) {
          return jsonResponse({ error: 'Nama domain tidak valid.' }, 400);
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

        return jsonResponse({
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
        return jsonResponse({ error: err instanceof Error ? err.message : 'Gagal memeriksa domain.' }, 400);
      }
    }

    // Cek IP (supports visitor CF-Connecting-IP, IPv4/IPv6, or domain name via DoH)
    if (pathname === '/api/ip' && request.method === 'GET') {
      try {
        const rawQuery = String(url.searchParams.get('ip') || '').trim();
        const cfIp = String(request.headers.get('cf-connecting-ip') || '').trim();
        const fwd = String(request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
        let target = rawQuery || cfIp || fwd || '';

        if (target && !isIpv4(target) && !isIpv6(target) && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(target)) {
          const resolved = await resolveDomainIpsViaDoh(target);
          if (!resolved.length) {
            return jsonResponse({ error: 'Domain tidak dapat di-resolve menjadi IP.' }, 400);
          }
          target = resolved[0];
        }

        if (target && (isIpv4(target) || isIpv6(target)) && isPrivateIpAddress(target)) {
          target = '';
        }

        const lookupUrl = target ? `https://ipwho.is/${encodeURIComponent(target)}` : 'https://ipwho.is/';
        const resp = await fetch(lookupUrl, { signal: AbortSignal.timeout(6000) });
        if (!resp.ok) {
          return jsonResponse({ error: 'Layanan lookup IP tidak merespons.' }, 502);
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
          return jsonResponse({ error: json.message || 'Alamat IP tidak valid atau tidak ditemukan.' }, 400);
        }

        return jsonResponse({
          ip: json.ip || target || '—',
          type: json.type || (isIpv6(json.ip || '') ? 'IPv6' : 'IPv4'),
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
        return jsonResponse({ error: err instanceof Error ? err.message : 'Gagal membaca info IP.' }, 400);
      }
    }

    // Inspect Code Web (SSRF-safe HTML + headers + timing)
    if (pathname === '/api/inspect' && request.method === 'GET') {
      try {
        const rawUrl = String(url.searchParams.get('url') || '').trim();
        const parsed = await assertSafeRemoteUrlWithDoh(rawUrl);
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

        return jsonResponse({
          url: parsed.toString(),
          finalUrl: upstream.url || parsed.toString(),
          status: upstream.status,
          elapsedMs,
          sizeBytes: rawBuf.byteLength,
          headers,
          html,
        });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal mengambil kode sumber website.' },
          400
        );
      }
    }

    // HTTP Security Header Checker (SSRF-safe, manual redirect validation)
    if (pathname === '/api/security/headers' && request.method === 'GET') {
      try {
        const rawInput = String(url.searchParams.get('url') || '').trim();
        if (!rawInput) {
          return jsonResponse({ error: 'Masukkan URL website terlebih dahulu.' }, 400);
        }
        const normalized = /^https?:\/\//i.test(rawInput) ? rawInput : `https://${rawInput}`;
        let currentUrl = await assertSafeRemoteUrlWithDoh(normalized);
        let finalResp: Response | null = null;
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
            currentUrl = await assertSafeRemoteUrlWithDoh(new URL(loc, currentUrl).toString());
            continue;
          }
          finalResp = resp;
          await resp.body?.cancel().catch(() => {});
          break;
        }

        if (!finalResp) {
          return jsonResponse({ error: 'Terlalu banyak pengalihan (redirect) pada URL target.' }, 502);
        }

        const headers: Record<string, string> = {};
        finalResp.headers.forEach((v, k) => {
          headers[k] = v;
        });
        const report = evaluateSecurityHeaders(headers);

        return jsonResponse({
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
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal memeriksa header keamanan URL.' },
          400
        );
      }
    }

    // SSL / TLS Certificate & Expiry Inspector (Workers: CT Logs + HTTPS live probe)
    if (pathname === '/api/security/ssl' && request.method === 'GET') {
      try {
        const rawDomain = String(url.searchParams.get('domain') || '')
          .trim()
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .replace(/\/.*$/, '')
          .replace(/:\d+$/, '');

        if (!rawDomain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(rawDomain)) {
          return jsonResponse({ error: 'Nama domain tidak valid. Contoh: google.com' }, 400);
        }

        const ips = await resolveDomainIpsViaDoh(rawDomain);
        if (ips.some((ip) => isPrivateIpAddress(ip))) {
          return jsonResponse({ error: 'Domain mengarah ke alamat lokal/privat.' }, 400);
        }

        const [probeRes, ctRes] = await Promise.allSettled([
          fetch(`https://${rawDomain}/`, {
            method: 'HEAD',
            redirect: 'manual',
            signal: AbortSignal.timeout(7000),
          }),
          fetch(`https://crt.sh/?q=${encodeURIComponent(rawDomain)}&output=json`, {
            headers: { Accept: 'application/json', 'User-Agent': 'XZTOOLS/1.0' },
            signal: AbortSignal.timeout(9000),
          }),
        ]);

        const httpsReachable = probeRes.status === 'fulfilled';
        const hstsHeader =
          probeRes.status === 'fulfilled'
            ? probeRes.value.headers.get('strict-transport-security')
            : null;

        let latestCert: {
          issuer_name?: string;
          common_name?: string;
          name_value?: string;
          not_before?: string;
          not_after?: string;
          serial_number?: string;
        } | null = null;

        if (ctRes.status === 'fulfilled' && ctRes.value.ok) {
          const ctJson = (await ctRes.value.json().catch(() => [])) as Array<{
            issuer_name?: string;
            common_name?: string;
            name_value?: string;
            not_before?: string;
            not_after?: string;
            serial_number?: string;
          }>;
          if (Array.isArray(ctJson) && ctJson.length) {
            const sorted = [...ctJson].sort((a, b) =>
              String(b.not_after || '').localeCompare(String(a.not_after || ''))
            );
            latestCert = sorted[0];
          }
        }

        if (!httpsReachable && !latestCert) {
          return jsonResponse({ error: 'Domain tidak merespons HTTPS dan tidak ditemukan di log sertifikat publik.' }, 502);
        }

        const validTo = latestCert?.not_after || null;
        const validFrom = latestCert?.not_before || null;
        const daysRemaining = computeDaysUntil(validTo);
        const issuerMatch = latestCert?.issuer_name?.match(/O=([^,]+)/i);
        const cnMatch = latestCert?.issuer_name?.match(/CN=([^,]+)/i);
        const altNames = latestCert?.name_value
          ? Array.from(new Set(latestCert.name_value.split('\n').map((s) => s.trim()).filter(Boolean))).slice(0, 30)
          : [];

        const warnings: string[] = [];
        if (!httpsReachable) warnings.push('Koneksi HTTPS langsung ke domain gagal dijangkau.');
        if (daysRemaining !== null && daysRemaining < 0) {
          warnings.push(`Sertifikat terakhir tercatat kedaluwarsa ${Math.abs(daysRemaining)} hari yang lalu.`);
        } else if (daysRemaining !== null && daysRemaining <= 30) {
          warnings.push(`Sertifikat akan segera habis dalam ${daysRemaining} hari.`);
        }
        if (httpsReachable && !hstsHeader) {
          warnings.push('Header HSTS (Strict-Transport-Security) belum aktif.');
        }

        return jsonResponse({
          domain: rawDomain,
          source: 'ct-log-probe',
          authorized: httpsReachable,
          authorizationError: httpsReachable ? null : 'HTTPS tidak dapat dijangkau dari edge worker.',
          protocol: httpsReachable ? 'HTTPS (TLS Modern via Edge)' : 'Tidak terdeteksi',
          isProtocolDeprecated: false,
          cipherName: null,
          subjectCn: latestCert?.common_name || rawDomain,
          issuerOrg: issuerMatch?.[1]?.trim() || cnMatch?.[1]?.trim() || 'Sertifikat Publik (CT Log)',
          issuerCn: cnMatch?.[1]?.trim() || '',
          validFrom,
          validTo,
          daysRemaining,
          expired: daysRemaining !== null ? daysRemaining < 0 : false,
          serialNumber: latestCert?.serial_number || null,
          fingerprint256: null,
          keyBits: null,
          altNames,
          warnings,
        });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal memeriksa sertifikat SSL/TLS.' },
          400
        );
      }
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

    // Media Info (10-min cache + tikwm -> tiklydown -> Cobalt + client retry hint on shared-IP rate limit)
    if (pathname === '/api/media/info' && request.method === 'POST') {
      try {
        const body = await readJsonBody(request);
        const parsed = await assertSafeRemoteUrlWithDoh(String(body.url || '').trim());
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

        const cacheKey = parsed.toString();
        const cached = readMediaCache(cacheKey);
        if (cached) {
          return jsonResponse(cached);
        }

        if (platform === 'tiktok') {
          let rateLimited = false;
          // Provider 1: tikwm.com
          try {
            const upstream = await fetch(
              `https://www.tikwm.com/api/?url=${encodeURIComponent(parsed.toString())}&hd=1`,
              {
                headers: {
                  'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)',
                  Accept: 'application/json',
                },
                signal: AbortSignal.timeout(10000),
              }
            );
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
                  return jsonResponse(payload);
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
                return jsonResponse(payload);
              }
            }
          } catch {
            // Proceed to Cobalt fallback
          }

          if (rateLimited) {
            return jsonResponse(
              {
                code: 'RATE_LIMITED',
                retryClient: true,
                error: 'Batas harian provider publik tercapai di IP server; mencoba langsung dari perangkat Anda...',
              },
              429
            );
          }
        }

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
                return jsonResponse(out);
              }
            }
          } catch {
            // Continue to next instance
          }
        }

        return jsonResponse(
          {
            retryClient: platform === 'tiktok',
            error: `Platform ${platform === 'unknown' ? parsed.hostname : platform.toUpperCase()} saat ini membatasi ekstraksi otomatis dari server cloud ini. Coba tautan TikTok publik atau tautan langsung ke file .mp4 / .mp3.`,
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

    // Stream: YouTube search (no API key required)
    if (pathname === '/api/youtube/search' && request.method === 'GET') {
      try {
        const q = String(url.searchParams.get('q') || 'trending indonesia').trim().slice(0, 120) || 'trending indonesia';
        const cacheKey = q.toLowerCase();
        const hit = ytSearchCache.get(cacheKey);
        if (hit && Date.now() - hit.ts < YT_CACHE_TTL_MS) {
          return jsonResponse({ query: q, items: hit.items, cached: true });
        }

        let items: YouTubeVideoItem[] = [];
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
          // Try Piped fallback below
        }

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
              // Next instance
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

        return jsonResponse({ query: q, items });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal memuat daftar video YouTube.', items: [] },
          502
        );
      }
    }

    // Live Gemini Model Discovery (filters out Helium)
    if (pathname === '/api/gemini/models' && request.method === 'POST') {
      try {
        const body = await readJsonBody(request);
        const sessionApiKey = typeof body.sessionApiKey === 'string' ? body.sessionApiKey.trim() : '';
        if (!sessionApiKey) {
          return jsonResponse({ error: 'API key Gemini diperlukan untuk memuat daftar model.' }, 400);
        }
        const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
          headers: { 'x-goog-api-key': sessionApiKey },
          signal: AbortSignal.timeout(10000),
        });
        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          return jsonResponse(
            {
              error: `Gagal memeriksa daftar model Gemini (${resp.status}).${errBody ? ` Detail: ${errBody.slice(0, 140)}` : ''}`,
            },
            resp.status >= 400 && resp.status < 600 ? resp.status : 502
          );
        }
        const data = (await resp.json()) as {
          models?: Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[] }>;
        };
        const rawModels = data.models || [];
        return jsonResponse({
          models: extractGeminiChatModels(rawModels),
          recommended: pickBestGeminiModelId(rawModels),
        });
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Gagal memuat model Gemini.' },
          500
        );
      }
    }

    // AI Chat (Latest Non-Helium API-Key Models Only, Auto 404 Fallback, Jailbreak Guardrail)
    if (pathname === '/api/chat' && request.method === 'POST') {
      try {
        const body = await readJsonBody(request);
        const provider = String(body.provider || 'gemini');
        const model = String(body.model || DEFAULT_GEMINI_MODEL).trim();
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

          let targetModel = isSafeGeminiStandardModelId(model) ? model : DEFAULT_GEMINI_MODEL;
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

          let upstreamResp = await callGemini(targetModel);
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
              // Return original error below
            }
          }

          if (!upstreamResp.ok) {
            const errBody = await upstreamResp.text().catch(() => '');
            return jsonResponse(
              {
                error: `Gagal memanggil Gemini API (${upstreamResp.status}) untuk model ${targetModel}. Periksa API key atau tekan "Deteksi Model Aktif dari API Key".${errBody ? ` Detail: ${errBody.slice(0, 160)}` : ''}`,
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
