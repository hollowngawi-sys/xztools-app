export type CodecMode = 'base64' | 'url' | 'hex' | 'binary';

export function encodeText(input: string, mode: CodecMode): string {
  switch (mode) {
    case 'base64': {
      const bytes = new TextEncoder().encode(input);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary);
    }
    case 'url':
      return encodeURIComponent(input);
    case 'hex': {
      const bytes = new TextEncoder().encode(input);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
    }
    case 'binary': {
      const bytes = new TextEncoder().encode(input);
      return Array.from(bytes, (b) => b.toString(2).padStart(8, '0')).join(' ');
    }
  }
}

export function decodeText(input: string, mode: CodecMode): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  switch (mode) {
    case 'base64': {
      const normalized = trimmed.replace(/\s+/g, '');
      const binary = atob(normalized);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
    case 'url':
      return decodeURIComponent(trimmed);
    case 'hex': {
      const clean = trimmed.replace(/[^0-9a-fA-F]/g, '');
      if (clean.length === 0 || clean.length % 2 !== 0) {
        throw new Error('Format HEX tidak valid (jumlah digit harus genap).');
      }
      const bytes = new Uint8Array(clean.length / 2);
      for (let i = 0; i < clean.length; i += 2) {
        bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
      }
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
    case 'binary': {
      const parts = trimmed.split(/\s+/).filter(Boolean);
      const bytes = new Uint8Array(parts.length);
      for (let i = 0; i < parts.length; i++) {
        if (!/^[01]{1,8}$/.test(parts[i])) {
          throw new Error('Format Binary tidak valid (gunakan bit 0/1 dipisah spasi).');
        }
        bytes[i] = parseInt(parts[i], 2);
      }
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
  }
}

export function textToBase64(text: string): string {
  return encodeText(text, 'base64');
}

export function base64ToText(text: string): string {
  return decodeText(text, 'base64');
}
