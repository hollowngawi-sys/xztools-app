export interface DeviceSpecs {
  device: string;
  androidOrOs: string;
  ram: string;
  resolution: string;
  platformLabel: string;
}

export function parseDeviceFromUserAgent(uaRaw: string, options?: {
  modelHint?: string;
  platformHint?: string;
  platformVersionHint?: string;
  deviceMemory?: number;
  screenWidth?: number;
  screenHeight?: number;
  dpr?: number;
}): DeviceSpecs {
  const ua = uaRaw || '';
  let device = options?.modelHint?.trim() || '';
  let androidOrOs = 'Tidak terdeteksi';
  let platformLabel = 'Web Browser';

  const androidMatch = ua.match(/Android\s+([0-9]+(?:\.[0-9]+)*)/i);
  const iosMatch = ua.match(/(?:iPhone OS|CPU OS)\s+([0-9]+_[0-9]+(?:_[0-9]+)?)/i);
  const winMatch = ua.match(/Windows NT\s+([0-9]+\.[0-9]+)/i);
  const macMatch = ua.match(/Mac OS X\s+([0-9]+[_0-9]*)/i);
  const crosMatch = ua.match(/CrOS/i);
  const linuxMatch = ua.match(/Linux/i);

  if (androidMatch) {
    androidOrOs = `Android ${androidMatch[1]}`;
    platformLabel = 'Android';
    if (!device) {
      const buildMatch = ua.match(/Android\s+[0-9.]+;\s*(?:[^;]*;\s*)?([^;)]+?)\s*(?:Build\/|\))/i);
      if (buildMatch && buildMatch[1]) {
        const candidate = buildMatch[1].trim();
        if (candidate && !/^K$/i.test(candidate) && !/^wv$/i.test(candidate) && !/^Mobile$/i.test(candidate)) {
          device = candidate;
        }
      }
      if (!device) device = 'Android Device';
    }
  } else if (iosMatch) {
    const ver = iosMatch[1].replace(/_/g, '.');
    androidOrOs = `iOS ${ver}`;
    platformLabel = 'iOS';
    if (!device) {
      if (/iPad/i.test(ua)) device = 'Apple iPad';
      else if (/iPhone/i.test(ua)) device = 'Apple iPhone';
      else device = 'Apple iOS Device';
    }
  } else if (winMatch) {
    const nt = winMatch[1];
    if (options?.platformVersionHint) {
      const major = parseInt(options.platformVersionHint.split('.')[0], 10);
      androidOrOs = major >= 13 ? 'Windows 11' : 'Windows 10';
    } else {
      androidOrOs = nt === '10.0' ? 'Windows 10/11' : `Windows NT ${nt}`;
    }
    platformLabel = 'Desktop';
    if (!device) device = 'PC Windows';
  } else if (macMatch) {
    androidOrOs = `macOS ${macMatch[1].replace(/_/g, '.')}`;
    platformLabel = 'Desktop';
    if (!device) device = 'Apple Mac';
  } else if (crosMatch) {
    androidOrOs = 'ChromeOS';
    platformLabel = 'Desktop';
    if (!device) device = 'Chromebook';
  } else if (linuxMatch) {
    androidOrOs = 'Linux';
    platformLabel = 'Desktop';
    if (!device) device = 'Linux Workstation';
  } else if (!device) {
    device = options?.platformHint || 'Perangkat Web';
  }

  let ram = 'Disembunyikan browser';
  if (typeof options?.deviceMemory === 'number' && Number.isFinite(options.deviceMemory) && options.deviceMemory > 0) {
    ram = `${options.deviceMemory} GB`;
  }

  let resolution = 'Tidak tersedia';
  if (options?.screenWidth && options?.screenHeight) {
    const dpr = options.dpr && options.dpr > 0 ? options.dpr : 1;
    const physW = Math.round(options.screenWidth * dpr);
    const physH = Math.round(options.screenHeight * dpr);
    resolution =
      dpr > 1
        ? `${options.screenWidth} × ${options.screenHeight} (${physW}×${physH})`
        : `${options.screenWidth} × ${options.screenHeight}`;
  }

  return {
    device,
    androidOrOs,
    ram,
    resolution,
    platformLabel,
  };
}

export async function collectRuntimeDeviceSpecs(): Promise<DeviceSpecs> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    userAgentData?: {
      platform?: string;
      getHighEntropyValues?: (hints: string[]) => Promise<{
        model?: string;
        platform?: string;
        platformVersion?: string;
      }>;
    };
  };

  let modelHint: string | undefined;
  let platformHint: string | undefined;
  let platformVersionHint: string | undefined;

  if (nav?.userAgentData?.getHighEntropyValues) {
    try {
      const high = await nav.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion']);
      if (high.model) modelHint = high.model;
      if (high.platform) platformHint = high.platform;
      if (high.platformVersion) platformVersionHint = high.platformVersion;
    } catch {
      // Browser may deny high entropy hints; fallback to UA parser gracefully.
    }
  }

  const base = parseDeviceFromUserAgent(ua, {
    modelHint,
    platformHint: platformHint || nav?.userAgentData?.platform,
    platformVersionHint,
    deviceMemory: nav?.deviceMemory,
    screenWidth: typeof window !== 'undefined' ? window.screen.width : undefined,
    screenHeight: typeof window !== 'undefined' ? window.screen.height : undefined,
    dpr: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
  });

  if (platformHint === 'Android' && platformVersionHint) {
    const major = platformVersionHint.split('.')[0];
    if (major && Number(major) > 0) {
      base.androidOrOs = `Android ${platformVersionHint.replace(/\.0\.0$/, '')}`;
    }
  }

  return base;
}
