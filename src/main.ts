import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import "./style.css";

// ------------------------------------------------------------------ config
type View = { az: number; el: number; dist: number; fov: number };

const TARGET = new THREE.Vector3(0, 0.5, 0); // shelf is 1 m tall, centred at origin
const DEFAULT_VIEW: View = { az: 35, el: 18, dist: 2.6, fov: 35 };

const PRESETS: Record<string, Omit<View, "fov">> = {
  正面: { az: 0, el: 4, dist: 2.6 },
  侧面: { az: 90, el: 4, dist: 2.6 },
  背面: { az: 180, el: 4, dist: 2.6 },
  "斜 45°": { az: 40, el: 22, dist: 2.6 },
  俯视: { az: 0, el: 89, dist: 2.4 },
  低角度: { az: -30, el: -4, dist: 1.9 },
};

type Finish = { label: string; swatch: string; color: string; metalness: number; roughness: number; clearcoat?: number };
const FINISHES: Record<string, Finish> = {
  graphite: { label: "石墨灰喷涂", swatch: "#3a3f46", color: "#2b2f35", metalness: 0.2, roughness: 0.42, clearcoat: 0.35 },
  black: { label: "哑光黑", swatch: "#151515", color: "#121212", metalness: 0.0, roughness: 0.62 },
  white: { label: "暖白喷涂", swatch: "#ebe8e2", color: "#e6e3dc", metalness: 0.0, roughness: 0.48, clearcoat: 0.2 },
  chrome: { label: "镀铬", swatch: "#dfe3e8", color: "#ffffff", metalness: 1.0, roughness: 0.1 },
  steel: { label: "拉丝不锈钢", swatch: "#b9bec3", color: "#d4d8dc", metalness: 1.0, roughness: 0.32 },
  brass: { label: "香槟金", swatch: "#c9ab6e", color: "#d1b277", metalness: 1.0, roughness: 0.28 },
};

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ------------------------------------------------------------------ renderer / scene
const canvas = document.querySelector<HTMLCanvasElement>("#scene")!;
declare global { interface Window { __appStarted?: boolean; __fail?: (msg: string) => void } }
window.__appStarted = true;

function hasWebGL2() {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
}
if (!hasWebGL2()) {
  const msg = "此浏览器无法创建 WebGL2：请开启浏览器的“硬件加速”，或换用最新版 Chrome / Edge / Firefox。";
  window.__fail?.(msg);
  throw new Error(msg);
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const BG = new THREE.Color("#e9e6e1");
const scene = new THREE.Scene();
scene.background = BG;

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.9;

const camera = new THREE.PerspectiveCamera(DEFAULT_VIEW.fov, window.innerWidth / window.innerHeight, 0.05, 50);

// key light with soft shadow
const key = new THREE.DirectionalLight("#fff6ea", 2.2);
key.position.set(1.0, 4.2, 1.6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -1;
key.shadow.camera.right = 1;
key.shadow.camera.top = 1.4;
key.shadow.camera.bottom = -0.6;
key.shadow.camera.near = 0.5;
key.shadow.camera.far = 8;
key.shadow.radius = 4;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.002;
scene.add(key);
scene.add(new THREE.HemisphereLight("#ffffff", "#b9b2a8", 0.5));

// floor: catches shadows only, so it also works with a transparent background
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(6, 64),
  new THREE.ShadowMaterial({ opacity: 0.22 }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// soft contact blob under the rack
const blob = new THREE.Mesh(
  new THREE.PlaneGeometry(0.75, 0.65),
  new THREE.MeshBasicMaterial({ map: radialTexture(), transparent: true, depthWrite: false, opacity: 0.45 }),
);
blob.rotation.x = -Math.PI / 2;
blob.position.y = 0.001;
scene.add(blob);

function radialTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,0.55)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ controls
const controls = new OrbitControls(camera, canvas);
controls.target.copy(TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.6;
controls.maxDistance = 6;
controls.maxPolarAngle = THREE.MathUtils.degToRad(100);
controls.autoRotateSpeed = 1.2;

// keep the rack centred in the area not covered by the side panel
const PANEL_W = 312;
function updateViewOffset(forExport = false) {
  const w = window.innerWidth, h = window.innerHeight;
  if (forExport || w <= 640) camera.clearViewOffset();
  else camera.setViewOffset(w + PANEL_W, h, PANEL_W, 0, w, h);
  camera.updateProjectionMatrix();
}

function viewToPosition(v: View, out = new THREE.Vector3()) {
  const az = THREE.MathUtils.degToRad(v.az);
  const el = THREE.MathUtils.degToRad(v.el);
  return out
    .set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az))
    .multiplyScalar(v.dist)
    .add(controls.target);
}

function currentView(): View {
  const d = camera.position.clone().sub(controls.target);
  const dist = d.length();
  return {
    az: THREE.MathUtils.radToDeg(Math.atan2(d.x, d.z)),
    el: THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(d.y / dist, -1, 1))),
    dist,
    fov: camera.fov,
  };
}

function applyView(v: View) {
  viewToPosition(v, camera.position);
  camera.fov = v.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
}

