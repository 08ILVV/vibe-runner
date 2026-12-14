/**
 * tracer.ts — "Tracer" (Overwatch) as an unlockable skin.
 *
 * Model: SFM workshop model "Tracer - Overwatch" (Steam item 685956699), imported
 * to Blender via SourceIO and re-exported by scripts/blender-tracer-run.py with a
 * 24-frame "Run" cycle authored on the Bip rig (walk/run fundamentals: pelvis bob
 * dipping at the contacts and counter-twist, sharpened knee curves, toe-off).
 * The SFM model ships with Blizzard's original textures, which the exporter embeds.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Character } from "./player";

const TARGET_HEIGHT = 1.7;
const MODEL_URL = `${import.meta.env.BASE_URL}tracer/tracer.glb`;

export async function loadTracer(): Promise<Character | null> {
  try {
    const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
    gltf.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.frustumCulled = false;
        const src = Array.isArray(o.material) ? o.material[0] : o.material;
        const hasMap = !!src.map;
        const srcEmissive = src.emissive ? src.emissive.getHex() : 0;
        // low emissive lift of the color map keeps her readable at night; materials
        // with their own emissive (the cyan chest holo) keep it; mapless overlays
        // (lashes, mouth) stay dark
        o.material = new THREE.MeshStandardMaterial({
          map: src.map ?? null,
          color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
          emissive: srcEmissive !== 0 ? src.emissive.clone() : hasMap ? 0xffffff : 0x000000,
          emissiveMap: hasMap && srcEmissive === 0 ? src.map : null,
          emissiveIntensity: srcEmissive !== 0 ? 1.0 : hasMap ? 0.22 : 0,
          roughness: 0.75,
          metalness: 0.05,
        });
      }
    });
    const inner = new THREE.Group();
    inner.add(gltf.scene);

    // normalize: height, feet at y=0, centered, facing -z (the run direction)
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

    return new TracerModel(inner, gltf.animations);
  } catch (err) {
    console.warn("tracer skin failed to load, keeping voxel character:", err);
    return null;
  }
}

class TracerModel implements Character {
  readonly group = new THREE.Group();
  private inner: THREE.Group;
  private mixer: THREE.AnimationMixer | null = null;

  constructor(inner: THREE.Group, animations: THREE.AnimationClip[]) {
    this.inner = inner;
    this.group.add(inner);
    const run =
      animations.find((c) => c.name === "Run" && c.duration > 0) ??
      animations.reduce<THREE.AnimationClip | null>(
        (best, c) => (c.duration > 0 && (!best || c.duration > best.duration) ? c : best),
        null,
      );
    if (run) {
      this.mixer = new THREE.AnimationMixer(inner);
      this.mixer.clipAction(run).play();
    }
  }

  update(dt: number, speed: number, grounded: boolean, laneVelX: number): void {
    if (this.mixer) {
      // keep the authored cadence in sync with the run speed (clip is 1.2 Hz)
      this.mixer.timeScale = 0.8 + speed * 0.073;
      this.mixer.update(dt);
    }
    this.inner.rotation.x = 0.05 + speed * 0.004;
    const bankTarget = THREE.MathUtils.clamp(-laneVelX * 0.05, -0.3, 0.3);
    this.group.rotation.z += (bankTarget - this.group.rotation.z) * Math.min(1, dt * 10);
  }

  crashPose(t: number): void {
    this.group.rotation.x = t * 6;
  }

  reset(): void {
    this.group.rotation.set(0.05, 0, 0);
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
