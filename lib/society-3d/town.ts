// lib/society-3d/town.ts
// The town diorama: a floating grass island cut by two roads into four
// districts of building plots. Every catalog item has a fixed plot, so the
// town fills in like a planned city as the student builds.
import * as THREE from "three";
import { buildItemModel, car as buildCar, lamp, mat, stripeTex, tree, disposeGeometries, type Tick } from "./models";

export const HALF = 6.3;        // island half-size
const ROAD = 0.55;              // road half-width
const WALK = 0.28;              // sidewalk width
const A = 2.15, B = 4.55;       // plot centre offsets from the roads

interface Slot { x: number; z: number }

// Plots for the buildings. Small items (lights, bins, road) are handled apart.
const SLOTS: Record<string, Slot> = {
  "park":                  { x: -A, z: -A },
  "school":                { x: -B, z: -A },
  "water-tower":           { x: -B, z: -B },
  "police-post":           { x: -A, z: -B },
  "local-market":          { x: A,  z: -A },
  "panchayat-office":      { x: B,  z: -A },
  "hospital":              { x: B,  z: -B },
  "voting-booth-monument": { x: A,  z: -B },
  "courthouse":            { x: -A, z: A },
  "presidents-house":      { x: -B, z: A },
  "parliament-house":      { x: -B, z: B },
  "media-tower":           { x: -A, z: B },
  "national-flag-plaza":   { x: A,  z: A },
  "constitution-monument": { x: B,  z: A },
};
// Two plots stay a small grove forever.
const GROVES: Slot[] = [{ x: A, z: B }, { x: B, z: B }];

// Face the nearest road: inner row faces the x-axis road, outer row the z-axis road.
function facing({ x, z }: Slot): number {
  if (Math.abs(z) < 3) return z < 0 ? 0 : Math.PI;
  return x < 0 ? Math.PI / 2 : -Math.PI / 2;
}

// Deterministic pseudo-random so the scenery is the same on every visit.
function rng(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

function addMesh(p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true; o.receiveShadow = true;
  p.add(o);
  return o;
}
const slab = (p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) =>
  addMesh(p, new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z);

export function buildIsland(): THREE.Group {
  const g = new THREE.Group();
  const size = HALF * 2;
  slab(g, size, 0.14, size, mat("#74b552", { r: 1 }), 0, -0.14, 0);
  slab(g, size, 0.5, size, mat("#7b5a3c", { r: 1 }), 0, -0.64, 0);
  slab(g, size - 0.1, 0.45, size - 0.1, mat("#6a4c33", { r: 1 }), 0, -1.09, 0);
  const rock = new THREE.Mesh(new THREE.ConeGeometry((size - 0.1) * Math.SQRT1_2, 3.2, 4, 3),
    mat("#5c4a3d", { r: 1, flat: true }));
  rock.rotation.set(Math.PI, Math.PI / 4, 0);
  rock.position.y = -1.09 - 1.6;
  // roughen the rock so it doesn't read as a perfect pyramid
  const pos = rock.geometry.attributes.position as THREE.BufferAttribute;
  const r = rng(7);
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < 1.5 && pos.getY(i) > -1.5) {
      pos.setX(i, pos.getX(i) * (0.88 + r() * 0.2));
      pos.setZ(i, pos.getZ(i) * (0.88 + r() * 0.2));
    }
  }
  rock.geometry.computeVertexNormals();
  g.add(rock);

  // Edge trees and shrubs, skipping road ends.
  const rand = rng(42);
  for (let i = 0; i < 4; i++) {
    for (let k = -HALF + 0.35; k <= HALF - 0.35; k += 0.62) {
      if (Math.abs(k) < ROAD + WALK + 0.3) continue;
      if (rand() < 0.3) continue;
      const t = tree(Math.floor(rand() * 4), 0.55 + rand() * 0.3);
      const edge = HALF - 0.3;
      const [x, z] = [[k, -edge], [k, edge], [-edge, k], [edge, k]][i];
      t.position.set(x + (rand() - 0.5) * 0.15, 0, z + (rand() - 0.5) * 0.15);
      t.rotation.y = rand() * Math.PI * 2;
      g.add(t);
    }
  }
  // Colourful flower patches scattered over the open grass.
  const petals = ["#f43f5e", "#f59e0b", "#a855f7", "#ec4899", "#facc15", "#ffffff", "#38bdf8"];
  for (let i = 0; i < 22; i++) {
    const along = (rand() - 0.5) * (HALF * 2 - 1.2);
    const edge = HALF - 0.75 - rand() * 0.25;
    const side = Math.floor(rand() * 4);
    const [cx, cz] = [[along, -edge], [along, edge], [-edge, along], [edge, along]][side];
    if (Math.abs(along) < ROAD + WALK + 0.4) continue;
    const color = mat(petals[Math.floor(rand() * petals.length)], { r: 0.6 });
    for (let k = 0; k < 5; k++) {
      addMesh(g, new THREE.SphereGeometry(0.055, 8, 6), color,
        cx + (rand() - 0.5) * 0.35, 0.06, cz + (rand() - 0.5) * 0.35);
    }
  }
  for (const s of GROVES) {
    for (let i = 0; i < 5; i++) {
      const t = tree(Math.floor(rand() * 4), 0.8 + rand() * 0.4);
      t.position.set(s.x + (rand() - 0.5) * 1.5, 0, s.z + (rand() - 0.5) * 1.5);
      g.add(t);
    }
    for (let i = 0; i < 4; i++) {
      const rk = addMesh(g, new THREE.DodecahedronGeometry(0.1 + rand() * 0.08), mat("#9a958c", { flat: true }),
        s.x + (rand() - 0.5) * 1.8, 0.05, s.z + (rand() - 0.5) * 1.8);
      rk.rotation.set(rand(), rand(), rand());
    }
  }
  return g;
}