// ------------------------------------------------------------------ tweening
type Tween = { t0: number; dur: number; update: (k: number) => void; done?: () => void };
const tweens = new Set<Tween>();
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOutBack = (k: number) => {
  const c1 = 1.4, c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};

function tween(dur: number, update: (k: number) => void, delay = 0): Promise<void> {
  return new Promise((resolve) => {
    if (reducedMotion) { update(1); resolve(); return; }
    tweens.add({ t0: performance.now() + delay, dur, update, done: resolve });
  });
}

let cameraTween: Tween | null = null;
function flyTo(to: Partial<View>, dur = 900) {
  const from = currentView();
  const goal: View = { ...from, ...to };
  // shortest way round
  let dAz = ((goal.az - from.az + 540) % 360) - 180;
  if (cameraTween) tweens.delete(cameraTween);
  setAutoRotate(false);
  const tw: Tween = {
    t0: performance.now(),
    dur: reducedMotion ? 0 : dur,
    update: (k) => {
      const e = easeInOut(k);
      applyView({
        az: from.az + dAz * e,
        el: from.el + (goal.el - from.el) * e,
        dist: from.dist + (goal.dist - from.dist) * e,
        fov: from.fov + (goal.fov - from.fov) * e,
      });
    },
    done: () => { cameraTween = null; },
  };
  cameraTween = tw;
  tweens.add(tw);
}

function runTweens(now: number) {
  for (const tw of tweens) {
    if (now < tw.t0) continue;
    const k = tw.dur <= 0 ? 1 : Math.min(1, (now - tw.t0) / tw.dur);
    tw.update(k);
    if (k >= 1) { tweens.delete(tw); tw.done?.(); }
  }
}

// ------------------------------------------------------------------ model
const shelfMaterial = new THREE.MeshPhysicalMaterial();
let parts: { frame?: THREE.Object3D; feet?: THREE.Object3D; baskets: THREE.Object3D[] } = { baskets: [] };
const basePos = new Map<THREE.Object3D, THREE.Vector3>();
let finishKey = "graphite";

function setFinish(key: string) {
  const f = FINISHES[key] ?? FINISHES.graphite;
  finishKey = key in FINISHES ? key : "graphite";
  shelfMaterial.color.set(f.color);
  shelfMaterial.metalness = f.metalness;
  shelfMaterial.roughness = f.roughness;
  shelfMaterial.clearcoat = f.clearcoat ?? 0;
  shelfMaterial.clearcoatRoughness = 0.35;
  shelfMaterial.needsUpdate = true;
  document.querySelectorAll<HTMLButtonElement>("#finishes button").forEach((b) =>
    b.classList.toggle("active", b.dataset.key === finishKey));
}

