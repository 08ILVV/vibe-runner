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
await page.click("#concertButton");
await page.waitForSelector("#beginShow:enabled");
check("concert opens showmenu", await page.evaluate(() =>
  state === "showmenu" && !$("showmenu").classList.contains("hidden") && $("trackName").textContent));
const mainSkin = await page.evaluate(() => skinIdx);
await page.click('[aria-label="Следующий герой концерта"]');
check("concert hero selection is independent", await page.evaluate(skin =>
  skinIdx === skin && players.length === 6 && show.hero === 1 &&
  $("showHeroName").textContent === SHOW_HEROES[1].name && portrait3D.hero === SHOW_HEROES[1].player, mainSkin));
await page.keyboard.press("KeyQ");
check("concert hero keyboard selection", await page.evaluate(() => show.hero === 0));
// Проверяем реальные аудиочасы, смену окружения и сигнал на выходе микшера.
for(let i=0;i<3;i++){
  await page.evaluate(i=>{selectShow('track',i-show.track);selectShow('level',i-showLevels.indexOf(selectedLevel()))},i);
  check("level and audio readout "+i,await page.evaluate(()=>{
    const level=selectedLevel(),track=show.tracks[show.track];
    return $("setName").textContent==="show.level = '"+level.name+"'" &&
      $("levelInfo").textContent.includes("±"+level.window+"с · −"+level.cost+"% · ×"+level.mult) &&
      $("trackName").textContent==="audio.play('"+track.name+"')" && $("trackInfo").textContent.includes(track.bpm+" BPM");
  }));
  await page.click("#beginShow");
  await page.waitForFunction(()=>show.synth?.ctx.state==="running" && showTime()>.1);
  const info=await page.evaluate(async()=>{
    const track=show.tracks[show.track];
    const meter=actx.createAnalyser();
    show.synth.master.connect(meter);
    const data=new Float32Array(meter.fftSize);
    let peak=0;
    for(let i=0;i<8;i++){
      await new Promise(resolve=>setTimeout(resolve,45));
      meter.getFloatTimeDomainData(data);
      peak=Math.max(peak,...data.map(Math.abs));
    }
    show.synth.master.disconnect(meter);
    const r=$("receiver").getBoundingClientRect();
    return {name:track.name,peak,env:show.env.isGroup && show.env.parent===scene && show.env.name===track.name &&
      show.env.children.length>1,center:Math.abs(r.left+r.width/2-innerWidth/2)<1 && Math.abs((r.top+r.height/2)/innerHeight-.7)<.021,
      mono:document.body.classList.contains("monoShow"),duration:show.duration};
  });
  check(info.name+" WebAudio",info.peak>.001 && info.duration>=86 && info.duration<=92,"peak "+info.peak.toFixed(3));
  check(info.name+" buildShowEnv and receiver",info.env && info.center && info.mono===(i===2));
  if(!i){
    await page.keyboard.press("KeyP");
    await page.waitForFunction(()=>actx.state==="suspended");
    const pausedAt=await page.evaluate(()=>showTime());
    await page.keyboard.press("ArrowRight");
    check("pause freezes rhythm clock",await page.evaluate(t=>show.paused && showTime()===t,pausedAt));
    await page.keyboard.press("KeyP");
    await page.waitForFunction(()=>actx.state==="running");
  }
  await page.keyboard.press("Escape");
  check(info.name+" cleanup",await page.evaluate(()=>!show.synth && !show.env && !show.stage.parent));
  await page.click("#concertButton");
}
const demo=await page.evaluate(()=>{
  const real=startSynth;
  try{
    startSynth=()=>{throw new Error("Audio disabled")};
    startShow();
    show.fallback-=show.next*1000;
    updateShow(.016);
    const ok=!show.synth && show.notes[0]?.key==="↑" && $("stageLevel").textContent.includes("ДЕМО");
    endShow("exit");
    return ok;
  }finally{startSynth=real;}
});
check("demo clock works without synth",demo);
await page.click("#concertButton");
check("no music files requested",!musicRequests.length && !await page.locator("audio").count());
await page.evaluate(()=>{selectShow("level",-showLevels.indexOf(selectedLevel()));selectShow("track",-show.track)});
async function startVirtual(){
  await page.click("#beginShow");
  await page.waitForFunction(()=>show.synth?.ctx.state==="running");
  await page.evaluate(()=>{
    show.synth.ctx={currentTime:0};
    show.synth.start=0;
    show.stage.userData.clear();
    show.next=show.interval*1.5;
    show.index=0;show.notes=[];$("showNotes").replaceChildren();
    show.score=0;rhythm.hp=100;show.combo=0;
  });
}
await startVirtual();
const rehearsal = await page.evaluate(() => {
  const keys={"↑":"ArrowUp","←":"ArrowLeft","↓":"ArrowDown","→":"ArrowRight"};
  const expected="↑↑↓↓↑←↓→↓→↑←→↑↑←";
  const send=code=>!window.dispatchEvent(new KeyboardEvent("keydown",{code,cancelable:true}));
  const render=renderer.render;
  let hits=0, minHP=100, pattern="", blocked=true, ignored=true, perfect=true;
  const times=[];
  // Имитируем 30 секунд при 60 Гц без синхронного рендера 1800 кадров.
  renderer.render=()=>{};
  try {
    for(let frame=0;frame<=1800;frame++){
      const now=frame/60;
      show.synth.ctx.currentTime=now;
      updateShow(1/60);
      const note=show.notes[0];
      if(note && note.at<=now){
        show.synth.ctx.currentTime=note.at;
        times.push(note.at);
        pattern+=note.el.textContent;
        perfect=perfect && $("judgeCode").textContent==="if (key === '"+keys[note.key]+"') judgeNote('"+note.key+"')";
        const before=show.score;
        if(!hits){
          for(const key of ["KeyW","KeyA","KeyS","KeyD"]) send(key);
          ignored=rhythm.hp===100 && show.score===before && show.notes[0]===note;
        }
        blocked=send(keys[expected[times.length-1]]) && blocked;
        if(show.score>before) hits++;
        perfect=perfect && $("judgement").textContent==="300" && !!show.trick;
      }
      minHP=Math.min(minHP,rhythm.hp);
    }
    return {hits,minHP,pattern,blocked,ignored,perfect,times,expected};
  } finally {renderer.render=render;}
});
check("rehearsal / show at 120 BPM: 30s centered hits", rehearsal.hits>=.9*16 && rehearsal.minHP>=60,
  rehearsal.hits+"/16, min HP "+rehearsal.minHP+"%");
