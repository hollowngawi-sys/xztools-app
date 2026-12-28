// Shared pure utilities for XZTOOLS #29–#38 (100% unit-testable, zero eval, zero external deps)

export interface SecurityHeaderCheck {
  header: string;
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'info';
  weight: number;
  score: number;
  value: string | null;
  recommendation: string;
}

export interface SecurityHeaderReport {
  score: number;
  maxScore: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
  checks: SecurityHeaderCheck[];
  infoLeaks: Array<{ header: string; value: string; recommendation: string }>;
}

export function evaluateSecurityHeaders(rawHeaders: Record<string, string>): SecurityHeaderReport {
  const h: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    h[k.toLowerCase()] = String(v);
  }

  const checks: SecurityHeaderCheck[] = [];

  const csp = h['content-security-policy'] || null;
  checks.push({
    header: 'Content-Security-Policy',
    label: 'CSP (Anti-XSS)',
    value: csp,
    weight: 25,
    status: csp ? (/unsafe-eval|unsafe-inline/i.test(csp) ? 'warn' : 'pass') : 'fail',
    score: csp ? (/unsafe-eval|unsafe-inline/i.test(csp) ? 16 : 25) : 0,
    recommendation: csp
      ? /unsafe-eval|unsafe-inline/i.test(csp)
        ? 'CSP aktif, pertimbangkan menghapus unsafe-inline / unsafe-eval untuk perlindungan maksimal.'
        : 'Kebijakan CSP sudah aktif dengan baik.'
      : 'Tambahkan Content-Security-Policy untuk membatasi sumber skrip dan mencegah XSS.',
  });

  const hsts = h['strict-transport-security'] || null;
  const hstsMaxAge = hsts ? Number((hsts.match(/max-age=(\d+)/i) || [])[1] || 0) : 0;
  checks.push({
    header: 'Strict-Transport-Security',
    label: 'HSTS (Wajib HTTPS)',
    value: hsts,
    weight: 20,
    status: hsts ? (hstsMaxAge >= 15768000 ? 'pass' : 'warn') : 'fail',
    score: hsts ? (hstsMaxAge >= 15768000 ? 20 : 12) : 0,
    recommendation: hsts
      ? hstsMaxAge >= 15768000
        ? 'HSTS aktif dengan durasi max-age panjang.'
        : 'Naikkan max-age HSTS minimal menjadi 31536000 (1 tahun).'
      : 'Aktifkan Strict-Transport-Security: max-age=31536000; includeSubDomains.',
  });

  const xfo = h['x-frame-security'] || h['x-frame-options'] || null;
  const hasFrameAncestors = Boolean(csp && /frame-ancestors/i.test(csp));
  checks.push({
    header: 'X-Frame-Options',
    label: 'Anti-Clickjacking',
    value: xfo || (hasFrameAncestors ? '(diatur via CSP frame-ancestors)' : null),
    weight: 15,
    status: xfo || hasFrameAncestors ? 'pass' : 'fail',
    score: xfo || hasFrameAncestors ? 15 : 0,
    recommendation:
      xfo || hasFrameAncestors
        ? 'Perlindungan clickjacking aktif.'
        : 'Tambahkan X-Frame-Options: DENY atau SAMEORIGIN (atau CSP frame-ancestors).',
  });

  const xcto = h['x-content-type-options'] || null;
  checks.push({
    header: 'X-Content-Type-Options',
    label: 'Anti-MIME Sniffing',
    value: xcto,
    weight: 10,
    status: xcto && xcto.toLowerCase().includes('nosniff') ? 'pass' : 'fail',
    score: xcto && xcto.toLowerCase().includes('nosniff') ? 10 : 0,
    recommendation:
      xcto && xcto.toLowerCase().includes('nosniff')
        ? 'Header nosniff sudah terpasang.'
        : 'Tambahkan X-Content-Type-Options: nosniff.',
  });

  const rp = h['referrer-policy'] || null;
  checks.push({
    header: 'Referrer-Policy',
    label: 'Kontrol Referrer',
    value: rp,
    weight: 10,
    status: rp
      ? /no-referrer|strict-origin|same-origin/i.test(rp)
        ? 'pass'
        : 'warn'
      : 'fail',
    score: rp ? (/no-referrer|strict-origin|same-origin/i.test(rp) ? 10 : 6) : 0,
    recommendation: rp
      ? 'Referrer-Policy terpasang.'
      : 'Tambahkan Referrer-Policy: strict-origin-when-cross-origin.',
  });

  const pp = h['permissions-policy'] || null;
  checks.push({
    header: 'Permissions-Policy',
    label: 'Izin Fitur Browser',
    value: pp,
    weight: 10,
    status: pp ? 'pass' : 'fail',
    score: pp ? 10 : 0,
    recommendation: pp
      ? 'Permissions-Policy membatasi fitur browser dengan baik.'
      : 'Tambahkan Permissions-Policy untuk membatasi akses kamera, mikrofon, dan geolokasi.',
  });

  const coop = h['cross-origin-opener-policy'] || null;
  checks.push({
    header: 'Cross-Origin-Opener-Policy',
    label: 'Isolasi COOP',
    value: coop,
    weight: 5,
    status: coop ? 'pass' : 'warn',
    score: coop ? 5 : 0,
    recommendation: coop
      ? 'Cross-Origin-Opener-Policy aktif.'
      : 'Pertimbangkan Cross-Origin-Opener-Policy: same-origin untuk isolasi tab.',
  });

  const corp = h['cross-origin-resource-policy'] || null;
  checks.push({
    header: 'Cross-Origin-Resource-Policy',
    label: 'Proteksi CORP',
    value: corp,
    weight: 5,
    status: corp ? 'pass' : 'warn',
    score: corp ? 5 : 0,
    recommendation: corp
      ? 'Cross-Origin-Resource-Policy aktif.'
      : 'Pertimbangkan Cross-Origin-Resource-Policy: same-site atau same-origin.',
  });

  const infoLeaks: SecurityHeaderReport['infoLeaks'] = [];
  if (h['x-powered-by']) {
    infoLeaks.push({
      header: 'X-Powered-By',
      value: h['x-powered-by'],
      recommendation: 'Sembunyikan header X-Powered-By agar teknologi backend tidak terekspos.',
    });
  }
  if (h['server'] && /\d+\.\d+/.test(h['server'])) {
    infoLeaks.push({
      header: 'Server',
      value: h['server'],
      recommendation: 'Pertimbangkan menyembunyikan versi server agar tidak memudahkan pemindaian kerentanan.',
    });
  }

  const maxScore = checks.reduce((sum, c) => sum + c.weight, 0);
  const rawScore = checks.reduce((sum, c) => sum + c.score, 0);
  const score = Math.round((rawScore / Math.max(1, maxScore)) * 100);
  const grade: SecurityHeaderReport['grade'] =
    score >= 92 ? 'A+' : score >= 80 ? 'A' : score >= 68 ? 'B' : score >= 50 ? 'C' : score >= 35 ? 'D' : 'F';

  return { score, maxScore: 100, grade, checks, infoLeaks };
}