async function loadModel() {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/shelf.glb`);
  const root = gltf.scene;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (m.name === "PowderCoat") mesh.material = shelfMaterial;
    else m.envMapIntensity = 0.5;
  });
  parts = {
    frame: root.getObjectByName("Frame"),
    feet: root.getObjectByName("Feet"),
    baskets: ["Basket_1", "Basket_2", "Basket_3"].map((n) => root.getObjectByName(n)!).filter(Boolean),
  };
  for (const o of [parts.frame, parts.feet, ...parts.baskets]) if (o) basePos.set(o, o.position.clone());
  scene.add(root);
}

// assembly: feet pop, frame drops in, baskets fall into place one by one
let assembling = false;
async function playAssembly(endView: View) {
  if (assembling || !parts.frame) return;
  assembling = true;
  const { frame, feet, baskets } = parts;
  const all = [frame, feet, ...baskets].filter(Boolean) as THREE.Object3D[];
  all.forEach((o) => { o.position.copy(basePos.get(o)!); o.scale.setScalar(1); o.visible = false; });

  const start = { ...endView, az: endView.az - 70, el: Math.max(endView.el, 25), dist: endView.dist * 1.15 };
  applyView(start);
  flyTo(endView, reducedMotion ? 0 : 3600);

  if (feet) {
    feet.visible = true;
    await tween(350, (k) => feet.scale.setScalar(Math.max(0.001, easeOutBack(k))));
  }
  frame!.visible = true;
  const fy = basePos.get(frame!)!.y;
  await tween(700, (k) => { frame!.position.y = fy + 1.4 * (1 - easeOutBack(k)); });

  await Promise.all(baskets.map((b, i) => {
    const by = basePos.get(b)!.y;
    return tween(650, (k) => {
      b.visible = true;
      b.position.y = by + 1.2 * (1 - easeOutBack(k));
    }, i * 260);
  }));
  // tweens with a delay only become visible once started
  baskets.forEach((b) => (b.visible = true));
  assembling = false;
}

// ------------------------------------------------------------------ UI
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const sliders = {
  az: $<HTMLInputElement>("#az"),
  el: $<HTMLInputElement>("#el"),
  dist: $<HTMLInputElement>("#dist"),
  fov: $<HTMLInputElement>("#fov"),
};
const outs = { az: $("#azOut"), el: $("#elOut"), dist: $("#distOut"), fov: $("#fovOut") };

function syncSliders() {
  const v = currentView();
  sliders.az.value = String(Math.round(v.az));
  sliders.el.value = String(Math.round(v.el));
  sliders.dist.value = v.dist.toFixed(2);
  sliders.fov.value = String(Math.round(v.fov));
  outs.az.textContent = `${Math.round(v.az)}°`;
  outs.el.textContent = `${Math.round(v.el)}°`;
  outs.dist.textContent = `${v.dist.toFixed(2)} m`;
  outs.fov.textContent = `${Math.round(fovToMm(v.fov))} mm`;
}
// vertical FOV → full-frame equivalent focal length
const fovToMm = (fov: number) => 12 / Math.tan(THREE.MathUtils.degToRad(fov) / 2);

for (const input of Object.values(sliders)) {
  input.addEventListener("input", () => {
    if (cameraTween) { tweens.delete(cameraTween); cameraTween = null; }
    setAutoRotate(false);
    applyView({
      az: +sliders.az.value,
      el: +sliders.el.value,
      dist: +sliders.dist.value,
      fov: +sliders.fov.value,
    });
  });
}

const presetBox = $("#presets");
for (const [name, v] of Object.entries(PRESETS)) {
  const b = document.createElement("button");
  b.textContent = name;
  b.addEventListener("click", () => {
    controls.target.copy(TARGET);
    flyTo(v);
  });
  presetBox.append(b);
}

const finishBox = $("#finishes");
for (const [key, f] of Object.entries(FINISHES)) {
  const b = document.createElement("button");
  b.dataset.key = key;
  b.innerHTML = `<i style="background:${f.swatch}"></i>${f.label}`;
  b.addEventListener("click", () => setFinish(key));
  finishBox.append(b);
}

const spinBtn = $<HTMLButtonElement>("#spin");
function setAutoRotate(on: boolean) {
  controls.autoRotate = on;
  spinBtn.setAttribute("aria-pressed", String(on));
}
spinBtn.addEventListener("click", () => setAutoRotate(!controls.autoRotate));

$("#assemble").addEventListener("click", () => playAssembly(currentView()));

// screenshot at the current angle
$("#shot").addEventListener("click", () => {
  const scale = +$<HTMLSelectElement>("#res").value;
  const transparent = $<HTMLInputElement>("#transparent").checked;
  const prevRatio = renderer.getPixelRatio();
  renderer.setPixelRatio(scale * (window.devicePixelRatio >= 2 ? 1 : window.devicePixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  scene.background = transparent ? null : BG;
  blob.visible = !transparent;
  updateViewOffset(true);
  renderer.render(scene, camera);
  updateViewOffset();
  const url = renderer.domElement.toDataURL("image/png");
  scene.background = BG;
  blob.visible = true;
  renderer.setPixelRatio(prevRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const v = currentView();
  const a = document.createElement("a");
  a.href = url;
  a.download = `shelf_az${Math.round(v.az)}_el${Math.round(v.el)}_${finishKey}.png`;
  a.click();
  toast("已导出 PNG");
});

// share link: encode the view in the URL hash
function viewHash() {
  const v = currentView();
  return `#az=${v.az.toFixed(1)}&el=${v.el.toFixed(1)}&d=${v.dist.toFixed(2)}&fov=${v.fov.toFixed(0)}&finish=${finishKey}`;
}
$("#share").addEventListener("click", async () => {
  const url = location.href.split("#")[0] + viewHash();
  history.replaceState(null, "", viewHash());
  try {
    await navigator.clipboard.writeText(url);
    toast("视角链接已复制");
  } catch {
    toast("已写入地址栏，可直接复制");
  }
});

function parseHash(): { view: View; finish?: string; anim: boolean } {
  const p = new URLSearchParams(location.hash.slice(1));
  const num = (k: string, d: number) => (p.has(k) && !Number.isNaN(+p.get(k)!) ? +p.get(k)! : d);
  return {
    view: {
      az: num("az", DEFAULT_VIEW.az),
      el: THREE.MathUtils.clamp(num("el", DEFAULT_VIEW.el), -10, 89),
      dist: THREE.MathUtils.clamp(num("d", DEFAULT_VIEW.dist), 0.6, 6),
      fov: THREE.MathUtils.clamp(num("fov", DEFAULT_VIEW.fov), 15, 75),
    },
    finish: p.get("finish") ?? undefined,
    anim: p.get("anim") !== "0",
  };
}

let toastTimer = 0;
function toast(msg: string) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove("show"), 1800);
}

// ------------------------------------------------------------------ loop
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  updateViewOffset();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop((now) => {
  runTweens(now);
  if (!cameraTween) controls.update();
  else camera.lookAt(controls.target);
  syncSliders();
  renderer.render(scene, camera);
});

// ------------------------------------------------------------------ boot
updateViewOffset();
const initial = parseHash();
setFinish(initial.finish ?? "graphite");
applyView(initial.view);

loadModel()
  .then(() => {
    $("#loading").classList.add("done");
    if (initial.anim) playAssembly(initial.view);
  })
  .catch((err) => {
    console.error(err);
    window.__fail?.("模型加载失败：" + (err as Error).message);
  });