/** Dirt tracks before the Road is built, paved streets after. */
export function buildRoads(paved: boolean): THREE.Group {
  const g = new THREE.Group();
  const L = HALF * 2;
  if (!paved) {
    const dirt = mat("#c9ab7c", { r: 1 });
    slab(g, L, 0.012, ROAD * 1.6, dirt, 0, 0, 0);
    slab(g, ROAD * 1.6, 0.013, L, dirt, 0, 0, 0);
    return g;
  }
  const asphalt = mat("#3b3f45", { r: 0.95 });
  const walk = mat("#cfccc4", { r: 0.95 });
  const paint = mat("#f5f5ef", { r: 0.6 });
  const yellow = mat("#f2c230", { r: 0.6 });
  slab(g, L, 0.03, ROAD * 2, asphalt, 0, 0, 0);
  slab(g, ROAD * 2, 0.031, L, asphalt, 0, 0, 0);
  const inner = ROAD + WALK;
  const armLen = HALF - inner;
  const armMid = inner + armLen / 2;
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    // sidewalks along each arm, both sides
    slab(g, armLen, 0.07, WALK, walk, s * armMid, 0, t * (ROAD + WALK / 2));
    slab(g, WALK, 0.07, armLen, walk, t * (ROAD + WALK / 2), 0, s * armMid);
  }
  for (const s of [-1, 1]) {
    // centre dashes
    for (let k = inner + 0.4; k < HALF - 0.2; k += 0.6) {
      slab(g, 0.3, 0.004, 0.05, yellow, s * k, 0.03, 0);
      slab(g, 0.05, 0.004, 0.3, yellow, 0, 0.031, s * k);
    }
    // zebra crossings
    for (let i = 0; i < 6; i++) {
      const o = -ROAD + 0.1 + i * 0.18;
      slab(g, 0.1, 0.004, 0.32, paint, o, 0.031, s * (ROAD + 0.22));
      slab(g, 0.32, 0.004, 0.1, paint, s * (ROAD + 0.22), 0.031, o);
    }
  }
  return g;
}

/** Plots not yet built show as surveyed dirt with corner stakes. */
export function buildPlot(): THREE.Group {
  const g = new THREE.Group();
  slab(g, 2.0, 0.015, 2.0, mat("#b39a74", { r: 1 }), 0, 0, 0);
  const wood = mat("#a0703f");
  const tape = mat("#f59e0b", { r: 0.6 });
  const c = 0.95;
  const corners = [[-c, -c], [c, -c], [c, c], [-c, c]];
  corners.forEach(([x, z]) => slab(g, 0.05, 0.22, 0.05, wood, x, 0, z));
  for (let i = 0; i < 4; i++) {
    const [x1, z1] = corners[i], [x2, z2] = corners[(i + 1) % 4];
    slab(g, Math.abs(x2 - x1) || 0.015, 0.015, Math.abs(z2 - z1) || 0.015, tape, (x1 + x2) / 2, 0.17, (z1 + z2) / 2);
  }
  return g;
}

export interface Placed { root: THREE.Object3D; tick?: Tick }