export function computeDaysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const ts = Date.parse(dateStr);
  if (!Number.isFinite(ts)) return null;
  return Math.floor((ts - Date.now()) / (1000 * 60 * 60 * 24));
}

// ---------------- JSON FORMATTER & VALIDATOR ----------------
export interface JsonStats {
  valid: boolean;
  formatted?: string;
  error?: string;
  errorLine?: number;
  errorColumn?: number;
  bytes: number;
  keys: number;
  depth: number;
  type: string;
}

function sortJsonKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJsonKeysDeep);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      out[k] = sortJsonKeysDeep((value as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

function measureJson(value: unknown): { keys: number; depth: number } {
  if (Array.isArray(value)) {
    let keys = 0;
    let maxD = 0;
    for (const v of value) {
      const m = measureJson(v);
      keys += m.keys;
      if (m.depth > maxD) maxD = m.depth;
    }
    return { keys, depth: 1 + maxD };
  }
  if (value && typeof value === 'object') {
    const entries = Object.values(value as Record<string, unknown>);
    let keys = entries.length;
    let maxD = 0;
    for (const v of entries) {
      const m = measureJson(v);
      keys += m.keys;
      if (m.depth > maxD) maxD = m.depth;
    }
    return { keys, depth: 1 + maxD };
  }
  return { keys: 0, depth: 0 };
}

export function formatJsonWithStats(
  raw: string,
  indent: number | '\t' = 2,
  sortKeys = false
): JsonStats {
  const bytes = new TextEncoder().encode(raw).byteLength;
  if (!raw.trim()) {
    return { valid: false, error: 'Input JSON masih kosong.', bytes, keys: 0, depth: 0, type: '-' };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    const processed = sortKeys ? sortJsonKeysDeep(parsed) : parsed;
    const formatted = JSON.stringify(processed, null, indent);
    const { keys, depth } = measureJson(processed);
    const type = Array.isArray(processed) ? 'Array' : processed === null ? 'null' : typeof processed;
    return {
      valid: true,
      formatted,
      bytes: new TextEncoder().encode(formatted).byteLength,
      keys,
      depth,
      type,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Syntax JSON tidak valid.';
    const posMatch = msg.match(/position\s+(\d+)/i);
    let errorLine: number | undefined;
    let errorColumn: number | undefined;
    if (posMatch) {
      const pos = Math.min(raw.length, Number(posMatch[1]));
      const slice = raw.slice(0, pos);
      const lines = slice.split('\n');
      errorLine = lines.length;
      errorColumn = lines[lines.length - 1].length + 1;
    }
    return { valid: false, error: msg, errorLine, errorColumn, bytes, keys: 0, depth: 0, type: 'error' };
  }
}

// ---------------- PURE JS MD5 (RFC 1321) ----------------
export function md5Hex(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const origLen = bytes.length;
  const withOne = origLen + 1;
  const padLen = withOne % 64 <= 56 ? 56 - (withOne % 64) : 120 - (withOne % 64);
  const totalLen = withOne + padLen + 8;
  const buf = new Uint8Array(totalLen);
  buf.set(bytes);
  buf[origLen] = 0x80;

  const dv = new DataView(buf.buffer);
  const bitLen = origLen * 8;
  dv.setUint32(totalLen - 8, bitLen >>> 0, true);
  dv.setUint32(totalLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  const M = new Uint32Array(16);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = dv.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const r = S[i];
      B = (B + ((F << r) | (F >>> (32 - r)))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const toHexLE = (n: number) => {
    let s = '';
    for (let i = 0; i < 4; i++) {
      s += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    }
    return s;
  };
  return toHexLE(a0) + toHexLE(b0) + toHexLE(c0) + toHexLE(d0);
}

// ---------------- SAFE SCIENTIFIC CALCULATOR PARSER (ZERO eval) ----------------
export function safeEvaluateExpression(rawExpr: string, degMode = true): number {
  const expr = rawExpr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, 'pi')
    .replace(/\s+/g, '')
    .toLowerCase();

  if (!expr) throw new Error('Ekspresi kosong.');
  if (expr.length > 200) throw new Error('Ekspresi terlalu panjang.');

  let pos = 0;
  const peek = () => expr[pos] || '';
  const eat = (ch: string) => {
    if (expr[pos] === ch) {
      pos++;
      return true;
    }
    return false;
  };

  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < expr.length) {
      if (eat('+')) val += parseTerm();
      else if (eat('-')) val -= parseTerm();
      else break;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (pos < expr.length) {
      if (eat('*')) val *= parsePower();
      else if (eat('/')) {
        const div = parsePower();
        if (div === 0) throw new Error('Tidak dapat membagi dengan nol.');
        val /= div;
      } else if (eat('%')) {
        const right = parsePower();
        val = val % right;
      } else break;
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (eat('^')) {
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    if (eat('+')) return parseUnary();
    if (eat('-')) return -parseUnary();
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (eat('(')) {
      const val = parseExpr();
      if (!eat(')')) throw new Error('Kurung tutup ")" hilang.');
      return val;
    }
    // Identifier: constant or function
    if (/[a-z]/.test(peek())) {
      let name = '';
      while (/[a-z]/.test(peek())) name += expr[pos++];
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      if (!eat('(')) throw new Error(`Gunakan kurung setelah "${name}".`);
      const arg = parseExpr();
      if (!eat(')')) throw new Error(`Kurung tutup ")" untuk "${name}" hilang.`);
      const toRad = (v: number) => (degMode ? (v * Math.PI) / 180 : v);
      switch (name) {
        case 'sin': return Math.sin(toRad(arg));
        case 'cos': return Math.cos(toRad(arg));
        case 'tan': return Math.tan(toRad(arg));
        case 'sqrt':
          if (arg < 0) throw new Error('Akar bilangan negatif tidak didukung.');
          return Math.sqrt(arg);
        case 'abs': return Math.abs(arg);
        case 'log':
          if (arg <= 0) throw new Error('Log harus > 0.');
          return Math.log10(arg);
        case 'ln':
          if (arg <= 0) throw new Error('Ln harus > 0.');
          return Math.log(arg);
        default:
          throw new Error(`Fungsi "${name}" tidak dikenal.`);
      }
    }
    // Number literal
    const start = pos;
    let seenDot = false;
    while (pos < expr.length && (/[0-9]/.test(expr[pos]) || (expr[pos] === '.' && !seenDot))) {
      if (expr[pos] === '.') seenDot = true;
      pos++;
    }
    if (pos === start) throw new Error(`Karakter tidak valid di posisi ${pos + 1}.`);
    const num = Number(expr.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Angka tidak valid.');
    return num;
  };

  const result = parseExpr();
  if (pos < expr.length) {
    throw new Error(`Ekspresi tidak valid di dekat "${expr.slice(pos, pos + 6)}".`);
  }
  if (!Number.isFinite(result)) {
    throw new Error('Hasil melampaui batas angka.');
  }
  // Clean floating point noise like 0.1 + 0.2 = 0.30000000000000004
  return Math.abs(result) < 1e-12 ? 0 : Number(result.toPrecision(12));
}

// ---------------- PASSWORD STRENGTH ----------------
export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  entropyBits: number;
  crackTimeLabel: string;
  color: string;
}

export function computePasswordStrength(password: string): PasswordStrengthResult {
  if (!password) {
    return { score: 0, label: 'Kosong', entropyBits: 0, crackTimeLabel: '-', color: '#64748b' };
  }
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(password)) pool += 33;
  const entropyBits = Math.round(password.length * Math.log2(Math.max(1, pool)));

  // Rough offline GPU estimate: 10^10 guesses/sec
  const seconds = Math.pow(2, Math.max(0, entropyBits - 1)) / 1e10;
  let crackTimeLabel = 'Instan';
  if (seconds >= 60 * 60 * 24 * 365 * 1000) crackTimeLabel = 'Ribuan tahun+';
  else if (seconds >= 60 * 60 * 24 * 365) crackTimeLabel = `${Math.round(seconds / (60 * 60 * 24 * 365))} tahun`;
  else if (seconds >= 60 * 60 * 24 * 30) crackTimeLabel = `${Math.round(seconds / (60 * 60 * 24 * 30))} bulan`;
  else if (seconds >= 60 * 60 * 24) crackTimeLabel = `${Math.round(seconds / (60 * 60 * 24))} hari`;
  else if (seconds >= 60 * 60) crackTimeLabel = `${Math.round(seconds / (60 * 60))} jam`;
  else if (seconds >= 60) crackTimeLabel = `${Math.round(seconds / 60)} menit`;
  else if (seconds >= 1) crackTimeLabel = `${Math.round(seconds)} detik`;

  if (entropyBits < 36) return { score: 1, label: 'Lemah', entropyBits, crackTimeLabel, color: '#ee7784' };
  if (entropyBits < 56) return { score: 2, label: 'Cukup', entropyBits, crackTimeLabel, color: '#ecc170' };
  if (entropyBits < 80) return { score: 3, label: 'Kuat', entropyBits, crackTimeLabel, color: '#7fb0ee' };
  return { score: 4, label: 'Sangat Kuat', entropyBits, crackTimeLabel, color: '#4fd1a2' };
}

// ---------------- WA DIRECT PHONE NORMALIZER ----------------
export function normalizeWaPhone(raw: string, countryCode = '62'): string {
  const cc = countryCode.replace(/\D/g, '') || '62';
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `${cc}${digits.slice(1)}`;
  else if (cc === '62' && digits.startsWith('8') && digits.length >= 9 && digits.length <= 13) {
    digits = `62${digits}`;
  }
  return digits;
}
