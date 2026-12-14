/**
 * obstacles.ts — pooled obstacles + collectible MacBooks + the level chunk generator.
 *
 * Obstacle kinds (vibe-coding flavored):
 *   - "bug"  low striped barrier (jump over)
 *   - "rack" tall server rack (change lane)
 *   - "wall" merge-conflict wall spanning two lanes (use the open lane)
 * Collectibles: space-gray MacBooks, plus rare colored power-up MacBooks:
 *   - "speed" amber  — +35% run speed for a while
 *   - "shield" cyan  — absorbs one crash
 *   - "magnet" purple— pulls MacBooks to you
 *   - "ghost" green  — invulnerable, pass through anything
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LANES } from "./config";

export type ObstacleKind = "bug" | "rack" | "wall";
export type PowerKind = "speed" | "shield" | "magnet" | "ghost";

export interface PowerInfo {
  kind: PowerKind;
  label: string;
  color: string;
  desc: string;
}

export const POWERS: Record<PowerKind, PowerInfo> = {
  speed: { kind: "speed", label: "разгон", color: "#ffb020", desc: "+35% скорости · 6 сек" },
  shield: { kind: "shield", label: "щит", color: "#35c8ff", desc: "поглотит один удар" },
  magnet: { kind: "magnet", label: "магнит", color: "#b46bff", desc: "притягивает макбуки · 10 сек" },
  ghost: { kind: "ghost", label: "призрак", color: "#51ff9e", desc: "неуязвимость · 5 сек" },
};

interface Obstacle {
  alive: boolean;
  kind: ObstacleKind;
  group: THREE.Group;
  lane: number; // lane index for bug/rack; wall stores its center lane (0=left pair, 1=right pair)
  z: number;
  width: number;
  height: number;
  depth: number;
}

interface Macbook {
  alive: boolean;
  group: THREE.Group;
  lane: number;
  z: number;
  phase: number;
  power: PowerKind | null;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

// shared geometries/materials (created once)
let SHARED: {
  stripeA: THREE.MeshStandardMaterial;
  stripeB: THREE.MeshStandardMaterial;
  bugBody: THREE.MeshStandardMaterial;
  rackBody: THREE.MeshStandardMaterial;
  rackLight: THREE.MeshStandardMaterial;
  wallBody: THREE.MeshStandardMaterial;
  aluminum: THREE.MeshStandardMaterial;
  screen: THREE.MeshStandardMaterial;
  keyGlow: THREE.MeshStandardMaterial;
  powerBody: Record<PowerKind, THREE.MeshStandardMaterial>;
  powerKeys: Record<PowerKind, THREE.MeshStandardMaterial>;
} | null = null;

function shared() {
  if (!SHARED) {
    const powerBody = {} as Record<PowerKind, THREE.MeshStandardMaterial>;
    const powerKeys = {} as Record<PowerKind, THREE.MeshStandardMaterial>;
    const tint: Record<PowerKind, number> = { speed: 0xffa018, shield: 0x35c8ff, magnet: 0xb46bff, ghost: 0x51ff9e };
    for (const k of Object.keys(tint) as PowerKind[]) {
      powerBody[k] = new THREE.MeshStandardMaterial({
        color: tint[k], metalness: 0.6, roughness: 0.3, emissive: tint[k], emissiveIntensity: 0.45,
      });
      powerKeys[k] = new THREE.MeshStandardMaterial({
        color: 0x111111, emissive: tint[k], emissiveIntensity: 1.4,
      });
    }
    SHARED = {
      stripeA: new THREE.MeshStandardMaterial({ color: 0xff5b5b, roughness: 0.6 }),
      stripeB: new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.6 }),
      bugBody: new THREE.MeshStandardMaterial({ color: 0x232f4b, roughness: 0.8 }),
      rackBody: new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.7 }),
      rackLight: new THREE.MeshStandardMaterial({ color: 0x0b1c14, emissive: 0x35f08a, emissiveIntensity: 1.2 }),
      wallBody: new THREE.MeshStandardMaterial({ color: 0x8e2f3f, roughness: 0.75 }),
      aluminum: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.85, roughness: 0.35 }),
      screen: new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xdfe6ee, emissiveIntensity: 0.9 }),
      keyGlow: new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x67e8f9, emissiveIntensity: 0.9 }),
      powerBody,
      powerKeys,
    };
  }
  return SHARED;
}

/** `</>` code glyph floating above an obstacle — merged into ONE mesh (1 draw call instead of 5). */
function makeCodeGlyph(m: NonNullable<typeof SHARED>): THREE.Group {
  const g = new THREE.Group();
  const seg = (w: number, h: number, d: number, x: number, y: number, rz = 0) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.rotateZ(rz);
    b.translate(x, y, 0);
    return b;
  };
  // <
  const a = seg(0.05, 0.28, 0.05, -0.22, 0, 0.6);
  const b = seg(0.05, 0.28, 0.05, -0.22, 0, -0.6);
  // >
  const c = seg(0.05, 0.28, 0.05, 0.22, 0, -0.6);
  const d = seg(0.05, 0.28, 0.05, 0.22, 0, 0.6);
  // /
  const e = seg(0.05, 0.42, 0.05, 0, 0, 0.5);
  const merged = mergeGeometries([a, b, c, d, e])!;
  for (const part of [a, b, c, d, e]) part.dispose();
  g.add(new THREE.Mesh(merged, m.rackLight));
  return g;
}

