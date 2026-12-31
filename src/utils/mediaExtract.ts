import { isSafePublicUrl } from './url.ts';

export interface MediaFormatChoice {
  id: string;
  label: string;
  sublabel: string;
  ext: 'mp4' | 'mp3' | 'jpg' | 'png' | 'webp' | 'bin';
  qualityTag: 'no-wm-hd' | 'watermark' | 'mp3' | 'direct';
  url: string;
}

function imageExtFromUrl(url: string): 'jpg' | 'png' | 'webp' {
  if (/\.png(\?|$)/i.test(url)) return 'png';
  if (/\.webp(\?|$)/i.test(url)) return 'webp';
  return 'jpg';
}

export interface MediaInfoPayload {
  [key: string]: unknown;
  platform: string;
  title: string;
  author: string;
  thumbnail: string | null;
  durationSec?: number;
  formats: MediaFormatChoice[];
  provider?: string;
}

export function extractTwitterStatusPath(rawUrl: string): { user: string; id: string } | null {
  try {
    const u = new URL(rawUrl);
    const m = u.pathname.match(/^\/([A-Za-z0-9_]+)\/status\/(\d+)/);
    if (!m) return null;
    return { user: m[1], id: m[2] };
  } catch {
    return null;
  }
}

export function mapFxTwitterPayload(json: unknown): MediaInfoPayload | null {
  if (!json || typeof json !== 'object') return null;
  const tweet = (json as { tweet?: Record<string, unknown> }).tweet;
  if (!tweet) return null;
  const media = tweet.media as { videos?: Array<Record<string, unknown>>; photos?: Array<Record<string, unknown>> } | undefined;
  const formats: MediaFormatChoice[] = [];

  if (Array.isArray(media?.videos)) {
    media.videos.forEach((v, idx) => {
      const variants = Array.isArray(v.variants) ? (v.variants as Array<{ url?: string; content_type?: string; bitrate?: number }>) : [];
      const best = variants
        .filter((vr) => vr.url && (!vr.content_type || vr.content_type.includes('mp4')))
        .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
      const videoUrl = best?.url || (typeof v.url === 'string' ? v.url : '');
      if (videoUrl && isSafePublicUrl(videoUrl)) {
        formats.push({
          id: `x-vid-${idx}`,
          label: idx === 0 ? 'MP4 Video HD' : `MP4 Video ${idx + 1}`,
          sublabel: best?.bitrate ? `${Math.round(best.bitrate / 1000)} kbps · X/Twitter` : 'Video asli X/Twitter',
          ext: 'mp4',
          qualityTag: 'no-wm-hd',
          url: videoUrl,
        });
      }
    });
  }

  if (Array.isArray(media?.photos)) {
    media.photos.forEach((p, idx) => {
      const imgUrl = typeof p.url === 'string' ? p.url : '';
      if (imgUrl && isSafePublicUrl(imgUrl)) {
        formats.push({
          id: `x-img-${idx}`,
          label: media.photos!.length > 1 ? `Gambar ${idx + 1} HD` : 'Gambar HD',
          sublabel: 'Foto asli resolusi penuh',
          ext: imageExtFromUrl(imgUrl),
          qualityTag: 'direct',
          url: imgUrl,
        });
      }
    });
  }

  if (!formats.length) return null;
  const author = (tweet.author as { name?: string; screen_name?: string } | undefined);
  return {
    platform: 'twitter',
    title: String(tweet.text || 'Postingan X / Twitter').slice(0, 140),
    author: author?.name || author?.screen_name || 'X / Twitter',
    thumbnail:
      (typeof media?.videos?.[0]?.thumbnail_url === 'string' && media.videos[0].thumbnail_url) ||
      (typeof media?.photos?.[0]?.url === 'string' && media.photos[0].url) ||
      null,
    durationSec: typeof media?.videos?.[0]?.duration === 'number' ? Math.round(media.videos[0].duration) : 0,
    formats,
    provider: 'fxtwitter',
  };
}

export function mapPipedStreamsPayload(json: unknown, fallbackId: string): MediaInfoPayload | null {
  if (!json || typeof json !== 'object') return null;
  const data = json as {
    title?: string;
    uploader?: string;
    thumbnailUrl?: string;
    duration?: number;
    videoStreams?: Array<{ url?: string; quality?: string; format?: string; videoOnly?: boolean; mimeType?: string }>;
    audioStreams?: Array<{ url?: string; quality?: string; bitrate?: number; format?: string; mimeType?: string }>;
  };
  const formats: MediaFormatChoice[] = [];

  const muxed = (Array.isArray(data.videoStreams) ? data.videoStreams : [])
    .filter((s) => s.url && !s.videoOnly && isSafePublicUrl(s.url))
    .slice(0, 3);
  muxed.forEach((s, i) => {
    formats.push({
      id: `yt-mp4-${i}`,
      label: `MP4 ${s.quality || 'HD'}`,
      sublabel: `${s.format || 'MP4'} · Video + Audio`,
      ext: 'mp4',
      qualityTag: i === 0 ? 'no-wm-hd' : 'watermark',
      url: String(s.url),
    });
  });

  const bestAudio = (Array.isArray(data.audioStreams) ? data.audioStreams : [])
    .filter((s) => s.url && isSafePublicUrl(s.url))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
  if (bestAudio?.url) {
    formats.push({
      id: 'yt-audio-best',
      label: 'MP3 / Audio Terbaik',
      sublabel: `${bestAudio.quality || 'Audio murni'} · ${bestAudio.format || 'M4A'}`,
      ext: 'mp3',
      qualityTag: 'mp3',
      url: bestAudio.url,
    });
  }

  if (!formats.length) return null;
  return {
    platform: 'youtube',
    title: data.title || `YouTube Video (${fallbackId})`,
    author: data.uploader || 'YouTube',
    thumbnail: data.thumbnailUrl || `https://i.ytimg.com/vi/${fallbackId}/hqdefault.jpg`,
    durationSec: Number(data.duration || 0),
    formats,
    provider: 'piped',
  };
}