/** The 3D object(s) for an owned item, positioned on its plot. */
export function placeItem(itemId: string): THREE.Object3D | null {
  const holder = new THREE.Group();
  holder.userData.itemId = itemId;
  if (itemId === "streetlight") {
    const spots: [number, number, number][] = [];
    const e = ROAD + WALK / 2;
    for (const k of [1.4, 3.4, 5.4]) {
      spots.push([k, -e, 0], [-k, e, Math.PI], [e, k, -Math.PI / 2], [-e, -k, Math.PI / 2]);
    }
    for (const [x, z, ry] of spots) {
      const l = lamp(); l.scale.setScalar(0.85);
      l.position.set(x, 0.07, z); l.rotation.y = ry; holder.add(l);
    }
    return holder;
  }
  if (itemId === "dustbin") {
    const m = buildItemModel("dustbin")!;
    m.scale.setScalar(0.55);
    m.position.set(-2.2, 0.07, ROAD + WALK / 2);
    m.rotation.y = Math.PI;
    holder.add(m);
    const m2 = buildItemModel("dustbin")!;
    m2.scale.setScalar(0.55);
    m2.position.set(ROAD + WALK / 2, 0.07, 2.6);
    m2.rotation.y = -Math.PI / 2;
    holder.add(m2);
    return holder;
  }
  if (itemId === "road") {
    // The streets themselves are swapped by buildRoads; add traffic.
    // Traffic that drives along the streets and wraps around the island.
    const cars: [string, number, number, number][] = [
      ["#e0483e", 3.2, -0.25, 0], ["#2563eb", -2.6, 0.25, Math.PI],
      ["#f8fafc", 0.25, 3.8, -Math.PI / 2], ["#10b981", -0.25, -4.2, Math.PI / 2],
    ];
    const movers: { o: THREE.Object3D; dir: THREE.Vector3 }[] = [];
    for (const [c, x, z, ry] of cars) {
      const k = buildCar(c);
      k.position.set(x, 0.03, z); k.rotation.y = ry; holder.add(k);
      movers.push({ o: k, dir: new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry)) });
    }
    let last = -1;
    holder.userData.tick = ((t: number) => {
      const dt = last < 0 ? 0 : Math.min(0.05, t - last);
      last = t;
      for (const { o, dir } of movers) {
        o.position.addScaledVector(dir, dt * 0.9);
        for (const ax of ["x", "z"] as const) {
          if (o.position[ax] > HALF - 0.4) o.position[ax] = -HALF + 0.4;
          else if (o.position[ax] < -HALF + 0.4) o.position[ax] = HALF - 0.4;
        }
      }
    }) as Tick;
    return holder;
  }
  const slot = SLOTS[itemId];
  const model = buildItemModel(itemId);
  if (!slot || !model) return null;
  model.position.set(slot.x, 0, slot.z);
  model.rotation.y = facing(slot);
  holder.add(model);
  return holder;
}

export function emptySlots(owned: Set<string>): Slot[] {
  return Object.entries(SLOTS).filter(([id]) => !owned.has(id)).map(([, s]) => s);
}

/** Puffy low-poly clouds drifting above the island. */
export function buildClouds(): { group: THREE.Group; tick: Tick } {
  const g = new THREE.Group();
  const white = mat("#ffffff", { r: 1, flat: true });
  const rand = rng(11);
  const clouds: THREE.Group[] = [];
  for (let i = 0; i < 5; i++) {
    const c = new THREE.Group();
    const n = 3 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35 + rand() * 0.3, 1), white);
      s.position.set(k * 0.45 - n * 0.22, rand() * 0.3, (rand() - 0.5) * 0.5);
      s.castShadow = true;
      c.add(s);
    }
    c.position.set((rand() - 0.5) * 22, 8.5 + rand() * 2, (rand() - 0.5) * 16 - 4);
    c.userData.speed = 0.15 + rand() * 0.2;
    clouds.push(c); g.add(c);
  }
  return {
    group: g,
    tick: () => {
      for (const c of clouds) {
        c.position.x += c.userData.speed * 0.016;
        if (c.position.x > 12) c.position.x = -12;
      }
    },
  };
}

/**
 * Striped hot-air balloons drifting behind the island. The group's local +z
 * is meant to point at the camera (call `face(azimuth)` each frame), and the
 * balloons stay at negative z, so they always fill the background and never
 * hide the town.
 */
export function buildBalloons(): { group: THREE.Group; tick: Tick; face: (azimuth: number) => void } {
  const g = new THREE.Group();
  const looks: [string, string][] = [
    ["#ef4444", "#facc15"], ["#8b5cf6", "#f0abfc"], ["#0ea5e9", "#ffffff"], ["#f97316", "#22c55e"],
  ];
  const basket = mat("#9a6a3a", { r: 0.9 });
  const rope = mat("#5b4636", { r: 0.9 });
  const balloons = looks.map(([a, b], i) => {
    const bal = new THREE.Group();
    const env = new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 16),
      new THREE.MeshStandardMaterial({ map: stripeTex(a, b), roughness: 0.55 }));
    env.scale.set(1, 1.18, 1);
    env.position.y = 1.25;
    env.castShadow = true;
    bal.add(env);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.16, 0.25, 16), mat(a, { r: 0.6 }));
    skirt.position.y = 0.42;
    bal.add(skirt);
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.24), basket);
    bk.castShadow = true;
    bal.add(bk);
    for (const [x, z] of [[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1]]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.3, 0.012), rope);
      r.position.set(x * 1.2, 0.24, z * 1.2);
      bal.add(r);
    }
    bal.scale.setScalar(0.85);
    const spots = [[-9.5, -6, 1.2], [-3.5, -10, 2.2], [4, -10, 1.4], [8.5, -5, 0.8]];
    const [x, z, y] = spots[i];
    bal.userData = { x, z, y, phase: i * 1.7 };
    g.add(bal);
    return bal;
  });
  const place = (t: number) => {
    for (const b of balloons) {
      const u = b.userData;
      b.position.set(u.x + Math.sin(t * 0.15 + u.phase) * 1.2,
                     u.y + Math.sin(t * 0.6 + u.phase) * 0.35,
                     u.z);
      b.rotation.y = t * 0.1 + u.phase;
    }
  };
  place(0);
  return { group: g, tick: place, face: (azimuth) => { g.rotation.y = azimuth; } };
}

export { disposeGeometries };
