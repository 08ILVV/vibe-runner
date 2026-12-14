/**
 * nevermore.ts — Shadow Fiend ("Nevermore") as an unlockable character skin.
 *
 * Model: SFM workshop model "[DOTA 2] Nevermore/Shadow Fiend" (Steam item
 * 3701024371), imported to Blender via SourceIO and re-exported by
 * scripts/blender-sf-glide.py. The source had a single static "idle" pose and no
 * locomotion clips, so the script authors a 32-frame "Glide" cycle on the Bip
 * rig: wing flap with tip ripple, arm sway, spine undulation and orbiting shard
 * bones. Original Valve color textures (black body, burning red glow) are wired
 * onto the materials at export.
 *
 * The demon has no legs: it glides. `update()` layers a hover bob and lane
 * banking over the clip; physics owns group.position.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Character } from "./player";

const TARGET_HEIGHT = 2.1; // slightly taller than the voxel coder (1.72) — demon presence
const MODEL_URL = `${import.meta.env.BASE_URL}nevermore/shadow_fiend.glb`;

export async function loadNevermore(): Promise<Character | null> {
  try {
    const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
    gltf.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.frustumCulled = false; // skinned bind-pose bounds are unreliable while hovering
        const src = Array.isArray(o.material) ? o.material[0] : o.material;
        const hasMap = !!src.map;
        // black body + burning red zones glow via the emissiveMap; materials without
        // a map (the flat base body) must stay dark — no blanket white emissive
        o.material = new THREE.MeshStandardMaterial({
          map: src.map ?? null,
          color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
          emissive: hasMap ? 0xffffff : 0x000000,
          emissiveMap: hasMap ? src.map : null,
          emissiveIntensity: hasMap ? 0.55 : 0,
          roughness: 0.55,
          metalness: 0.2,
        });
      }
    });

    const inner = new THREE.Group();
    inner.add(gltf.scene);

    // normalize: uniform height, feet at y=0, centered, facing -z (the run direction)
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = box.getSize(new THREE.Vector3());
    const scale = TARGET_HEIGHT / size.y;
    gltf.scene.scale.setScalar(scale);
    gltf.scene.position.set(
      -((box.min.x + box.max.x) / 2) * scale,
      -box.min.y * scale,
      -((box.min.z + box.max.z) / 2) * scale,
    );
    inner.rotation.y = Math.PI; // glTF faces +z; the runner faces -z

    return new NevermoreModel(inner, gltf.animations);
  } catch (err) {
    console.warn("nevermore skin failed to load, keeping voxel character:", err);
    return null;
  }
}

class NevermoreModel implements Character {
  readonly group = new THREE.Group();
  private inner: THREE.Group;
  private mixer: THREE.AnimationMixer | null = null;
  private hoverT = 0;

  constructor(inner: THREE.Group, animations: THREE.AnimationClip[]) {
    this.inner = inner;
    this.group.add(inner);
    const glide =
      animations.find((c) => c.name === "Glide" && c.duration > 0) ??
      animations.reduce<THREE.AnimationClip | null>(
        (best, c) => (c.duration > 0 && (!best || c.duration > best.duration) ? c : best),
        null,
      );
    if (glide) {
      this.mixer = new THREE.AnimationMixer(inner);
      this.mixer.clipAction(glide).play();
    }
  }

  update(dt: number, speed: number, grounded: boolean, laneVelX: number): void {
    if (this.mixer) {
      this.mixer.timeScale = 0.9 + speed * 0.02;
      this.mixer.update(dt);
    }
    this.hoverT += dt;
    // hover bob + rise while jumping (physics owns group.y); clip drives wings/shards
    const bob = Math.sin(this.hoverT * 2.6) * 0.09;
    this.inner.position.y = grounded ? 0.25 + bob : 0.45 + Math.sin(this.hoverT * 6) * 0.04;
    this.inner.rotation.z = Math.sin(this.hoverT * 1.4) * 0.04;
    this.inner.rotation.x = 0.06 + speed * 0.005;
    const bankTarget = THREE.MathUtils.clamp(-laneVelX * 0.05, -0.3, 0.3);
    this.group.rotation.z += (bankTarget - this.group.rotation.z) * Math.min(1, dt * 10);
  }

  crashPose(t: number): void {
    this.group.rotation.x = t * 6;
    this.inner.rotation.z = t * 2;
  }

  reset(): void {
    this.group.rotation.set(0.06, 0, 0);
    this.hoverT = 0;
    this.mixer?.setTime(0);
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
