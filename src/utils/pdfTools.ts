import { isSafePublicUrl } from './url.ts';

export interface DiscoveredPdfLink {
  url: string;
  title: string;
  filename: string;
  source: 'anchor' | 'embed' | 'iframe' | 'meta';
}

export interface PdfInspectResult {
  isValidPdf: boolean;
  pdfVersion: string | null;
  sizeBytes: number;
  pageCountEstimate: number;
  isEncrypted: boolean;
  hasJavaScript: boolean;
  hasLaunchAction: boolean;
  hasForms: boolean;
  title: string | null;
  author: string | null;
  creator: string | null;
  producer: string | null;
}

export interface PdfImageInput {
  jpegBytes: Uint8Array;
  width: number;
  height: number;
}

const enc = new TextEncoder();

export function formatFileBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

export function sanitizePdfFilename(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[\r\n\0"\\/]/g, '')
    .replace(/\.\.+/g, '.')
    .trim();
  const base = cleaned.replace(/\.pdf$/i, '').replace(/[^A-Za-z0-9._ -]/g, '_').replace(/\s+/g, '_').slice(0, 72);
  const safeBase = base.replace(/^[-_.]+|[-_.]+$/g, '') || 'xztools-dokumen';
  return `${safeBase}.pdf`;
}

export function filenameFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const seg = parsed.pathname.split('/').filter(Boolean).pop() || '';
    const decoded = decodeURIComponent(seg);
    return sanitizePdfFilename(decoded || parsed.hostname);
  } catch {
    return 'xztools-dokumen.pdf';
  }
}

export function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  // Allow optional leading whitespace / BOM before %PDF-
  const maxOffset = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= maxOffset; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

function decodePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, ' ')
    .replace(/\\r/g, ' ')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function extractMetaField(text: string, field: string): string | null {
  const re = new RegExp(`/${field}\\s*\\(([^()]{1,300})\\)`);
  const match = text.match(re);
  if (!match || !match[1]) return null;
  const val = decodePdfLiteral(match[1]);
  return val || null;
}

export function inspectPdfBytes(bytes: Uint8Array): PdfInspectResult {
  const sizeBytes = bytes.byteLength;
  const valid = hasPdfMagicHeader(bytes);
  if (!valid) {
    return {
      isValidPdf: false,
      pdfVersion: null,
      sizeBytes,
      pageCountEstimate: 0,
      isEncrypted: false,
      hasJavaScript: false,
      hasLaunchAction: false,
      hasForms: false,
      title: null,
      author: null,
      creator: null,
      producer: null,
    };
  }

  // Decode using latin1 so byte values stay 1:1 without UTF-8 corruption on binary streams
  const maxScan = Math.min(bytes.length, 4 * 1024 * 1024);
  let text = '';
  const chunkSize = 32768;
  for (let i = 0; i < maxScan; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, maxScan));
    text += String.fromCharCode(...slice);
  }

  // Also append tail (often holds trailer, /Encrypt, /Info in linearized/incremental PDFs)
  if (bytes.length > maxScan) {
    const tailStart = Math.max(maxScan, bytes.length - 512 * 1024);
    let tail = '';
    for (let i = tailStart; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      tail += String.fromCharCode(...slice);
    }
    text += '\n' + tail;
  }

  const verMatch = text.match(/%PDF-(\d+\.\d+)/);
  const pageMatches = text.match(/\/Type\s*\/Page(?![sA-Za-z])/g);
  const isEncrypted = /\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/.test(text);
  const hasJavaScript = /\/(?:JavaScript|JS)\s*(?:\d+\s+\d+\s+R|<<|\()/.test(text);
  const hasLaunchAction = /\/Launch\s*(?:\d+\s+\d+\s+R|<<)/.test(text);
  const hasForms = /\/AcroForm\s*(?:\d+\s+\d+\s+R|<<)/.test(text);

  return {
    isValidPdf: true,
    pdfVersion: verMatch ? verMatch[1] : null,
    sizeBytes,
    pageCountEstimate: pageMatches ? pageMatches.length : 0,
    isEncrypted,
    hasJavaScript,
    hasLaunchAction,
    hasForms,
    title: extractMetaField(text, 'Title'),
    author: extractMetaField(text, 'Author'),
    creator: extractMetaField(text, 'Creator'),
    producer: extractMetaField(text, 'Producer'),
  };
}

function stripTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function looksLikePdfCandidate(resolvedUrl: string, source: DiscoveredPdfLink['source']): boolean {
  if (source === 'meta') return true;
  try {
    const u = new URL(resolvedUrl);
    const p = u.pathname.toLowerCase();
    const q = u.search.toLowerCase();
    if (p.endsWith('.pdf') || p.includes('.pdf/')) return true;
    if (q.includes('.pdf') || q.includes('format=pdf') || q.includes('type=pdf')) return true;
    if (u.hostname.toLowerCase() === 'arxiv.org' && /^\/pdf\/[a-z0-9./-]+$/i.test(u.pathname)) return true;
    return false;
  } catch {
    return false;
  }
}

export function extractPdfLinksFromHtml(html: string, baseUrl: string, limit = 40): DiscoveredPdfLink[] {
  const results: DiscoveredPdfLink[] = [];
  const seen = new Set<string>();

  const pushCandidate = (rawRef: string, rawLabel: string, source: DiscoveredPdfLink['source']) => {
    if (results.length >= limit) return;
    const trimmed = rawRef.replace(/&amp;/g, '&').trim();
    if (!trimmed || /^(javascript:|data:|mailto:|tel:|#)/i.test(trimmed)) return;
    let abs: string;
    try {
      abs = new URL(trimmed, baseUrl).toString();
    } catch {
      return;
    }
    const safe = isSafePublicUrl(abs);
    if (!safe) return;
    const normalized = safe.toString();
    if (!looksLikePdfCandidate(normalized, source)) return;
    if (seen.has(normalized)) return;
    seen.add(normalized);

    const filename = filenameFromUrl(normalized);
    const label = stripTags(rawLabel).slice(0, 110);
    results.push({
      url: normalized,
      title: label || filename.replace(/\.pdf$/i, ''),
      filename,
      source,
    });
  };

  // 1. Academic / standard PDF meta tags
  const metaRe = /<meta\s+[^>]*name\s*=\s*["']citation_pdf_url["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*>/gi;
  const metaReRev = /<meta\s+[^>]*content\s*=\s*["']([^"']+)["'][^>]*name\s*=\s*["']citation_pdf_url["'][^>]*>/gi;
  for (const re of [metaRe, metaReRev]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      pushCandidate(m[1], 'PDF Resmi (Meta Citation)', 'meta');
    }
  }

  // 2. Anchor links
  const aRe = /<a\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let am: RegExpExecArray | null;
  while ((am = aRe.exec(html)) !== null) {
    pushCandidate(am[1], am[2], 'anchor');
  }

  // 3. Embed / iframe / object tags
  const embedRe = /<(embed|iframe)\s+[^>]*src\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let em: RegExpExecArray | null;
  while ((em = embedRe.exec(html)) !== null) {
    const tag = em[1].toLowerCase() === 'iframe' ? 'iframe' : 'embed';
    pushCandidate(em[2], 'PDF Tersemat di Halaman', tag);
  }
  const objRe = /<object\s+[^>]*data\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let om: RegExpExecArray | null;
  while ((om = objRe.exec(html)) !== null) {
    pushCandidate(om[1], 'Dokumen PDF (Object)', 'embed');
  }

  return results;
}

// ---------------- PURE ZERO-DEPENDENCY PDF 1.4 BUILDERS ----------------

function toPdfAscii(str: string): string {
  // Normalize common Unicode punctuation into printable ASCII/Latin-1 for standard Helvetica
  return str
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

function escapePdfString(str: string): string {
  return toPdfAscii(str)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const out: string[] = [];
  const paragraphs = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let line = '';
    for (const w of words) {
      if (!line) {
        if (w.length <= maxChars) {
          line = w;
        } else {
          for (let i = 0; i < w.length; i += maxChars) {
            out.push(w.slice(i, i + maxChars));
          }
        }
      } else if (line.length + 1 + w.length <= maxChars) {
        line += ' ' + w;
      } else {
        out.push(line);
        if (w.length <= maxChars) {
          line = w;
        } else {
          for (let i = 0; i < w.length; i += maxChars) {
            const part = w.slice(i, i + maxChars);
            if (i + maxChars >= w.length) line = part;
            else out.push(part);
          }
        }
      }
    }
    if (line) out.push(line);
  }
  return out;
}

class PdfByteBuilder {
  private chunks: Uint8Array[] = [];
  private offset = 0;
  private offsets: number[] = [0]; // index 0 reserved for xref free object

  pushAscii(str: string): void {
    const bytes = enc.encode(str);
    this.chunks.push(bytes);
    this.offset += bytes.byteLength;
  }

  pushBytes(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.offset += bytes.byteLength;
  }

  addObject(id: number, body: string | Array<string | Uint8Array>): void {
    this.offsets[id] = this.offset;
    this.pushAscii(`${id} 0 obj\n`);
    if (typeof body === 'string') {
      this.pushAscii(body);
    } else {
      for (const part of body) {
        if (typeof part === 'string') this.pushAscii(part);
        else this.pushBytes(part);
      }
    }
    this.pushAscii('\nendobj\n');
  }

  finalize(catalogId: number, totalObjects: number): Uint8Array {
    const xrefOffset = this.offset;
    this.pushAscii(`xref\n0 ${totalObjects + 1}\n`);
    this.pushAscii('0000000000 65535 f \n');
    for (let i = 1; i <= totalObjects; i++) {
      const off = String(this.offsets[i] || 0).padStart(10, '0');
      this.pushAscii(`${off} 00000 n \n`);
    }
    this.pushAscii(
      `trailer\n<< /Size ${totalObjects + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
    );

    const out = new Uint8Array(this.offset);
    let pos = 0;
    for (const c of this.chunks) {
      out.set(c, pos);
      pos += c.byteLength;
    }
    return out;
  }
}

export function buildTextPdf(options: {
  title?: string;
  body: string;
  pageSize?: 'A4' | 'Letter';
}): Uint8Array {
  const isLetter = options.pageSize === 'Letter';
  const pageW = isLetter ? 612 : 595.28;
  const pageH = isLetter ? 792 : 841.89;
  const marginX = 52;
  const marginTop = 56;
  const marginBottom = 54;
  const fontSize = 11;
  const lineHeight = 16;
  const maxChars = isLetter ? 86 : 82;

  const titleLines = options.title?.trim() ? wrapTextLines(options.title.trim(), 52) : [];
  const bodyLines = wrapTextLines(options.body || ' ', maxChars);

  const usableH = pageH - marginTop - marginBottom;
  const linesPerPage = Math.max(10, Math.floor(usableH / lineHeight));

  const pages: Array<{ title: string[]; lines: string[] }> = [];
  const firstPageReserve = titleLines.length > 0 ? titleLines.length * 2 + 2 : 0;
  const firstCapacity = Math.max(6, linesPerPage - firstPageReserve);

  pages.push({
    title: titleLines,
    lines: bodyLines.slice(0, firstCapacity),
  });
  let cursor = firstCapacity;
  while (cursor < bodyLines.length) {
    pages.push({
      title: [],
      lines: bodyLines.slice(cursor, cursor + linesPerPage),
    });
    cursor += linesPerPage;
  }

  // Object allocation:
  // 1: Catalog, 2: Pages, 3: Font Helvetica, 4: Font Helvetica-Bold
  // For each page i: pageObj = 5 + i*2, contentObj = 6 + i*2
  const pdf = new PdfByteBuilder();
  pdf.pushAscii('%PDF-1.4\n');
  pdf.pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const pageIds = pages.map((_, i) => 5 + i * 2);
  pdf.addObject(1, '<< /Type /Catalog /Pages 2 0 R >>');
  pdf.addObject(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  pdf.addObject(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  pdf.addObject(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  pages.forEach((p, idx) => {
    const pageId = 5 + idx * 2;
    const contentId = 6 + idx * 2;
    const ops: string[] = ['BT'];
    let y = pageH - marginTop;

    if (p.title.length > 0) {
      ops.push('/F2 17 Tf');
      for (const tl of p.title) {
        ops.push(`1 0 0 1 ${marginX} ${y.toFixed(2)} Tm (${escapePdfString(tl)}) Tj`);
        y -= 23;
      }
      y -= 8;
    }

    ops.push(`/F1 ${fontSize} Tf`);
    for (const line of p.lines) {
      if (line) {
        ops.push(`1 0 0 1 ${marginX} ${y.toFixed(2)} Tm (${escapePdfString(line)}) Tj`);
      }
      y -= lineHeight;
    }

    // Footer page number
    const footer = `Halaman ${idx + 1} / ${pages.length}`;
    ops.push('/F1 9 Tf');
    ops.push(`1 0 0 1 ${(pageW / 2 - 28).toFixed(2)} 28 Tm (${footer}) Tj`);
    ops.push('ET');

    const streamStr = ops.join('\n');
    const streamBytes = enc.encode(streamStr);
    pdf.addObject(contentId, [
      `<< /Length ${streamBytes.byteLength} >>\nstream\n`,
      streamBytes,
      '\nendstream',
    ]);
    pdf.addObject(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
    );
  });

  const totalObjects = 4 + pages.length * 2;
  return pdf.finalize(1, totalObjects);
}

export function buildImagesPdf(options: {
  images: PdfImageInput[];
  pageSize?: 'A4' | 'Letter' | 'fit';
  marginPt?: number;
}): Uint8Array {
  if (options.images.length === 0) {
    throw new Error('Tidak ada gambar untuk dikonversi ke PDF.');
  }
  const margin = Math.max(0, Math.min(72, options.marginPt ?? 24));
  const mode = options.pageSize || 'A4';

  const pdf = new PdfByteBuilder();
  pdf.pushAscii('%PDF-1.4\n');
  pdf.pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // 1: Catalog, 2: Pages
  // Per image i: imgObj = 3 + i*3, contentObj = 4 + i*3, pageObj = 5 + i*3
  const pageIds = options.images.map((_, i) => 5 + i * 3);
  pdf.addObject(1, '<< /Type /Catalog /Pages 2 0 R >>');
  pdf.addObject(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${options.images.length} >>`);

  options.images.forEach((img, idx) => {
    const imgW = Math.max(1, Math.round(img.width));
    const imgH = Math.max(1, Math.round(img.height));
    let pageW: number;
    let pageH: number;
    if (mode === 'fit') {
      pageW = imgW + margin * 2;
      pageH = imgH + margin * 2;
    } else if (mode === 'Letter') {
      pageW = 612;
      pageH = 792;
    } else {
      pageW = 595.28;
      pageH = 841.89;
    }

    const availW = Math.max(10, pageW - margin * 2);
    const availH = Math.max(10, pageH - margin * 2);
    const scale = Math.min(availW / imgW, availH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const drawX = (pageW - drawW) / 2;
    const drawY = (pageH - drawH) / 2;

    const imgId = 3 + idx * 3;
    const contentId = 4 + idx * 3;
    const pageId = 5 + idx * 3;

    pdf.addObject(imgId, [
      `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpegBytes.byteLength} >>\nstream\n`,
      img.jpegBytes,
      '\nendstream',
    ]);

    const contentStr = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n/Im0 Do\nQ\n`;
    const contentBytes = enc.encode(contentStr);
    pdf.addObject(contentId, [
      `<< /Length ${contentBytes.byteLength} >>\nstream\n`,
      contentBytes,
      '\nendstream',
    ]);

    pdf.addObject(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
  });

  const totalObjects = 2 + options.images.length * 3;
  return pdf.finalize(1, totalObjects);
}
