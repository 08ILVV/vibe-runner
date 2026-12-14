/**
 * world.ts — endless New Year night environment: snowy track with scrolling binary texture,
 * instanced city buildings with lit windows, snow-capped pines, garland arches, stars, moon,
 * aurora ribbon and a recycled snowfall particle system.
 * Everything recycles around the player's z position — the world never allocates per frame.
 */
import * as THREE from "three";
import { COLORS, QUALITY } from "./config";

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function makeWindowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#101a30";
  g.fillRect(0, 0, 64, 128);
  for (let y = 4; y < 124; y += 10) {
    for (let x = 4; x < 60; x += 10) {
      if (Math.random() < 0.42) {
        const warm = Math.random() < 0.7;
        g.fillStyle = warm ? "#ffd98a" : "#9fe8ff";
        g.globalAlpha = rand(0.5, 1);
        g.fillRect(x, y, 5, 6);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeAsphaltTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  // base asphalt
  g.fillStyle = "#26272e";
  g.fillRect(0, 0, 512, 512);
  // aggregate speckles
  for (let i = 0; i < 9000; i++) {
    const v = 34 + Math.random() * 40;
    g.fillStyle = `rgb(${v},${v},${v + 6})`;
    g.globalAlpha = Math.random() * 0.5;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5);
  }
  g.globalAlpha = 1;
  // cracks
  g.strokeStyle = "rgba(12,12,16,0.8)";
  g.lineWidth = 1.2;
  for (let i = 0; i < 7; i++) {
    let x = Math.random() * 512, y = Math.random() * 512;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (Math.random() - 0.5) * 90;
      y += (Math.random() - 0.5) * 90;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // manhole covers
  for (let i = 0; i < 3; i++) {
    const x = 40 + Math.random() * 432, y = 40 + Math.random() * 432;
    g.beginPath();
    g.arc(x, y, 16, 0, Math.PI * 2);
    g.fillStyle = "#1c1d22";
    g.fill();
    g.strokeStyle = "#33343c";
    g.lineWidth = 2;
    g.stroke();
  }
  // faded paint patch + lane dashes down the middle of each texture strip
  g.fillStyle = "rgba(210,215,230,0.16)";
  for (let y = 0; y < 512; y += 64) g.fillRect(253, y, 6, 34);
  // subtle binary code etched into asphalt (vibe-coding signature)
  g.font = "12px ui-monospace, monospace";
  for (let y = 20; y < 512; y += 48) {
    for (let x = 14; x < 500; x += 60) {
      g.fillStyle = "rgba(103,232,249,0.10)";
      g.fillText(Math.random() < 0.5 ? "0101" : "</>", x, y + Math.random() * 20);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 40);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeHouseTexture(seedColor: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = seedColor;
  g.fillRect(0, 0, 128, 128);
  // windows
  for (let y = 14; y < 100; y += 26) {
    for (let x = 12; x < 100; x += 26) {
      g.fillStyle = Math.random() < 0.5 ? "#ffe9a8" : "#22304a";
      g.fillRect(x, y, 14, 16);
      g.strokeStyle = "rgba(0,0,0,0.35)";
      g.strokeRect(x, y, 14, 16);
    }
  }
  // door at ground level
  g.fillStyle = "#3d2c1e";
  g.fillRect(56, 102, 18, 26);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeZebraTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(0,0,0,0)";
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = "#e8edf5";
  for (let y = 0; y < 128; y += 26) g.fillRect(6, y, 116, 13);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Aurora: additive gradient ribbon with a slow vertex wave. */
function makeAurora(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(320, 60, 64, 8);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(p.x * 0.06 + uTime * 0.6) * 6.0;
        p.z += cos(p.x * 0.04 + uTime * 0.4) * 8.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      void main() {
        float band = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        float strands = 0.6 + 0.4 * sin(vUv.x * 40.0);
        vec3 col = mix(vec3(0.1, 0.9, 0.5), vec3(0.35, 0.4, 0.95), vUv.y);
        gl_FragColor = vec4(col, band * strands * 0.16);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, 55, -180);
  return m;
}

export class World {
  readonly group = new THREE.Group();
  private groundTexture: THREE.CanvasTexture;
  private aurora: THREE.Mesh;
  private snow: THREE.Points;
  private snowPos: Float32Array;
  private snowVel: Float32Array;
  private snowCount: number;
  private burst: THREE.Points;
  private burstPos: Float32Array;
  private burstVel: Float32Array;
  private burstLife = 0;
  private readonly burstCount = 90;
  private trees: THREE.InstancedMesh;
  private treeData: { x: number; z: number; s: number }[] = [];
  private treeSnow: THREE.InstancedMesh;
  private buildings: THREE.InstancedMesh[];
  private buildingData: { x: number; z: number; h: number; w: number; d: number }[] = [];
  private arches: { group: THREE.Group; bulbs: THREE.Mesh[] }[] = [];
  private readonly archSpacing = 26;
  private dummy = new THREE.Object3D();
  private quality: "high" | "low" = "high";
  private ground!: THREE.Mesh;
  private track!: THREE.Mesh;
  private laneLines: THREE.Mesh[] = [];
  private sidewalks: THREE.Mesh[] = [];
  private streets: THREE.Group[] = [];
  private readonly streetSpacing = 55;
  private stars!: THREE.Points;
  private moon!: THREE.Mesh;
  private lastInstanceZ = Number.NaN; // recycle instance matrices only every few meters, not every frame

  constructor(private scene: THREE.Scene) {
    scene.fog = new THREE.Fog(COLORS.fog, 40, 140);
    scene.background = new THREE.Color(COLORS.sky);

    // --- lights: brighter, stylized ---
    scene.add(new THREE.HemisphereLight(0xbdd6ff, 0x3a4a78, 1.35));
    const moonlight = new THREE.DirectionalLight(0xfff2d9, 1.9);
    moonlight.position.set(-6, 14, 6);
    scene.add(moonlight);

    // --- ground: snow field + scrolling binary-code track (follows the player, infinite) ---
    const snowMat = new THREE.MeshStandardMaterial({ color: COLORS.snowGround, roughness: 1 });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), snowMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.02;
    this.group.add(this.ground);

    this.groundTexture = makeAsphaltTexture();
    const trackMat = new THREE.MeshStandardMaterial({ map: this.groundTexture, roughness: 0.95 });
    this.track = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 400), trackMat);
    this.track.rotation.x = -Math.PI / 2;
    this.track.position.y = 0;
    this.group.add(this.track);

    // sidewalks flanking the road
    const walkMat = new THREE.MeshStandardMaterial({ color: 0x9aa3b8, roughness: 1 });
    for (const sx of [-5.2, 5.2]) {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.14, 400), walkMat);
      walk.position.set(sx, 0.07, 0);
      this.sidewalks.push(walk);
      this.group.add(walk);
    }

    // cross-streets with zebra crossings, recycled like arches
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x23242a, roughness: 0.95 });
    const zebraMat = new THREE.MeshStandardMaterial({ map: makeZebraTexture(), transparent: true, roughness: 0.9 });
    for (let i = 0; i < 6; i++) {
      const street = new THREE.Group();
      const road = new THREE.Mesh(new THREE.PlaneGeometry(70, 14), roadMat);
      road.rotation.x = -Math.PI / 2;
      road.position.y = 0.005;
      const zebra = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 5), zebraMat);
      zebra.rotation.x = -Math.PI / 2;
      zebra.position.y = 0.015;
      street.add(road, zebra);
      street.position.z = -i * 55 - 25;
      this.streets.push(street);
      this.group.add(street);
    }

    // glowing lane separators (code-style cyan dashes)
    const lineMat = new THREE.MeshStandardMaterial({
      color: COLORS.laneLine,
      emissive: COLORS.laneLine,
      emissiveIntensity: 0.7,
    });
    for (const lx of [-1.1, 1.1]) {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 400), lineMat);
      line.rotation.x = -Math.PI / 2;
      line.position.set(lx, 0.01, 0);
      this.laneLines.push(line);
      this.group.add(line);
    }

    // --- city houses: two rows per side — near pastel houses, far blocks with lit windows ---
    const winTex = makeWindowTexture();
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    bGeo.translate(0, 0.5, 0);
    this.buildings = [];
    const housePalette = ["#c9d6e8", "#e8d9c9", "#d9c9e8", "#c9e8d3", "#e8c9cf", "#cfd9e8"];
    for (const side of [-1, 1]) {
      // near row: small houses
      const nTex = makeHouseTexture(housePalette[Math.floor(Math.random() * housePalette.length)]);
      const near = new THREE.InstancedMesh(
        bGeo,
        new THREE.MeshStandardMaterial({ map: nTex, roughness: 0.9 }),
        24,
      );
      near.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      near.frustumCulled = false; // instances recycle along z; the static bounds at the origin would get culled
      for (let i = 0; i < 24; i++) {
        this.buildingData.push({ x: side * rand(8.5, 12), z: -i * 16 + rand(-4, 4), h: rand(3.5, 6.5), w: rand(4.5, 6.5), d: rand(4, 6) });
        near.setColorAt(i, new THREE.Color(housePalette[i % housePalette.length]));
      }
      this.buildings.push(near);
      this.group.add(near);
      // far row: taller blocks
      const far = new THREE.InstancedMesh(
        bGeo,
        new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.95, color: 0xaab6d8 }),
        24,
      );
      far.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      far.frustumCulled = false; // same static-bounds culling issue as the near row
      for (let i = 0; i < 24; i++) {
        this.buildingData.push({ x: side * rand(18, 30), z: -i * 22 + rand(-4, 4), h: rand(8, 20), w: rand(5, 10), d: rand(5, 10) });
      }
      this.buildings.push(far);
      this.group.add(far);
    }

    // --- pines: green cone + white snow cap, instanced ---
    const treeGeo = new THREE.ConeGeometry(1.1, 2.6, 7);
    treeGeo.translate(0, 1.3, 0);
    const N_T = 70;
    this.trees = new THREE.InstancedMesh(
      treeGeo,
      new THREE.MeshStandardMaterial({ color: 0x2f8a52, roughness: 0.9, emissive: 0x0f3a22, emissiveIntensity: 0.5 }),
      N_T,
    );
    this.trees.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trees.frustumCulled = false; // instances recycle along z; static origin bounds would vanish mid-run
    const capGeo = new THREE.ConeGeometry(0.55, 1.1, 7);
    capGeo.translate(0, 2.6, 0);
    this.treeSnow = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ color: 0xeef4fb, roughness: 1 }), N_T);
    this.treeSnow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.treeSnow.frustumCulled = false;
    for (let i = 0; i < N_T; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.treeData.push({ x: side * rand(5.4, 8.5), z: -i * 8 + rand(-2, 2), s: rand(0.7, 1.5) });
    }
    this.group.add(this.trees, this.treeSnow);

    // --- garland arches over the track ---
    const bulbColors = [0xff5b5b, 0xffd76b, 0x5bff9d, 0x67c8f9];
    for (let i = 0; i < 10; i++) {
      const arch = new THREE.Group();
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(4.4, 0.06, 6, 32, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0x33405c, roughness: 0.7 }),
      );
      arch.add(arc);
      for (let b = 0; b <= 8; b++) {
        const a = (b / 8) * Math.PI;
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 6),
          new THREE.MeshStandardMaterial({
            color: bulbColors[b % 4],
            emissive: bulbColors[b % 4],
            emissiveIntensity: 1.6,
          }),
        );
        bulb.position.set(Math.cos(a) * 4.4, Math.sin(a) * 4.4, 0);
        arch.add(bulb);
      }
      arch.position.set(0, 0, -i * this.archSpacing);
      const bulbs: THREE.Mesh[] = [];
      for (const child of arch.children) {
        if (child instanceof THREE.Mesh && child.geometry instanceof THREE.SphereGeometry) bulbs.push(child);
      }
      this.arches.push({ group: arch, bulbs });
      this.group.add(arch);
    }

    // --- stars + moon (parented to camera so they are always far away) ---
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(400 * 3);
    for (let i = 0; i < 400; i++) {
      const a = rand(0, Math.PI * 2);
      const el = rand(0.08, Math.PI / 2.2);
      const r = 260;
      starPos[i * 3] = Math.cos(a) * Math.cos(el) * r;
      starPos[i * 3 + 1] = Math.sin(el) * r;
      starPos[i * 3 + 2] = Math.sin(a) * Math.cos(el) * r;
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xcfe0ff, size: 1.6, sizeAttenuation: false }),
    );
    stars.frustumCulled = false;
    this.stars = stars;
    scene.add(stars);

    const moon = new THREE.Mesh(
      new THREE.CircleGeometry(9, 24),
      new THREE.MeshBasicMaterial({ color: 0xf4f1de, fog: false }),
    );
    moon.position.set(60, 85, -230);
    this.moon = moon;
    scene.add(moon);

    this.aurora = makeAurora();
    scene.add(this.aurora);

    // --- snowfall (recycled particle box around the player) ---
    this.snowCount = QUALITY.SNOW_HIGH;
    const sg = new THREE.BufferGeometry();
    this.snowPos = new Float32Array(this.snowCount * 3);
    this.snowVel = new Float32Array(this.snowCount);
    for (let i = 0; i < this.snowCount; i++) this.initFlake(i, 0, 0);
    sg.setAttribute("position", new THREE.BufferAttribute(this.snowPos, 3));
    this.snow = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.85 }),
    );
    this.snow.frustumCulled = false;
    this.group.add(this.snow);

    // --- crash burst particles ---
    const bg = new THREE.BufferGeometry();
    this.burstPos = new Float32Array(this.burstCount * 3);
    this.burstVel = new Float32Array(this.burstCount * 3);
    bg.setAttribute("position", new THREE.BufferAttribute(this.burstPos, 3));
    this.burst = new THREE.Points(
      bg,
      new THREE.PointsMaterial({ color: 0xffd76b, size: 0.16, transparent: true, opacity: 0 }),
    );
    this.burst.frustumCulled = false;
    this.group.add(this.burst);

    scene.add(this.group);
  }

  private initFlake(i: number, aroundX: number, aroundZ: number): void {
    this.snowPos[i * 3] = aroundX + rand(-24, 24);
    this.snowPos[i * 3 + 1] = rand(0, 22);
    this.snowPos[i * 3 + 2] = aroundZ + rand(-30, 14);
    this.snowVel[i] = rand(1.2, 3.2);
  }

  /** Golden particle burst at a crash point. */
  triggerBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < this.burstCount; i++) {
      this.burstPos[i * 3] = x;
      this.burstPos[i * 3 + 1] = y + rand(0.3, 1.6);
      this.burstPos[i * 3 + 2] = z;
      const a = rand(0, Math.PI * 2);
      const sp = rand(2, 7);
      this.burstVel[i * 3] = Math.cos(a) * sp;
      this.burstVel[i * 3 + 1] = rand(2, 8);
      this.burstVel[i * 3 + 2] = Math.sin(a) * sp;
    }
    this.burstLife = 1;
    (this.burst.material as THREE.PointsMaterial).opacity = 1;
  }

  degrade(): void {
    if (this.quality === "low") return;
    this.quality = "low";
    this.snowCount = QUALITY.SNOW_LOW;
    this.snow.geometry.setDrawRange(0, this.snowCount);
  }

  update(dt: number, playerX: number, playerZ: number, time: number, speed: number): void {
    // ground/track/lanes follow the player — the world is infinite
    this.ground.position.z = playerZ - 150;
    this.track.position.z = playerZ - 150;
    for (const walk of this.sidewalks) walk.position.z = playerZ - 150;
    for (const line of this.laneLines) line.position.z = playerZ - 150;

    // recycle cross-streets
    const sSpan = this.streets.length * this.streetSpacing;
    for (const st of this.streets) {
      let sz = st.position.z;
      while (sz > playerZ + 30) sz -= sSpan;
      while (sz < playerZ - sSpan + 30) sz += sSpan;
      st.position.z = sz;
    }
    this.aurora.position.z = playerZ - 180;
    this.moon.position.z = playerZ - 230;
    this.stars.position.z = playerZ;
    // scrolling binary ground: texture moves toward the player
    this.groundTexture.offset.y -= (speed * dt) / 10; // 10 units per texture repeat

    // snowfall
    for (let i = 0; i < this.snowCount; i++) {
      let y = this.snowPos[i * 3 + 1] - this.snowVel[i] * dt;
      const x = this.snowPos[i * 3] + Math.sin(time * 1.3 + i) * dt * 0.6;
      if (y < 0) {
        y = rand(16, 22);
        this.snowPos[i * 3] = playerX + rand(-24, 24);
        this.snowPos[i * 3 + 2] = playerZ + rand(-30, 14);
      }
      this.snowPos[i * 3 + 1] = y;
      this.snowPos[i * 3] = x;
      // flakes left far behind recycle ahead
      if (this.snowPos[i * 3 + 2] > playerZ + 16) this.snowPos[i * 3 + 2] -= 46;
    }
    this.snow.geometry.attributes.position.needsUpdate = true;

    // crash burst
    if (this.burstLife > 0) {
      this.burstLife = Math.max(0, this.burstLife - dt * 1.4);
      for (let i = 0; i < this.burstCount; i++) {
        this.burstVel[i * 3 + 1] -= 12 * dt;
        this.burstPos[i * 3] += this.burstVel[i * 3] * dt;
        this.burstPos[i * 3 + 1] += this.burstVel[i * 3 + 1] * dt;
        this.burstPos[i * 3 + 2] += this.burstVel[i * 3 + 2] * dt;
      }
      (this.burst.material as THREE.PointsMaterial).opacity = this.burstLife;
      this.burst.geometry.attributes.position.needsUpdate = true;
    }

    // aurora + arches
    (this.aurora.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
    const archSpan = this.arches.length * this.archSpacing;
    const wrapInstances = Number.isNaN(this.lastInstanceZ) || Math.abs(playerZ - this.lastInstanceZ) >= 3;
    for (let i = 0; i < this.arches.length; i++) {
      const { group, bulbs } = this.arches[i];
      let az = group.position.z;
      if (wrapInstances) {
        while (az > playerZ + 8) az -= archSpan;
        while (az < playerZ - archSpan + 8) az += archSpan;
        group.position.z = az;
      }
      // gentle bulb twinkle (cached bulb refs — no per-frame child traversal)
      const k = 1.3 + Math.sin(time * 3 + i * 1.7) * 0.4;
      for (const bulb of bulbs) {
        (bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = k;
      }
    }

    // recycling trees + buildings: instance buffers upload only once every 3m of travel
    if (wrapInstances) {
      this.lastInstanceZ = playerZ;
      const treeSpan = this.treeData.length * 8;
      for (let i = 0; i < this.treeData.length; i++) {
        const d = this.treeData[i];
        let z = d.z;
        while (z > playerZ + 12) z -= treeSpan; // span covers both sides interleaved
        while (z < playerZ - treeSpan + 12) z += treeSpan;
        this.dummy.position.set(d.x, 0, z);
        this.dummy.scale.setScalar(d.s);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.trees.setMatrixAt(i, this.dummy.matrix);
        this.treeSnow.setMatrixAt(i, this.dummy.matrix);
      }
      this.trees.instanceMatrix.needsUpdate = true;
      this.treeSnow.instanceMatrix.needsUpdate = true;

      // 4 instanced meshes of 24 slots each (near houses span 16, far blocks span 22)
      for (let b = 0; b < this.buildings.length; b++) {
        const im = this.buildings[b];
        const span = 24 * (b % 2 === 0 ? 16 : 22);
        for (let i = 0; i < 24; i++) {
          const d = this.buildingData[b * 24 + i];
          let z = d.z;
          while (z > playerZ + 24) z -= span;
          while (z < playerZ - span + 24) z += span;
          this.dummy.position.set(d.x, 0, z);
          this.dummy.scale.set(d.w, d.h, d.d);
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.updateMatrix();
          im.setMatrixAt(i, this.dummy.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        o.geometry.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else m.dispose();
      }
    });
    this.scene.remove(this.aurora);
    this.aurora.geometry.dispose();
    (this.aurora.material as THREE.Material).dispose();
    this.scene.remove(this.moon);
    this.moon.geometry.dispose();
    (this.moon.material as THREE.Material).dispose();
    this.scene.remove(this.stars);
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
  }
}