function makeBug(): THREE.Group {
  const m = shared();
  const g = new THREE.Group();
  const W = 1.9, H = 0.85, D = 0.4;
  // striped barrier body: two alternating colors merged into 2 meshes instead of 5
  const redParts: THREE.BoxGeometry[] = [];
  const whiteParts: THREE.BoxGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const b = new THREE.BoxGeometry(W / 5, H, D);
    b.translate(-W / 2 + W / 10 + (i * W) / 5, H / 2, 0);
    (i % 2 === 0 ? redParts : whiteParts).push(b);
  }
  g.add(new THREE.Mesh(mergeGeometries(redParts)!, m.stripeA));
  g.add(new THREE.Mesh(mergeGeometries(whiteParts)!, m.stripeB));
  for (const b of [...redParts, ...whiteParts]) b.dispose();
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.1, D + 0.2), m.bugBody);
  base.position.y = 0.05;
  g.add(base);
  // ladybug-ish "bug" antenna dots on top
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), m.rackLight);
  dot.position.set(-0.5, H + 0.08, 0);
  const dot2 = dot.clone();
  dot2.position.x = 0.5;
  g.add(dot, dot2);
  const glyph = makeCodeGlyph(m);
  glyph.position.y = H + 0.55;
  g.add(glyph);
  g.userData = { width: W, height: H, depth: D };
  return g;
}

function makeRack(): THREE.Group {
  const m = shared();
  const g = new THREE.Group();
  const W = 1.7, H = 3.1, D = 0.9;
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), m.rackBody);
  body.position.y = H / 2;
  g.add(body);
  // server LEDs: green and cyan rows merged into 2 meshes instead of 6
  const greenRows: THREE.BoxGeometry[] = [];
  const cyanRows: THREE.BoxGeometry[] = [];
  for (let r = 0; r < 6; r++) {
    const b = new THREE.BoxGeometry(0.5, 0.05, 0.02);
    b.translate(-0.2, 0.5 + r * 0.42, D / 2 + 0.01);
    (r % 2 ? cyanRows : greenRows).push(b);
  }
  g.add(new THREE.Mesh(mergeGeometries(greenRows)!, m.rackLight));
  g.add(new THREE.Mesh(mergeGeometries(cyanRows)!, m.keyGlow));
  for (const b of [...greenRows, ...cyanRows]) b.dispose();
  const glyph = makeCodeGlyph(m);
  glyph.position.y = H + 0.5;
  glyph.scale.setScalar(1.2);
  g.add(glyph);
  g.userData = { width: W, height: H, depth: D };
  return g;
}

function makeWall(): THREE.Group {
  const m = shared();
  const g = new THREE.Group();
  const W = 3.2, H = 2.6, D = 0.5; // exactly spans two adjacent lanes (centers ±1.1)
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), m.wallBody);
  body.position.y = H / 2;
  g.add(body);
  // warning stripes at the base: 2 merged meshes instead of 8
  const darkParts: THREE.BoxGeometry[] = [];
  const whiteParts: THREE.BoxGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const b = new THREE.BoxGeometry(W / 8, 0.3, D + 0.02);
    b.translate(-W / 2 + W / 16 + (i * W) / 8, 0.15, 0);
    (i % 2 ? darkParts : whiteParts).push(b);
  }
  g.add(new THREE.Mesh(mergeGeometries(darkParts)!, m.stripeB));
  g.add(new THREE.Mesh(mergeGeometries(whiteParts)!, new THREE.MeshStandardMaterial({ color: 0x1b2438, roughness: 0.7 })));
  for (const b of [...darkParts, ...whiteParts]) b.dispose();
  // "!!" merge-conflict markers
  const bang = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.7, 0.08), m.stripeA);
  bang.position.set(-0.25, H - 0.7, D / 2 + 0.05);
  const bang2 = bang.clone();
  bang2.position.x = 0.25;
  const glyph = makeCodeGlyph(m);
  glyph.position.y = H + 0.5;
  g.add(bang, bang2, glyph);
  g.userData = { width: W, height: H, depth: D };
  return g;
}