export function mapRedditPostPayload(json: unknown): MediaInfoPayload | null {
  if (!Array.isArray(json) || !json[0]) return null;
  const children = (json[0] as { data?: { children?: Array<{ data?: Record<string, unknown> }> } })?.data?.children;
  const post = children?.[0]?.data;
  if (!post) return null;

  const formats: MediaFormatChoice[] = [];
  const media = post.secure_media as { reddit_video?: { fallback_url?: string; duration?: number } } | undefined;
  const cross = Array.isArray(post.crosspost_parent_list) ? (post.crosspost_parent_list[0] as Record<string, unknown>) : null;
  const redditVideo = media?.reddit_video || ((cross?.secure_media as { reddit_video?: { fallback_url?: string; duration?: number } } | undefined)?.reddit_video);

  if (redditVideo?.fallback_url && isSafePublicUrl(redditVideo.fallback_url)) {
    formats.push({
      id: 'reddit-mp4',
      label: 'MP4 Video Reddit',
      sublabel: 'Resolusi penuh Reddit',
      ext: 'mp4',
      qualityTag: 'no-wm-hd',
      url: redditVideo.fallback_url,
    });
  }

  const directUrl = typeof post.url_overridden_by_dest === 'string' ? post.url_overridden_by_dest : typeof post.url === 'string' ? post.url : '';
  if (/\.(mp4|webm|gif|png|jpe?g|webp)(\?|$)/i.test(directUrl) && isSafePublicUrl(directUrl)) {
    formats.push({
      id: 'reddit-direct',
      label: /\.(mp4|webm)/i.test(directUrl) ? 'MP4 Langsung' : 'Gambar Asli HD',
      sublabel: 'Sumber langsung postingan Reddit',
      ext: /\.(mp4|webm)/i.test(directUrl) ? 'mp4' : imageExtFromUrl(directUrl),
      qualityTag: 'direct',
      url: directUrl,
    });
  }

  if (!formats.length) return null;
  return {
    platform: 'reddit',
    title: String(post.title || 'Postingan Reddit').slice(0, 140),
    author: typeof post.subreddit_name_prefixed === 'string' ? post.subreddit_name_prefixed : 'Reddit',
    thumbnail: typeof post.thumbnail === 'string' && /^https:\/\//.test(post.thumbnail) ? post.thumbnail : null,
    durationSec: redditVideo?.duration || 0,
    formats,
    provider: 'reddit-json',
  };
}

export function extractOpenGraphMedia(html: string, baseUrl: string, platform: string): MediaInfoPayload | null {
  const getMeta = (prop: string): string => {
    const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(`<meta\\s+[^>]*?(?:property|name)=["']${escaped}["'][^>]*?content=["']([^"']+)["']`, 'i');
    const re2 = new RegExp(`<meta\\s+[^>]*?content=["']([^"']+)["'][^>]*?(?:property|name)=["']${escaped}["']`, 'i');
    const m = html.match(re1) || html.match(re2);
    return m?.[1]?.replace(/&amp;/g, '&').trim() || '';
  };

  const title = getMeta('og:title') || getMeta('twitter:title') || `Media ${platform.toUpperCase()}`;
  const video = getMeta('og:video:secure_url') || getMeta('og:video:url') || getMeta('og:video') || getMeta('twitter:player:stream');
  const image = getMeta('og:image:secure_url') || getMeta('og:image') || getMeta('twitter:image');

  const formats: MediaFormatChoice[] = [];
  if (video) {
    try {
      const abs = new URL(video, baseUrl).toString();
      if (isSafePublicUrl(abs) && /\.(mp4|m4v|webm|mov)(\?|$)/i.test(abs)) {
        formats.push({
          id: 'og-video',
          label: 'MP4 Video Publik',
          sublabel: 'Diekstrak dari metadata halaman',
          ext: 'mp4',
          qualityTag: 'no-wm-hd',
          url: abs,
        });
      }
    } catch {
      // ignore invalid URL
    }
  }
  if (image) {
    try {
      const abs = new URL(image, baseUrl).toString();
      if (isSafePublicUrl(abs)) {
        formats.push({
          id: 'og-image',
          label: 'Gambar Cover / Foto HD',
          sublabel: 'Diekstrak dari metadata halaman',
          ext: imageExtFromUrl(abs),
          qualityTag: 'direct',
          url: abs,
        });
      }
    } catch {
      // ignore invalid URL
    }
  }

  if (!formats.length) return null;
  let host = platform;
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    // keep default
  }
  return {
    platform,
    title: title.slice(0, 140),
    author: host,
    thumbnail: image && /^https:\/\//.test(image) ? image : null,
    formats,
    provider: 'opengraph',
  };
}
