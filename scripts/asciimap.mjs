// Renders a screenshot as a coarse ASCII luminance + hue map so we can
// "see" it without an image-capable model.
import { readFileSync } from "node:fs";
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
  const raw = inflateSync(Buffer.concat(idat));
  return { w, h, ct, raw };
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
      else if (f === 4) { const pr = Math.max(a, b, c); v = (v + (pr === c ? a : Math.abs(a - c) <= Math.abs(b - c) ? a : b)) & 255; }
      cur[x] = v;
    }
    cur.copy(out, y * stride); prev = cur;
  }
  return out;
}
const path = process.argv[2];
const COLS = +process.argv[3] || 80;
const { w, h, ct, raw } = readPNG(path);
const bpp = ct === 6 ? 4 : 3;
const px = unfilter(raw, w, h, bpp);
const ROWS = Math.round(COLS * (h / w) * 0.5);

function sample(cx, cy) {
  const x = Math.min(w - 1, Math.floor((cx + 0.5) * w / COLS));
  const y = Math.min(h - 1, Math.floor((cy + 0.5) * h / ROWS));
  const i = (y * w + x) * bpp;
  return [px[i], px[i + 1], px[i + 2]];
}
const ramp = " .:-=+*#%@";
let out = `\n${path}  ${w}x${h}  (${COLS}x${ROWS} grid)\n`;
for (let y = 0; y < ROWS; y++) {
  let row = "";
  for (let x = 0; x < COLS; x++) {
    const [r, g, b] = sample(x, y);
    const lum = (r + g + b) / 3;
    row += ramp[Math.min(ramp.length - 1, Math.floor(lum / 256 * ramp.length))];
  }
  out += row + "\n";
}
// dominant colors
const tally = {};
for (let i = 0; i < px.length; i += bpp * 47) {
  const r = px[i] >> 5, g = px[i + 1] >> 5, b = px[i + 2] >> 5;
  const key = `${r}${g}${b}`;
  tally[key] = (tally[key] || 0) + 1;
}
const top = Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 6);
out += "\ntop buckets (R,G,B each /255 *8 >>5): " + top.map(([k, v]) => `${k}(${v})`).join(" ");
console.log(out);