function makeMacbook(): THREE.Group {
  const m = shared();
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.045, 0.44), m.aluminum);
  g.add(base);
  const keys = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.3), m.keyGlow);
  keys.position.y = 0.035;
  g.add(keys);
  const lid = new THREE.Group();
  const screenBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.44, 0.03), m.aluminum);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.01), m.screen);
  screen.position.z = -0.02;
  lid.add(screenBack, screen);
  lid.position.set(0, 0.2, -0.21);
  lid.rotation.x = -0.35;
  g.add(lid);
  g.userData = { width: 0.9, height: 0.9, depth: 0.9, bodyMeshes: [base, screenBack], keyMesh: keys };
  return g;
}

const POWER_KINDS: PowerKind[] = ["speed", "shield", "magnet", "ghost"];

/** Tint a MacBook as a power-up (or restore the plain gray look). */
function styleMacbook(group: THREE.Group, power: PowerKind | null): void {
  const m = shared();
  const { bodyMeshes, keyMesh } = group.userData as { bodyMeshes: THREE.Mesh[]; keyMesh: THREE.Mesh };
  for (const mesh of bodyMeshes) mesh.material = power ? m.powerBody[power] : m.aluminum;
  keyMesh.material = power ? m.powerKeys[power] : m.keyGlow;
  group.scale.setScalar(power ? 1.3 : 1);
}

export class Level {
  readonly group = new THREE.Group();
  private obstacles: Obstacle[] = [];
  private macs: Macbook[] = [];
  private nextChunkZ = -30;
  private patternCount = 0;

  constructor(private scene: THREE.Scene) {
    const spawn = (kind: ObstacleKind, make: () => THREE.Group, n: number) => {
      for (let i = 0; i < n; i++) {
        const group = make();
        group.visible = false;
        this.group.add(group);
        const d = group.userData as { width: number; height: number; depth: number };
        this.obstacles.push({ alive: false, kind, group, lane: 0, z: 0, ...d });
      }
    };
    spawn("bug", makeBug, 26);
    spawn("rack", makeRack, 18);
    spawn("wall", makeWall, 10);
    for (let i = 0; i < 40; i++) {
      const group = makeMacbook();
      group.visible = false;
      this.group.add(group);
      this.macs.push({ alive: false, group, lane: 0, z: 0, phase: rand(0, Math.PI * 2), power: null });
    }
    scene.add(this.group);
  }

  private obtain(kind: ObstacleKind): Obstacle | null {
    for (const o of this.obstacles) if (!o.alive && o.kind === kind) return o;
    return null;
  }

  private obtainMac(): Macbook | null {
    for (const mac of this.macs) if (!mac.alive) return mac;
    return null;
  }

  private place(kind: ObstacleKind, laneIdx: number, z: number): void {
    const o = this.obtain(kind);
    if (!o) return;
    o.alive = true;
    o.lane = laneIdx;
    o.z = z;
    const x = kind === "wall" ? (laneIdx === 0 ? -1.1 : 1.1) : LANES[laneIdx];
    o.group.position.set(x, 0, z);
    o.group.visible = true;
  }

  private placeMacLine(laneIdx: number, z: number, count: number, gap: number): void {
    for (let i = 0; i < count; i++) {
      const mac = this.obtainMac();
      if (!mac) return;
      mac.alive = true;
      mac.lane = laneIdx;
      mac.z = z - i * gap;
      mac.power = null;
      styleMacbook(mac.group, null);
      mac.group.position.set(LANES[laneIdx], 0.85, mac.z);
      mac.group.visible = true;
    }
  }

  /** Rare colored power-up MacBook on the safe lane. */
  private placePowerMac(laneIdx: number, z: number): void {
    const mac = this.obtainMac();
    if (!mac) return;
    mac.alive = true;
    mac.lane = laneIdx;
    mac.z = z;
    mac.power = pick(POWER_KINDS);
    styleMacbook(mac.group, mac.power);
    mac.group.position.set(LANES[laneIdx], 1.0, mac.z);
    mac.group.visible = true;
  }

