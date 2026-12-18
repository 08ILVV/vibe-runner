// Автотесты Vibe Runner: node tests/run-tests.mjs (нужен playwright в node_modules)
import { parse } from "@babel/parser";
import { chromium } from "playwright";
import http from "http";
import fs from "fs";
import path from "path";

const root = path.resolve(process.cwd());
const MIME = { ".woff2":"font/woff2", ".json": "application/json", ".html": "text/html", ".js": "text/javascript", ".glb": "model/gltf-binary" };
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

// Парсер отличает настоящие комментарии от строк интерфейса и кода GLSL.
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const lines=script.split("\n");
const comments=parse(script).comments.filter(c=>c.type==="CommentLine" && /[а-яё]/i.test(c.value));
const covered=new Set(comments.map(c=>c.loc.start.line));
const missing=lines.flatMap((line,i)=>line.trim() && !covered.has(i+1)?[i+1]:[]);
check("Russian comments on every JS line",!missing.length,missing.length?missing.join(", "):covered.size+" lines");
check("HTML blocks annotated, no inline event handlers",html.split("<body>")[1].split("<script>")[0]
  .split("\n").every(l=>!l.trim() || /<!--.*[а-яё].*-->/i.test(l)) && !/\son\w+=["']/i.test(html));

const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:960,height:640}});
const musicRequests=[];
page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/music/")) musicRequests.push(r.url());});
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));

await page.addInitScript(()=>{
  localStorage.setItem("vr_skin","-2");
  localStorage.setItem("vr_rank","1.5");
  localStorage.setItem("vr_biomes","{");
  localStorage.setItem("vr_best","NaN");
});
// 1. загрузка и титульный экран
await page.goto(base, { waitUntil: "commit", timeout: 60000 });
await page.waitForSelector("body > canvas");
check("page loads", await page.evaluate(() => state === "title"));
await page.waitForFunction(() => players.every(p => p.ready), null, {timeout: 60000});
check("all models loaded", await page.evaluate(() => players.length === 6 && players.every(p => p.ready)));

check("title links real commands",await page.evaluate(()=>
  $("startKey").textContent==="if (key === 'Space') game.start()" &&
  $("panel").textContent.includes("runner.collect('macbooks')") &&
  [...document.querySelectorAll("[data-command]")].every(el=>typeof uiCommands[el.dataset.command]==="function")));
check("only regular run on title, music silent", await page.evaluate(() =>
  !document.querySelector("#concertButton,#showmenu,#showHUD") && !runMusic && !actx));
check("bad saved indices and record fall back safely", await page.evaluate(()=>
  skinIdx===0 && rankIdx===0 && best===0 && unlockedBiomes().join()==="0"));
check("invalid and duplicate biome ids are skipped",await page.evaluate(()=>{
  localStorage.setItem("vr_biomes","[1,1,-1,999,null,1.5]");
  const ok=unlockedBiomes().join()==="0,1";
  localStorage.removeItem("vr_biomes");
  return ok;
}));
await page.keyboard.press("KeyD");
check("title ignores lane controls",await page.evaluate(()=>laneIdx===1));
await page.keyboard.press("Enter");
const heard=[];
for(let i=0;i<3;i++){
  if(i) await page.keyboard.press("KeyR");
  heard.push(await page.evaluate(async ()=>{
    if(!runMusic) return null;
    nextZ=-10000;
    const {master,ctx}=runMusic;
    const meter=ctx.createAnalyser();
    master.connect(meter);
    const data=new Float32Array(meter.fftSize);
    for(let n=0;n<20;n++){
      await new Promise(resolve=>setTimeout(resolve,50));
      meter.getFloatTimeDomainData(data);
      if(data.some(sample=>Math.abs(sample)>.001)){
        master.disconnect(meter);
        return runTracks[trackIndex].name;
      }
    }
    return null;
  }));
}
check("three music tracks produce real samples across restarts",heard.every(Boolean) && new Set(heard).size===3,heard.join(", "));
check("mute button visible and independent from pause",await page.evaluate(()=>{
  const a=$("mutebtn").getBoundingClientRect(),b=document.querySelector("#hud .pause").getBoundingClientRect();
  return a.width>0 && a.top>=b.bottom;
}));
await page.click("#mutebtn");
check("mute stops music and persists",await page.evaluate(()=>!runMusic && muted && readSave("vr_mute")==="1"));
await page.keyboard.press("KeyR");
check("restart respects mute",await page.evaluate(()=>state==="playing" && !runMusic));
await page.click("#mutebtn");
check("unmute starts a single music channel",await page.evaluate(()=>{
  const current=runMusic;
  playMusic();
  return current && runMusic===current && !muted && readSave("vr_mute")==="0";
}));
await page.waitForFunction(()=>runMusic && runMusic.ctx.currentTime-runMusic.start>.1);
await page.keyboard.down("Space");
await page.evaluate(()=>window.dispatchEvent(new Event("blur")));
await page.keyboard.up("Space");
check("lost focus pauses, clears jump and stops music",await page.evaluate(()=>state==="paused" && !spaceHeld && !runMusic));
await page.keyboard.press("Escape");
check("music resumes on same clock position",await page.evaluate(()=>runMusic && musicPosition>0 && runMusic.ctx.currentTime-runMusic.start>=musicPosition-.05));
await page.evaluate(()=>{endRun();});
check("game over stops music",await page.evaluate(()=>!runMusic));
await page.keyboard.press("KeyT");
check("no external tracks",!musicRequests.length);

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

