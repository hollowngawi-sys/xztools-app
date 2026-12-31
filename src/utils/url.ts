export type MediaPlatform =
  | 'tiktok'
  | 'instagram'
  | 'youtube'
  | 'twitter'
  | 'facebook'
  | 'pinterest'
  | 'direct'
  | 'unknown';

export function validateHttpUrl(raw: string): URL | null {
  const input = raw.trim();
  if (!input) return null;
  try {
    const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isSafePublicUrl(raw: string): URL | null {
  const parsed = validateHttpUrl(raw);
  if (!parsed) return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80') ||
    host.startsWith('::ffff:127.') ||
    host.startsWith('::ffff:10.') ||
    host.startsWith('::ffff:192.168.') ||
    host.startsWith('::ffff:169.254.') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    /^10\./.test(host) ||
    /^127\./.test(host) ||
    /^0\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^192\.0\.0\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^198\.(1[8-9])\./.test(host) ||
    /^(22[4-9]|2[3-5]\d)\./.test(host)
  ) {
    return null;
  }
  return parsed;
}

export function isSafeMangaImageUrl(raw: string): URL | null {
  const parsed = isSafePublicUrl(raw);
  if (!parsed || parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!/^(?:[a-z0-9-]+\.)?mangadex\.(?:org|network)$/i.test(host)) {
    return null;
  }
  return parsed;
}

export function detectMediaPlatform(raw: string): MediaPlatform {
  const parsed = validateHttpUrl(raw);
  if (!parsed) return 'unknown';
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname.toLowerCase();

  if (/\.(mp4|webm|mov|m4v|mp3|wav|m4a|ogg|png|jpe?g|webp|gif)(\?|$)/i.test(path)) {
    return 'direct';
  }
  if (host.includes('tiktok.com') || host === 'vt.tiktok.com' || host === 'vm.tiktok.com') {
    return 'tiktok';
  }
  if (host.includes('instagram.com') || host === 'instagr.am') {
    return 'instagram';
  }
  if (host.includes('youtube.com') || host === 'youtu.be') {
    return 'youtube';
  }
  if (host === 'x.com' || host.includes('twitter.com') || host === 't.co') {
    return 'twitter';
  }
  if (host.includes('facebook.com') || host === 'fb.watch' || host === 'fb.com') {
    return 'facebook';
  }
  if (host.includes('pinterest.com') || host === 'pin.it') {
    return 'pinterest';
  }
  if (host.includes('reddit.com') || host === 'redd.it' || host === 'v.redd.it') {
    return 'direct';
  }
  if (host.includes('threads.net')) {
    return 'instagram';
  }
  return 'unknown';
}

export function sanitizeHref(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '#';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

export function sanitizeActionHref(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '#';
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'tel:' ||
      parsed.protocol === 'mailto:' ||
      parsed.protocol === 'sms:' ||
      parsed.protocol === 'geo:'
    ) {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}
