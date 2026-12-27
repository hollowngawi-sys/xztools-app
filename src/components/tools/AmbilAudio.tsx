import { useEffect, useState } from 'react';
import { AudioLines, Download, Film } from 'lucide-react';
import { extractAudioFromVideoFile, formatBytes, formatDuration } from '../../utils/audioWav';

export function AmbilAudio() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<{
    durationSec: number;
    sampleRate: number;
    channels: number;
    size: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const handlePickMp4 = async (selected: File | undefined) => {
    if (!selected) return;
    if (!selected.type.startsWith('video/') && !/\.mp4$/i.test(selected.name)) {
      setError('Hanya menerima file video MP4 (tidak perlu mengirim file audio terpisah).');
      return;
    }

    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setMeta(null);
    setFile(selected);
    setError(null);
    setLoading(true);

    try {
      const extracted = await extractAudioFromVideoFile(selected);
      const url = URL.createObjectURL(extracted.blob);
      setAudioUrl(url);
      setMeta({
        durationSec: extracted.durationSec,
        sampleRate: extracted.sampleRate,
        channels: extracted.channels,
        size: extracted.blob.size,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? `Gagal mengambil audio dari video: ${err.message}`
          : 'Track audio tidak ditemukan di dalam file MP4 ini.'
      );
    } finally {
      setLoading(false);
    }
  };

  const outName = file ? `${file.name.replace(/\.[^.]+$/, '')}-audio.wav` : 'audio-ekstrak.wav';

  return (
    <div className="space-y-5" data-testid="ambil-audio-view">
      <p className="text-sm text-[#9aa4b4] leading-relaxed">
        Cukup kirim <strong className="text-white">file video MP4</strong>. Sistem langsung mengekstrak audio murni yang dipakai di dalam video tersebut ke format WAV bersih tanpa mencampur file audio lain.
      </p>

      {/* Single MP4-only picker (NO audio file input) */}
      <label className="block rounded-2xl border border-dashed border-white/22 bg-white/[0.03] hover:bg-white/[0.06] p-7 text-center cursor-pointer transition-colors">
        <input
          type="file"
          accept="video/mp4,video/*"
          data-testid="ambil-audio-mp4-input"
          className="hidden"
          onChange={(e) => void handlePickMp4(e.target.files?.[0])}
        />
        <Film className="w-8 h-8 mx-auto text-[#c8d4e8]" />
        <div className="mt-3 text-sm font-semibold text-white">
          {file ? file.name : 'Pilih File Video MP4'}
        </div>
        <div className="mt-1 text-xs text-[#7f8ba0]">
          {file ? formatBytes(file.size) : 'Audio asli akan langsung diambil dari video'}
        </div>
      </label>

      {loading && (
        <div className="rounded-xl glass-panel px-4 py-3 text-sm text-[#d4dceb] flex items-center gap-3">
          <AudioLines className="w-4 h-4 animate-pulse text-[#7aa7e0]" />
          <span>Mengekstrak track audio dari MP4...</span>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl bg-[#e86f7c]/12 border border-[#e86f7c]/35 px-4 py-3 text-xs text-[#ffd2d7]">
          {error}
        </div>
      )}

      {audioUrl && meta && (
        <div className="rounded-2xl glass-panel p-5 space-y-4 animate-xz-fade">
          <div className="flex items-center justify-between text-xs font-mono text-[#9aa4b4] tabular-nums">
            <span>Durasi: {formatDuration(meta.durationSec)}</span>
            <span>{Math.round(meta.sampleRate / 1000)} kHz · {meta.channels}ch · {formatBytes(meta.size)}</span>
          </div>
          <audio src={audioUrl} controls className="w-full" />
          <a
            href={audioUrl}
            download={outName}
            className="w-full min-h-[48px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Unduh Audio ({outName})</span>
          </a>
        </div>
      )}
    </div>
  );
}
