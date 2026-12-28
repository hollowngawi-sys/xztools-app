export interface SecurityHeaderCheck {
  name: string;
  key: string;
  present: boolean;
  value: string | null;
}

export interface HtmlInspectSummary {
  title: string;
  description: string;
  canonical: string;
  ogTitle: string;
  ogImage: string;
  lang: string;
  charset: string;
  scriptsCount: number;
  stylesheetsCount: number;
  linksCount: number;
  imagesCount: number;
  securityHeaders: SecurityHeaderCheck[];
}

function matchAttr(tag: string, attr: string): string {
  const re = new RegExp(`${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tag.match(re);
  return (m?.[1] || m?.[2] || m?.[3] || '').trim();
}

export function extractHtmlSummary(
  html: string,
  headers: Record<string, string>
): HtmlInspectSummary {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '—';

  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0] || '';
  const lang = matchAttr(htmlTag, 'lang') || '—';

  let charset = '—';
  let description = '';
  let ogTitle = '';
  let ogImage = '';
  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of metaTags) {
    const cs = matchAttr(tag, 'charset');
    if (cs) charset = cs;
    const name = matchAttr(tag, 'name').toLowerCase();
    const prop = matchAttr(tag, 'property').toLowerCase();
    const content = matchAttr(tag, 'content');
    if (name === 'description' && !description) description = content;
    if (prop === 'og:title' && !ogTitle) ogTitle = content;
    if (prop === 'og:image' && !ogImage) ogImage = content;
  }

  let canonical = '';
  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  let stylesheetsCount = 0;
  for (const tag of linkTags) {
    const rel = matchAttr(tag, 'rel').toLowerCase();
    if (rel.includes('canonical') && !canonical) canonical = matchAttr(tag, 'href');
    if (rel.includes('stylesheet')) stylesheetsCount++;
  }

  const scriptsCount = (html.match(/<script\b/gi) || []).length;
  const linksCount = (html.match(/<a\b/gi) || []).length;
  const imagesCount = (html.match(/<img\b/gi) || []).length;

  const normalizedHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    normalizedHeaders[k.toLowerCase()] = v;
  }

  const checks: Array<[string, string]> = [
    ['Content-Security-Policy', 'content-security-policy'],
    ['Strict-Transport-Security', 'strict-transport-security'],
    ['X-Frame-Options', 'x-frame-options'],
    ['X-Content-Type-Options', 'x-content-type-options'],
    ['Referrer-Policy', 'referrer-policy'],
  ];

  const securityHeaders: SecurityHeaderCheck[] = checks.map(([name, key]) => {
    const value = normalizedHeaders[key] || null;
    return { name, key, present: Boolean(value), value };
  });

  return {
    title,
    description,
    canonical,
    ogTitle,
    ogImage,
    lang,
    charset,
    scriptsCount,
    stylesheetsCount,
    linksCount,
    imagesCount,
    securityHeaders,
  };
}
