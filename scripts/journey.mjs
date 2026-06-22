// Computes the horizontal centroid of the brightest pixels (the robot) in
// each section screenshot, to prove the robot walks across the screen.
import { readdirSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

function readPNG(path) {
  const buf = readFileSync(path);
  let o = 8, w = 0, h = 0, ct = 0;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o); o += 4;
    const type = buf.toString("ascii", o, o + 4); o += 4;
    const data = buf.subarray(o, o + len); o += len + 4;
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; }
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
  }
  return { w, h, ct, raw: inflateSync(Buffer.concat(idat)) };
}
function unfilter(raw, w, h, bpp) {
  const stride = w * bpp, out = Buffer.alloc(stride * h);
  let prev = Buffer.alloc(stride), p = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[p++]; const line = raw.subarray(p, p + stride); p += stride;
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v = (v + a) & 255; else if (f === 2) v = (v + b) & 255;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (f === 4) { v = (v + (Math.abs(a - c) <= Math.abs(b - c) && Math.abs(a - c) <= Math.abs(a + b - c) ? a : b)) & 255; }
      cur[x] = v;
    }
    cur.copy(out, y * stride); prev = cur;
  }
  return out;
}

const dir = "tmp-shots";
const files = readdirSync(dir).filter((f) => f.startsWith("step-") && f.endsWith(".png")).sort();

console.log("\nsection           robot screen-X   (0%=far left, 50%=center, 100%=far right)");
console.log("─".repeat(72));
const expect = {
  "00-hero": "center", "01-features": "left", "02-how": "right",
  "03-stats": "center", "04-showcase": "left", "05-cta": "center",
};
for (const f of files) {
  const { w, h, ct, raw } = readPNG(`${dir}/${f}`);
  const bpp = ct === 6 ? 4 : 3;
  const px = unfilter(raw, w, h, bpp);
  // look in a vertical band where the robot's torso sits (avoid top headline + floor)
  const y0 = Math.floor(h * 0.34), y1 = Math.floor(h * 0.72);
  let sx = 0, sy = 0, n = 0, maxLum = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * bpp;
      const lum = px[i] + px[i + 1] + px[i + 2];
      if (lum > 470) { sx += x; sy += y; n++; }
      if (lum > maxLum) maxLum = lum;
    }
  }
  const cx = n ? (sx / n / w) * 100 : -1;
  const tag = cx < 0 ? "no bright body found" : `${cx.toFixed(1).padStart(5)}%   (expect ${expect[f.replace("step-", "").replace(".png", "")]})`;
  console.log(`${f.padEnd(18)} ${tag}`);
}
console.log("─".repeat(72));
console.log("A moving screen-X across sections = the robot walks through every one.\n");
