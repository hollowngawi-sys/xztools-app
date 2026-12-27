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

export function smoothCompassAngle(prevUnwrapped: number, targetHeading: number): number {
  const currentNorm = normalizeHeading(prevUnwrapped);
  const nextNorm = normalizeHeading(targetHeading);
  return prevUnwrapped + shortestAngleDelta(currentNorm, nextNorm);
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

  if (typeof params.webkitCompassHeading === 'number' && Number.isFinite(params.webkitCompassHeading)) {
    return normalizeHeading(params.webkitCompassHeading + screenAngle);
  }

  if (typeof params.alpha === 'number' && Number.isFinite(params.alpha)) {
    // Standard W3C: alpha increases counter-clockwise from North; heading = (360 - alpha) + screen orientation compensation.
    return normalizeHeading(360 - params.alpha + screenAngle);
  }

  return null;
}