  /**
   * Generate chunks ahead of the player. Always leaves at least one survivable path:
   * the "safe" lane gets either nothing or jumpable bugs + MacBooks.
   */
  generate(playerZ: number, difficulty: number): void {
    while (this.nextChunkZ > playerZ - 110) {
      const z = this.nextChunkZ;
      const safe = Math.floor(Math.random() * 3);
      const others = [0, 1, 2].filter((l) => l !== safe);
      this.patternCount++;

      // early game: teach with simple patterns
      const roll = Math.random();
      if (this.patternCount <= 2) {
        // opening: pure MacBook lines, no obstacles
        this.placeMacLine(safe, z, 6, 2.2);
      } else if (roll < 0.28) {
        // bug row across all lanes — jump timing lesson
        for (let l = 0; l < 3; l++) this.place("bug", l, z);
        this.placeMacLine(safe, z - 2.5, 4, 2.2);
      } else if (roll < 0.5 && difficulty > 0.15) {
        // merge wall covering the two non-safe lanes
        this.place("wall", safe === 0 ? 1 : 0, z);
        this.placeMacLine(safe, z, 5, 2.4);
      } else if (roll < 0.72) {
        // racks on the non-safe lanes
        for (const l of others) if (Math.random() < 0.75 + difficulty * 0.25) this.place("rack", l, z);
        this.placeMacLine(safe, z, 5, 2.4);
      } else if (roll < 0.88) {
        // mixed: bug in safe lane (jumpable), rack on one other
        this.place("bug", safe, z);
        this.place("rack", pick(others), z - rand(0, 3));
        this.placeMacLine(safe, z - 3, 4, 2.2);
      } else {
        // staggered bugs everywhere — rhythm check
        for (let l = 0; l < 3; l++) this.place("bug", l, z - l * 2.2);
        this.placeMacLine(safe, z - 7, 4, 2);
      }

      // rare power-up drop on the safe lane (not during the teaching patterns)
      if (this.patternCount > 3 && Math.random() < 0.18) {
        this.placePowerMac(safe, z - rand(4, 9));
      }

      this.nextChunkZ -= rand(15, 21) * (1 - difficulty * 0.25);
    }
  }

  reset(playerZ: number): void {
    for (const o of this.obstacles) {
      o.alive = false;
      o.group.visible = false;
    }
    for (const mac of this.macs) {
      mac.alive = false;
      mac.group.visible = false;
    }
    this.nextChunkZ = playerZ - 30;
    this.patternCount = 0;
  }

  /** Advance visuals; cull passed entities. Pure reads + transforms — no allocation. */
  update(
    dt: number,
    time: number,
    playerZ: number,
    playerX: number,
    playerY: number,
    magnet: boolean,
    onMac: (z: number, power: PowerKind | null) => void,
  ): void {
    for (const o of this.obstacles) {
      if (!o.alive) continue;
      if (o.z > playerZ + 12) {
        o.alive = false;
        o.group.visible = false;
        continue;
      }
      // code glyph bobs
      const glyph = o.group.children[o.group.children.length - 1];
      glyph.position.y += Math.sin(time * 2.4 + o.z) * dt * 0.15;
      glyph.rotation.y = time * 1.2;
    }
    for (const mac of this.macs) {
      if (!mac.alive) continue;
      if (mac.z > playerZ + 10) {
        mac.alive = false;
        mac.group.visible = false;
        continue;
      }
      mac.phase += dt * 2.2;
      mac.group.rotation.y = time * 2.4 + mac.phase;
      mac.group.position.y = (mac.power ? 1.0 : 0.85) + Math.sin(mac.phase) * 0.12;
      // magnet drags nearby MacBooks across lanes into the player's path
      if (magnet && mac.z < playerZ && playerZ - mac.z < 9) {
        mac.group.position.x = THREE.MathUtils.damp(mac.group.position.x, playerX, 6, dt);
      }
      // pickup check: close in z, close in x (magnet widens both), not flying too high
      const xTol = magnet ? 1.6 : 0.95;
      const zTol = magnet ? 1.3 : 1.0;
      if (
        Math.abs(mac.z - playerZ) < zTol &&
        Math.abs(mac.group.position.x - playerX) < xTol &&
        playerY < 1.7
      ) {
        mac.alive = false;
        mac.group.visible = false;
        onMac(mac.z, mac.power);
      }
    }
  }

  /** Shield consumed: smash every obstacle near the player. */
  smashAt(playerZ: number): void {
    for (const o of this.obstacles) {
      if (!o.alive) continue;
      if (Math.abs(o.z - playerZ) < 3) {
        o.alive = false;
        o.group.visible = false;
      }
    }
  }

  /**
   * Collision test against obstacles. Returns the hit obstacle kind or null.
   * Player AABB: half width 0.34, height from y to y+1.72.
   */
  collide(playerX: number, playerY: number, playerZ: number): ObstacleKind | null {
    for (const o of this.obstacles) {
      if (!o.alive) continue;
      const oz = o.z;
      if (Math.abs(oz - playerZ) > (o.depth + 0.7) / 2) continue;
      const ox = o.group.position.x;
      if (Math.abs(ox - playerX) > (o.width + 0.68) / 2) continue;
      // vertical overlap: player feet at playerY, head at playerY+1.72
      if (playerY > o.height - 0.08) continue; // cleared it
      if (playerY + 1.72 < 0.15) continue;
      return o.kind;
    }
    return null;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
