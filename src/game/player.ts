/**
 * player.ts — voxel-style "vibe coder" character + run/jump animation.
 * Built from parametric boxes (no external assets). Height ≈ 1.72 units.
 */
import * as THREE from "three";
import { COLORS } from "./config";

const mat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });

/** Common character API — implemented by PlayerModel and NevermoreModel. */
export interface Character {
  readonly group: THREE.Group;
  update(dt: number, speed: number, grounded: boolean, laneVelX: number): void;
  crashPose(t: number): void;
  reset(): void;
  dispose(): void;
}

export class PlayerModel {
  readonly group = new THREE.Group();
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private armL: THREE.Mesh;
  private armR: THREE.Mesh;
  private torso: THREE.Mesh;
  private head: THREE.Group;
  private pompom: THREE.Mesh;
  private runPhase = 0;

  constructor() {
    const hoodie = mat(COLORS.hoodie);
    const dark = mat(0x1b2438);
    const beanie = mat(COLORS.beanie);
    const white = new THREE.MeshStandardMaterial({ color: 0xf5f7fa, roughness: 0.9 });
    const skin = mat(COLORS.skin);
    const scarfMat = mat(COLORS.scarf);

    // legs (pivot at hip: geometry offset so rotation.x swings the leg)
    this.legL = this.limb(0.2, 0.55, 0.22, dark, -0.15);
    this.legR = this.limb(0.2, 0.55, 0.22, dark, 0.15);

    // torso (hoodie)
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.66, 0.36), hoodie);
    this.torso.position.y = 1.16;

    // scarf
    const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.4), scarfMat);
    scarf.position.y = 1.52;

    // head
    this.head = new THREE.Group();
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.4), skin);
    this.head.add(face);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.44), beanie);
    cap.position.y = 0.24;
    this.head.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.07, 0.45), white);
    brim.position.y = 0.14;
    this.head.add(brim);
    this.pompom = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), white);
    this.pompom.position.y = 0.4;
    this.head.add(this.pompom);
    // pixel-eyes (coder glasses: two dark cubes + bridge) — on the -z side: the run direction
    const glassMat = mat(0x14181f);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.02), glassMat);
    eyeL.position.set(-0.1, 0.02, -0.21);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.1;
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.02), glassMat);
    bridge.position.set(0, 0.02, -0.21);
    this.head.add(eyeL, eyeR, bridge);
    this.head.position.y = 1.85;

    // arms
    this.armL = this.limb(0.16, 0.5, 0.18, hoodie, -0.42, 1.44);
    this.armR = this.limb(0.16, 0.5, 0.18, hoodie, 0.42, 1.44);

    // glowing laptop backpack — the coder's treasure
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.1), mat(0x3a4a68));
    pack.position.set(0, 1.2, 0.24);
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.26, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x0b1c14, emissive: 0x35f08a, emissiveIntensity: 0.9 }),
    );
    screen.position.set(0, 1.22, 0.3);
    const codeLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.03, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x0b1c14, emissive: 0x7ee787, emissiveIntensity: 1.4 }),
    );
    codeLine.position.set(-0.03, 1.26, 0.31);
    const codeLine2 = codeLine.clone();
    codeLine2.scale.x = 0.6;
    codeLine2.position.set(-0.07, 1.17, 0.31);

    this.group.add(this.legL, this.legR, this.torso, scarf, this.head, this.armL, this.armR, pack, screen, codeLine, codeLine2);
  }

  /** Limb box with its pivot at the top (shoulder/hip), hanging down. */
  private limb(w: number, h: number, d: number, material: THREE.Material, x: number, yTop?: number): THREE.Mesh {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, -h / 2, 0);
    const m = new THREE.Mesh(g, material);
    m.position.set(x, yTop ?? 0.62, 0);
    return m;
  }

  /**
   * Animate the run cycle.
   * @param dt fixed step
   * @param speed current run speed (drives cadence and lean)
   * @param grounded false while jumping (legs tuck)
   * @param laneVelX horizontal velocity for banking
   */
  update(dt: number, speed: number, grounded: boolean, laneVelX: number): void {
    if (grounded) {
      this.runPhase += dt * (5 + speed * 0.55);
      const s = Math.sin(this.runPhase);
      this.legL.rotation.x = s * 1.0;
      this.legR.rotation.x = -s * 1.0;
      this.armL.rotation.x = -s * 0.85;
      this.armR.rotation.x = s * 0.85;
      this.torso.position.y = 1.16 + Math.abs(Math.cos(this.runPhase)) * 0.05;
      this.head.position.y = 1.85 + Math.abs(Math.cos(this.runPhase)) * 0.04;
      this.pompom.position.x = Math.sin(this.runPhase * 0.5) * 0.03;
    } else {
      // jump tuck
      const t = Math.min(1, dt * 10);
      this.legL.rotation.x += (-0.9 - this.legL.rotation.x) * t;
      this.legR.rotation.x += (0.5 - this.legR.rotation.x) * t;
      this.armL.rotation.x += (-2.4 - this.armL.rotation.x) * t;
      this.armR.rotation.x += (-2.0 - this.armR.rotation.x) * t;
    }
    // lean into speed, bank into lane changes
    this.group.rotation.x = 0.08 + speed * 0.006;
    const bankTarget = THREE.MathUtils.clamp(-laneVelX * 0.06, -0.35, 0.35);
    this.group.rotation.z += (bankTarget - this.group.rotation.z) * Math.min(1, dt * 10);
  }

  /** Crash animation pose (t = seconds since crash). */
  crashPose(t: number): void {
    this.group.rotation.x = t * 6;
    this.group.position.y = Math.max(0.2, this.group.position.y);
  }

  reset(): void {
    this.group.rotation.set(0.08, 0, 0);
    this.runPhase = 0;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else m.dispose();
      }
    });
  }
}
