// Headless validation: load the page in Chrome, capture console/JS errors,
// and screenshot the rendered WebGL scene. Uses Node 22's global WebSocket + fetch.
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const URL = "http://localhost:5173/";
const PORT = 9333;
const SHOT_DIR = join(process.cwd(), "tmp-shots");
mkdirSync(SHOT_DIR, { recursive: true });
const SHOT_TOP = join(SHOT_DIR, "nova-top.png");
const SHOT_MID = join(SHOT_DIR, "nova-mid.png");

const chrome = spawn(CHROME, [
  "--headless=new",
  `--remote-debugging-port=${PORT}`,
  "--remote-debugging-address=127.0.0.1",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-extensions",
  "--disable-gpu-sandbox",
  "--ignore-gpu-blocklist",
  "--enable-unsafe-swiftshader",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--window-size=1440,900",
  "--hide-scrollbars",
  "about:blank",
]);

let shutdown = () => {};
const errors = [];
const logs = [];

async function getTarget() {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const t = list.find((x) => x.type === "page");
      if (t) return t;
    } catch {}
    await sleep(250);
  }
  throw new Error("no target");
}

function cdp(ws) {
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const msg = { id: ++id, method, params };
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify(msg));
    });
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id).resolve(msg.result);
      pending.delete(msg.id);
    } else if (msg.method) {
      if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params.exceptionDetails;
        errors.push(`EXCEPTION: ${d.text} ${d.exception?.description?.slice(0, 500) || ""}`);
      } else if (msg.method === "Runtime.consoleAPICalled") {
        const { type, args } = msg.params;
        if (type === "error") {
          errors.push("CONSOLE.ERROR: " + args.map((a) => a.value ?? a.description ?? "").join(" "));
        } else if (type === "warning") {
          logs.push("warn: " + args.map((a) => a.value ?? "").join(" "));
        }
      } else if (msg.method === "Log.entryAdded") {
        const e = msg.params.entry;
        if (e.level === "error") errors.push("LOG.ERROR: " + e.text);
      }
    }
  });
  return { send };
}

try {
  const target = await getTarget();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, g) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", g);
  });
  const { send } = cdp(ws);
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Log.enable");
  await send("Page.navigate", { url: URL });

  // let it boot, render, and hide the loader
  await sleep(7000);

  // quick DOM sanity checks
  const { result } = await send("Runtime.evaluate", {
    expression: `JSON.stringify({
      sections: document.querySelectorAll('.section').length,
      robotDataAttrs: [...document.querySelectorAll('.section')].map(s=>s.dataset.robot).join(','),
      loaderGone: !document.getElementById('loader'),
      canvasW: document.getElementById('webgl').width,
      webglOk: (function(){try{return !!document.getElementById('webgl').getContext('webgl2')}catch(e){return false}})(),
      navPresent: !!document.getElementById('nav'),
      limit: (document.scrollingElement.scrollHeight - window.innerHeight)
    })`,
  });
  const info = JSON.parse(result.value);
  console.log("DOM:", result.value);

  // Scroll through EVERY section via the exposed Lenis instance and capture
  // the robot's journey. Fractions chosen to land mid-section.
  const fractions = [
    ["00-hero", 0.0], ["01-features", 0.16], ["02-how", 0.36],
    ["03-stats", 0.56], ["04-showcase", 0.78], ["05-cta", 0.94],
  ];
  const limit = info.limit || 4000;
  for (const [name, frac] of fractions) {
    await send("Runtime.evaluate", {
      expression: `window.lenis && window.lenis.scrollTo(${Math.round(frac * limit)}, { duration: 0.6 }); ${
        frac === 0 ? "window.lenis && window.lenis.scrollTo(0,{immediate:true});" : ""
      }`,
    });
    await sleep(2200);
    const shot = await send("Page.captureScreenshot", { format: "png" });
    const p = join(SHOT_DIR, `step-${name}.png`);
    writeFileSync(p, Buffer.from(shot.data, "base64"));
    console.log("captured", name, "->", p);
  }

  // also capture a top frame
  await send("Runtime.evaluate", { expression: `window.lenis && window.lenis.scrollTo(0,{immediate:true})` });
  await sleep(1200);
  const top = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(SHOT_TOP, Buffer.from(top.data, "base64"));
  console.log("screenshot (top) ->", SHOT_TOP);

  console.log("\n=== ERRORS (" + errors.length + ") ===");
  errors.forEach((e) => console.log(e));
  console.log("\n=== WARNINGS (" + logs.length + ") ===");
  logs.slice(0, 10).forEach((l) => console.log(l));
} catch (e) {
  console.error("CHECK FAILED:", e);
} finally {
  shutdown = () => {
    try { chrome.kill("SIGTERM"); } catch {}
  };
  shutdown();
  await sleep(300);
  process.exit(0);
}
