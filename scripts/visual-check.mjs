// visual check: tracer skin run pose + gameover menu button
import { chromium } from "playwright";
import http from "http";
import fs from "fs";
import path from "path";

const dist = path.resolve("dist");
const MIME = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".glb": "model/gltf-binary", ".fbx": "application/octet-stream", ".png": "image/png", ".jpg": "image/jpeg", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const server = http.createServer((req, res) => {
  let p = path.join(dist, req.url === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] ?? "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/`;

fs.mkdirSync("verification-shots", { recursive: true });
const browser = await chromium.launch();
const errors = [];
const reqs404 = [];

async function pageWith(storage) {
  const ctx = await browser.newContext();
  await ctx.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, storage);
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("response", (r) => { if (r.status() === 404) reqs404.push(r.url()); });
  return { ctx, page };
}

// 1) tracer run pose
{
  const { ctx, page } = await pageWith({
    "game.vibeRunner.totalMacs": "200",
    "game.vibeRunner.skin": JSON.stringify("tracer"),
  });
  await page.goto(base);
  await page.waitForSelector("canvas");
  await page.keyboard.press("Space"); // start
  await page.waitForTimeout(1500);
  await page.keyboard.press("KeyD");
  await page.waitForTimeout(800);
  await page.keyboard.press("Space"); // jump
  await page.waitForTimeout(600);
  await page.screenshot({ path: "verification-shots/tracer-run.png" });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: "verification-shots/tracer-run2.png" });
  await ctx.close();
}

// 2) gameover -> menu button
{
  const { ctx, page } = await pageWith({});
  await page.goto(base);
  await page.waitForSelector("canvas");
  await page.keyboard.press("Space");
  // random autopilot until crash
  let crashed = false;
  for (let i = 0; i < 240 && !crashed; i++) {
    const keys = ["KeyA", "KeyD", "Space", "none"];
    const k = keys[Math.floor(Math.random() * keys.length)];
    if (k !== "none") await page.keyboard.press(k);
    await page.waitForTimeout(150);
    crashed = await page.$(".vr-go-stats") !== null;
  }
  await page.screenshot({ path: "verification-shots/gameover.png" });
  if (crashed) {
    await page.keyboard.press("KeyT");
    await page.waitForTimeout(800);
    await page.screenshot({ path: "verification-shots/after-menu.png" });
  } else {
    errors.push("no crash within 36s of random play");
  }
  await ctx.close();
}

console.log("console errors:", errors.length, errors.slice(0, 5));
console.log("404s:", reqs404.length, reqs404.slice(0, 5));
await browser.close();
server.close();
process.exit(errors.length || reqs404.length ? 1 : 0);
