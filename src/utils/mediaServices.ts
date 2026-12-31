// Shared pure helpers used by both server.ts (Express) and worker.ts (Cloudflare Workers)

export interface MangaItem {
  id: string;
  title: string;
  altTitle: string;
  description: string;
  descriptionLang: string;
  type: 'manga' | 'manhwa' | 'manhua' | 'comic';
  originalLanguage: string;
  status: string;
  year: number | null;
  tags: string[];
  availableLanguages: string[];
  coverUrl: string | null;
  contentRating: string;
}

export interface MangaChapterItem {
  id: string;
  chapter: string;
  volume: string;
  title: string;
  language: string;
  pages: number;
  publishAt: string;
  scanlationGroup: string;
  isFallbackLang: boolean;
}

export interface MusicTrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  coverUrl: string;
  previewUrl: string | null;
  source: 'itunes' | 'deezer';
  ytQuery: string;
}

/**
 * Strong baseline security headers for both Express and Cloudflare Workers.
 * Allows YouTube embeds, Google Fonts, Apple/Deezer album art, and AI Studio preview iframe.
 */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "script-src 'self' 'unsafe-inline' https://www.youtube.com https://s.ytimg.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "connect-src 'self' https:",
    "frame-src 'self' blob: https://www.youtube.com https://www.youtube-nocookie.com",
    "frame-ancestors 'self' https://*.google.com https://*.googleapis.com https://*.googleusercontent.com https://aistudio.google.com",
    'upgrade-insecure-requests',
  ].join('; '),
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Cross-Origin-Resource-Policy': 'same-site',
  'X-Permitted-Cross-Domain-Policies': 'none',
  'X-DNS-Prefetch-Control': 'off',
  'Origin-Agent-Cluster': '?1',
};

export function contentRatingsForAge(ageRaw: number | string | null | undefined): string[] {
  const n = Number(ageRaw);
  if (!Number.isFinite(n) || n < 13) return ['safe'];
  if (n < 18) return ['safe', 'suggestive'];
  return ['safe', 'suggestive', 'erotica'];
}

export function isAllowedMediaContentType(contentType: string): boolean {
  const ct = (contentType || '').toLowerCase().split(';')[0].trim();
  if (!ct) return true;
  if (ct.includes('text/html') || ct.includes('application/xhtml') || ct.includes('text/javascript') || ct.includes('application/javascript') || ct.includes('image/svg+xml')) {
    return false;
  }
  return (
    ct.startsWith('video/') ||
    ct.startsWith('audio/') ||
    ct.startsWith('image/') ||
    ct === 'application/octet-stream' ||
    ct === 'binary/octet-stream' ||
    ct === 'application/mp4'
  );
}

export function pickLocalizedText(
  map: Record<string, string> | undefined,
  preferred: 'id' | 'en'
): { text: string; lang: string } {
  if (!map || typeof map !== 'object') return { text: '', lang: preferred };
  const order = preferred === 'id' ? ['id', 'en', 'ja-ro', 'ko-ro', 'zh-ro', 'ja', 'ko', 'zh'] : ['en', 'ja-ro', 'ko-ro', 'zh-ro', 'id', 'ja', 'ko', 'zh'];
  for (const key of order) {
    const val = map[key];
    if (typeof val === 'string' && val.trim()) {
      return { text: val.trim(), lang: key };
    }
  }
  const firstEntry = Object.entries(map).find(([, v]) => typeof v === 'string' && v.trim());
  return firstEntry ? { text: firstEntry[1].trim(), lang: firstEntry[0] } : { text: '', lang: preferred };
}

export function classifyComicType(originalLanguage: string): MangaItem['type'] {
  const lang = originalLanguage.toLowerCase();
  if (lang === 'ko') return 'manhwa';
  if (lang === 'zh' || lang === 'zh-hk') return 'manhua';
  if (lang === 'ja') return 'manga';
  return 'comic';
}

export function formatDurationMmSs(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function createSimpleRateLimiter(windowMs = 60_000) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return function allow(key: string, maxRequests: number): { ok: boolean; retryAfterSec: number } {
    const now = Date.now();
    if (hits.size > 4000) {
      for (const [k, v] of hits) {
        if (v.resetAt <= now) hits.delete(k);
      }
    }
    const existing = hits.get(key);
    if (!existing || existing.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return { ok: true, retryAfterSec: 0 };
    }
    if (existing.count >= maxRequests) {
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
    }
    existing.count++;
    return { ok: true, retryAfterSec: 0 };
  };
}

/**
 * Free public translation helper (Google Translate public endpoint -> MyMemory fallback).
 * Works cleanly on both Express and Cloudflare Workers with zero API key needed.
 */