check("live controls, collection, combo, tickets and shield",await page.evaluate(()=>{
  const before=macbooks;
  for(let i=0;i<3;i++) runner.collect("macbooks");
  powerup.activate("shield");
  renderRunHUD();
  const ok=macbooks===before+3 && Number($("gold").textContent)===macbooks &&
    Number($("score").textContent)===score && Number($("best").textContent)===best &&
    $("chips").textContent.includes("powerup.active('shield')") && $("chips").textContent.includes("combo = x"+combo) &&
    $("tickets").textContent.includes("// rank: "+RANKS[rankIdx]) &&
    $("bindings").textContent.includes("if (key === 'a') player.moveLeft(); // влево");
  shield.absorb();
  renderRunHUD();
  return ok && !$("chips").textContent.includes("shield") && $("bannerTitle").textContent==="shield.absorb()";
}));
// 3. пауза
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
const pausedDist = await page.evaluate(() => dist);
await page.keyboard.press("Space");
await page.keyboard.press("Enter");
check("pause keeps progress", await page.evaluate(d => state === "paused" && !runMusic && dist === d && !spaceHeld, pausedDist));
check("Escape pauses", await page.evaluate(() => state === "paused" && $("panel").textContent.includes("state = 'paused'")));
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
check("Escape resumes", await page.evaluate(() => state === "playing" && !!runMusic));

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
check("game over state", await page.evaluate(() => state === "gameover" && $("panel").textContent.includes("// SPACE — заново • T — в меню") && Number(document.querySelector("#panel .num").textContent)===score));
await page.keyboard.press("KeyT");
await page.waitForTimeout(200);
check("T returns to menu", await page.evaluate(() => state === "title"));

// 8. карусель: выбор сохраняется, модель уменьшена и видна
await page.click('[data-command="openCharSelect"]');
await page.waitForTimeout(300);
check("carousel opens", await page.evaluate(() => state === "charselect" && $("perkTitle").textContent===heroThemes[SKINS[skinIdx]][5] && $("heroNumber").textContent.endsWith("skinIdx = "+skinIdx)));
await page.evaluate(() => document.fonts.ready);
for (const [width, height] of [[1280,720], [390,760], [844,390], [320,568]]) {
  await page.setViewportSize({width,height});
  check("carousel layout and six themes " + width, await page.evaluate(() => {
    const accents = ["#ffb64a","#ff6265","#e8b16f","#7ce5f5","#60d9ce","#c5d97d"];
    for (let i=0; i<players.length; i++) {
      carStep(1);
      const box = new THREE.Box3().setFromObject(pivot);
      const panel=$("heroPanel").getBoundingClientRect();
      const area=$("heroSpace").getBoundingClientRect();
      const bottom=$("heroPanel").querySelector(".heroBack").getBoundingClientRect().bottom;
      if(box.isEmpty() || box.max.y>1 || box.min.y< -1 || box.max.x>1 || box.min.x< -1 ||
          previewSize<80 || previewX<area.left-1 || previewX+previewSize>area.right+1 ||
          innerHeight-previewY-previewSize<area.top-1 || innerHeight-previewY>area.bottom+1 ||
          bottom>panel.bottom || $("heroPanel").scrollWidth>$("heroPanel").clientWidth ||
          $("carname2").getBoundingClientRect().right>panel.right ||
          !$("heroSteps").children[skinIdx].classList.contains("active") ||
          $("charui").style.getPropertyValue("--hero-accent")!==accents[skinIdx]) return false;
      if(innerWidth===1280 && (panel.left!==820 || $("perk2").getBoundingClientRect().top!==153)) return false;
    }
    return true;
  }));
}
await page.emulateMedia({reducedMotion:"reduce"});
check("carousel respects reduced motion", await page.evaluate(() =>
  getComputedStyle($("heroPanel")).transitionDuration === "0s"));
