export function normalizeHeading(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/**
 * Computes shortest angular delta in (-180, 180] so compass needle never spins the long way around 359° -> 0°.
 */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  const diff = ((toDeg - fromDeg + 540) % 360) - 180;
  return diff === -180 ? 180 : diff;
}

/**
 * Instant unwrapped angle progression (kept deterministic for unit checks and calibration).
 */
export function smoothCompassAngle(prevUnwrapped: number, targetHeading: number): number {
  const currentNorm = normalizeHeading(prevUnwrapped);
  const nextNorm = normalizeHeading(targetHeading);
  return prevUnwrapped + shortestAngleDelta(currentNorm, nextNorm);
}

/**
 * Damped circular low-pass smoothing with deadband to stop random magnetometer jitter & spinning.
 */
export function dampCompassAngle(
  prevUnwrapped: number,
  targetHeading: number,
  factor = 0.14,
  deadbandDeg = 0.6
): number {
  if (!Number.isFinite(targetHeading)) return prevUnwrapped;
  const currentNorm = normalizeHeading(prevUnwrapped);
  const nextNorm = normalizeHeading(targetHeading);
  const delta = shortestAngleDelta(currentNorm, nextNorm);
  if (Math.abs(delta) < deadbandDeg) return prevUnwrapped;
  const clampedFactor = Math.max(0.04, Math.min(1, factor));
  return prevUnwrapped + delta * clampedFactor;
}

export function getCardinalDirection(deg: number): {
  code: string;
  label: string;
} {
  const h = normalizeHeading(deg);
  const sectors: Array<{ code: string; label: string }> = [
    { code: 'U', label: 'Utara' },
    { code: 'TL', label: 'Timur Laut' },
    { code: 'T', label: 'Timur' },
    { code: 'TG', label: 'Tenggara' },
    { code: 'S', label: 'Selatan' },
    { code: 'BD', label: 'Barat Daya' },
    { code: 'B', label: 'Barat' },
    { code: 'BL', label: 'Barat Laut' },
  ];
  const idx = Math.round(h / 45) % 8;
  return sectors[idx];
}

/**
 * Converts DeviceOrientationEvent reading to clockwise compass heading relative to Magnetic/True North.
 */
export function resolveDeviceHeading(params: {
  webkitCompassHeading?: number | null;
  alpha?: number | null;
  absolute?: boolean;
  screenAngle?: number;
}): number | null {
  const screenAngle = Number.isFinite(params.screenAngle) ? (params.screenAngle as number) : 0;

  if (
    typeof params.webkitCompassHeading === 'number' &&
    Number.isFinite(params.webkitCompassHeading) &&
    params.webkitCompassHeading >= 0
  ) {
    return normalizeHeading(params.webkitCompassHeading + screenAngle);
  }

  if (typeof params.alpha === 'number' && Number.isFinite(params.alpha)) {
    // Standard W3C: alpha increases counter-clockwise from North; heading = (360 - alpha) + screen orientation compensation.
    return normalizeHeading(360 - params.alpha + screenAngle);
  }

  return null;
}
