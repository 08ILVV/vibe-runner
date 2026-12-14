// fix-check.mjs — verify the four reported fixes visually:
// 1) nevermore is black, not purple; 2) skins animate (tracer legs swing between frames);
// 3) intro/toast at the bottom; 4) city + trees stay visible deep into a run.
import { chromium } from "playwright";
import http from "http";
import fs from "fs";
import path from "path";

const dist = path.resolve("dist");
const MIME = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".glb": "model/gltf-binary", ".fbx": "application/octet-stream", ".png": "image/png" };
const server = http.createServer((req, res) => {
  let p = path.join(dist, req.url === "/" ? "index.html" : decodeURIComponent(req.url.split("?")[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] ?? "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/`;

fs.mkdirSync("verification-shots", { recursive: true });
const browser = await chromium.launch();
const errors = [];

async function pageWith(skin) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript((s) => {
    localStorage.setItem("game.vibeRunner.totalMacs", "2000");
    localStorage.setItem("game.vibeRunner.skin", JSON.stringify(s));
  }, skin);
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return { ctx, page };
}

// --- nevermore: black demon + long run to check the city stays visible ---
{
  const { ctx, page } = await pageWith("nevermore");
  await page.goto(base);
  await page.waitForSelector("canvas");
  await page.waitForTimeout(2500); // let the FBX load on the title screen
  await page.screenshot({ path: "verification-shots/fix-nevermore-title.png" });
  await page.keyboard.press("Space");
  await page.waitForTimeout(4000);
  await page.screenshot({ path: "verification-shots/fix-nevermore-run1.png" });
  await page.waitForTimeout(9000); // ~130m deep — city used to vanish by now
  await page.screenshot({ path: "verification-shots/fix-nevermore-run2.png" });
  await ctx.close();
}

// --- haze removed from the game; tracer + nevermore carry authored Blender clips ---

// --- tracer: legs must swing (two frames half a stride apart) ---
{
  const { ctx, page } = await pageWith("tracer");
  await page.goto(base);
  await page.waitForSelector("canvas");
  await page.keyboard.press("Space");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: "verification-shots/fix-tracer-f1.png" });
  await page.waitForTimeout(280);
  await page.screenshot({ path: "verification-shots/fix-tracer-f2.png" });
  // jump + toast position check (toast fires on jump; intro may already be gone)
  await page.keyboard.press("Space");
  await page.waitForTimeout(350);
  await page.screenshot({ path: "verification-shots/fix-tracer-jump-toast.png" });
  await ctx.close();
}

console.log("console errors:", errors.length, errors.slice(0, 5));
await browser.close();
server.close();
process.exit(errors.length ? 1 : 0);
