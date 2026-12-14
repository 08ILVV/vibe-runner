// powers-check.mjs — deterministic power-up verification: Math.random is fixed at
// 0.1, so the safe lane is always LEFT and a power-up MacBook spawns every chunk.
// The bot moves to the left lane and jumps the bug rows, collecting boosts.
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
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => {
  localStorage.setItem("game.vibeRunner.totalMacs", "2000");
  localStorage.setItem("game.vibeRunner.skin", JSON.stringify("voxel"));
  Math.random = () => 0.1; // deterministic: safe lane LEFT, power-up every chunk
});
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(base);
await page.waitForSelector("canvas");
await page.keyboard.press("Space");
await page.waitForTimeout(400);
await page.keyboard.press("KeyA"); // to the left (safe) lane
await page.waitForTimeout(300);
await page.keyboard.press("KeyA");
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(2000);
  await page.keyboard.press("Space"); // jump the bug rows
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `verification-shots/powers-${i}.png` });
  if (await page.$(".vr-go-stats") !== null) break;
}
console.log("console errors:", errors.length, errors.slice(0, 3));
await browser.close();
server.close();
process.exit(errors.length ? 1 : 0);
