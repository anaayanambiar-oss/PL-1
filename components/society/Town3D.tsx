// components/society/Town3D.tsx
// Interactive 3D town (three.js). Loaded with next/dynamic + ssr:false from
// TownView, so three.js never runs on the server and stays out of the main
// bundle. Drag to orbit; buttons zoom and reset. Newly built items drop
// onto their plot. Rendering pauses while the canvas is off-screen.
"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  buildBalloons, buildClouds, buildIsland, buildPlot, buildRoads, disposeGeometries, emptySlots, placeItem,
} from "@/lib/society-3d/town";
import { getItem } from "@/lib/society-config";
import type { Tick } from "@/lib/society-3d/models";

interface Props {
  ownedItems: string[];
  onUnsupported: () => void; // no WebGL: parent shows the 2D grid instead
}

interface Engine {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  items: Map<string, THREE.Object3D>;
  roads: THREE.Group | null;
  plots: THREE.Group;
  pops: { o: THREE.Object3D; start: number; delay: number; base: number; y: number }[];
  ticks: Set<Tick>;
  reduced: boolean;
}

const HOME = new THREE.Vector3(17, 16, 19.5);
const easeOutBack = (x: number) => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);

export default function Town3D({ ownedItems, onUnsupported }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null);

  // ── Set up the scene once ────────────────────────────────────────────
  useEffect(() => {
    const wrap = wrapRef.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      onUnsupported();
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "pan-y";
    wrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.35;
    scene.fog = new THREE.Fog("#fbcfe8", 34, 70);

    scene.add(new THREE.HemisphereLight("#cfe4ff", "#a38a5c", 1.3));
    const sun = new THREE.DirectionalLight("#fff0d6", 2.8);
    sun.position.set(9, 16, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 3;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 45 });
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
    camera.position.copy(HOME);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.enableZoom = false; // page scroll stays page scroll; buttons zoom
    controls.minDistance = 9;
    controls.maxDistance = 42;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = 1.2;
    controls.autoRotate = !reduced;
    controls.autoRotateSpeed = 0.45;
    controls.addEventListener("start", () => { controls.autoRotate = false; });

    scene.add(buildIsland());
    const plots = new THREE.Group();
    scene.add(plots);
    const clouds = buildClouds();
    scene.add(clouds.group);
    const balloons = buildBalloons();
    scene.add(balloons.group);

    const engine: Engine = {
      renderer, scene, camera, controls, items: new Map(), roads: null, plots,
      pops: [], ticks: new Set([clouds.tick, balloons.tick]), reduced,
    };
    engineRef.current = engine;

    // Size to the wrapper.
    const resize = () => {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      // Pull back on narrow (portrait) frames so the whole island fits.
      camera.zoom = Math.min(1, (w / h) * 1.05);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    // Render loop, paused while off-screen.
    const clock = new THREE.Clock();
    const loop = () => {
      const t = clock.getElapsedTime();
      for (const tick of engine.ticks) tick(reduced ? 1.3 : t);
      engine.pops = engine.pops.filter((p) => {
        if (p.start < 0) p.start = t;
        const k = Math.min(1, Math.max(0, (t - p.start - p.delay) / 0.9));
        const s = Math.max(0.001, easeOutBack(k)) * p.base;
        p.o.scale.set(s, s, s);
        p.o.position.y = p.y + (1 - k) * 0.8;
        return k < 1;
      });
      controls.update();
      balloons.face(Math.atan2(camera.position.x, camera.position.z));
      renderer.render(scene, camera);
    };
    const io = new IntersectionObserver(([e]) => {
      renderer.setAnimationLoop(e.isIntersecting ? loop : null);
    });
    io.observe(wrap);

    // Hover labels.
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse" || ev.buttons) { setHover(null); return; }
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects([...engine.items.values()], true)[0];
      let o: THREE.Object3D | null = hit?.object ?? null;
      while (o && !o.userData.itemId) o = o.parent;
      const id = o?.userData.itemId as string | undefined;
      setHover(id ? { name: getItem(id)?.name ?? id, x: ev.clientX - r.left, y: ev.clientY - r.top } : null);
    };
    const onLeave = () => setHover(null);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerleave", onLeave);

    return () => {
      io.disconnect();
      ro.disconnect();
      renderer.setAnimationLoop(null);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      controls.dispose();
      disposeGeometries(scene);
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      engineRef.current = null;
    };
  }, [onUnsupported]);

  // ── Sync owned items into the scene ──────────────────────────────────
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    const owned = new Set(ownedItems);
    const firstSync = e.items.size === 0 && e.roads === null;
    let order = 0;
    for (const id of owned) {
      if (e.items.has(id)) continue;
      const o = placeItem(id);
      if (!o) continue;
      e.scene.add(o);
      e.items.set(id, o);
      o.traverse((c) => { if (c.userData.tick) e.ticks.add(c.userData.tick as Tick); });
      if (!e.reduced) {
        // Each piece drops in and springs to size around its own spot.
        const delay = firstSync ? 0.2 + order * 0.12 : 0.1;
        o.children.forEach((c, i) => {
          e.pops.push({ o: c, start: -1, delay: delay + i * 0.04, base: c.scale.x, y: c.position.y });
          c.scale.setScalar(0.001);
        });
        order++;
      }
    }

    // Streets: dirt until the Road is built.
    const paved = owned.has("road");
    if (!e.roads || e.roads.userData.paved !== paved) {
      if (e.roads) { e.scene.remove(e.roads); disposeGeometries(e.roads); }
      e.roads = buildRoads(paved);
      e.roads.userData.paved = paved;
      e.scene.add(e.roads);
    }

    // Surveyed plots for buildings still to come.
    e.plots.children.slice().forEach((c) => { e.plots.remove(c); disposeGeometries(c); });
    for (const s of emptySlots(owned)) {
      const p = buildPlot();
      p.position.set(s.x, 0, s.z);
      e.plots.add(p);
    }
  }, [ownedItems]);

  function zoom(f: number) {
    const e = engineRef.current;
    if (!e) return;
    const off = e.camera.position.clone().sub(e.controls.target);
    const len = THREE.MathUtils.clamp(off.length() * f, e.controls.minDistance, e.controls.maxDistance);
    e.camera.position.copy(e.controls.target).add(off.setLength(len));
    e.controls.autoRotate = false;
  }
  function reset() {
    const e = engineRef.current;
    if (!e) return;
    e.camera.position.copy(HOME);
    e.controls.target.set(0, 0, 0);
    e.controls.autoRotate = !e.reduced;
  }

  return (
    <div className="relative h-full w-full">
      <div ref={wrapRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />
      {hover && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg
                     bg-ink/85 px-2.5 py-1 text-xs font-semibold text-white shadow-lg backdrop-blur"
          style={{ left: hover.x, top: hover.y - 12 }}
        >
          {hover.name}
        </div>
      )}
      <div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
        {[
          { label: "Zoom in", text: "+", on: () => zoom(0.82) },
          { label: "Zoom out", text: "−", on: () => zoom(1.22) },
          { label: "Reset view", text: "⟲", on: reset },
        ].map((b) => (
          <button
            key={b.label}
            type="button"
            onClick={b.on}
            aria-label={b.label}
            title={b.label}
            className="h-8 w-8 rounded-full bg-white/85 text-ink font-bold shadow-md ring-1 ring-black/5
                       backdrop-blur hover:bg-white transition"
          >
            {b.text}
          </button>
        ))}
      </div>
    </div>
  );
}
