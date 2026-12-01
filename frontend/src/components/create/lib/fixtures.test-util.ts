/** Tiny hand-built image files for the wizard tests (headers only; pixels are never decoded). */

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

function chunk(type: string, data: number[]): number[] {
  return [...be32(data.length), ...ascii(type), ...data, 0, 0, 0, 0]; // CRC not checked by the header rules
}

export function png(w: number, h: number, opts: { text?: string; pad?: number } = {}): Uint8Array {
  const ihdr = [...be32(w), ...be32(h), 8, 6, 0, 0, 0];
  return Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", ihdr),
    ...(opts.text ? chunk("tEXt", ascii(`Comment\0${opts.text}`)) : []),
    ...chunk("IDAT", Array.from({ length: opts.pad ?? 4 }, (_, i) => i & 255)),
    ...chunk("IEND", []),
  ]);
}

export function jpeg(w: number, h: number, opts: { exif?: boolean } = {}): Uint8Array {
  const seg = (m: number, data: number[]) => [0xff, m, ((data.length + 2) >> 8) & 255, (data.length + 2) & 255, ...data];
  return Uint8Array.from([
    0xff, 0xd8,
    ...seg(0xe0, [...ascii("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...(opts.exif ? seg(0xe1, [...ascii("Exif"), 0, 0, ...ascii("GPS 41.0N 29.0E")]) : []),
    ...seg(0xc0, [8, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 1, 1, 0x11, 0]),
    ...seg(0xda, [1, 1, 0, 0, 0x3f, 0]),
    0x12, 0x34,
    0xff, 0xd9,
  ]);
}

export const svg = (body = '<rect width="10" height="10" fill="#c33"/>') =>
  new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${body}</svg>`);
