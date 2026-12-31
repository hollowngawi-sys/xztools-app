/**
 * Smart Portrait-Safe Client-Side Background Removal Engine.
 * Zero paid API, zero external WASM downloads.
 *
 * Key safeguards so people/subjects do NOT get accidentally erased:
 * 1. Multi-patch border clustering (top, left, right edges; avoids legs touching bottom).
 * 2. Sobel edge gradient barrier stops flood-fill from bleeding across hair/shirt/shoulder contours.
 * 3. Optional YCbCr skin-tone shield protects faces, necks, hands, and arms.
 * 4. Optional center portrait silhouette shield tightens removal tolerance inside the subject region.
 * 5. Connected foreground hole-fill + soft edge feathering removes pinholes and stair-step halos.
 */

export interface BgRemovalOptions {
  tolerance: number; // 5..120 (recommended ~28..42)
  feather: number; // 1..40
  edgeOnly: boolean;
  protectSkin: boolean;
  edgeBarrierStrength: number; // 0..100
  subjectShield: number; // 0..100 (center portrait protection)
  customSeed?: [number, number, number] | null;
  protectMask?: Uint8Array | null; // 1 = force keep subject pixel
  eraseMask?: Uint8Array | null; // 1 = force remove background pixel
}

export function perceptualRgbDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Redmean perceptual color distance (much better than naive Euclidean RGB for clothing/skin)
  const wr = 2 + rMean / 256;
  const wg = 4;
  const wb = 2 + (255 - rMean) / 256;
  return Math.sqrt(wr * dr * dr + wg * dg * dg + wb * db * db) * 0.5;
}

export function isLikelySkinTone(r: number, g: number, b: number): boolean {
  // YCbCr skin chromaticity model covering light, medium, and dark skin tones
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  if (y < 42) return false;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return cb >= 77 && cb <= 128 && cr >= 132 && cr <= 176 && r > g * 0.92;
}

export function clusterBorderColors(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  maxClusters = 4
): Array<[number, number, number]> {
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(w / 18));
  const stepY = Math.max(1, Math.floor(h / 16));
  const push = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    samples.push([rgba[idx], rgba[idx + 1], rgba[idx + 2]]);
  };

  // Sample top border + upper 70% of left/right borders (people often touch bottom edge)
  const marginX = Math.min(3, Math.max(0, w - 1));
  const marginY = Math.min(3, Math.max(0, h - 1));
  for (let x = marginX; x < w - marginX; x += stepX) {
    push(x, marginY);
  }
  const sideMaxY = Math.max(marginY + 1, Math.floor(h * 0.72));
  for (let y = marginY; y < sideMaxY; y += stepY) {
    push(marginX, y);
    push(w - 1 - marginX, y);
  }

  if (!samples.length) return [[rgba[0], rgba[1], rgba[2]]];

  const clusters: Array<{ r: number; g: number; b: number; count: number }> = [];
  const mergeThresh = 22;

  for (const [r, g, b] of samples) {
    let matched = false;
    for (const c of clusters) {
      if (perceptualRgbDistance(r, g, b, c.r, c.g, c.b) <= mergeThresh) {
        c.r = (c.r * c.count + r) / (c.count + 1);
        c.g = (c.g * c.count + g) / (c.count + 1);
        c.b = (c.b * c.count + b) / (c.count + 1);
        c.count++;
        matched = true;
        break;
      }
    }
    if (!matched) clusters.push({ r, g, b, count: 1 });
  }

  clusters.sort((a, b) => b.count - a.count);
  return clusters.slice(0, maxClusters).map((c) => [Math.round(c.r), Math.round(c.g), Math.round(c.b)]);
}

function computeSobelEdges(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const k = i * 4;
    lum[i] = 0.299 * rgba[k] + 0.587 * rgba[k + 1] + 0.114 * rgba[k + 2];
  }
  const mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      const gx =
        -lum[i - w - 1] - 2 * lum[i - 1] - lum[i + w - 1] +
        lum[i - w + 1] + 2 * lum[i + 1] + lum[i + w + 1];
      const gy =
        -lum[i - w - 1] - 2 * lum[i - w] - lum[i - w + 1] +
        lum[i + w - 1] + 2 * lum[i + w] + lum[i + w + 1];
      mag[i] = Math.min(255, Math.sqrt(gx * gx + gy * gy) * 0.25);
    }
  }
  return mag;
}

/**
 * Pure segmentation function returning updated alpha channel (0..255 per pixel).
 * Runs directly on Uint8ClampedArray so it is unit-testable in Node without DOM/Canvas.
 */