export async function translateTextFree(
  text: string,
  targetLang: 'id' | 'en',
  sourceLang: 'auto' | 'en' | 'id' | 'ja' | 'ko' | 'zh' = 'auto'
): Promise<{ translated: string; provider: string }> {
  const cleaned = text.trim().slice(0, 2400);
  if (!cleaned) return { translated: '', provider: 'none' };

  const sl = sourceLang === 'auto' ? 'auto' : sourceLang;
  const tl = targetLang;

  // Provider 1: Google Translate public gtx endpoint
  try {
    const gtUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(cleaned)}`;
    const resp = await fetch(gtUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; XZTOOLS/1.0)' },
      signal: AbortSignal.timeout(7000),
    });
    if (resp.ok) {
      const data = (await resp.json()) as unknown;
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const out = (data[0] as unknown[])
          .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
          .join('')
          .trim();
        if (out) return { translated: out, provider: 'google-free' };
      }
    }
  } catch {
    // Fallback to MyMemory
  }

  // Provider 2: MyMemory public translation API
  try {
    const mmSrc = sl === 'auto' ? (tl === 'id' ? 'en' : 'id') : sl;
    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(cleaned.slice(0, 480))}&langpair=${encodeURIComponent(`${mmSrc}|${tl}`)}`;
    const resp = await fetch(mmUrl, { signal: AbortSignal.timeout(7000) });
    if (resp.ok) {
      const json = (await resp.json()) as { responseData?: { translatedText?: string } };
      const out = json.responseData?.translatedText?.trim();
      if (out) return { translated: out, provider: 'mymemory' };
    }
  } catch {
    // Return original safely
  }

  return { translated: cleaned, provider: 'fallback-original' };
}

export function mapMangaDexList(rawList: unknown[], preferredLang: 'id' | 'en'): MangaItem[] {
  const out: MangaItem[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as {
      id?: string;
      attributes?: {
        title?: Record<string, string>;
        altTitles?: Array<Record<string, string>>;
        description?: Record<string, string>;
        originalLanguage?: string;
        status?: string;
        year?: number | null;
        contentRating?: string;
        availableTranslatedLanguages?: string[];
        tags?: Array<{ attributes?: { name?: Record<string, string> } }>;
      };
      relationships?: Array<{ type?: string; attributes?: { fileName?: string } }>;
    };
    if (!rec.id || !rec.attributes) continue;
    const a = rec.attributes;
    const titlePick = pickLocalizedText(a.title, preferredLang);
    let altTitle = '';
    if (Array.isArray(a.altTitles)) {
      for (const alt of a.altTitles) {
        const key = preferredLang === 'id' ? alt.id || alt.en : alt.en || alt.id;
        if (key && key !== titlePick.text) {
          altTitle = key;
          break;
        }
      }
    }
    const descPick = pickLocalizedText(a.description, preferredLang);
    const coverRel = rec.relationships?.find((r) => r.type === 'cover_art');
    const fileName = coverRel?.attributes?.fileName;
    const coverRaw = fileName
      ? `https://uploads.mangadex.org/covers/${rec.id}/${fileName}.512.jpg`
      : null;
    const coverUrl = coverRaw ? `/api/manga/image?url=${encodeURIComponent(coverRaw)}` : null;
    const tags = (a.tags || [])
      .map((t) => pickLocalizedText(t.attributes?.name, 'en').text)
      .filter(Boolean)
      .slice(0, 6);

    out.push({
      id: rec.id,
      title: titlePick.text || altTitle || 'Tanpa Judul',
      altTitle,
      description: descPick.text,
      descriptionLang: descPick.lang,
      type: classifyComicType(a.originalLanguage || ''),
      originalLanguage: a.originalLanguage || 'unknown',
      status: a.status || 'ongoing',
      year: typeof a.year === 'number' ? a.year : null,
      tags,
      availableLanguages: Array.isArray(a.availableTranslatedLanguages)
        ? a.availableTranslatedLanguages.filter(Boolean)
        : [],
      coverUrl,
      contentRating: a.contentRating || 'safe',
    });
  }
  return out;
}

export function mapMangaDexChapters(
  rawList: unknown[],
  requestedLang: 'id' | 'en'
): MangaChapterItem[] {
  const out: MangaChapterItem[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as {
      id?: string;
      attributes?: {
        chapter?: string | null;
        volume?: string | null;
        title?: string | null;
        translatedLanguage?: string;
        pages?: number;
        publishAt?: string;
      };
      relationships?: Array<{ type?: string; attributes?: { name?: string } }>;
    };
    if (!rec.id || !rec.attributes) continue;
    const a = rec.attributes;
    if ((a.pages || 0) <= 0) continue;
    const grp = rec.relationships?.find((r) => r.type === 'scanlation_group')?.attributes?.name || '';
    const lang = a.translatedLanguage || 'en';
    out.push({
      id: rec.id,
      chapter: a.chapter || '-',
      volume: a.volume || '',
      title: (a.title || '').trim(),
      language: lang,
      pages: Number(a.pages || 0),
      publishAt: a.publishAt || '',
      scanlationGroup: grp,
      isFallbackLang: lang !== requestedLang,
    });
  }
  return out;
}

export function dedupeAndSortMusicTracks(tracks: MusicTrackItem[]): MusicTrackItem[] {
  const seen = new Set<string>();
  const out: MusicTrackItem[] = [];
  for (const t of tracks) {
    const key = `${t.title.toLowerCase().replace(/[^a-z0-9]/g, '')}::${t.artist
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}