check("warm-up and first 12 arrows", rehearsal.pattern===rehearsal.expected &&
  rehearsal.times.every((t,i,a)=>!i || Math.abs(t-a[i-1]-(i<4?2.4:1.6))<.001));
check("arrow keys prevent scrolling and trigger 300 judgements", rehearsal.blocked && rehearsal.perfect);
check("show ignores WASD", rehearsal.ignored);
check("fast tracks respect 700ms minimum", await page.evaluate(() =>
  showLevels.every(level=>noteInterval(400,level)===.7)));
await page.evaluate(()=>{
  const render=renderer.render;
  renderer.render=()=>{};
  try{
    const code={"↑":"ArrowUp","←":"ArrowLeft","↓":"ArrowDown","→":"ArrowRight"};
    for(let i=0;i<100 && state==="show";i++){
      show.synth.ctx.currentTime=show.notes[0]?.at ?? (show.next+.45>show.duration?show.duration:show.next);
      updateShow(.016);
      if(show.notes.length) window.dispatchEvent(new KeyboardEvent("keydown",{code:code[show.notes[0].key]}));
    }
  }finally{renderer.render=render;}
});
check("second loop finishes and stores best",await page.evaluate(()=>
  state==="title" && score===5200 && localStorage.getItem("vr_best")==="5200" && !show.synth && !show.env));
await page.evaluate(()=>{score=best=0;localStorage.removeItem("vr_best");});
await page.click("#concertButton");
await page.keyboard.press("ArrowUp");
await startVirtual();
await page.evaluate(()=>{
  show.synth.ctx.currentTime=show.notes[0]?.at ?? show.next;
  updateShow(.016);
});
await page.keyboard.press("KeyW");
await page.keyboard.press("ArrowUp");
check("browser ArrowUp hits the first arrow",await page.evaluate(() =>
  show.combo===1 && rhythm.hp===100 && $("judgement").textContent==="300"));
check("live concert HUD",await page.evaluate(()=>{
  updateShow(.016);
  return $("award").textContent==="show.score += 50 * "+selectedLevel().mult &&
    Number($("stagePoints").textContent)===show.score && $("rhythmValue").textContent===rhythm.hp+"%" &&
    $("stageCombo").textContent==="show.combo × "+show.combo;
}));
// На быстром уровне вторая нота уже может быть видна в момент первого попадания.
for(const [offset,key,expected] of [[.12,"ArrowUp","100"],[.21,"ArrowDown","50"],[0,"ArrowLeft","MISS"]]){
  await page.evaluate(delay=>{
    const target=show.notes[0]?.at ?? show.next;
    show.synth.ctx.currentTime=target+delay;
    updateShow(.016);
  },offset);
  await page.keyboard.press(key);
  check("arrow judgement "+expected,await page.evaluate(value=>$("judgement").textContent===value,expected));
}

check("concert stage, note barriers and upper-left rhythm meter", await page.evaluate(() => {
  const meter = $("rhythmMeter").getBoundingClientRect();
  return show.stage.parent === scene && show.notes.every(n => n.gate.visible && n.gate.userData.at === n.at)
    && meter.left < innerWidth * .1 && meter.top < innerHeight * .15;
}));
check("concert runner and two pulsing edges", await page.evaluate(() =>
  show.runner === SHOW_HEROES[0].player && show.runner.group.parent === scene &&
  !players[skinIdx].group.visible && show.stage.children[0].children.filter(m=>m.name==="beatStrip").length===2));
await page.evaluate(() => { rhythm.hp = 0; });
await page.waitForFunction(() => state === "showmenu");
check("zero rhythm fails back to showmenu", await page.evaluate(() =>
  $("bannerTitle").textContent === "show.failed()" && !show.synth && !show.env && !show.stage.parent &&
  !$("showmenu").classList.contains("hidden") && $("showHUD").classList.contains("hidden") &&
  score === 0 && !show.notes.length && weatherParts.visible && players[skinIdx].group.visible &&
  show.runner.group.parent === portrait3D.view));
await page.keyboard.press("Escape");
check("leaving experimental restores title colors", await page.evaluate(() =>
  state === "title" && !document.body.classList.contains("monoShow")));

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
check("pause keeps progress", await page.evaluate(d => state === "paused" && dist === d && !spaceHeld, pausedDist));
check("Escape pauses", await page.evaluate(() => state === "paused" && $("panel").textContent.includes("state = 'paused'")));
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
  reset(0);
  drawSkills(pz);
  tests['restart clears trails']=!trails.visible && !skill.kind;
  for(const power of [null,...Object.keys(POWERS)]) makeMac(1,-20,power);
  tests['all laptop screens are dark']=macs.every(m=>{
    const screen=m.mesh.getObjectByName('sleep-screen');
    return screen && screen.material.map===glassMap && !screen.material.emissive;
  });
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
