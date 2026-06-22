// Crude PNG decoder to compute pixel variance — tells us whether the
// headless screenshot contains real rendered content or is blank/solid.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

function readPNG(path) {
  const buf = readFileSync(path);
  // signature
  let o = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o); o += 4;
    const type = buf.toString("ascii", o, o + 4); o += 4;
    const data = buf.subarray(o, o + len); o += len + 4;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
  }
  const raw = inflateSync(Buffer.concat(idat));
  return { width, height, bitDepth, colorType, raw };
}

function unfilter(raw, width, height, bpp) {
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const f = raw[p++];
    const line = raw.subarray(p, p + stride); p += stride;
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0; // left
      const b = prev[x]; // up
      const c = x >= bpp ? prev[x - bpp] : 0; // up-left
      let v = line[x];
      if (f === 1) v = (v + a) & 255;
      else if (f === 2) v = (v + b) & 255;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const pr = Math.abs(a + b - c);
        v = (v + (
          Math.abs(a - c) <= pr && Math.abs(b - c) <= pr ? a :
          Math.abs(a - c) <= Math.abs(b - c) ? a : b
        )) & 255;
      }
      cur[x] = v;
    }
    cur.copy(out, y * stride);
    prev = cur;
  }
  return out;
}

const path = process.argv[2] || "/tmp/nova-shot.png";
const { width, height, colorType, raw } = readPNG(path);
const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 4;
const px = unfilter(raw, width, height, bpp);

// sample center band where the robot/hero should be
let sum = 0, sum2 = 0, n = 0;
for (let i = 0; i < px.length; i += bpp) {
  const lum = (px[i] + px[i + 1] + px[i + 2]) / 3;
  sum += lum; sum2 += lum * lum; n++;
}
const mean = sum / n;
const variance = sum2 / n - mean * mean;
const std = Math.sqrt(Math.max(0, variance));

// count "bright" pixels (glow/text/robot) and distinct accent-ish pixels
let bright = 0;
for (let i = 0; i < px.length; i += bpp) {
  if (px[i] + px[i + 1] + px[i + 2] > 360) bright++;
}

console.log(`file:     ${path}`);
console.log(`size:     ${width}x${height}  colorType=${colorType}`);
console.log(`mean:     ${mean.toFixed(1)} / 255`);
console.log(`std:      ${std.toFixed(1)}  (higher = more visual content)`);
console.log(`bright:   ${((bright / n) * 100).toFixed(2)}% of pixels`);
console.log(std < 6 && bright / n < 0.005 ? "=> looks BLANK/SOLID" : "=> contains RENDERED CONTENT");
