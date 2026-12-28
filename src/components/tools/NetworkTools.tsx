import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Copy,
  Download,
  Droplets,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Wind,
} from 'lucide-react';
import { extractHtmlSummary, type HtmlInspectSummary } from '../../utils/webInspect';

/* ==================== 1. CEK DOMAIN ==================== */
interface DnsRecordItem {
  type: string;
  name: string;
  data: string;
  ttl: number;
}

interface DomainResult {
  domain: string;
  registrar: string | null;
  status: string[];
  createdAt: string | null;
  expiresAt: string | null;
  updatedAt: string | null;
  nameservers: string[];
  dns: DnsRecordItem[];
}

export function CekDomainTool() {
  const [input, setInput] = useState('cloudflare.com');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DomainResult | null>(null);

  const normalizeDomain = (raw: string) =>
    raw
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '');

  const runLookup = async (rawOverride?: string) => {
    const domain = normalizeDomain(rawOverride ?? input);
    if (!domain || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain)) {
      setError('Masukkan nama domain yang valid, contoh: google.com atau cloudflare.com');
      return;
    }
    setLoading(true);
    setError(null);
    setData(null);

    try {
      const resp = await fetch(`/api/domain?domain=${encodeURIComponent(domain)}`);
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || 'Gagal memeriksa domain.');
      }
      const json = (await resp.json()) as DomainResult;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memeriksa domain.');
    } finally {
      setLoading(false);
    }
  };

  const fmtDate = (iso: string | null) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  return (
    <div className="space-y-5" data-testid="cekdomain-view">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Globe className="w-4 h-4 text-[#7f8ea6] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void runLookup();
            }}
            placeholder="contoh.com"
            data-testid="cekdomain-input"
            className="w-full glass-input rounded-xl pl-10 pr-4 py-3 text-sm font-mono"
          />
        </div>
        <button
          type="button"
          onClick={() => void runLookup()}
          disabled={loading}
          data-testid="cekdomain-submit"
          className="min-h-[46px] px-5 rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          <span>Cek Domain</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-[#e86f7c]/12 border border-[#e86f7c]/35 px-4 py-3 text-xs text-[#ffd2d7]">
          {error}
        </div>
      )}

      {data && (
        <div className="space-y-4 animate-xz-fade" data-testid="cekdomain-result">
          <div className="rounded-2xl glass-panel p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-base font-bold text-white break-all">{data.domain}</div>
              <span className="text-[11px] font-mono text-[#49c496] shrink-0">
                {data.dns.length} DNS
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="neu-well rounded-xl p-3">
                <div className="text-[#8c97aa]">Registrar</div>
                <div className="text-white font-medium mt-0.5 break-words">{data.registrar || 'Tidak tersedia'}</div>
              </div>
              <div className="neu-well rounded-xl p-3">
                <div className="text-[#8c97aa]">Status RDAP</div>
                <div className="text-white font-mono text-[11px] mt-0.5 break-words">
                  {data.status.length ? data.status.slice(0, 3).join(', ') : '—'}
                </div>
              </div>
              <div className="neu-well rounded-xl p-3">
                <div className="text-[#8c97aa]">Dibuat</div>
                <div className="text-white font-mono mt-0.5">{fmtDate(data.createdAt)}</div>
              </div>
              <div className="neu-well rounded-xl p-3">
                <div className="text-[#8c97aa]">Kedaluwarsa</div>
                <div className="text-white font-mono mt-0.5">{fmtDate(data.expiresAt)}</div>
              </div>
            </div>
            {data.nameservers.length > 0 && (
              <div className="pt-2 border-t border-white/[0.07]">
                <div className="text-[11px] uppercase tracking-wider text-[#8c97aa] mb-1.5">Nameserver</div>
                <div className="flex flex-wrap gap-1.5">
                  {data.nameservers.map((ns) => (
                    <span
                      key={ns}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 font-mono text-[11px] text-[#dce5f3]"
                    >
                      {ns}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl glass-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.07] text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9aa4b4] flex items-center gap-2">
              <Server className="w-3.5 h-3.5 text-[#7fb0ee]" />
              Record DNS (Google DoH)
            </div>
            {data.dns.length === 0 ? (
              <div className="p-4 text-xs text-[#8f9eb6]">Tidak ada record DNS ditemukan.</div>
            ) : (
              <div className="divide-y divide-white/[0.06] max-h-80 overflow-y-auto">
                {data.dns.map((r, i) => (
                  <div key={`${r.type}-${r.data}-${i}`} className="px-4 py-2.5 flex items-start gap-3 text-xs">
                    <span className="font-mono font-semibold text-[#7fb0ee] w-12 shrink-0">{r.type}</span>
                    <span className="font-mono text-white break-all flex-1">{r.data}</span>
                    <span className="font-mono text-[11px] text-[#7f8ba0] shrink-0 tabular-nums">{r.ttl}s</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================== 2. CUACA (OPEN-METEO FREE) ==================== */
interface WeatherCity {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

interface WeatherData {
  city: string;
  current: {
    temp: number;
    feelsLike: number;
    humidity: number;
    wind: number;
    code: number;
    isDay: boolean;
  };
  hourly: Array<{ time: string; temp: number; code: number; rainProb: number }>;
  daily: Array<{ date: string; min: number; max: number; code: number; rainProb: number }>;
}

const PRESET_CITIES: WeatherCity[] = [
  { name: 'Jakarta', country: 'ID', latitude: -6.2088, longitude: 106.8456 },
  { name: 'Surabaya', country: 'ID', latitude: -7.2575, longitude: 112.7521 },
  { name: 'Bandung', country: 'ID', latitude: -6.9175, longitude: 107.6191 },
  { name: 'Yogyakarta', country: 'ID', latitude: -7.7956, longitude: 110.3695 },
  { name: 'Denpasar', country: 'ID', latitude: -8.6705, longitude: 115.2126 },
  { name: 'Medan', country: 'ID', latitude: 3.5952, longitude: 98.6722 },
];

function describeWmo(code: number): { label: string; icon: 'sun' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm' } {
  if (code === 0) return { label: 'Cerah', icon: 'sun' };
  if (code === 1 || code === 2) return { label: 'Cerah Berawan', icon: 'partly' };
  if (code === 3) return { label: 'Mendung', icon: 'cloud' };
  if (code === 45 || code === 48) return { label: 'Berkabut', icon: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Gerimis', icon: 'drizzle' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Hujan', icon: 'rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: 'Salju', icon: 'snow' };
  if (code >= 95) return { label: 'Badai Petir', icon: 'storm' };
  return { label: 'Berawan', icon: 'cloud' };
}

function WeatherGlyph({ code, className = 'w-6 h-6' }: { code: number; className?: string }) {
  const { icon } = describeWmo(code);
  switch (icon) {
    case 'sun':
      return <Sun className={`${className} text-[#ffd166]`} />;
    case 'partly':
      return <CloudSun className={`${className} text-[#f3e1b2]`} />;
    case 'fog':
      return <CloudFog className={`${className} text-[#b0becf]`} />;
    case 'drizzle':
      return <CloudDrizzle className={`${className} text-[#8cc4ff]`} />;
    case 'rain':
      return <CloudRain className={`${className} text-[#64aef8]`} />;
    case 'snow':
      return <CloudSnow className={`${className} text-[#e2f1ff]`} />;
    case 'storm':
      return <CloudLightning className={`${className} text-[#ffb703]`} />;
    default:
      return <Cloud className={`${className} text-[#c9d4e6]`} />;
  }
}

export function CuacaTool() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherData | null>(null);

  const loadWeather = useCallback(async (lat: number, lon: number, label: string) => {
    setLoading(true);
    setError(null);
    try {
      const apiUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
        `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m` +
        `&hourly=temperature_2m,weather_code,precipitation_probability&forecast_hours=24` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto`;
      const resp = await fetch(apiUrl);
      if (!resp.ok) throw new Error('Gagal memuat data cuaca dari Open-Meteo.');
      const json = (await resp.json()) as {
        current?: {
          temperature_2m: number;
          relative_humidity_2m: number;
          apparent_temperature: number;
          is_day: number;
          weather_code: number;
          wind_speed_10m: number;
        };
        hourly?: {
          time: string[];
          temperature_2m: number[];
          weather_code: number[];
          precipitation_probability: number[];
        };
        daily?: {
          time: string[];
          weather_code: number[];
          temperature_2m_max: number[];
          temperature_2m_min: number[];
          precipitation_probability_max: number[];
        };
      };
      if (!json.current) throw new Error('Data cuaca tidak lengkap.');

      const hourly = (json.hourly?.time || []).slice(0, 24).filter((_, i) => i % 3 === 0).map((t, idx) => {
        const i = idx * 3;
        return {
          time: t.slice(11, 16),
          temp: json.hourly?.temperature_2m[i] ?? 0,
          code: json.hourly?.weather_code[i] ?? 0,
          rainProb: json.hourly?.precipitation_probability[i] ?? 0,
        };
      });

      const daily = (json.daily?.time || []).slice(0, 7).map((date, i) => ({
        date,
        min: json.daily?.temperature_2m_min[i] ?? 0,
        max: json.daily?.temperature_2m_max[i] ?? 0,
        code: json.daily?.weather_code[i] ?? 0,
        rainProb: json.daily?.precipitation_probability_max[i] ?? 0,
      }));

      setWeather({
        city: label,
        current: {
          temp: json.current.temperature_2m,
          feelsLike: json.current.apparent_temperature,
          humidity: json.current.relative_humidity_2m,
          wind: json.current.wind_speed_10m,
          code: json.current.weather_code,
          isDay: json.current.is_day === 1,
        },
        hourly,
        daily,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat cuaca.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWeather(PRESET_CITIES[0].latitude, PRESET_CITIES[0].longitude, 'Jakarta, ID');
  }, [loadWeather]);

  const handleSearchCity = async () => {
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    try {
      const geoResp = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=id`
      );
      if (!geoResp.ok) throw new Error('Gagal mencari lokasi kota.');
      const geo = (await geoResp.json()) as { results?: WeatherCity[] };
      const first = geo.results?.[0];
      if (!first) {
        setError(`Kota "${q}" tidak ditemukan.`);
        setLoading(false);
        return;
      }
      const label = [first.name, first.admin1, first.country].filter(Boolean).slice(0, 2).join(', ');
      await loadWeather(first.latitude, first.longitude, label);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencari kota.');
      setLoading(false);
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError('Perangkat ini tidak mendukung lokasi GPS.');
      return;
    }
    setLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void loadWeather(pos.coords.latitude, pos.coords.longitude, 'Lokasi Saya');
      },
      () => {
        setLoading(false);
        setError('Izin lokasi ditolak. Pilih kota di bawah atau cari nama kota.');
      },
      { timeout: 8000 }
    );
  };

  const dayLabel = (isoDate: string, idx: number) => {
    if (idx === 0) return 'Hari Ini';
    const d = new Date(`${isoDate}T00:00:00`);
    return d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' });
  };

  return (
    <div className="space-y-4" data-testid="cuaca-view">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7f8ea6] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSearchCity();
            }}
            placeholder="Cari kota (misal: Semarang, Tokyo)..."
            data-testid="cuaca-search-input"
            className="w-full glass-input rounded-xl pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleSearchCity()}
          className="px-4 rounded-xl glass-btn-primary text-xs font-semibold shrink-0"
        >
          Cari
        </button>
        <button
          type="button"
          onClick={handleUseGps}
          aria-label="Gunakan lokasi saya"
          className="min-w-[44px] rounded-xl glass-btn-secondary flex items-center justify-center shrink-0"
        >
          <Navigation className="w-4 h-4 text-[#7fb0ee]" />
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {PRESET_CITIES.map((c) => (
          <button
            key={c.name}
            type="button"
            onClick={() => void loadWeather(c.latitude, c.longitude, `${c.name}, ${c.country}`)}
            className="px-3 py-1.5 rounded-xl text-xs glass-btn-secondary"
          >
            {c.name}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-[#e86f7c]/12 border border-[#e86f7c]/35 px-4 py-3 text-xs text-[#ffd2d7]">
          {error}
        </div>
      )}

      {loading && !weather && (
        <div className="space-y-3" aria-busy="true">
          <div className="skeleton-bar h-32 rounded-2xl" />
          <div className="skeleton-bar h-20 rounded-2xl" />
        </div>
      )}

      {weather && (
        <div className="space-y-4 animate-xz-fade" data-testid="cuaca-result">
          <div className="rounded-2xl glass-panel p-5 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-[#9aa7bc]">
                <MapPin className="w-3.5 h-3.5 text-[#7fb0ee]" />
                <span>{weather.city}</span>
              </div>
              <div className="font-display text-4xl font-bold text-white tabular-nums">
                {Math.round(weather.current.temp)}°C
              </div>
              <div className="text-xs text-[#dce5f3] font-medium">
                {describeWmo(weather.current.code).label} · Terasa {Math.round(weather.current.feelsLike)}°C
              </div>
            </div>
            <WeatherGlyph code={weather.current.code} className="w-16 h-16 shrink-0" />
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="neu-well rounded-xl p-3 flex items-center gap-2.5">
              <Droplets className="w-4 h-4 text-[#64aef8]" />
              <div>
                <div className="text-[#8c97aa]">Kelembapan</div>
                <div className="font-mono font-semibold text-white tabular-nums">{weather.current.humidity}%</div>
              </div>
            </div>
            <div className="neu-well rounded-xl p-3 flex items-center gap-2.5">
              <Wind className="w-4 h-4 text-[#49c496]" />
              <div>
                <div className="text-[#8c97aa]">Angin</div>
                <div className="font-mono font-semibold text-white tabular-nums">{weather.current.wind.toFixed(1)} km/j</div>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto no-scrollbar">
            <div className="flex gap-2 min-w-max pb-1">
              {weather.hourly.map((h) => (
                <div key={h.time} className="neu-well rounded-xl px-3 py-2.5 text-center min-w-[68px] space-y-1">
                  <div className="text-[11px] font-mono text-[#8f9eb6]">{h.time}</div>
                  <div className="flex justify-center">
                    <WeatherGlyph code={h.code} className="w-5 h-5" />
                  </div>
                  <div className="text-xs font-semibold text-white tabular-nums">{Math.round(h.temp)}°</div>
                  <div className="text-[10px] font-mono text-[#64aef8]">{h.rainProb}%</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl glass-panel divide-y divide-white/[0.06]">
            {weather.daily.map((d, idx) => (
              <div key={d.date} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="w-20 text-[#dce5f3] font-medium">{dayLabel(d.date, idx)}</span>
                <div className="flex items-center gap-2">
                  <WeatherGlyph code={d.code} className="w-4 h-4" />
                  <span className="text-[11px] font-mono text-[#64aef8] w-9 text-right">{d.rainProb}%</span>
                </div>
                <div className="font-mono tabular-nums text-right">
                  <span className="text-[#8f9eb6]">{Math.round(d.min)}°</span>
                  <span className="text-white font-semibold ml-2">{Math.round(d.max)}°</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================== 3. CEK IP ==================== */
interface IpLookupResult {
  ip: string;
  type: string;
  country: string;
  countryCode: string;
  region: string;
  city: string;
  isp: string;
  org: string;
  asn: string;
  timezone: string;
  latitude: number | null;
  longitude: number | null;
  source?: string;
}

export function CekIpTool() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<IpLookupResult | null>(null);
  const [copied, setCopied] = useState(false);

  const runLookup = useCallback(async (target?: string) => {
    setLoading(true);
    setError(null);
    try {
      const cleaned = (target ?? '').trim();
      const url = cleaned ? `/api/ip?ip=${encodeURIComponent(cleaned)}` : '/api/ip';
      const resp = await fetch(url);
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || 'Gagal membaca informasi IP.');
      }
      const json = (await resp.json()) as IpLookupResult;
      setInfo(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memeriksa alamat IP.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runLookup('');
  }, [runLookup]);

  return (
    <div className="space-y-5" data-testid="cekip-view">
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void runLookup(query);
          }}
          placeholder="Kosongkan untuk IP sendiri, atau ketik 8.8.8.8 / domain"
          data-testid="cekip-input"
          className="flex-1 glass-input rounded-xl px-4 py-3 text-sm font-mono"
        />
        <button
          type="button"
          onClick={() => void runLookup(query)}
          disabled={loading}
          className="min-h-[46px] px-5 rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          <span>Cek IP</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-[#e86f7c]/12 border border-[#e86f7c]/35 px-4 py-3 text-xs text-[#ffd2d7]">
          {error}
        </div>
      )}

      {info && (
        <div className="space-y-3 animate-xz-fade" data-testid="cekip-result">
          <div className="rounded-2xl glass-panel p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#7fb0ee]">
                {info.type} · {info.countryCode || '—'}
              </div>
              <div className="font-mono text-2xl font-bold text-white break-all mt-1">{info.ip}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(info.ip).catch(() => undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
              aria-label="Salin alamat IP"
              className="min-w-[44px] min-h-[44px] rounded-xl glass-btn-secondary flex items-center justify-center shrink-0"
            >
              {copied ? <Check className="w-4 h-4 text-[#49c496]" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          <div className="neu-well rounded-2xl divide-y divide-white/[0.06] text-xs">
            {[
              ['Negara', info.country || '—'],
              ['Kota / Wilayah', [info.city, info.region].filter(Boolean).join(', ') || '—'],
              ['ISP', info.isp || '—'],
              ['Organisasi', info.org || '—'],
              ['ASN', info.asn || '—'],
              ['Zona Waktu', info.timezone || '—'],
              [
                'Koordinat',
                info.latitude !== null && info.longitude !== null
                  ? `${info.latitude.toFixed(4)}, ${info.longitude.toFixed(4)}`
                  : '—',
              ],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-[#8c97aa] shrink-0">{k}</span>
                <span className="font-mono text-white text-right break-all">{v}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================== 4. INSPECT CODE WEB ==================== */
interface InspectWebResponse {
  url: string;
  finalUrl: string;
  status: number;
  elapsedMs: number;
  sizeBytes: number;
  headers: Record<string, string>;
  html: string;
}

export function InspectWebTool() {
  const [url, setUrl] = useState('https://example.com');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InspectWebResponse | null>(null);
  const [tab, setTab] = useState<'summary' | 'security' | 'headers' | 'source'>('summary');
  const [filter, setFilter] = useState('');
  const [copied, setCopied] = useState(false);

  const runInspect = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Masukkan URL website (http/https).');
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const resp = await fetch(`/api/inspect?url=${encodeURIComponent(trimmed)}`);
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || 'Gagal mengambil kode website.');
      }
      const json = (await resp.json()) as InspectWebResponse;
      setResult(json);
      setTab('summary');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memeriksa website.');
    } finally {
      setLoading(false);
    }
  };

  const summary: HtmlInspectSummary | null = useMemo(
    () => (result ? extractHtmlSummary(result.html, result.headers) : null),
    [result]
  );

  const filteredSource = useMemo(() => {
    if (!result) return '';
    if (!filter.trim()) return result.html;
    const q = filter.toLowerCase();
    return result.html
      .split('\n')
      .filter((line) => line.toLowerCase().includes(q))
      .join('\n');
  }, [result, filter]);

  const handleDownloadSource = () => {
    if (!result) return;
    const blob = new Blob([result.html], { type: 'text/plain;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = 'source-inspect.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  };

  return (
    <div className="space-y-4" data-testid="inspectweb-view">
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void runInspect();
          }}
          placeholder="https://contoh.com"
          data-testid="inspectweb-input"
          className="flex-1 glass-input rounded-xl px-4 py-3 text-sm font-mono"
        />
        <button
          type="button"
          onClick={() => void runInspect()}
          disabled={loading}
          data-testid="inspectweb-submit"
          className="min-h-[46px] px-5 rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          <span>Inspect</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-[#e86f7c]/12 border border-[#e86f7c]/35 px-4 py-3 text-xs text-[#ffd2d7]">
          {error}
        </div>
      )}

      {result && summary && (
        <div className="space-y-4 animate-xz-fade" data-testid="inspectweb-result">
          <div className="grid grid-cols-3 gap-2 text-xs font-mono">
            <div className="neu-well rounded-xl p-3">
              <div className="text-[#8c97aa]">Status</div>
              <div className={`text-sm font-bold mt-0.5 ${result.status < 400 ? 'text-[#49c496]' : 'text-[#e86f7c]'}`}>
                HTTP {result.status}
              </div>
            </div>
            <div className="neu-well rounded-xl p-3">
              <div className="text-[#8c97aa]">Waktu</div>
              <div className="text-sm font-bold text-white mt-0.5 tabular-nums">{result.elapsedMs} ms</div>
            </div>
            <div className="neu-well rounded-xl p-3">
              <div className="text-[#8c97aa]">Ukuran</div>
              <div className="text-sm font-bold text-white mt-0.5 tabular-nums">
                {(result.sizeBytes / 1024).toFixed(1)} KB
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl neu-pill-track text-xs">
            {(
              [
                ['summary', 'Info'],
                ['security', 'Aman'],
                ['headers', 'Header'],
                ['source', 'HTML'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`min-h-[38px] rounded-lg font-semibold transition-colors ${
                  tab === k ? 'bg-[#f1f5fb] text-[#0b0f17]' : 'text-[#9aa7bc] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'summary' && (
            <div className="space-y-3">
              <div className="neu-well rounded-2xl divide-y divide-white/[0.06] text-xs">
                <div className="px-4 py-3 flex justify-between gap-3">
                  <span className="text-[#8c97aa] shrink-0">Title</span>
                  <span className="text-white text-right break-words">{summary.title}</span>
                </div>
                <div className="px-4 py-3 flex justify-between gap-3">
                  <span className="text-[#8c97aa] shrink-0">Deskripsi</span>
                  <span className="text-white text-right break-words">{summary.description || '—'}</span>
                </div>
                <div className="px-4 py-3 flex justify-between gap-3">
                  <span className="text-[#8c97aa] shrink-0">Bahasa / Charset</span>
                  <span className="font-mono text-white">{summary.lang} / {summary.charset}</span>
                </div>
                <div className="px-4 py-3 flex justify-between gap-3">
                  <span className="text-[#8c97aa] shrink-0">URL Final</span>
                  <span className="font-mono text-[#7fb0ee] text-right break-all">{result.finalUrl}</span>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center text-xs">
                {[
                  ['Script', summary.scriptsCount],
                  ['CSS', summary.stylesheetsCount],
                  ['Link', summary.linksCount],
                  ['Gambar', summary.imagesCount],
                ].map(([label, count]) => (
                  <div key={String(label)} className="neu-well rounded-xl p-3">
                    <div className="font-mono text-base font-bold text-white tabular-nums">{count}</div>
                    <div className="text-[11px] text-[#8f9eb6]">{label}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'security' && (
            <div className="rounded-2xl glass-panel divide-y divide-white/[0.06] text-xs">
              {summary.securityHeaders.map((chk) => (
                <div key={chk.key} className="px-4 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-white">{chk.name}</div>
                    {chk.value && <div className="text-[11px] font-mono text-[#8f9eb6] break-all mt-0.5">{chk.value}</div>}
                  </div>
                  {chk.present ? (
                    <ShieldCheck className="w-4 h-4 text-[#49c496] shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-[#e8a86f] shrink-0" />
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'headers' && (
            <div className="rounded-2xl glass-panel divide-y divide-white/[0.06] max-h-80 overflow-y-auto text-xs font-mono">
              {Object.entries(result.headers).map(([k, v]) => (
                <div key={k} className="px-4 py-2.5">
                  <div className="text-[#7fb0ee]">{k}</div>
                  <div className="text-white break-all mt-0.5">{v}</div>
                </div>
              ))}
            </div>
          )}

          {tab === 'source' && (
            <div className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter baris kode HTML..."
                  className="flex-1 glass-input rounded-xl px-3.5 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(result.html).catch(() => undefined);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                  aria-label="Salin kode HTML"
                  className="min-w-[40px] rounded-xl glass-btn-secondary flex items-center justify-center"
                >
                  {copied ? <Check className="w-4 h-4 text-[#49c496]" /> : <Copy className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSource}
                  aria-label="Simpan sebagai file txt/html"
                  className="min-w-[40px] rounded-xl glass-btn-secondary flex items-center justify-center"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
              <pre className="rounded-2xl neu-well p-4 text-[11px] font-mono text-[#dce5f3] whitespace-pre-wrap break-all max-h-80 overflow-auto">
                {filteredSource || 'Tidak ada baris yang cocok.'}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