export function computePortraitSafeAlpha(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  options: BgRemovalOptions
): Uint8Array {
  const total = w * h;
  const alpha = new Uint8Array(total);
  alpha.fill(255);

  const seeds = options.customSeed
    ? [options.customSeed]
    : clusterBorderColors(rgba, w, h, 4);

  const edgeMap = options.edgeBarrierStrength > 0 ? computeSobelEdges(rgba, w, h) : null;
  // Lower barrier = easier to stop flood-fill at faint shoulder/hair/shirt edges
  const barrierThresh = 11 + (100 - Math.max(0, Math.min(100, options.edgeBarrierStrength))) * 0.72;
  const shieldStrength = Math.max(0, Math.min(100, options.subjectShield)) / 100;
  const baseTol = Math.max(4, options.tolerance);
  const softEdge = Math.max(2, options.feather);

  const minSeedDist = (idx: number) => {
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    let best = Infinity;
    for (let s = 0; s < seeds.length; s++) {
      const sd = seeds[s];
      const dist = perceptualRgbDistance(r, g, b, sd[0], sd[1], sd[2]);
      if (dist < best) best = dist;
    }
    return best;
  };

  // Detect if border seeds themselves are skin-colored or very dark
  const seedsAreSkin = seeds.some(([r, g, b]) => isLikelySkinTone(r, g, b));
  const seedsAvgLum =
    seeds.reduce((acc, [r, g, b]) => acc + 0.299 * r + 0.587 * g + 0.114 * b, 0) / Math.max(1, seeds.length);
  const useSkinShield = options.protectSkin && !seedsAreSkin;
  const useHairShield = options.protectSkin && seedsAvgLum > 95;

  // Per-pixel effective tolerance (tighter inside center portrait ellipse so faces, hair & shirts stay safe)
  const localTol = (x: number, y: number, idx: number): number => {
    let t = baseTol;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (shieldStrength > 0) {
      const nx = (x / Math.max(1, w - 1) - 0.5) / 0.36;
      const ny = (y / Math.max(1, h - 1) - 0.54) / 0.5;
      const distSq = nx * nx + ny * ny;
      if (distSq < 1) {
        const factor = 1 - (1 - distSq) * shieldStrength * 0.72;
        t *= Math.max(0.22, factor);
      }
    }
    if (useSkinShield && isLikelySkinTone(r, g, b)) {
      t *= 0.2;
    }
    // Preserve dark hair/clothing when background itself is bright/neutral
    if (useHairShield && lum < 55) {
      t *= 0.32;
    }
    return t;
  };

  const bgConfidence = new Uint8Array(total); // 0=fg, 1=soft, 2=bg

  if (options.edgeOnly) {
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const tryPush = (x: number, y: number, fromEdgeStrong = false) => {
      const p = y * w + x;
      if (visited[p]) return;
      if (options.protectMask && options.protectMask[p]) return;
      if (fromEdgeStrong && edgeMap && edgeMap[p] >= barrierThresh) return;

      const idx = p * 4;
      const dist = minSeedDist(idx);
      const t = localTol(x, y, idx);
      if (dist <= t + softEdge) {
        visited[p] = 1;
        if (dist <= t) {
          bgConfidence[p] = 2;
        } else {
          bgConfidence[p] = 1;
          alpha[p] = Math.round(255 * Math.max(0, Math.min(1, (dist - t) / softEdge)));
        }
        queue[tail++] = p;
      }
    };

    for (let x = 0; x < w; x++) {
      tryPush(x, 0, false);
      tryPush(x, h - 1, false);
    }
    for (let y = 0; y < h; y++) {
      tryPush(0, y, false);
      tryPush(w - 1, y, false);
    }

    while (head < tail) {
      const p = queue[head++];
      // Only expand outward from pixels solidly classified as background or weak-edge soft pixels
      if (edgeMap && edgeMap[p] >= barrierThresh && bgConfidence[p] !== 2) continue;
      const x = p % w;
      const y = (p - x) / w;
      const checkEdge = edgeMap !== null;
      if (x > 0) tryPush(x - 1, y, checkEdge);
      if (x < w - 1) tryPush(x + 1, y, checkEdge);
      if (y > 0) tryPush(x, y - 1, checkEdge);
      if (y < h - 1) tryPush(x, y + 1, checkEdge);
    }

    for (let p = 0; p < total; p++) {
      if (bgConfidence[p] === 2) alpha[p] = 0;
    }
  } else {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (options.protectMask && options.protectMask[p]) continue;
        const idx = p * 4;
        const dist = minSeedDist(idx);
        const t = localTol(x, y, idx);
        if (dist <= t) {
          alpha[p] = 0;
          bgConfidence[p] = 2;
        } else if (dist <= t + softEdge) {
          alpha[p] = Math.round(255 * ((dist - t) / softEdge));
          bgConfidence[p] = 1;
        }
      }
    }
  }

  // 2-pass 3x3 morphological hole-fill: restore isolated transparent pinholes surrounded by solid subject
  if (w > 4 && h > 4) {
    for (let pass = 0; pass < 2; pass++) {
      const filled = new Uint8Array(alpha);
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const p = row + x;
          if (alpha[p] >= 225) continue;
          let solidNeighbors = 0;
          if (alpha[p - w - 1] > 195) solidNeighbors++;
          if (alpha[p - w] > 195) solidNeighbors++;
          if (alpha[p - w + 1] > 195) solidNeighbors++;
          if (alpha[p - 1] > 195) solidNeighbors++;
          if (alpha[p + 1] > 195) solidNeighbors++;
          if (alpha[p + w - 1] > 195) solidNeighbors++;
          if (alpha[p + w] > 195) solidNeighbors++;
          if (alpha[p + w + 1] > 195) solidNeighbors++;
          if (solidNeighbors >= 5) {
            filled[p] = 255;
          }
        }
      }
      alpha.set(filled);
    }
  }

  // Apply explicit user brush masks last (always respected 100%)
  if (options.protectMask) {
    for (let p = 0; p < total; p++) {
      if (options.protectMask[p]) alpha[p] = 255;
    }
  }
  if (options.eraseMask) {
    for (let p = 0; p < total; p++) {
      if (options.eraseMask[p]) alpha[p] = 0;
    }
  }

  return alpha;
}