await page.emulateMedia({reducedMotion:"no-preference"});
await page.setViewportSize({width:960,height:640});
const point = await page.locator("#heroSpace").boundingBox();
const yaw = await page.evaluate(() => pivot.rotation.y);
await page.mouse.move(point.x+20,point.y+40);
await page.mouse.down();
await page.mouse.move(point.x+90,point.y+40);
await page.mouse.up();
check("drag rotates preview",await page.evaluate(angle=>pivot.rotation.y!==angle,yaw));
await page.getByRole("button",{name:"Следующий персонаж"}).click();
await page.getByRole("button",{name:"Следующая локация"}).click();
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
    tests["magnet at 32.4 m/s, hero " + hero] = macbooks === 1;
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
    state === "gameover" && macbooks === 0 && score === target && best === target &&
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
  // При смене позы должны двигаться суставы, при паузе текущий кадр сохраняется.
  for(const id of [0,2]) {
    const hero=players[id];
    const joints=['bip_knee_L','bip_upperArm_R','bip_lowerArm_L'].map(n=>hero.group.getObjectByName(n));
    const before=joints.map(j=>j.quaternion.clone());
    for(let i=0;i<15;i++) hero.pose(1/60,'run',13,0,0);
    const running=joints.map(j=>j.quaternion.clone());
    tests['articulated stride '+id]=joints.every((j,i)=>before[i].angleTo(j.quaternion)>.03);
    for(let i=0;i<12;i++) hero.pose(1/60,'jump',13,0,4);
    tests['jump pose '+id]=joints.some((j,i)=>running[i].angleTo(j.quaternion)>.22);
    const frame=joints.map(j=>j.quaternion.clone());
    hero.pose(.05,'paused',13,0,4);
    tests['frozen pose '+id]=joints.every((j,i)=>j.quaternion.equals(frame[i]));
  }
  for(const id of [0,1,2,3,4,5]) {
    reset(id);
    if(id===0||id===2) makeObstacle('rack',1,-.4);
    if(id===1) { macbooks=9; makeMac(1,-.5,null); makeObstacle('rack',2,-12); }
    if(id===3) makeMac(0,-6,null);
    if(id===4) laneIdx=2;
    if(id===5) {grounded=false;py=1.2;vy=-2;}
    simulate(1/60);
    advanceSkills(.06);
    drawSkills(pz);
    const count=ribbons.drawRange.count;
    tests['ability effect '+id]=trails.visible && count>0 && count<=ribbons.index.count &&
      trailPoints.array.every(Number.isFinite) &&
      (id>=3 || skill.kind===['chrono','souls','bat'][id]);
    if(id===0) {
      const current=pz;
      simulate(.05);
      tests['recall suspends collisions']=pz===current && state==='playing';
    }
    if(id===1) tests['soul wave removes target']=obstacles.length===0 && rewardScore===200;
    if(id===2) tests['bat breaks obstacle']=obstacles.length===0 && !sahurShield;
  }
  shakeT=.5; camRoll=.04;
  spawnDust(px,pz);
  const oldDust=dusts.map(d=>d.m);
  reset(0);
  tests['restart clears camera shake, tilt and dust']=!shakeT && !camRoll && !dusts.length && oldDust.every(m=>!m.parent);
  drawSkills(pz);
  tests['restart clears trails']=!trails.visible && !skill.kind;
  for(const power of [null,...Object.keys(POWERS)]) makeMac(1,-20,power);
  tests['all laptop screens are dark']=macs.every(m=>{
    const screen=m.mesh.getObjectByName('sleep-screen');
    return screen && screen.material.map===glassMap && !screen.material.emissive;
  });
  const audio=window.AudioContext, safariAudio=window.webkitAudioContext, previous=actx;
  try {
    actx=null; window.AudioContext=window.webkitAudioContext=undefined;
    muted=false; reset(); player.jump(); simulate(.02);
    tests["playable without Web Audio"]=state==="playing" && !runMusic && py>0;
  } finally {
    window.AudioContext=audio; window.webkitAudioContext=safariAudio; actx=previous;
  }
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
