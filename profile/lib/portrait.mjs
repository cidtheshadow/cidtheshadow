import sharp from "sharp";

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r, g, b) {
  const toHex = (n) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Interpolates a 5-stop hex palette into 7 evenly spaced hex shades.
 */
export function buildSevenShades(fiveShades) {
  const rgbStops = fiveShades.map(hexToRgb);
  const result = [];
  for (let i = 0; i < 7; i++) {
    const t = (i / 6) * (rgbStops.length - 1);
    const lo = Math.floor(t);
    const hi = Math.min(rgbStops.length - 1, lo + 1);
    const frac = t - lo;
    const r = rgbStops[lo][0] + (rgbStops[hi][0] - rgbStops[lo][0]) * frac;
    const g = rgbStops[lo][1] + (rgbStops[hi][1] - rgbStops[lo][1]) * frac;
    const b = rgbStops[lo][2] + (rgbStops[hi][2] - rgbStops[lo][2]) * frac;
    result.push(rgbToHex(r, g, b));
  }
  return result;
}

/**
 * Locates the face via skin-tone centroid in the upper portrait region,
 * crops tightly around the head & glasses, enhances local contrast, and
 * returns a 40x40 matrix of levels:
 *   0 = background / empty square
 *   1..7 = 7 portrait luminance levels (darkest=1 .. brightest=7)
 */
export async function extractPortraitGrid(photoPath, size = 40) {
  const base = sharp(photoPath).rotate();
  const { data: rgbData, info } = await base.raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: ch } = info;

  // Find skin-tone centroid in upper-center portrait area (avoids warm background edges)
  let sumX = 0;
  let sumY = 0;
  let count = 0;
  const minX = Math.round(w * 0.28);
  const maxX = Math.round(w * 0.72);
  const minY = h > w * 1.1 ? Math.round(h * 0.1) : 0;
  const maxY = h > w * 1.1 ? Math.round(h * 0.36) : h;
  for (let y = minY; y < maxY; y++) {
    for (let x = minX; x < maxX; x++) {
      const i = (y * w + x) * ch;
      const r = rgbData[i];
      const g = rgbData[i + 1];
      const b = rgbData[i + 2];
      if (r > 95 && g > 40 && b > 20 && r > g && r > b && r - g > 15 && r - b > 20) {
        sumX += x;
        sumY += y;
        count++;
      }
    }
  }

  const side = Math.round(Math.min(w, h) * 0.31);
  let left = Math.round((w - side) / 2);
  let top = Math.round((maxY - side) / 2);

  if (count > 300) {
    const faceCx = sumX / count;
    const faceCy = sumY / count;
    left = Math.max(0, Math.min(w - side, Math.round(faceCx - side * 0.52)));
    top = Math.max(0, Math.min(h - side, Math.round(faceCy - side * 0.52)));
  }

  const { data } = await sharp(photoPath)
    .rotate()
    .extract({ left, top, width: side, height: side })
    .resize(size, size, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .grayscale()
    .normalize()
    .linear(1.22, -16)
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Head + neck/collar silhouette mask so busy background becomes empty squares
  const grid = [];
  const cx = size * 0.48;
  const cy = size * 0.45;

  for (let y = 0; y < size; y++) {
    const row = [];
    for (let x = 0; x < size; x++) {
      const luma = data[y * size + x];
      const dx = (x - cx) / (size * 0.38);
      const dy = (y - cy) / (size * 0.42);
      const inHead = dx * dx + dy * dy <= 1.0;

      const neckDx = (x - size * 0.46) / (size * 0.24);
      const inNeck = y >= size * 0.72 && y <= size * 0.96 && Math.abs(neckDx) <= 1.0;

      const shoulderDx = (x - size * 0.48) / (size * 0.43);
      const inShoulders = y >= size * 0.85 && Math.abs(shoulderDx) <= 1.0;

      if (!inHead && !inNeck && !inShoulders) {
        row.push(0);
        continue;
      }

      // Quantize 0..255 into 1..7 (1 = darkest, 7 = brightest)
      const level = Math.min(7, Math.max(1, Math.floor((luma / 256) * 7) + 1));
      row.push(level);
    }
    grid.push(row);
  }

  return grid;
}
