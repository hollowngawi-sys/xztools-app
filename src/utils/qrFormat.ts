import { validateHttpUrl } from './url.ts';

export type QrPayloadType = 'url' | 'wifi' | 'qris' | 'vcard' | 'email' | 'tel' | 'sms' | 'text';

export interface ParsedQrPayload {
  type: QrPayloadType;
  label: string;
  raw: string;
  url?: string;
  wifi?: { ssid: string; password: string; encryption: string };
}

export function parseQrPayload(raw: string): ParsedQrPayload {
  const value = raw.trim();
  if (/^WIFI:/i.test(value)) {
    const ssid = value.match(/S:([^;]*)/i)?.[1] || '';
    const password = value.match(/P:([^;]*)/i)?.[1] || '';
    const encryption = value.match(/T:([^;]*)/i)?.[1] || 'nopass';
    return {
      type: 'wifi',
      label: 'Konfigurasi Wi-Fi',
      raw: value,
      wifi: { ssid, password, encryption },
    };
  }
  if (/^000201/.test(value)) {
    return { type: 'qris', label: 'Kode QRIS (EMV)', raw: value };
  }
  if (/^BEGIN:VCARD/i.test(value)) {
    return { type: 'vcard', label: 'Kontak (vCard)', raw: value };
  }
  if (/^mailto:/i.test(value)) {
    return { type: 'email', label: 'Alamat Email', raw: value, url: value };
  }
  if (/^tel:/i.test(value)) {
    return { type: 'tel', label: 'Nomor Telepon', raw: value, url: value };
  }
  if (/^sms:/i.test(value) || /^smsto:/i.test(value)) {
    return { type: 'sms', label: 'Pesan SMS', raw: value, url: value };
  }
  if (/^https?:\/\//i.test(value)) {
    const parsed = validateHttpUrl(value);
    if (parsed) {
      return { type: 'url', label: 'Tautan Web', raw: value, url: parsed.toString() };
    }
  }
  // Bare domain like "example.com/path"
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(value) && !/\s/.test(value)) {
    const parsed = validateHttpUrl(value);
    if (parsed) {
      return { type: 'url', label: 'Tautan Web', raw: value, url: parsed.toString() };
    }
  }
  return { type: 'text', label: 'Teks / Barcode', raw: value };
}
