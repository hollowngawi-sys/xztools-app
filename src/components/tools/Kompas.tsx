import { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, RotateCw } from 'lucide-react';
import {
  getCardinalDirection,
  normalizeHeading,
  resolveDeviceHeading,
  smoothCompassAngle,
} from '../../utils/compass';

interface DeviceOrientationEventExtended extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

export function Kompas() {
  const [heading, setHeading] = useState(0);
  const [dialRotation, setDialRotation] = useState(0);
  const [sensorActive, setSensorActive] = useState(false);
  const [sensorMessage, setSensorMessage] = useState<string>(
    'Aktifkan sensor kompas lalu pegang perangkat sejajar lantai untuk arah paling akurat.'
  );
  const [needsPermission, setNeedsPermission] = useState(false);
  const unwrappedRef = useRef(0);
  const receivedEventRef = useRef(false);

  const handleOrientation = useCallback((ev: DeviceOrientationEventExtended) => {
    const screenAngle =
      typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : 0;
    const resolved = resolveDeviceHeading({
      webkitCompassHeading: ev.webkitCompassHeading ?? null,
      alpha: ev.alpha ?? null,
      absolute: ev.absolute,
      screenAngle,
    });
    if (resolved === null) return;
    receivedEventRef.current = true;
    const nextUnwrapped = smoothCompassAngle(unwrappedRef.current, resolved);
    unwrappedRef.current = nextUnwrapped;
    setHeading(normalizeHeading(resolved));
    // Dial rotates opposite to heading so North (U) points toward real magnetic North
    setDialRotation(-nextUnwrapped);
    setSensorActive(true);
    setSensorMessage(
      ev.absolute || typeof ev.webkitCompassHeading === 'number'
        ? 'Sensor absolut aktif. Jauhkan dari benda logam atau magnet.'
        : 'Sensor orientasi relatif aktif. Putar ponsel membentuk angka 8 untuk kalibrasi.'
    );
  }, []);

  const attachListeners = useCallback(() => {
    const hasAbsolute = 'ondeviceorientationabsolute' in window;
    if (hasAbsolute) {
      window.addEventListener(
        'deviceorientationabsolute' as unknown as keyof WindowEventMap,
        handleOrientation as unknown as EventListener,
        true
      );
    }
    window.addEventListener('deviceorientation', handleOrientation as EventListener, true);

    const timer = window.setTimeout(() => {
      if (!receivedEventRef.current) {
        setSensorMessage(
          'Perangkat atau browser desktop ini tidak mengirim data sensor magnetometer. Kompas akan berjalan otomatis saat dibuka di smartphone.'
        );
      }
    }, 1800);

    return () => {
      window.clearTimeout(timer);
      if (hasAbsolute) {
        window.removeEventListener(
          'deviceorientationabsolute' as unknown as keyof WindowEventMap,
          handleOrientation as unknown as EventListener,
          true
        );
      }
      window.removeEventListener('deviceorientation', handleOrientation as EventListener, true);
    };
  }, [handleOrientation]);

  useEffect(() => {
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DevOrient?.requestPermission === 'function') {
      setNeedsPermission(true);
      setSensorMessage('Ketuk tombol Aktifkan Kompas untuk mengizinkan akses sensor arah.');
      return;
    }
    return attachListeners();
  }, [attachListeners]);

  const requestSensorPermission = async () => {
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    try {
      const res = await DevOrient.requestPermission?.();
      if (res === 'granted') {
        setNeedsPermission(false);
        attachListeners();
      } else {
        setSensorMessage('Izin sensor ditolak. Aktifkan Motion & Orientation di pengaturan browser.');
      }
    } catch {
      setSensorMessage('Gagal meminta izin sensor kompas.');
    }
  };

  const cardinal = getCardinalDirection(heading);
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5);

  return (
    <div className="space-y-5" data-testid="kompas-view">
      {/* Numeric Readout */}
      <div className="text-center space-y-1">
        <div className="font-display text-5xl font-bold text-white tabular-nums">
          {Math.round(heading)}°
        </div>
        <div className="text-sm font-medium text-[#7aa7e0] tracking-wide">
          {cardinal.code} · {cardinal.label}
        </div>
      </div>

      {/* Precision Liquid Glass Dial */}
      <div className="flex items-center justify-center py-2">
        <div className="relative w-72 h-72 rounded-full glass-panel-sharp flex items-center justify-center">
          {/* Fixed top reference lubber line */}
          <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-1 h-5 rounded-full bg-[#e86f7c] z-20" />

          {/* Rotating compass rose */}
          <svg
            viewBox="0 0 260 260"
            className="w-[92%] h-[92%] transition-transform duration-100 ease-out will-change-transform"
            style={{ transform: `rotate(${dialRotation}deg)` }}
          >
            <circle
              cx="130"
              cy="130"
              r="116"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="1"
            />
            {ticks.map((deg) => {
              const isCardinal = deg % 90 === 0;
              const isMajor = deg % 30 === 0;
              const rad = ((deg - 90) * Math.PI) / 180;
              const r1 = isCardinal ? 96 : isMajor ? 102 : 108;
              const r2 = 116;
              return (
                <line
                  key={deg}
                  x1={130 + r1 * Math.cos(rad)}
                  y1={130 + r1 * Math.sin(rad)}
                  x2={130 + r2 * Math.cos(rad)}
                  y2={130 + r2 * Math.sin(rad)}
                  stroke={deg === 0 ? '#e86f7c' : isCardinal ? '#f2f5fa' : 'rgba(255,255,255,0.32)'}
                  strokeWidth={isCardinal ? 2.5 : isMajor ? 1.5 : 1}
                />
              );
            })}

            <text x="130" y="54" textAnchor="middle" fill="#e86f7c" fontSize="18" fontWeight="700" fontFamily="Plus Jakarta Sans">U</text>
            <text x="208" y="136" textAnchor="middle" fill="#e8eef7" fontSize="16" fontWeight="600" fontFamily="Plus Jakarta Sans">T</text>
            <text x="130" y="218" textAnchor="middle" fill="#e8eef7" fontSize="16" fontWeight="600" fontFamily="Plus Jakarta Sans">S</text>
            <text x="52" y="136" textAnchor="middle" fill="#e8eef7" fontSize="16" fontWeight="600" fontFamily="Plus Jakarta Sans">B</text>

            {/* North pointer */}
            <polygon points="130,68 122,130 138,130" fill="#e86f7c" />
            {/* South pointer */}
            <polygon points="130,192 122,130 138,130" fill="rgba(232,238,247,0.45)" />
            <circle cx="130" cy="130" r="6" fill="#f2f5fa" />
          </svg>
        </div>
      </div>

      {needsPermission && (
        <button
          type="button"
          onClick={() => void requestSensorPermission()}
          className="w-full min-h-[48px] rounded-xl glass-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Compass className="w-4 h-4" />
          <span>Aktifkan Sensor Kompas</span>
        </button>
      )}

      <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 flex items-start gap-3 text-xs leading-relaxed text-[#9aa4b4]">
        <RotateCw className={`w-4 h-4 shrink-0 mt-0.5 ${sensorActive ? 'text-[#49c496]' : 'text-[#7aa7e0]'}`} />
        <span>{sensorMessage}</span>
      </div>
    </div>
  );
}
