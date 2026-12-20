// lib/society-3d/models.ts
// Procedural low-poly 3D models for every Society Builder item, built from
// three.js primitives so no model files need to be uploaded. Each model sits
// on y = 0, fits a ~2 x 2 footprint and faces +z. Models that move (flags,
// warning lights) put a `tick(t)` function on `userData`.
// Client-only: canvas textures need `document`.
import * as THREE from "three";

export type Tick = (t: number) => void;

// ── Materials ───────────────────────────────────────────────────────────
// Shared across every model and scene; never disposed (they are tiny, and
// three.js tracks GPU resources per renderer).
interface MatOpts { r?: number; mt?: number; e?: string; ei?: number; flat?: boolean }
const matCache = new Map<string, THREE.MeshStandardMaterial>();

export function mat(color: string, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${o.r ?? 0.8}|${o.mt ?? 0}|${o.e ?? ""}|${o.ei ?? 0}|${o.flat ? 1 : 0}`;
  let m = matCache.get(key);
  if (!m) {
    const p: THREE.MeshStandardMaterialParameters = {
      color, roughness: o.r ?? 0.8, metalness: o.mt ?? 0, flatShading: !!o.flat,
    };
    if (o.e) { p.emissive = new THREE.Color(o.e); p.emissiveIntensity = o.ei ?? 1; }
    m = new THREE.MeshStandardMaterial(p);
    matCache.set(key, m);
  }
  return m;
}

const P = {
  concrete: "#d4d1ca", stone: "#e4dfd3", marble: "#efebe4", white: "#f5f3ee",
  dark: "#33383d", steel: "#8d959c", wood: "#8a5a3b", woodDark: "#5e3b25",
  roofRed: "#b4472f", sandstone: "#b9583d", cream: "#ecdfc4", grass: "#7fbf5a",
  water: "#3f9fd6", gold: "#d4a537", navy: "#1e3a8a", blue: "#2563eb",
};
const glass = () => mat("#5b84a6", { r: 0.12, mt: 0.65 });
const metal = (c = P.steel) => mat(c, { r: 0.35, mt: 0.7 });

// ── Geometry helpers (base of the shape sits at y) ──────────────────────
function add<T extends THREE.Object3D>(parent: THREE.Object3D, o: T): T {
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  parent.add(o);
  return o;
}
function box(p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y + h / 2, z);
  return add(p, o);
}
function cyl(p: THREE.Object3D, rt: number, rb: number, h: number, m: THREE.Material,
             x = 0, y = 0, z = 0, seg = 18) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  o.position.set(x, y + h / 2, z);
  return add(p, o);
}
function ball(p: THREE.Object3D, r: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 14) {
  const o = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), m);
  o.position.set(x, y, z);
  return add(p, o);
}
// A thin beam between two points (for lattices, braces, railings).
function beam(p: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, t: number, m: THREE.Material) {
  const len = a.distanceTo(b);
  const o = new THREE.Mesh(new THREE.BoxGeometry(t, len, t), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return add(p, o);
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// Evenly spaced windows on a face. axis "z": face normal is ±z, windows run along x.
function windows(p: THREE.Object3D, axis: "x" | "z", plane: number, span: number, count: number,
                 y: number, ww = 0.14, wh = 0.18, m: THREE.Material = glass(), center = 0) {
  for (let i = 0; i < count; i++) {
    const s = center + (count === 1 ? 0 : -span / 2 + (span * i) / (count - 1));
    if (axis === "z") box(p, ww, wh, 0.03, m, s, y, plane);
    else box(p, 0.03, wh, ww, m, plane, y, s);
  }
}

// ── Canvas textures ─────────────────────────────────────────────────────
function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  draw(cv.getContext("2d")!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const texCache = new Map<string, THREE.Texture>();
function cachedTex(key: string, make: () => THREE.Texture) {
  let t = texCache.get(key);
  if (!t) { t = make(); texCache.set(key, t); }
  return t;
}
function signTex(text: string, bg: string, fg: string) {
  return cachedTex(`sign:${text}:${bg}:${fg}`, () => canvasTex(512, 128, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, 512, 128);
    c.fillStyle = fg; c.font = "bold 64px system-ui, sans-serif";
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(text, 256, 68, 480);
  }));
}
export function stripeTex(a: string, b: string) {
  return cachedTex(`stripe:${a}:${b}`, () => canvasTex(128, 32, (c) => {
    for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? b : a; c.fillRect(i * 16, 0, 16, 32); }
  }));
}
function flagTex() {
  return cachedTex("flag:in", () => canvasTex(300, 200, (c) => {
    c.fillStyle = "#FF9933"; c.fillRect(0, 0, 300, 67);
    c.fillStyle = "#ffffff"; c.fillRect(0, 67, 300, 66);
    c.fillStyle = "#138808"; c.fillRect(0, 133, 300, 67);
    c.strokeStyle = "#000080"; c.lineWidth = 3;
    c.beginPath(); c.arc(150, 100, 26, 0, Math.PI * 2); c.stroke();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      c.beginPath(); c.moveTo(150, 100); c.lineTo(150 + Math.cos(a) * 26, 100 + Math.sin(a) * 26); c.stroke();
    }
  }));
}
function plane(p: THREE.Object3D, w: number, h: number, tex: THREE.Texture, x = 0, y = 0, z = 0, ry = 0) {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  o.position.set(x, y, z); o.rotation.y = ry;
  return add(p, o);
}

// ── Shared props ────────────────────────────────────────────────────────
const LEAVES = ["#4f9a3a", "#5aa844", "#3f8a35", "#6bb24a"];

export function tree(variant = 0, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const leaf = mat(LEAVES[variant % LEAVES.length], { flat: true, r: 0.9 });
  if (variant % 3 === 2) {
    // pine
    cyl(g, 0.04, 0.06, 0.3, mat(P.woodDark));
    const dark = mat("#2f6f3a", { flat: true, r: 0.9 });
    [[0.32, 0.45, 0.2], [0.25, 0.4, 0.45], [0.16, 0.32, 0.7]].forEach(([r, h, y]) => {
      const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), dark);
      c.position.y = y + h / 2; add(g, c);
    });
  } else {
    cyl(g, 0.045, 0.07, 0.4, mat(P.woodDark));
    const ico = (r: number, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaf);
      o.position.set(x, y, z); add(g, o);
    };
    ico(0.3, 0, 0.6, 0); ico(0.22, 0.14, 0.78, 0.05); ico(0.2, -0.13, 0.72, -0.08);
  }
  g.scale.setScalar(scale);
  return g;
}

export function car(color: string, length = 0.62, opts: { stripe?: string; siren?: boolean; bus?: boolean } = {}) {
  const g = new THREE.Group();
  const body = mat(color, { r: 0.35, mt: 0.3 });
  const h = opts.bus ? 0.32 : 0.14;
  box(g, length, h, 0.3, body, 0, 0.07, 0);
  if (opts.bus) {
    windows(g, "z", 0.152, length * 0.8, 5, 0.22, 0.09, 0.08, glass());
    windows(g, "z", -0.152, length * 0.8, 5, 0.22, 0.09, 0.08, glass());
    box(g, 0.03, 0.1, 0.24, glass(), length / 2 + 0.005, 0.22, 0);
  } else {
    box(g, length * 0.55, 0.12, 0.27, glass(), -length * 0.05, 0.21, 0);
    box(g, length * 0.5, 0.025, 0.26, body, -length * 0.05, 0.33, 0);
  }
  if (opts.stripe) box(g, length + 0.005, 0.04, 0.305, mat(opts.stripe), 0, 0.12, 0);
  const wheel = mat("#1d1f22", { r: 0.9 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 14), wheel);
    w.rotation.x = Math.PI / 2; w.position.set(sx * length * 0.32, 0.065, sz * 0.15); add(g, w);
  }
  if (opts.siren) {
    const red = mat("#ef4444", { e: "#ef4444", ei: 1.5 });
    const blu = mat("#3b82f6", { e: "#3b82f6", ei: 1.5 });
    const top = opts.bus ? 0.39 : 0.355;
    const r = box(g, 0.08, 0.04, 0.08, red, -0.04, top, 0);
    const b = box(g, 0.08, 0.04, 0.08, blu, 0.04, top, 0);
    g.userData.tick = ((t: number) => {
      const on = Math.sin(t * 8) > 0;
      r.visible = on; b.visible = !on;
    }) as Tick;
  }
  return g;
}

export function lamp(): THREE.Group {
  const g = new THREE.Group();
  const pole = metal("#3d4349");
  cyl(g, 0.07, 0.09, 0.08, pole);
  cyl(g, 0.025, 0.035, 1.25, pole);
  box(g, 0.035, 0.035, 0.3, pole, 0, 1.22, 0.13);
  box(g, 0.13, 0.05, 0.2, pole, 0, 1.2, 0.3);
  box(g, 0.1, 0.015, 0.16, mat("#fff3c4", { e: "#ffd889", ei: 2.2 }), 0, 1.185, 0.3);
  return g;
}

function flagPole(p: THREE.Object3D, height: number, flagW: number, x = 0, y = 0, z = 0): Tick {
  cyl(p, 0.012, 0.02, height, metal("#c9ced3"), x, y, z, 10);
  ball(p, 0.025, mat(P.gold, { mt: 0.8, r: 0.3 }), x, y + height + 0.02, z, 10);
  const fh = flagW * 0.66;
  const geo = new THREE.PlaneGeometry(flagW, fh, 12, 4);
  geo.translate(flagW / 2, 0, 0);
  const flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map: flagTex(), side: THREE.DoubleSide, roughness: 0.75,
  }));
  flag.position.set(x + 0.015, y + height - fh / 2 - 0.02, z);
  add(p, flag);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const base = Float32Array.from(pos.array as Float32Array);
  return (t: number) => {
    for (let i = 0; i < pos.count; i++) {
      const fx = base[i * 3];
      pos.setZ(i, Math.sin(fx * 9 - t * 4) * 0.045 * (fx / flagW));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  };
}

function pad(p: THREE.Object3D, w: number, d: number, color = P.concrete, h = 0.05) {
  return box(p, w, h, d, mat(color, { r: 0.95 }));
}

function combineTicks(g: THREE.Object3D, ticks: (Tick | undefined)[]) {
  const list = ticks.filter(Boolean) as Tick[];
  g.traverse((c) => { if (c !== g && c.userData.tick) list.push(c.userData.tick); });
  if (list.length) g.userData.tick = ((t: number) => list.forEach((f) => f(t))) as Tick;
}

// ── Item models ─────────────────────────────────────────────────────────
function streetlight() {
  const g = new THREE.Group();
  pad(g, 1.6, 0.6, P.concrete, 0.06);
  for (const x of [-0.45, 0.45]) { const l = lamp(); l.position.set(x, 0.06, -0.15); g.add(l); }
  return g;
}

function dustbins() {
  const g = new THREE.Group();
  pad(g, 1.0, 0.55, P.concrete, 0.05);
  const bin = (color: string, x: number, label: string) => {
    const body = mat(color, { r: 0.45, mt: 0.1 });
    cyl(g, 0.17, 0.14, 0.46, body, x, 0.05, 0);
    cyl(g, 0.185, 0.185, 0.05, mat(new THREE.Color(color).multiplyScalar(0.7).getStyle(), { r: 0.5 }), x, 0.51, 0);
    box(g, 0.1, 0.03, 0.03, mat(P.dark), x, 0.56, 0);
    plane(g, 0.16, 0.08, signTex(label, "#ffffff", color), x, 0.33, 0.165);
  };
  bin("#2f8f55", -0.21, "WET");
  bin("#2b6cb0", 0.21, "DRY");
  return g;
}

export function roadTile() {
  const g = new THREE.Group();
  box(g, 1.9, 0.04, 1.1, mat("#3a3e44", { r: 0.95 }));
  for (const z of [-0.72, 0.72]) box(g, 1.9, 0.08, 0.34, mat(P.concrete, { r: 0.95 }), 0, 0, z);
  const white = mat("#f4f4f0", { r: 0.6 });
  for (let i = 0; i < 4; i++) box(g, 0.24, 0.005, 0.045, white, -0.75 + i * 0.36, 0.04, 0);
  for (let i = 0; i < 6; i++) box(g, 0.08, 0.005, 0.32, white, 0.62 + (i % 2) * 0.12, 0.04, -0.38 + Math.floor(i / 2) * 0.38);
  const c = car("#e0483e", 0.55); c.position.set(-0.3, 0.04, -0.25); g.add(c);
  return g;
}

function park() {
  const g = new THREE.Group();
  box(g, 2.0, 0.06, 2.0, mat(P.grass, { r: 1 }));
  const path = mat("#dcc9a3", { r: 1 });
  box(g, 0.28, 0.065, 2.0, path); box(g, 2.0, 0.065, 0.28, path);
  cyl(g, 0.48, 0.48, 0.07, mat("#bdb6a8"), 0.55, 0, -0.55, 24);
  cyl(g, 0.4, 0.4, 0.075, mat(P.water, { r: 0.08, mt: 0.3 }), 0.55, 0, -0.55, 24);
  ([[-0.55, -0.55, 0, 1.1], [-0.6, 0.6, 1, 1], [0.6, 0.55, 3, 0.9], [-0.85, -0.15, 2, 0.8]] as const)
    .forEach(([x, z, vr, s]) => { const t = tree(vr, s); t.position.set(x, 0.06, z); add(g, t); });
  // bench
  const wood = mat(P.wood);
  box(g, 0.42, 0.04, 0.13, wood, 0.42, 0.2, 0.25);
  box(g, 0.42, 0.12, 0.03, wood, 0.42, 0.24, 0.2);
  for (const x of [0.25, 0.59]) box(g, 0.03, 0.14, 0.12, metal("#444"), x, 0.06, 0.25);
  // flower beds
  const fl = ["#e84a5f", "#ffb400", "#f472b6", "#ffffff"];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    ball(g, 0.045, mat(fl[i % 4]), Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3, 8);
  }
  const l = lamp(); l.scale.setScalar(0.8); l.position.set(0.25, 0.06, -0.25); g.add(l);
  return g;
}

function waterTower() {
  const g = new THREE.Group();
  pad(g, 1.4, 1.4, P.concrete, 0.05);
  const steel = metal("#7b858d");
  const s = 0.36;
  for (const x of [-s, s]) for (const z of [-s, s]) {
    cyl(g, 0.07, 0.08, 0.06, mat(P.concrete), x, 0.05, z, 10);
    beam(g, v(x, 0.05, z), v(x * 0.75, 1.35, z * 0.75), 0.06, steel);
  }
  for (const y of [0.45, 0.9]) {
    const k = 1 - (0.25 * y) / 1.35;
    const c = [v(-s * k, y, -s * k), v(s * k, y, -s * k), v(s * k, y, s * k), v(-s * k, y, s * k)];
    for (let i = 0; i < 4; i++) beam(g, c[i], c[(i + 1) % 4], 0.03, steel);
  }
  const tank = mat("#e3e9ee", { r: 0.35, mt: 0.45 });
  cyl(g, 0.55, 0.5, 0.62, tank, 0, 1.33, 0, 28);
  cyl(g, 0.556, 0.556, 0.09, mat(P.blue, { r: 0.4, mt: 0.3 }), 0, 1.6, 0, 28);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.32, 28), tank);
  roof.position.y = 1.95 + 0.16; add(g, roof);
  ball(g, 0.04, steel, 0, 2.29, 0, 8);
  plane(g, 0.5, 0.12, signTex("WATER", "#e3e9ee", "#1e40af"), 0, 1.45, 0.525);
  // ladder
  for (const x of [-0.07, 0.07]) box(g, 0.02, 1.3, 0.02, steel, x, 0.05, 0.5);
  for (let i = 0; i < 9; i++) box(g, 0.14, 0.015, 0.015, steel, 0, 0.15 + i * 0.13, 0.5);
  return g;
}

function policePost() {
  const g = new THREE.Group();
  pad(g, 2.0, 1.8, P.concrete);
  const wall = mat("#f1f3f5", { r: 0.7 });
  box(g, 1.3, 0.78, 0.9, wall, -0.2, 0.05, -0.35);
  box(g, 1.32, 0.12, 0.92, mat("#1d4ed8", { r: 0.5 }), -0.2, 0.62, -0.35);
  box(g, 1.4, 0.06, 1.0, mat(P.dark), -0.2, 0.83, -0.35);
  windows(g, "z", 0.11, 0.8, 2, 0.28, 0.24, 0.22, glass(), -0.2);
  box(g, 0.24, 0.44, 0.03, mat("#1e3a8a", { r: 0.4 }), -0.2, 0.05, 0.11);
  plane(g, 0.72, 0.13, signTex("POLICE", "#1d4ed8", "#ffffff"), -0.2, 0.68, 0.125);
  // light bar
  const red = mat("#ef4444", { e: "#ef4444", ei: 2 });
  const blu = mat("#3b82f6", { e: "#3b82f6", ei: 2 });
  const r = box(g, 0.14, 0.06, 0.08, red, -0.29, 0.89, -0.35);
  const b = box(g, 0.14, 0.06, 0.08, blu, -0.11, 0.89, -0.35);
  // boom barrier
  box(g, 0.08, 0.35, 0.08, mat("#eab308"), 0.75, 0.05, 0.5);
  const arm = box(g, 0.9, 0.04, 0.04, mat("#dc2626"), 0.3, 0.32, 0.5);
  for (let i = 0; i < 3; i++) box(g, 0.1, 0.042, 0.042, mat("#ffffff"), 0.05 + i * 0.25, 0.32, 0.5);
  void arm;
  const c = car("#ffffff", 0.62, { stripe: "#1d4ed8", siren: true });
  c.position.set(0.65, 0.05, -0.3); c.rotation.y = Math.PI / 2; g.add(c);
  g.userData.tick = ((t: number) => { const on = Math.sin(t * 6) > 0; r.visible = on; b.visible = !on; }) as Tick;
  combineTicks(g, [g.userData.tick]);
  return g;
}

function school() {
  const g = new THREE.Group();
  pad(g, 2.1, 1.9, "#cfc8b8");
  const wall = mat("#ead7b4", { r: 0.85 });
  const trim = mat(P.roofRed, { r: 0.7 });
  box(g, 1.9, 0.92, 0.7, wall, 0, 0.05, -0.5);
  box(g, 1.92, 0.05, 0.72, mat(P.white), 0, 0.49, -0.5);
  box(g, 2.0, 0.07, 0.8, trim, 0, 0.97, -0.5);
  for (const y of [0.17, 0.62]) {
    windows(g, "z", -0.14, 0.6, 3, y, 0.15, 0.2, glass(), -0.6);
    windows(g, "z", -0.14, 0.6, 3, y, 0.15, 0.2, glass(), 0.6);
  }
  // clock tower
  box(g, 0.46, 1.38, 0.8, wall, 0, 0.05, -0.47);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.32, 4), trim);
  roof.rotation.y = Math.PI / 4; roof.position.set(0, 1.43 + 0.16, -0.47); add(g, roof);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24), mat("#ffffff", { r: 0.4 }));
  face.rotation.x = Math.PI / 2; face.position.set(0, 1.15, -0.06); add(g, face);
  box(g, 0.015, 0.1, 0.01, mat(P.dark), 0, 1.15, -0.04);
  box(g, 0.08, 0.015, 0.01, mat(P.dark), 0.035, 1.15, -0.04);
  box(g, 0.24, 0.42, 0.03, mat(P.woodDark), 0, 0.05, -0.06);
  plane(g, 0.42, 0.1, signTex("SCHOOL", "#b4472f", "#ffffff"), 0, 0.82, -0.055);
  const tick = flagPole(g, 1.05, 0.3, -0.75, 0.05, 0.45);
  const bus = car("#f6b818", 0.85, { bus: true, stripe: "#1f2937" });
  bus.position.set(0.45, 0.05, 0.45); g.add(bus);
  combineTicks(g, [tick]);
  return g;
}

function localMarket() {
  const g = new THREE.Group();
  pad(g, 2.0, 2.0, "#c79572", 0.05);
  // shop row at the back
  const shop = mat("#f0e2c8");
  box(g, 1.8, 0.62, 0.45, shop, 0, 0.05, -0.72);
  box(g, 1.9, 0.05, 0.55, mat(P.roofRed), 0, 0.67, -0.72);
  const shutters = ["#4b7bb5", "#3f9d6a", "#c2543c"];
  shutters.forEach((c, i) => box(g, 0.42, 0.38, 0.03, mat(c, { r: 0.5, mt: 0.3 }), -0.58 + i * 0.58, 0.05, -0.49));
  plane(g, 0.9, 0.13, signTex("BAZAAR", "#f0e2c8", "#7c2d12"), 0, 0.54, -0.485);
  // stalls
  const awn = [["#dc2626", "#ffffff"], ["#16a34a", "#ffffff"], ["#eab308", "#ffffff"]];
  const prod = [["#e63946", "#f4a261"], ["#7cb342", "#ffd166"], ["#f77f00", "#9b5de5"]];
  awn.forEach(([a, b], i) => {
    const s = new THREE.Group();
    box(s, 0.52, 0.3, 0.34, mat(P.wood), 0, 0, 0);
    for (const x of [-0.25, 0.25]) for (const z of [-0.16, 0.16]) box(s, 0.025, 0.6, 0.025, mat(P.woodDark), x, 0, z);
    const aw = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.025, 0.46),
      new THREE.MeshStandardMaterial({ map: stripeTex(a, b), roughness: 0.8 }));
    aw.position.set(0, 0.62, 0.02); aw.rotation.x = 0.22; add(s, aw);
    for (let k = 0; k < 10; k++) {
      ball(s, 0.035, mat(prod[i][k % 2], { r: 0.5 }), -0.18 + (k % 5) * 0.09, 0.335, -0.06 + Math.floor(k / 5) * 0.12, 8);
    }
    s.position.set(-0.62 + i * 0.62, 0.05, 0.15);
    s.rotation.y = (i - 1) * -0.15;
    add(g, s);
  });
  for (const [x, z] of [[0.85, 0.75], [0.7, 0.8], [-0.85, 0.72]] as const) box(g, 0.14, 0.12, 0.14, mat("#b08350"), x, 0.05, z);
  return g;
}

function panchayatOffice() {
  const g = new THREE.Group();
  pad(g, 2.0, 1.9, "#d6cfc0");
  const wall = mat("#f1dfba", { r: 0.85 });
  box(g, 1.6, 1.0, 0.85, wall, 0, 0.05, -0.4);
  box(g, 1.62, 0.04, 0.87, mat(P.white), 0, 0.55, -0.4);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, 0.42, 4), mat(P.roofRed, { r: 0.75, flat: true }));
  roof.rotation.y = Math.PI / 4; roof.scale.set(1.8, 1, 1.08); roof.position.set(0, 1.05 + 0.21, -0.4); add(g, roof);
  // veranda + balcony
  box(g, 1.7, 0.06, 0.32, mat(P.stone), 0, 0.05, 0.17);
  box(g, 1.72, 0.05, 0.34, mat(P.white), 0, 0.55, 0.17);
  for (let i = 0; i < 6; i++) cyl(g, 0.03, 0.035, 0.44, mat(P.white), -0.78 + i * 0.312, 0.11, 0.3, 10);
  for (let i = 0; i < 12; i++) box(g, 0.015, 0.14, 0.015, mat(P.white), -0.82 + i * 0.149, 0.6, 0.32);
  box(g, 1.72, 0.025, 0.025, mat(P.white), 0, 0.74, 0.32);
  windows(g, "z", 0.03, 1.2, 4, 0.66, 0.15, 0.22);
  windows(g, "z", 0.03, 1.2, 4, 0.2, 0.15, 0.22, glass());
  box(g, 0.26, 0.4, 0.03, mat(P.woodDark), 0, 0.11, 0.035);
  plane(g, 0.9, 0.12, signTex("PANCHAYAT", "#1e3a8a", "#ffffff"), 0, 0.92, 0.04);
  for (let i = 0; i < 3; i++) box(g, 0.5, 0.03, 0.08, mat(P.stone), 0, 0.05 - 0.03 * i + 0.03, 0.37 + i * 0.07);
  const tick = flagPole(g, 0.75, 0.26, 0, 1.47, -0.4);
  combineTicks(g, [tick]);
  return g;
}

function hospital() {
  const g = new THREE.Group();
  pad(g, 2.1, 1.9, "#d9dde1");
  const wall = mat("#f7f9fb", { r: 0.6 });
  box(g, 1.15, 1.35, 0.9, wall, -0.3, 0.05, -0.4);
  box(g, 0.7, 0.85, 0.8, wall, 0.62, 0.05, -0.45);
  box(g, 1.17, 0.06, 0.92, mat("#cbd5e1"), -0.3, 1.4, -0.4);
  box(g, 0.72, 0.05, 0.82, mat("#cbd5e1"), 0.62, 0.9, -0.45);
  for (const y of [0.5, 0.82, 1.12]) windows(g, "z", 0.06, 0.9, 5, y, 0.13, 0.18, glass(), -0.3);
  for (const y of [0.25, 0.55]) windows(g, "z", -0.04, 0.42, 3, y, 0.12, 0.18, glass(), 0.62);
  // glass entrance + canopy
  box(g, 0.5, 0.36, 0.04, mat("#7fb3d5", { r: 0.08, mt: 0.6 }), -0.3, 0.05, 0.06);
  box(g, 0.7, 0.04, 0.35, mat(P.white), -0.3, 0.42, 0.2);
  for (const x of [-0.6, 0]) cyl(g, 0.015, 0.015, 0.37, metal(), x, 0.05, 0.35, 8);
  // red cross sign
  const red = mat("#e11d48", { e: "#e11d48", ei: 0.6, r: 0.5 });
  box(g, 0.34, 0.34, 0.04, mat("#ffffff"), -0.3, 1.47, -0.1);
  box(g, 0.24, 0.07, 0.05, red, -0.3, 1.6, -0.1);
  box(g, 0.07, 0.24, 0.05, red, -0.3, 1.515, -0.1);
  plane(g, 0.66, 0.1, signTex("HOSPITAL", "#ffffff", "#e11d48"), 0.62, 0.72, -0.045);
  // helipad
  cyl(g, 0.28, 0.28, 0.01, mat("#64748b"), 0.62, 0.95, -0.45, 24);
  plane(g, 0.3, 0.3, signTex("H", "#64748b", "#ffffff"), 0.62, 0.965, -0.45).rotation.x = -Math.PI / 2;
  const amb = car("#ffffff", 0.66, { stripe: "#e11d48", siren: true, bus: true });
  amb.scale.setScalar(0.85); amb.position.set(0.55, 0.05, 0.45); g.add(amb);
  combineTicks(g, []);
  return g;
}

function votingBoothMonument() {
  const g = new THREE.Group();
  cyl(g, 0.98, 0.98, 0.06, mat("#d8d2c4", { r: 0.9 }), 0, 0, 0, 40);
  cyl(g, 0.6, 0.66, 0.14, mat(P.stone), 0, 0.06, 0, 32);
  cyl(g, 0.46, 0.5, 0.14, mat(P.marble), 0, 0.2, 0, 32);
  // ballot box
  const bb = mat("#2f4d84", { r: 0.4, mt: 0.2 });
  box(g, 0.56, 0.42, 0.42, bb, -0.06, 0.34, 0);
  box(g, 0.6, 0.04, 0.46, mat("#22375f"), -0.06, 0.76, 0);
  box(g, 0.26, 0.02, 0.04, mat("#0b1220"), -0.06, 0.8, 0);
  const paper = box(g, 0.2, 0.22, 0.012, mat("#ffffff", { r: 0.6 }), -0.06, 0.78, 0);
  paper.rotation.z = 0.06;
  plane(g, 0.42, 0.12, signTex("VOTE", "#2f4d84", "#ffd166"), -0.06, 0.58, 0.212);
  // inked finger
  const skin = mat("#d9a06b", { r: 0.7 });
  cyl(g, 0.08, 0.09, 0.42, skin, 0.33, 0.34, 0.1, 16);
  ball(g, 0.08, skin, 0.33, 0.76, 0.1, 16);
  box(g, 0.1, 0.08, 0.02, mat("#5b21b6", { r: 0.3 }), 0.33, 0.66, 0.18);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    cyl(g, 0.03, 0.035, 0.18, mat(P.dark), Math.cos(a) * 0.86, 0.06, Math.sin(a) * 0.86, 8);
  }
  return g;
}

function pediment(p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, y: number, z: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  const o = new THREE.Mesh(geo, m);
  o.position.set(0, y, z - d / 2);
  return add(p, o);
}

function courthouse() {
  const g = new THREE.Group();
  const stone = mat("#ece6da", { r: 0.75 });
  box(g, 1.8, 0.2, 1.3, mat("#d9d1c1"), 0, 0, -0.15);
  for (let i = 0; i < 3; i++) box(g, 0.9 - i * 0.05, 0.067, 0.12, mat("#d9d1c1"), 0, 0.2 - 0.067 * (i + 1), 0.56 + i * 0.1);
  box(g, 1.45, 0.82, 0.8, stone, 0, 0.2, -0.3);
  windows(g, "z", 0.105, 1.1, 4, 0.4, 0.12, 0.3, glass());
  box(g, 0.24, 0.48, 0.03, mat(P.woodDark), 0, 0.2, 0.105);
  for (let i = 0; i < 6; i++) cyl(g, 0.05, 0.055, 0.78, mat(P.marble, { r: 0.5 }), -0.62 + i * 0.248, 0.2, 0.36, 16);
  box(g, 1.55, 0.1, 0.42, stone, 0, 0.98, 0.3);
  box(g, 1.55, 0.08, 1.1, stone, 0, 1.02, -0.15);
  pediment(g, 1.55, 0.34, 0.4, stone, 1.08, 0.3);
  const gold = mat(P.gold, { mt: 0.85, r: 0.3 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 20), gold);
  disc.rotation.x = Math.PI / 2; disc.position.set(0, 1.19, 0.51); add(g, disc);
  plane(g, 0.7, 0.07, signTex("COURT OF JUSTICE", "#ece6da", "#334155"), 0, 1.03, 0.512);
  return g;
}

function presidentsHouse() {
  const g = new THREE.Group();
  const red = mat(P.sandstone, { r: 0.85 });
  const cream = mat("#ead9b8", { r: 0.8 });
  box(g, 2.05, 0.22, 1.1, red, 0, 0, -0.35);
  box(g, 1.15, 0.6, 0.75, cream, 0, 0.22, -0.4);
  for (const x of [-0.8, 0.8]) {
    box(g, 0.48, 0.5, 0.75, cream, x, 0.22, -0.4);
    box(g, 0.5, 0.05, 0.77, red, x, 0.72, -0.4);
    windows(g, "z", -0.02, 0.3, 3, 0.36, 0.08, 0.2, glass(), x);
  }
  box(g, 1.17, 0.06, 0.77, red, 0, 0.82, -0.4);
  for (let i = 0; i < 8; i++) cyl(g, 0.035, 0.04, 0.58, mat(P.marble, { r: 0.5 }), -0.49 + i * 0.14, 0.24, 0.02, 12);
  box(g, 1.18, 0.06, 0.12, cream, 0, 0.82, 0.02);
  cyl(g, 0.3, 0.32, 0.18, red, 0, 0.88, -0.4, 28);
  cyl(g, 0.27, 0.28, 0.14, cream, 0, 1.06, -0.4, 28);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.3, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat("#cdb08a", { r: 0.6 }));
  dome.position.set(0, 1.2, -0.4); add(g, dome);
  cyl(g, 0.02, 0.05, 0.14, mat(P.gold, { mt: 0.8, r: 0.3 }), 0, 1.48, -0.4, 10);
  // garden with water channels and fountains
  box(g, 2.0, 0.04, 0.72, mat(P.grass, { r: 1 }), 0, 0, 0.58);
  for (const x of [-0.5, 0.5]) {
    box(g, 0.5, 0.05, 0.12, mat(P.water, { r: 0.08, mt: 0.3 }), x, 0, 0.58);
    cyl(g, 0.05, 0.07, 0.1, mat(P.marble), x, 0.04, 0.58, 12);
  }
  for (const x of [-0.9, 0.9]) { const t = tree(2, 0.7); t.position.set(x, 0.04, 0.6); add(g, t); }
  const tick = flagPole(g, 0.45, 0.22, 0, 1.53, -0.4);
  combineTicks(g, [tick]);
  return g;
}

function parliamentHouse() {
  const g = new THREE.Group();
  const red = mat(P.sandstone, { r: 0.85 });
  const cream = mat("#efe1c2", { r: 0.8 });
  cyl(g, 1.0, 1.04, 0.14, red, 0, 0, 0, 48);
  cyl(g, 0.82, 0.82, 0.56, cream, 0, 0.14, 0, 48);
  const n = 28;
  const col = mat(P.marble, { r: 0.5 });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    cyl(g, 0.028, 0.03, 0.5, col, Math.cos(a) * 0.93, 0.14, Math.sin(a) * 0.93, 8);
  }
  cyl(g, 0.98, 0.98, 0.06, red, 0, 0.64, 0, 48);
  cyl(g, 0.5, 0.52, 0.26, cream, 0, 0.7, 0, 36);
  cyl(g, 0.53, 0.53, 0.04, red, 0, 0.96, 0, 36);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat("#d8c8a6", { r: 0.6 }));
  dome.scale.y = 0.45; dome.position.y = 1.0; add(g, dome);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    box(g, 0.08, 0.13, 0.02, glass(), Math.cos(a) * 0.505, 0.75, Math.sin(a) * 0.505).rotation.y = -a + Math.PI / 2;
  }
  const tick = flagPole(g, 0.5, 0.24, 0, 1.18, 0);
  combineTicks(g, [tick]);
  return g;
}

function nationalFlagPlaza() {
  const g = new THREE.Group();
  cyl(g, 1.0, 1.0, 0.05, mat("#d9d3c6", { r: 0.9 }), 0, 0, 0, 48);
  cyl(g, 0.72, 0.72, 0.055, mat("#bfb6a4", { r: 0.9 }), 0, 0, 0, 48);
  // flower ring in saffron / white / green
  const fl = ["#ff9933", "#ffffff", "#138808"];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ball(g, 0.05, mat(fl[Math.floor(i / 12)]), Math.cos(a) * 0.86, 0.1, Math.sin(a) * 0.86, 8);
  }
  cyl(g, 0.32, 0.36, 0.1, mat(P.marble), 0, 0.05, 0, 32);
  cyl(g, 0.2, 0.24, 0.1, mat(P.marble), 0, 0.15, 0, 32);
  const tick = flagPole(g, 2.1, 0.75, 0, 0.25, 0);
  for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    const l = lamp(); l.scale.setScalar(0.65);
    l.position.set(Math.cos(a) * 0.62, 0.05, Math.sin(a) * 0.62); l.rotation.y = -a - Math.PI / 2; g.add(l);
  }
  combineTicks(g, [tick]);
  return g;
}

function mediaTower() {
  const g = new THREE.Group();
  pad(g, 1.4, 1.4, P.concrete);
  box(g, 0.9, 0.42, 0.7, mat("#e5e7eb", { r: 0.6 }), 0, 0.05, 0.25);
  windows(g, "z", 0.605, 0.6, 4, 0.18, 0.1, 0.16);
  plane(g, 0.7, 0.1, signTex("NEWS 24", "#dc2626", "#ffffff"), 0, 0.38, 0.606);
  const red = mat("#d4442f", { r: 0.5, mt: 0.4 });
  const wht = mat("#f1f1f1", { r: 0.5, mt: 0.4 });
  const H = 2.6, b = 0.32, t = 0.06;
  const at = (y: number) => b + ((t - b) * y) / H;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const y0 = (H * k) / 4, y1 = (H * (k + 1)) / 4;
      beam(g, v(sx * at(y0), y0 + 0.05, sz * at(y0) - 0.3), v(sx * at(y1), y1 + 0.05, sz * at(y1) - 0.3), 0.04, k % 2 ? wht : red);
    }
  }
  for (let k = 1; k <= 8; k++) {
    const y = (H * k) / 9, w = at(y);
    const c = [v(-w, y, -w - 0.3), v(w, y, -w - 0.3), v(w, y, w - 0.3), v(-w, y, w - 0.3)];
    for (let i = 0; i < 4; i++) beam(g, c[i], c[(i + 1) % 4], 0.02, k % 2 ? wht : red);
  }
  const dishM = mat("#f8fafc", { r: 0.35, mt: 0.3 });
  ([[1.3, 0.4], [1.85, -0.9], [0.9, 2.4]] as const).forEach(([y, ang], i) => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.2 - i * 0.03, 20, 8, 0, Math.PI * 2, 0, Math.PI / 4.5), dishM);
    d.material.side = THREE.DoubleSide;
    d.rotation.set(Math.PI / 2, 0, 0);
    const holder = new THREE.Group();
    holder.add(d); d.position.z = -0.18;
    holder.position.set(0, y, -0.3); holder.rotation.y = ang;
    add(g, holder);
  });
  cyl(g, 0.012, 0.02, 0.5, metal(), 0, H + 0.05, -0.3, 8);
  const beacon = ball(g, 0.04, mat("#ff2a2a", { e: "#ff2a2a", ei: 3 }), 0, H + 0.57, -0.3, 10);
  g.userData.tick = ((tt: number) => { beacon.visible = Math.sin(tt * 3) > -0.2; }) as Tick;
  return g;
}

function constitutionMonument() {
  const g = new THREE.Group();
  const marble = mat(P.marble, { r: 0.45 });
  box(g, 1.7, 0.08, 1.7, mat("#d3ccbd"), 0, 0, 0);
  box(g, 1.35, 0.1, 1.35, mat(P.stone), 0, 0.08, 0);
  box(g, 0.95, 0.55, 0.65, marble, 0, 0.18, 0);
  box(g, 1.0, 0.05, 0.7, mat(P.stone), 0, 0.73, 0);
  const gold = mat(P.gold, { mt: 0.85, r: 0.3 });
  plane(g, 0.62, 0.13, signTex("WE, THE PEOPLE", "#efebe4", "#7a5a1f"), 0, 0.55, 0.326);
  cyl(g, 0.06, 0.06, 0.02, gold, 0, 0.3, 0.32, 20).rotation.x = Math.PI / 2;
  // open book
  const book = new THREE.Group();
  const cover = mat(P.navy, { r: 0.5 });
  const page = mat("#fbf5e6", { r: 0.7 });
  const ink = mat("#475569", { r: 0.8 });
  for (const s of [-1, 1]) {
    const half = new THREE.Group();
    box(half, 0.5, 0.03, 0.66, cover, s * 0.25, 0, 0);
    box(half, 0.46, 0.05, 0.6, page, s * 0.24, 0.03, 0);
    for (let i = 0; i < 7; i++) box(half, 0.34, 0.004, 0.018, ink, s * 0.24, 0.08, -0.22 + i * 0.07);
    half.rotation.z = s * 0.22;
    book.add(half);
  }
  box(book, 0.05, 0.05, 0.66, cover, 0, -0.02, 0);
  book.rotation.x = -0.45;
  book.position.set(0, 0.95, 0);
  add(g, book);
  for (const [x, z] of [[-0.72, 0.72], [0.72, 0.72], [-0.72, -0.72], [0.72, -0.72]] as const) {
    cyl(g, 0.05, 0.06, 0.32, marble, x, 0.08, z, 12);
    ball(g, 0.05, gold, x, 0.44, z, 10);
  }
  return g;
}

const BUILDERS: Record<string, () => THREE.Group> = {
  "streetlight": streetlight,
  "dustbin": dustbins,
  "road": roadTile,
  "park": park,
  "water-tower": waterTower,
  "police-post": policePost,
  "school": school,
  "local-market": localMarket,
  "panchayat-office": panchayatOffice,
  "hospital": hospital,
  "voting-booth-monument": votingBoothMonument,
  "courthouse": courthouse,
  "presidents-house": presidentsHouse,
  "parliament-house": parliamentHouse,
  "national-flag-plaza": nationalFlagPlaza,
  "media-tower": mediaTower,
  "constitution-monument": constitutionMonument,
};

export function hasModel(itemId: string) { return itemId in BUILDERS; }

/** A fresh 3D model for a catalog item, or null if none is defined. */
export function buildItemModel(itemId: string): THREE.Group | null {
  const make = BUILDERS[itemId];
  if (!make) return null;
  const g = make();
  if (!g.userData.tick) combineTicks(g, []);
  g.userData.itemId = itemId;
  return g;
}

/** Free the geometries of a model tree (materials/textures are shared). */
export function disposeGeometries(root: THREE.Object3D) {
  const shared = new Set<THREE.Material>(matCache.values());
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      // Per-mesh materials (flags, awnings, signs) are not in the cache.
      const mm = m.material as THREE.Material;
      if (!shared.has(mm)) mm.dispose();
    }
  });
}
