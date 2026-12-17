// Автотесты Vibe Runner: node tests/run-tests.mjs (нужен playwright в node_modules)
import { chromium } from "playwright";
import http from "http";
import fs from "fs";
import path from "path";

const root = path.resolve(process.cwd());
const MIME = { ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary" };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = path.join(root, url.pathname === "/" ? "index.html" : url.pathname);
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(p)] ?? "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const results = [];
const errors = [];
function check(name, ok, extra = "") {
  results.push(`${ok ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
  if (!ok) errors.push(name);
}

const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:960,height:640}});
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));

// 1. загрузка и титульный экран
await page.goto(base, { waitUntil: "commit", timeout: 60000 });
await page.waitForSelector("canvas");
check("page loads", await page.evaluate(() => state === "title"));
await page.waitForFunction(() => players.every(p => p.ready), null, {timeout: 60000});
check("all models loaded", await page.evaluate(() => players.length === 6 && players.every(p => p.ready)));

// 2. старт игры и управление
await page.keyboard.press("Space");
await page.waitForTimeout(400);
check("start on Space", await page.evaluate(() => state === "playing"));
await page.keyboard.press("KeyD");
await page.waitForFunction(() => px > 0.5);
check("D moves right", await page.evaluate(() => px > 0.5));
await page.keyboard.press("KeyA");
await page.waitForFunction(() => px < 0.5);
check("A moves left", await page.evaluate(() => px < 0.5));
await page.keyboard.press("Space");
await page.waitForFunction(() => py > 0.1);
check("Space jumps", await page.evaluate(() => py > 0.1));

// 3. пауза
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
const pausedDist = await page.evaluate(() => dist);
await page.keyboard.press("Space");
await page.keyboard.press("Enter");
check("pause keeps progress", await page.evaluate(d => state === "paused" && dist === d && !spaceHeld, pausedDist));
check("Escape pauses", await page.evaluate(() => state === "paused"));
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
check("Escape resumes", await page.evaluate(() => state === "playing"));

// 4. дорога всегда под игроком (худшие точки сегмента)
let roadOk = true;
for (const z of [-160, -300, -360, -550, -790]) {
  await page.evaluate((v) => { pz = v; dist = Math.abs(v); powGhost = 99999; }, z);
  await page.waitForTimeout(300);
  const ok = await page.evaluate(() => {
    const road = envObjects.filter(o => o.kind === "track");
    return road.some(o => o.z >= pz && o.z - o.length <= pz) &&
      road.every((o,i) => o.mesh.position.z === o.z && (!i || Math.abs(road[i-1].z - road[i-1].length - o.z) < .001));
  });
  if (!ok) { roadOk = false; break; }
}
check("road covers player at worst offsets", roadOk);

// 5. floating origin
await page.evaluate(() => { pz = -799; dist = 799; powGhost = 99999; });
await page.waitForFunction(() => pz > -50);
check("floating origin resets pz", await page.evaluate(() => pz > -50));

// 6. биомы: случайные, без повтора, дистанция 500–800
const seq = [];
for (let i = 0; i < 8; i++) {
  await page.evaluate(() => { dist = nextBiomeDist + 1; powGhost = 99999; });
  await page.waitForFunction(() => nextBiomeDist > dist);
  seq.push(await page.evaluate(() => weatherIdx));
}
check("biomes advance without repeat", !seq.some((v, i) => i > 0 && v === seq[i - 1]), seq.join(","));
check("biomes unlocked to localStorage", await page.evaluate(() => JSON.parse(localStorage.getItem("vr_biomes") || "[]").length >= 2));

// 7. game over и возврат в меню
await page.evaluate(() => endRun());
await page.waitForTimeout(200);
check("game over state", await page.evaluate(() => state === "gameover"));
await page.keyboard.press("KeyT");
await page.waitForTimeout(200);
check("T returns to menu", await page.evaluate(() => state === "title"));

// 8. карусель: выбор сохраняется, модель уменьшена и видна
await page.evaluate(() => openCharSelect());
await page.waitForTimeout(300);
check("carousel opens", await page.evaluate(() => state === "charselect"));
for (const [width, height] of [[1280,720], [390,760], [844,390]]) {
  await page.setViewportSize({width,height});
  check("all previews above controls " + width, await page.evaluate(() => {
    for (let i=0; i<players.length; i++) {
      carStep(1);
      const box = new THREE.Box3().setFromObject(pivot);
      if (box.isEmpty() || box.max.y > 1 || box.min.y < -1 || box.max.x > 1 || box.min.x < -1 ||
          previewSize < 80 || previewSize + 10 > $('heroPanel').getBoundingClientRect().top) return false;
    }
    return true;
  }));
}
await page.setViewportSize({width:960,height:640});
await page.evaluate(() => { carStep(1); locStep(1); });
await page.keyboard.press("Escape");
check("cancel restores hero and location",await page.evaluate(() => state === 'title' && skinIdx === 0 &&
  startBiomeSel === -1 && players[0].group.visible && players.every(p => p.group.scale.x === 1 && p.group.parent === scene)));
await page.evaluate(() => openCharSelect());
await page.evaluate(() => carStep(1));
const picked = await page.evaluate(() => skinIdx);
await page.evaluate(() => pickAndPlay());
await page.waitForTimeout(300);
check("pickAndPlay starts run", await page.evaluate(() => state === "playing"));
check("skin persisted", await page.evaluate((v) => localStorage.getItem("vr_skin") === String(v), picked));
// 9. селектор локации: цикл по открытым биомам и старт с выбранного
await page.evaluate(() => endRun());
await page.keyboard.press("KeyT");
await page.waitForTimeout(200);
await page.evaluate(() => locStep(1));
const sel = await page.evaluate(() => startBiomeSel);
check("location selector picks unlocked", await page.evaluate(() => startBiomeSel !== -1));
await page.keyboard.press("Space");
await page.waitForTimeout(400);
check("run starts with selected biome", await page.evaluate((v) => weatherIdx === v, sel));

// Внутри одного вызова evaluate кадры браузера не меняют состояние между шагами.
const cases = await page.evaluate(() => {
  const tests = {};
  muted = true;
  function reset(hero = 3) {
    skinIdx = hero;
    startBiomeSel = 0;
    startRun();
    nextZ = -10000;
  }
  for (const hero of [3, 4]) {
    reset(hero);
    speed = SPEED_MAX; powSpeed = 5; powMagnet = hero === 3 ? 0 : 5;
    makeMac(2, -10, null);
    for(let i=0;i<8;i++) simulate(.05);
    tests["magnet at 32.4 m/s, hero " + hero] = macsGot === 1;
  }
  reset();
  for(let i=0;i<3;i++) makeMac(1,0,null);
  simulate(0);
  const baseScore = score;
  dist += 100; simulate(0);
  tests["combo and metres stack"] = baseScore === 600 && score === 700;
  reset();
  speed = SPEED_MAX; powSpeed = 5;
  makeObstacle("bug",1,-.81);
  makeMac(1,-.81,null);
  const target = best + 1000;
  dist = target;
  simulate(.05);
  tests["fast collision stops collection and saves final score"] =
    state === "gameover" && macsGot === 0 && score === target && best === target &&
    localStorage.getItem('vr_best') === String(target) && document.querySelector('#panel .num').textContent === String(target);
  reset();
  nextBiome = 3; nextBiomeDist = 90;
  spawnEnvAhead();
  const walls = envObjects.filter(o => o.kind === "twall");
  tests["tunnel planned before transition"] = walls.length > 0 && walls.every(o => o.z <= -90) && walls[0].z === -90;
  pz = -91; dist = 91; simulate(0);
  tests["weather matches tunnel"] = weatherIdx === 3 && nextBiome !== 3;
  const track = envObjects.filter(o => o.kind === "track");
  tests["material changes at boundary"] = track.some(o => o.z === -90 &&
    o.mesh.children[0].material === trackMaterials.tunnel.road) &&
    track.some(o => o.z-o.length === -90 && o.mesh.children[0].material === trackMaterials.tokyo.road);
  for (const layer of ['road', 'walk', 'ground']) {
    const maps = WEATHERS.map(w => trackMaterials[w.style][layer].map);
    tests["distinct cached biome textures: "+layer] = new Set(maps).size === 6 &&
      maps.every(map => map.image.width >= 256 && surfaceTextures.get(map.name) === map);
  }
  reset();
  const random = Math.random;
  try {
    Math.random = () => .4; // Центральная линия наград и широкий шкаф.
    chunkN = 3; nextZ = -100;
    generate();
    const o = obstacles[0];
    tests["wide server leaves reward lane clear"] = o.kind === "server" && macs.length > 0 &&
      macs.every(m => Math.abs(m.x - o.x) > (o.w + .68) / 2);
  } finally { Math.random = random; }
  return tests;
});
for (const [name,passed] of Object.entries(cases)) check(name,passed);

// итоги
const consoleErrors = errors.filter((e) => e.startsWith("console:") || e.startsWith("pageerror:"));
check("no console errors", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
console.log(results.join("\n"));
await browser.close();
server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(failed ? `\n${failed} FAIL` : "\nALL TESTS PASS");
process.exit(failed ? 1 : 0);
