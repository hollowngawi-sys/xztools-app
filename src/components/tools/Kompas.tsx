import { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, Lock, RotateCw, Target, Unlock } from 'lucide-react';
import {
  dampCompassAngle,
  getCardinalDirection,
  normalizeHeading,
  resolveDeviceHeading,
} from '../../utils/compass';

interface DeviceOrientationEventExtended extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

export function Kompas() {
  const [heading, setHeading] = useState(0);
  const [dialRotation, setDialRotation] = useState(0);
  const [sensorMode, setSensorMode] = useState<'idle' | 'absolute' | 'relative' | 'none'>('idle');
  const [locked, setLocked] = useState(false);
  const [offsetDeg, setOffsetDeg] = useState(0);
  const [needsPermission, setNeedsPermission] = useState(false);

  const targetHeadingRef = useRef<number | null>(null);
  const unwrappedRef = useRef(0);
  const lockedRef = useRef(false);
  const offsetRef = useRef(0);
  const hasAbsoluteEventRef = useRef(false);
  const receivedAnyRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastUiCommitRef = useRef(0);

  lockedRef.current = locked;
  offsetRef.current = offsetDeg;

  const handleAbsolute = useCallback((ev: DeviceOrientationEventExtended) => {
    const screenAngle =
      typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : 0;
    const resolved = resolveDeviceHeading({
      webkitCompassHeading: ev.webkitCompassHeading ?? null,
      alpha: ev.alpha ?? null,
      absolute: true,
      screenAngle,
    });
    if (resolved === null) return;
    // Lock strictly to absolute magnetometer once received so relative events never fight it
    hasAbsoluteEventRef.current = true;
    receivedAnyRef.current = true;
    if (!lockedRef.current) {
      targetHeadingRef.current = normalizeHeading(resolved - offsetRef.current);
    }
    setSensorMode('absolute');
  }, []);

  const handleRelative = useCallback((ev: DeviceOrientationEventExtended) => {
    // Ignore relative orientation completely if absolute events are active!
    if (hasAbsoluteEventRef.current) return;
    const isActuallyAbsolute =
      Boolean(ev.absolute) ||
      (typeof ev.webkitCompassHeading === 'number' && ev.webkitCompassHeading >= 0);

    const screenAngle =
      typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : 0;
    const resolved = resolveDeviceHeading({
      webkitCompassHeading: ev.webkitCompassHeading ?? null,
      alpha: ev.alpha ?? null,
      absolute: isActuallyAbsolute,
      screenAngle,
    });
    if (resolved === null) return;

    if (isActuallyAbsolute) {
      hasAbsoluteEventRef.current = true;
      setSensorMode('absolute');
    } else {
      setSensorMode('relative');
    }
    receivedAnyRef.current = true;
    if (!lockedRef.current) {
      targetHeadingRef.current = normalizeHeading(resolved - offsetRef.current);
    }
  }, []);

  const attachListeners = useCallback(() => {
    const hasAbsListener = 'ondeviceorientationabsolute' in window;
    if (hasAbsListener) {
      window.addEventListener(
        'deviceorientationabsolute' as unknown as keyof WindowEventMap,
        handleAbsolute as unknown as EventListener,
        true
      );
    }
    window.addEventListener('deviceorientation', handleRelative as EventListener, true);

    const timer = window.setTimeout(() => {
      if (!receivedAnyRef.current) {
        setSensorMode('none');
      }
    }, 1800);

    return () => {
      window.clearTimeout(timer);
      if (hasAbsListener) {
        window.removeEventListener(
          'deviceorientationabsolute' as unknown as keyof WindowEventMap,
          handleAbsolute as unknown as EventListener,
          true
        );
      }
      window.removeEventListener('deviceorientation', handleRelative as EventListener, true);
    };
  }, [handleAbsolute, handleRelative]);

  // Smooth rAF damping loop (zero CSS transition fight, zero spinning across 359° <-> 0°)
  useEffect(() => {
    const tick = (now: number) => {
      if (targetHeadingRef.current !== null && !lockedRef.current) {
        const nextUnwrapped = dampCompassAngle(unwrappedRef.current, targetHeadingRef.current, 0.14, 0.6);
        if (nextUnwrapped !== unwrappedRef.current) {
          unwrappedRef.current = nextUnwrapped;
          if (now - lastUiCommitRef.current >= 24) {
            lastUiCommitRef.current = now;
            setDialRotation(-nextUnwrapped);
            setHeading(normalizeHeading(nextUnwrapped));
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useEffect(() => {
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DevOrient?.requestPermission === 'function') {
      setNeedsPermission(true);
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
        setSensorMode('none');
      }
    } catch {
      setSensorMode('none');
    }
  };

  const handleZeroCalibrate = () => {
    if (targetHeadingRef.current === null) return;
    setOffsetDeg((prev) => normalizeHeading(prev + (targetHeadingRef.current || 0)));
    targetHeadingRef.current = 0;
    unwrappedRef.current = 0;
    setHeading(0);
    setDialRotation(0);
  };

  const handleResetOffset = () => {
    setOffsetDeg(0);
  };

  const cardinal = getCardinalDirection(heading);
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5);

  const sensorMessage =
    needsPermission
      ? 'Ketuk tombol Aktifkan Sensor Kompas untuk mengizinkan akses arah.'
      : sensorMode === 'absolute'
        ? 'Sensor magnetik absolut terkunci (stabil). Jauhkan dari benda logam atau magnet.'
        : sensorMode === 'relative'
          ? 'Mode sensor relatif aktif. Putar ponsel membentuk angka 8 agar arah magnetik terkunci.'
          : sensorMode === 'none'
            ? 'Browser atau desktop ini tidak memiliki sensor magnetometer. Kompas akan aktif otomatis di smartphone.'
            : 'Mencari sensor magnetometer perangkat...';

  return (
    <div className="space-y-5" data-testid="kompas-view">
      {/* Numeric Readout */}
      <div className="text-center space-y-1">
        <div className="font-display text-5xl font-bold text-white tabular-nums" data-testid="kompas-heading">
          {Math.round(heading)}°
        </div>
        <div className="text-sm font-medium text-[#7fb0ee] tracking-wide">
          {cardinal.code} · {cardinal.label}
          {locked && <span className="ml-2 text-[#ffd166]">(Dikunci)</span>}
        </div>
      </div>

      {/* Precision Damped Compass Dial (no CSS transition fight!) */}
      <div className="flex items-center justify-center py-2">
        <div className="relative w-72 h-72 rounded-full glass-panel-sharp flex items-center justify-center">
          <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-1.5 h-5 rounded-full bg-[#e86f7c] z-20" />
          <svg
            viewBox="0 0 260 260"
            className="w-[92%] h-[92%] will-change-transform"
            style={{ transform: `rotate(${dialRotation.toFixed(2)}deg)` }}
          >
            <circle cx="130" cy="130" r="116" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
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
            <polygon points="130,68 122,130 138,130" fill="#e86f7c" />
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

      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setLocked((l) => !l)}
          className="min-h-[44px] rounded-xl glass-btn-secondary text-xs font-semibold flex items-center justify-center gap-2"
        >
          {locked ? <Unlock className="w-4 h-4 text-[#ffd166]" /> : <Lock className="w-4 h-4" />}
          <span>{locked ? 'Lepas Kunci' : 'Kunci Arah'}</span>
        </button>
        <button
          type="button"
          onClick={offsetDeg === 0 ? handleZeroCalibrate : handleResetOffset}
          disabled={sensorMode === 'idle' || sensorMode === 'none'}
          className="min-h-[44px] rounded-xl glass-btn-secondary text-xs font-semibold flex items-center justify-center gap-2"
        >
          <Target className="w-4 h-4 text-[#7fb0ee]" />
          <span>{offsetDeg === 0 ? 'Kalibrasi 0°' : 'Reset Kalibrasi'}</span>
        </button>
      </div>

      <div className="rounded-2xl neu-well p-4 flex items-start gap-3 text-xs leading-relaxed text-[#9aa7bc]">
        <RotateCw
          className={`w-4 h-4 shrink-0 mt-0.5 ${
            sensorMode === 'absolute' ? 'text-[#49c496]' : 'text-[#7fb0ee]'
          }`}
        />
        <span>{sensorMessage}</span>
      </div>
    </div>
  );
}
