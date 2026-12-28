export interface YouTubeVideoItem {
  id: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  published: string;
  thumbnail: string;
}

/**
 * Extracts a valid 11-character YouTube video ID from watch/youtu.be/shorts/live/embed URLs or raw IDs.
 */
export function extractYouTubeId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;

  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
    return /^[A-Za-z0-9_-]{11}$/.test(seg) ? seg : null;
  }

  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    const v = parsed.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;

    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
      return /^[A-Za-z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
    }
  }

  return null;
}

export function extractYouTubePlaylistId(input: string): string | null {
  const raw = input.trim();
  try {
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const list = parsed.searchParams.get('list');
    if (list && /^[A-Za-z0-9_-]{10,64}$/.test(list)) return list;
  } catch {
    return null;
  }
  return null;
}

export function buildYouTubeEmbedUrl(
  videoId: string,
  autoplay = true,
  mode: 'standard' | 'nocookie' = 'standard',
  origin?: string
): string {
  const safeId = /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : '';
  if (!safeId) return '';
  const host = mode === 'nocookie' ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
  const params = new URLSearchParams({
    rel: '0',
    playsinline: '1',
    autoplay: autoplay ? '1' : '0',
    enablejsapi: '1',
  });
  if (origin && /^https?:\/\//i.test(origin)) {
    params.set('origin', origin);
  }
  return `${host}/embed/${safeId}?${params.toString()}`;
}

export function getYouTubeThumbUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
}

/**
 * Safely parses ytInitialData JSON from YouTube search HTML page into clean YouTubeVideoItem list.
 */
export function parseYouTubeInitialDataHtml(html: string): YouTubeVideoItem[] {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = ', 'ytInitialData = '];
  let startIdx = -1;
  for (const m of markers) {
    const idx = html.indexOf(m);
    if (idx !== -1) {
      startIdx = idx + m.length;
      break;
    }
  }
  if (startIdx === -1) return [];

  const endIdx = html.indexOf(';</script>', startIdx);
  if (endIdx === -1) return [];

  const jsonSlice = html.slice(startIdx, endIdx).trim().replace(/;$/, '');
  let root: unknown;
  try {
    root = JSON.parse(jsonSlice);
  } catch {
    return [];
  }

  const results: YouTubeVideoItem[] = [];
  const seen = new Set<string>();

  const readText = (node: unknown): string => {
    if (!node || typeof node !== 'object') return '';
    const rec = node as Record<string, unknown>;
    if (typeof rec.simpleText === 'string') return rec.simpleText;
    if (Array.isArray(rec.runs)) {
      return rec.runs
        .map((r) => (r && typeof r === 'object' ? String((r as Record<string, unknown>).text || '') : ''))
        .join('');
    }
    return '';
  };

  const walk = (node: unknown, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 20 || results.length >= 24) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    const rec = node as Record<string, unknown>;
    const vr = rec.videoRenderer as Record<string, unknown> | undefined;
    if (vr && typeof vr.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(vr.videoId)) {
      const id = vr.videoId;
      if (!seen.has(id)) {
        seen.add(id);
        const title = readText(vr.title).trim();
        const channel = readText(vr.ownerText || vr.longBylineText).trim();
        const duration = readText(vr.lengthText).trim() || 'LIVE';
        const views = readText(vr.shortViewCountText || vr.viewCountText).trim();
        const published = readText(vr.publishedTimeText).trim();
        const thumbObj = vr.thumbnail as { thumbnails?: Array<{ url?: string }> } | undefined;
        const rawThumb = thumbObj?.thumbnails?.slice(-1)[0]?.url || '';
        const thumbnail = /^https?:\/\//i.test(rawThumb) ? rawThumb : getYouTubeThumbUrl(id);
        if (title) {
          results.push({ id, title, channel, duration, views, published, thumbnail });
        }
      }
      return;
    }
    for (const val of Object.values(rec)) {
      walk(val, depth + 1);
    }
  };

  walk(root);
  return results;
}

/**
 * Picks the best non-Helium, active Gemini generateContent model ID from ListModels payload.
 */
export function pickBestGeminiModelId(
  models: Array<{ name?: string; supportedGenerationMethods?: string[] }>
): string | null {
  const candidates = models
    .filter(
      (m) =>
        typeof m.name === 'string' &&
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent')
    )
    .map((m) => String(m.name).replace(/^models\//, ''))
    .filter(
      (id) =>
        /^gemini-/i.test(id) &&
        !/helium|embedding|tts|image|audio|live|robotics|veo|lyria|gemma|learnlm|aqa|1\.5|2\.0|2\.5|vision/i.test(
          id
        )
    );

  const preferredOrder = [
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-4-hydrogen',
    'gemini-3.1-flash-lite-preview',
    'gemini-3-flash-preview',
    'gemini-flash-latest',
    'gemini-flash-lite-latest',
  ];

  for (const pref of preferredOrder) {
    if (candidates.includes(pref)) return pref;
  }
  const anyFlash = candidates.find((id) => /flash/i.test(id));
  return anyFlash || candidates[0] || null;
}

/**
 * Filters a Google AI Studio ListModels payload down to clean, chat-ready, non-Helium models.
 */
export function extractGeminiChatModels(
  models: Array<{ name?: string; displayName?: string; supportedGenerationMethods?: string[] }>
): Array<{ id: string; label: string }> {
  const out: Array<{ id: string; label: string }> = [];
  const seen = new Set<string>();
  for (const m of models) {
    if (
      typeof m.name !== 'string' ||
      !Array.isArray(m.supportedGenerationMethods) ||
      !m.supportedGenerationMethods.includes('generateContent')
    ) {
      continue;
    }
    const id = m.name.replace(/^models\//, '');
    if (
      !/^gemini-/i.test(id) ||
      /helium|embedding|tts|image|audio|live|robotics|veo|lyria|gemma|learnlm|aqa|1\.5|2\.0-flash-exp|exp-0|vision/i.test(
        id
      )
    ) {
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: (m.displayName || id).trim() });
  }
  return out;
}
