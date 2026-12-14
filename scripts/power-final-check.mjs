// final power-up verification: deterministic RNG, left lane, jump the bug at -61.2,
// collect the power-up MacBook at ~-81 (always "speed" with random fixed at 0.1).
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
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => {
  localStorage.setItem("game.vibeRunner.totalMacs", "2000");
  localStorage.setItem("game.vibeRunner.skin", JSON.stringify("voxel"));
  Math.random = () => 0.1;
});
const page = await ctx.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForSelector("canvas");
await page.keyboard.press("Space");
await page.waitForTimeout(500);
await page.keyboard.press("KeyA");
let jumped = false;
let jumped2 = false;
let captured = false;
for (let i = 0; i < 400; i++) {
  await page.waitForTimeout(50);
  const p = await page.evaluate(() => window.__gameProbe());
  if (!jumped && p.z < -58.0) { await page.keyboard.press("Space"); jumped = true; }
  if (!jumped2 && p.z < -73.5) { await page.keyboard.press("Space"); jumped2 = true; }
  const hasChip = await page.evaluate(() => document.querySelector(".vr-power-banner")?.classList.contains("vr-power-banner-show") === true);
  if (hasChip && !captured) {
    captured = true;
    console.log("BANNER ON PICKUP:", await page.evaluate(() => document.querySelector(".vr-power-banner")?.textContent));
    await page.screenshot({ path: "verification-shots/powers-caught.png" });
  }
  if (captured || (await page.$(".vr-go-stats"))) break;
}
await page.waitForTimeout(600);
const macs = await page.evaluate(() => document.getElementById("vr-macs")?.textContent);
const chips = await page.evaluate(() => document.querySelector(".vr-powers")?.textContent);
const toast = await page.evaluate(() => document.querySelector(".vr-toast")?.textContent);
const p = await page.evaluate(() => window.__gameProbe());
console.log("macs:", macs, "| chips:", JSON.stringify(chips), "| toast:", JSON.stringify(toast), "| z:", p.z.toFixed(1));
await browser.close();
server.close();
