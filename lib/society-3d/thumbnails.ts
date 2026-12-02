// lib/society-3d/thumbnails.ts
// Renders each item's 3D model once, with one shared off-screen WebGL
// renderer, into a PNG data URL for the catalog cards. Using pictures (not a
// live canvas per card) keeps the page to two WebGL contexts in total.
import * as THREE from "three";
import { buildItemModel, disposeGeometries } from "./models";

const SIZE = 256;
const cache = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();

interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
}
let stage: Stage | null | undefined;

function getStage(): Stage | null {
  if (stage !== undefined) return stage;
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight("#dceeff", "#9c8a6a", 1.4));
    const sun = new THREE.DirectionalLight("#fff3dd", 2.6);
    sun.position.set(3, 6, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    const sc = sun.shadow.camera;
    sc.left = -3; sc.right = 3; sc.top = 3; sc.bottom = -3; sc.near = 0.1; sc.far = 20;
    scene.add(sun);
    const fill = new THREE.DirectionalLight("#cfe0ff", 0.6);
    fill.position.set(-4, 3, -2);
    scene.add(fill);

    // Soft contact shadow under each model.
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.22 }));
    catcher.rotation.x = -Math.PI / 2;
    catcher.receiveShadow = true;
    scene.add(catcher);

    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
    stage = { renderer, scene, camera, sun };
  } catch {
    stage = null; // no WebGL: callers fall back to the emoji
  }
  return stage;
}

function render(itemId: string): string | null {
  const s = getStage();
  if (!s) return null;
  const model = buildItemModel(itemId);
  if (!model) return null;
  (model.userData.tick as ((t: number) => void) | undefined)?.(1.3);
  s.scene.add(model);

  const box = new THREE.Box3().setFromObject(model);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const target = sphere.center.clone();
  target.y = box.min.y + (box.max.y - box.min.y) * 0.45;
  const dir = new THREE.Vector3(0.9, 0.75, 1.35).normalize();
  const dist = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(s.camera.fov / 2))) * 0.92;
  s.camera.position.copy(target).addScaledVector(dir, dist);
  s.camera.lookAt(target);
  s.sun.target.position.copy(target);
  s.sun.position.copy(target).add(new THREE.Vector3(3, 6, 4));
  s.sun.target.updateMatrixWorld();

  s.renderer.render(s.scene, s.camera);
  const url = s.renderer.domElement.toDataURL("image/png");
  s.scene.remove(model);
  disposeGeometries(model);
  return url;
}

/** A PNG data URL of the item's 3D model, or null if it can't be drawn. */
export function getItemThumbnail(itemId: string): Promise<string | null> {
  let p = cache.get(itemId);
  if (!p) {
    // One at a time, yielding between renders so the page stays responsive.
    p = queue.then(() => new Promise<string | null>((resolve) => {
      setTimeout(() => {
        try { resolve(render(itemId)); } catch { resolve(null); }
      }, 0);
    }));
    queue = p;
    cache.set(itemId, p);
  }
  return p;
}
