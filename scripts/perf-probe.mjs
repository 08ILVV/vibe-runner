// perf-probe.mjs — measures real frame rate + jank (frames > 25ms) in-game.
import { chromium } from "playwright";
import http from "http";
import fs from "fs";
import path from "path";

const dist = path.resolve("dist");
const MIME = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".glb": "model/gltf-binary", ".png": "image/png" };
const server = http.createServer((req, res) => {
  let p = path.join(dist, req.url === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] ?? "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
for (const skin of ["voxel", "tracer", "nevermore"]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript((s) => {
    localStorage.setItem("game.vibeRunner.totalMacs", "2000");
    localStorage.setItem("game.vibeRunner.skin", JSON.stringify(s));
  }, skin);
  const page = await ctx.newPage();
  await page.goto(base);
  await page.waitForSelector("canvas");
  await page.keyboard.press("Space");
  await page.waitForTimeout(2000);
  const stats = await page.evaluate(() => new Promise((resolve) => {
    const times = [];
    let last = performance.now();
    let n = 0;
    const tick = (now) => {
      times.push(now - last);
      last = now;
      if (++n < 300) requestAnimationFrame(tick);
      else {
        times.sort((a, b) => a - b);
        const mean = times.reduce((a, b) => a + b, 0) / times.length;
        resolve({
          fps: +(1000 / mean).toFixed(1),
          p95ms: +times[Math.floor(times.length * 0.95)].toFixed(1),
          over25ms: times.filter((t) => t > 25).length,
          over50ms: times.filter((t) => t > 50).length,
          pixelRatio: window.devicePixelRatio,
          renderer: (() => { const c = document.createElement("canvas"); const gl = c.getContext("webgl"); return gl ? gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL || gl.RENDERER) : "?"; })(),
        });
      }
    };
    requestAnimationFrame(tick);
  }));
  console.log(skin, JSON.stringify(stats));
  await ctx.close();
}
await browser.close();
server.close();
