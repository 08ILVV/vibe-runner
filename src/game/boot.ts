/**
 * boot.ts — Vibe Runner: a New Year endless runner about vibe coding.
 * Collect golden MacBooks, dodge bugs / server racks / merge-conflict walls.
 * Controls are shown (and toasted) as executable code: 'a' left, 'd' right, ' ' jump.
 *
 * Contract with the React shell (src/pages/Home.tsx):
 *   startGame(canvas)  mounts renderer + loop onto an existing <canvas>
 *   stopGame()         tears everything down
 */
import * as THREE from "three";
import { GameLoop } from "./engine";
import { Input } from "./input";
import { GameStateMachine } from "./state";
import { AudioSystem } from "./audio";
import { PlayerModel, type Character } from "./player";
import { loadNevermore } from "./nevermore";
import { loadTracer } from "./tracer";
import { World } from "./world";
import { Level, POWERS, type PowerKind } from "./obstacles";
import { Hud, type RunStats } from "./hud";
import { LANES, RUN, SCORE, QUALITY } from "./config";
import { storage } from "./storage";

declare global {
  interface Window {
    __gameProbe?: () => { x: number; y: number; z: number };
    __GAME_READY__?: boolean;
  }
}

let session: { dispose: () => void } | null = null;

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();

  // ---------- renderer / scene / camera ----------
  const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 400);

  // ---------- systems ----------
  const input = new Input(canvas);
  const audio = new AudioSystem();
  const fsm = new GameStateMachine();
  const voxel = new PlayerModel();
  let player: Character = voxel;
  const world = new World(scene);
  const level = new Level(scene);
  scene.add(player.group);

  // ---------- run state ----------
  let laneIdx = 1;
  let playerY = 0;
  let vy = 0;
  let grounded = true;
  let speed: number = RUN.SPEED_START;
  let distance = 0;
  let macs = 0;
  let score = 0;
  // power-ups: remaining seconds (shield is a single charge instead)
  let powSpeed = 0;
  let powMagnet = 0;
  let powGhost = 0;
  let hasShield = false;
  let best: number = storage.get<number>(SCORE.BEST_KEY, 0);
  let totalMacs: number = storage.get<number>(SCORE.MACS_KEY, 0);
  const SKINS = [
    { id: "voxel", price: 0 },
    { id: "tracer", price: 200 },
    { id: "nevermore", price: 700 },
  ] as const;
  type SkinId = (typeof SKINS)[number]["id"];
  const SKIN_KEY = "vibeRunner.skin";
  let skin: SkinId = storage.get<SkinId>(SKIN_KEY, "voxel");
  if (!SKINS.some((s) => s.id === skin)) skin = "voxel";
  const skinPrice = (id: SkinId) => SKINS.find((s) => s.id === id)!.price;
  const skinUnlocked = (id: SkinId) => totalMacs >= skinPrice(id);
  if (!skinUnlocked(skin)) skin = "voxel";
  const skinList = () => SKINS.map((s) => ({ id: s.id, price: s.price, unlocked: skinUnlocked(s.id), current: s.id === skin, macs: totalMacs }));
  let crashT = -1;
  let introT = 0;
  let time = 0;
  let hudAccum = 1; // force first HUD write
  let camShake = 0;
  let laneCooldown = 0;

  // fps watchdog → quality degrade (measured on REAL frame times, not fixed dt)
  let fpsAccum = 0;
  let fpsFrames = 0;
  let fpsBadTime = 0;
  let degradeStage = 0;

  const hud = new Hud((action) => {
    if (action === "mute") {
      audio.toggleMute();
      hud.setMuteLabel(audio.muted);
    } else if (action === "start" && fsm.is("title")) {
      startRun();
    } else if (action === "resume" && fsm.is("paused")) {
      fsm.transition("playing");
      hud.show("none");
      audio.sfx("ui");
    } else if (action === "restart" && (fsm.is("paused") || fsm.is("gameover"))) {
      startRun();
    } else if (action === "menu" && fsm.is("gameover")) {
      fsm.transition("title");
      player.group.position.set(0, 0, 0);
      player.group.rotation.set(0.08, 0, 0);
      player.reset();
      playerY = 0;
      laneIdx = 1;
      hud.show("title", { score: 0, macs: totalMacs, best, distance: 0, isNewBest: false, skins: skinList() });
      audio.sfx("ui");
    }
  });
  hud.setMuteLabel(audio.muted);

  // ---------- skins: unlockable characters (S on title cycles them) ----------
  const models = new Map<SkinId, Character>([["voxel", voxel]]);
  const loading = new Set<SkinId>();

  function applySkin(): void {
    const want = models.get(skin);
    if (!want || player === want) return;
    want.group.position.copy(player.group.position);
    want.group.rotation.copy(player.group.rotation);
    scene.remove(player.group);
    scene.add(want.group);
    want.reset();
    player = want;
  }

  function ensureSkin(id: SkinId): void {
    if (models.has(id) || loading.has(id) || !skinUnlocked(id)) return;
    loading.add(id);
    const loaders: Partial<Record<SkinId, () => Promise<Character | null>>> = {
      tracer: loadTracer,
      nevermore: loadNevermore,
    };
    const loader = loaders[id]!;
    void loader().then((model) => {
      loading.delete(id);
      if (!model) return;
      if (!session) {
        model.dispose(); // game torn down while loading
        return;
      }
      models.set(id, model);
      applySkin();
    });
  }
  ensureSkin(skin);

  function startRun(): void {
    laneIdx = 1;
    playerY = 0;
    vy = 0;
    grounded = true;
    speed = RUN.SPEED_START;
    distance = 0;
    macs = 0;
    score = 0;
    powSpeed = 0;
    powMagnet = 0;
    powGhost = 0;
    hasShield = false;
    crashT = -1;
    introT = 0;
    camShake = 0;
    player.group.position.set(LANES[1], 0, 0);
    player.reset();
    level.reset(0);
    hud.resetIntroTracking();
    hud.showIntro();
    hud.show("none");
    hud.setHud(0, 0, best);
    fsm.transition("playing");
    audio.sfx("start");
    audio.startMusic();
  }

  function endRun(): void {
    crashT = 0;
    camShake = 1;
    powSpeed = 0;
    powMagnet = 0;
    powGhost = 0;
    hasShield = false;
    hud.setPowers([]);
    world.triggerBurst(player.group.position.x, playerY, player.group.position.z);
    audio.sfx("crash");
    audio.stopMusic();
    hud.hideIntro();
    const isNewBest = score > best;
    if (isNewBest) {
      best = score;
      storage.set(SCORE.BEST_KEY, best);
    }
    const wasLocked = SKINS.filter((s) => s.price > 0 && totalMacs < s.price).map((s) => s.id);
    totalMacs += macs;
    storage.set(SCORE.MACS_KEY, totalMacs);
    for (const id of wasLocked) {
      if (skinUnlocked(id as SkinId)) hud.showUnlock(id, skinPrice(id as SkinId));
    }
    fsm.transition("gameover");
  }

  function lane(dir: -1 | 1): void {
    const next = THREE.MathUtils.clamp(laneIdx + dir, 0, 2);
    if (next === laneIdx) return;
    laneIdx = next;
    audio.sfx("lane");
    hud.showExecuted(dir < 0 ? "player.moveLeft()" : "player.moveRight()");
    hud.markControlPressed(dir < 0 ? "KeyA" : "KeyD");
  }

  function jump(): void {
    if (!grounded) return;
    grounded = false;
    vy = RUN.JUMP_VELOCITY;
    audio.sfx("jump");
    hud.showExecuted("player.jump()");
    hud.markControlPressed("Space");
  }

  // reusable pickup callback (avoids allocating a closure every frame)
  const collectMac = (_z: number, power: PowerKind | null): void => {
    if (!power) {
      macs++;
      score += SCORE.MACBOOK;
      audio.sfx("mac");
      return;
    }
    const info = POWERS[power];
    if (power === "speed") powSpeed = 6;
    else if (power === "magnet") powMagnet = 10;
    else if (power === "ghost") powGhost = 5;
    else hasShield = true;
    audio.sfx("power");
    hud.showPower(info.label, info.color, info.desc);
  };

  // touch controls: swipe left/right = lane, swipe up = jump
  let touchStart: { x: number; y: number } | null = null;
  const onTouchStart = (e: TouchEvent) => {
    const t = e.changedTouches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (!touchStart || !fsm.is("playing")) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x;
    const dy = t.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 24) lane(dx > 0 ? 1 : -1);
    else if (dy < -24 || Math.abs(dx) < 12) jump();
  };
  window.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("touchend", onTouchEnd, { passive: true });

  // ---------- UI initial state ----------
  hud.show("title", { score: 0, macs: totalMacs, best, distance: 0, isNewBest: false, skins: skinList() });
  fsm.onChange((s) => {
    if (s === "paused") audio.stopMusic();
  });

  // ---------- loop ----------
  const loop = new GameLoop({
    update: (dt) => {
      time += dt;

      // global keys work in every state
      if (input.consumeAction("KeyM")) {
        audio.toggleMute();
        hud.setMuteLabel(audio.muted);
      }
      if (input.consumeAction("Escape")) {
        if (fsm.is("playing")) {
          fsm.transition("paused");
          hud.show("paused");
          hud.hideIntro();
          audio.sfx("pause");
        } else if (fsm.is("paused")) {
          fsm.transition("playing");
          hud.show("none");
          audio.sfx("ui");
          audio.startMusic();
          if (introT < 9 && !hud.allControlsPressed()) {
            hud.showIntro();
            hud.syncIntroMarks();
          }
        }
      }
      if (fsm.is("gameover") && (input.consumeAction("Enter") || input.consumeAction("Space"))) startRun();
      if (fsm.is("gameover") && input.consumeAction("KeyT")) {
        fsm.transition("title");
        player.group.position.set(0, 0, 0);
        player.reset();
        playerY = 0;
        laneIdx = 1;
        hud.show("title", { score: 0, macs: totalMacs, best, distance: 0, isNewBest: false, skins: skinList() });
        audio.sfx("ui");
      }
      if ((fsm.is("paused") || fsm.is("gameover")) && input.consumeAction("KeyR")) startRun();
      if (fsm.is("title") && (input.consumeAction("Space") || input.consumeAction("Enter"))) startRun();
      if (fsm.is("title") && input.consumeAction("KeyS")) {
        const unlockedIds = SKINS.filter((s) => skinUnlocked(s.id)).map((s) => s.id);
        if (unlockedIds.length > 1) {
          skin = unlockedIds[(unlockedIds.indexOf(skin) + 1) % unlockedIds.length];
          storage.set(SKIN_KEY, skin);
          ensureSkin(skin);
          applySkin();
          audio.sfx("ui");
          hud.show("title", { score: 0, macs: totalMacs, best, distance: 0, isNewBest: false, skins: skinList() });
        }
      }

      if (fsm.is("title") || fsm.is("gameover") || fsm.is("paused")) {
        if (fsm.is("gameover") && crashT >= 0) {
          crashT += dt;
          player.crashPose(crashT);
          camShake = Math.max(0, camShake - dt * 1.6);
          world.update(dt, player.group.position.x, player.group.position.z, time, 0);
          if (crashT > 0.35 && crashT - dt <= 0.35) {
            audio.sfx("gameover");
            hud.show("gameover", {
              score, macs, best, distance: Math.floor(distance),
              isNewBest: score >= best && score > 0,
            });
          }
        }
        return;
      }

      // ----- playing -----
      laneCooldown -= dt;
      if ((input.consumeAction("KeyA") || input.consumeAction("ArrowLeft")) && laneCooldown <= 0) {
        lane(-1);
        laneCooldown = 0.12;
      }
      if ((input.consumeAction("KeyD") || input.consumeAction("ArrowRight")) && laneCooldown <= 0) {
        lane(1);
        laneCooldown = 0.12;
      }
      if (input.consumeAction("Space")) jump();

      // intro panel: hide once all three control lines executed (or timeout)
      introT += dt;
      if (hud.introVisible && (introT > 9 || hud.allControlsPressed())) {
        hud.hideIntro();
      }

      // speed ramp
      speed = Math.min(RUN.SPEED_MAX, speed + RUN.SPEED_RAMP * dt);
      // power-up timers
      powSpeed = Math.max(0, powSpeed - dt);
      powMagnet = Math.max(0, powMagnet - dt);
      powGhost = Math.max(0, powGhost - dt);
      const spd = speed * (powSpeed > 0 ? 1.35 : 1);

      // forward motion (z decreases)
      player.group.position.z -= spd * dt;
      distance += spd * dt;
      const difficulty = Math.min(1, distance / 900);

      // lane change (smooth)
      const targetX = LANES[laneIdx];
      const px = player.group.position.x;
      const laneVelX = (targetX - px) * RUN.LANE_LERP;
      player.group.position.x = THREE.MathUtils.damp(px, targetX, RUN.LANE_LERP, dt);

      // jump physics
      if (!grounded) {
        vy -= RUN.GRAVITY * dt;
        playerY += vy * dt;
        if (playerY <= 0) {
          playerY = 0;
          vy = 0;
          grounded = true;
        }
      }
      player.group.position.y = playerY;
      player.update(dt, speed, grounded, laneVelX);

      // world + level
      level.generate(player.group.position.z, difficulty);
      level.update(dt, time, player.group.position.z, player.group.position.x, playerY, powMagnet > 0, collectMac);
      world.update(dt, player.group.position.x, player.group.position.z, time, spd);

      // collision
      const hit = level.collide(player.group.position.x, playerY, player.group.position.z);
      if (hit) {
        if (powGhost > 0) {
          // призрак: проходим сквозь всё
        } else if (hasShield) {
          hasShield = false;
          level.smashAt(player.group.position.z);
          camShake = 0.5;
          audio.sfx("shield");
          hud.showShieldPop();
        } else {
          endRun();
          return;
        }
      }

      // score from distance
      score = Math.max(score, Math.floor(distance) + macs * SCORE.MACBOOK);

      // HUD at ~15Hz
      hudAccum += dt;
      if (hudAccum > 0.066) {
        hudAccum = 0;
        hud.setHud(score, macs, best);
        const chips: { label: string; color: string; ms: number | null }[] = [];
        if (powSpeed > 0) chips.push({ label: POWERS.speed.label, color: POWERS.speed.color, ms: powSpeed * 1000 });
        if (powMagnet > 0) chips.push({ label: POWERS.magnet.label, color: POWERS.magnet.color, ms: powMagnet * 1000 });
        if (powGhost > 0) chips.push({ label: POWERS.ghost.label, color: POWERS.ghost.color, ms: powGhost * 1000 });
        if (hasShield) chips.push({ label: POWERS.shield.label, color: POWERS.shield.color, ms: null });
        hud.setPowers(chips);
      }
    },
    render: (_alpha, frameDt) => {
      // camera follow
      const p = player.group.position;
      const camX = p.x * 0.55;
      const shakeX = camShake > 0 ? (Math.random() - 0.5) * camShake * 0.5 : 0;
      const shakeY = camShake > 0 ? (Math.random() - 0.5) * camShake * 0.4 : 0;
      camera.position.set(camX + shakeX, 3.2 + playerY * 0.35 + shakeY, p.z + 7.2);
      camera.lookAt(p.x * 0.8, 1.3 + playerY * 0.5, p.z - 7);
      camera.fov = 66 + speed * 0.5;
      camera.updateProjectionMatrix();

      // fps watchdog: real frame times — drop Retina 2x pixel ratio first, then snow
      if (degradeStage < 2) {
        fpsAccum += frameDt;
        fpsFrames++;
        if (fpsAccum >= 0.5) {
          const fps = fpsFrames / fpsAccum;
          fpsBadTime = fps < QUALITY.DEGRADE_FPS ? fpsBadTime + fpsAccum : 0;
          if (fpsBadTime > 2) {
            if (degradeStage === 0) {
              degradeStage = 1;
              renderer.setPixelRatio(1); // biggest win on 2x Retina displays
              world.degrade(); // halves snow particle count
            } else {
              degradeStage = 2;
              renderer.setPixelRatio(0.75); // last resort on weak GPUs
            }
            fpsBadTime = 0;
          }
          fpsAccum = 0;
          fpsFrames = 0;
        }
      }

      renderer.render(scene, camera);
      window.__GAME_READY__ = true;
    },
  });
  loop.start();

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
  window.addEventListener("resize", onResize);

  window.__gameProbe = () => ({
    x: player.group.position.x,
    y: player.group.position.y,
    z: player.group.position.z,
  });

  session = {
    dispose: () => {
      loop.stop();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      input.dispose();
      audio.dispose();
      hud.dispose();
      voxel.dispose();
      for (const m of models.values()) if (m !== voxel) m.dispose();
      world.dispose();
      level.dispose();
      renderer.dispose();
      delete window.__gameProbe;
      window.__GAME_READY__ = false;
    },
  };
}

export function stopGame(): void {
  session?.dispose();
  session = null;
}
