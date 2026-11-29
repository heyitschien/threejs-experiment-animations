import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadEvidence } from './evidence.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const canvas = $('model');
const calloutLayer = $('callout-layer');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 25);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxDistance = 8.0;
controls.minDistance = 0.14;

// Architectural studio lighting + illustrative directional sunlight
scene.add(new THREE.HemisphereLight(0xd7eef5, 0x1a2733, 1.45));

const sunLight = new THREE.DirectionalLight(0xfff0d6, 3.1);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 0.2;
sunLight.shadow.camera.far = 9.0;
sunLight.shadow.camera.left = -1.6;
sunLight.shadow.camera.right = 1.6;
sunLight.shadow.camera.top = 1.8;
sunLight.shadow.camera.bottom = -1.6;
sunLight.shadow.bias = -0.0004;
scene.add(sunLight);
scene.add(sunLight.target);
sunLight.target.position.set(0.6, 0.75, 0);

const fillLight = new THREE.DirectionalLight(0x7fd8d0, 1.15);
fillLight.position.set(-1.8, 1.4, 1.8);
scene.add(fillLight);

const interiorRim = new THREE.DirectionalLight(0xaad2e6, 0.9);
interiorRim.position.set(0.6, 1.3, -2.2);
scene.add(interiorRim);

// Studio floor + subtle grid + illustrative interior shadow catcher room corner
const grid = new THREE.GridHelper(3.4, 34, 0x2a4956, 0x152731);
grid.position.set(0.6, -0.002, 0);
scene.add(grid);

const shadowRoom = new THREE.Group();
const floorMat = new THREE.MeshStandardMaterial({ color: 0x172530, roughness: 0.9, metalness: 0.05 });
const interiorFloor = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.5), floorMat);
interiorFloor.rotation.x = -Math.PI / 2;
interiorFloor.position.set(0.6, -0.001, -1.3);
interiorFloor.receiveShadow = true;
shadowRoom.add(interiorFloor);

const wallMat = new THREE.MeshStandardMaterial({ color: 0x13202b, roughness: 0.92, metalness: 0.04 });
const interiorBackWall = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.0), wallMat);
interiorBackWall.position.set(0.6, 0.98, -2.55);
interiorBackWall.receiveShadow = true;
shadowRoom.add(interiorBackWall);
scene.add(shadowRoom);

const CAMERA_PRESETS = {
  hero: { pos: [2.28, 1.18, 2.32], target: [0.60, 0.75, 0.02] },
  front: { pos: [0.60, 0.75, 2.95], target: [0.60, 0.75, 0.02] },
  interior: { pos: [0.05, 0.96, -2.18], target: [0.62, 0.68, 0.02] },
  side: { pos: [2.92, 0.75, 0.04], target: [0.60, 0.75, 0.04] },
  closeup: { pos: [1.48, 0.56, 0.34], target: [1.145, 0.49, 0.092] },
};

const CALLOUT_SPECS = [
  { id: 'window.frame', label: 'Frame 1200×1500', anchor: [0.03, 1.47, 0.04] },
  { id: 'window.glazing_outer', label: 'Double Glazing', anchor: [0.36, 1.06, 0.02] },
  { id: 'shade.slat_rotor_07', label: '13 Linked Slats', anchor: [0.58, 0.75, 0.13] },
  { id: 'shade.coupler', label: 'Coupler Tie Bar', anchor: [1.15, 0.96, 0.10] },
  { id: 'shade.manual_handle', label: 'Manual Handle', anchor: [1.17, 0.55, 0.09] },
  { id: 'shade.stop_000', label: '0° Hard Stop', anchor: [1.15, 1.24, 0.09] },
  { id: 'shade.stop_060', label: '60° Hard Stop', anchor: [1.15, 0.24, 0.09] },
];

let spec = null;
let geometryReceipt = null;
let nodes = new Map();
let partMeta = new Map();
let originalMaterials = new Map();
let calloutEls = new Map();

let angle = 25;
let exploded = false;
let playing = false;
let playStart = 0;
let sunAltDeg = 45;
let shadowsEnabled = true;
let labelsVisible = true;
let activeView = 'hero';
let selectedPartId = null;
let assembledCamera = null;

function updateCameraState(name) {
  activeView = name;
  document.querySelectorAll('[data-view]').forEach((btn) =>
    btn.setAttribute('aria-pressed', String(btn.dataset.view === name)));
  app.dataset.view = name;
}

function setCamera(position, target) {
  // Clear residual orbit/pan damping before setting an exact frame.
  controls.enableDamping = false;
  controls.update();
  camera.position.copy(position);
  controls.target.copy(target);
  controls.update();
  controls.enableDamping = true;
  camera.updateMatrixWorld();
}

function setCameraPreset(name) {
  const preset = CAMERA_PRESETS[name];
  if (!preset) throw new Error(`Unknown camera preset ${name}`);
  setCamera(new THREE.Vector3(...preset.pos), new THREE.Vector3(...preset.target));
  updateCameraState(name);
}

function assemblyBounds() {
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  for (const mesh of nodes.values()) bounds.expandByObject(mesh, true);
  return bounds;
}

function corners(bounds) {
  return [bounds.min.x, bounds.max.x].flatMap((x) => [bounds.min.y, bounds.max.y].flatMap((y) =>
    [bounds.min.z, bounds.max.z].map((z) => new THREE.Vector3(x, y, z))));
}

function frameExploded() {
  const bounds = assemblyBounds();
  const center = bounds.getCenter(new THREE.Vector3());
  const back = new THREE.Vector3(1, 0.25, 1.35).normalize();
  const right = new THREE.Vector3().crossVectors(camera.up, back).normalize();
  const up = new THREE.Vector3().crossVectors(back, right);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.86;
  const tanH = tanV * camera.aspect;
  const distance = Math.max(...corners(bounds).map((point) => {
    const delta = point.sub(center);
    return delta.dot(back) + Math.max(Math.abs(delta.dot(right)) / tanH, Math.abs(delta.dot(up)) / tanV);
  }));
  setCamera(center.clone().addScaledVector(back, distance), center);
  updateCameraState('exploded');
}

function updateSun(altDeg) {
  sunAltDeg = altDeg;
  const alt = THREE.MathUtils.degToRad(altDeg);
  const az = THREE.MathUtils.degToRad(22);
  const dist = 3.8;
  sunLight.position.set(
    0.6 + dist * Math.cos(alt) * Math.sin(az),
    0.75 + dist * Math.sin(alt),
    dist * Math.cos(alt) * Math.cos(az),
  );
  sunLight.castShadow = shadowsEnabled;
  shadowRoom.visible = shadowsEnabled;
  $('sun-alt').value = String(altDeg);
  $('sun-alt-value').textContent = `${altDeg}°`;
  app.dataset.sunAlt = String(altDeg);
}

function node(id) {
  const value = nodes.get(id);
  if (!value) throw new Error(`Missing component ID ${id}`);
  return value;
}

function applyMotion(next) {
  if (!Number.isFinite(next) || next < 0 || next > 60) {
    throw new Error('Angle outside 0–60°');
  }
  angle = next;
  const rad = THREE.MathUtils.degToRad(angle);
  const py = spec.motion.pivot_y_mm / 1000;
  const cr = spec.motion.crank_length_mm / 1000;
  const couplerY = -cr * Math.sin(rad);
  const couplerZ = -(py + cr * Math.cos(rad) - cr);

  for (const part of spec.parts) {
    const mesh = node(part.id);
    if (part.role === 'rotor' || part.role === 'washer') {
      let x = 0;
      let y = part.axis_z_mm / 1000;
      let z = -py;
      if (exploded) {
        z += 0.14;
        if (part.role === 'washer') x += 0.18;
      }
      mesh.position.set(x, y, z);
      mesh.rotation.set(-rad, 0, 0);
    } else if (part.role === 'coupler' || part.role === 'handle') {
      let x = 0;
      let y = couplerY;
      let z = couplerZ;
      if (exploded) {
        z += 0.14;
        x += part.role === 'coupler' ? 0.10 : 0.24;
      }
      mesh.position.set(x, y, z);
      mesh.rotation.set(0, 0, 0);
    } else {
      let x = 0;
      let y = 0;
      let z = 0;
      if (exploded) {
        if (part.role === 'timber') z = -0.18;
        else if (part.role === 'glass' || part.role === 'gasket') z = -0.09;
        else if (part.role === 'vent') {
          z = -0.04;
          y = part.id.includes('lower') ? -0.10 : 0.10;
        } else if (part.id === 'shade.support_left') {
          x = -0.12; z = 0.07;
        } else if (part.id === 'shade.support_right') {
          x = 0.05; z = 0.07;
        } else if (part.role === 'stop') {
          x = 0.08; z = 0.07;
        } else if (part.role === 'mount') {
          x = part.side === 'left' ? -0.12 : 0.05;
          z = 0.17;
        }
      }
      mesh.position.set(x, y, z);
      mesh.rotation.set(0, 0, 0);
    }
  }

  const clearGap = spec.motion.pitch_mm - (60 * Math.sin(rad) + 4 * Math.cos(rad));
  const dropMm = -spec.motion.crank_length_mm * Math.sin(rad);
  $('angle').value = String(angle);
  $('angle-value').textContent = `${angle.toFixed(1)}°`;
  $('angle-range-tag').textContent = `−${angle.toFixed(1)}° about +X`;
  $('gap-value').textContent = `${clearGap.toFixed(1)} mm`;
  $('drop-value').textContent = `${dropMm.toFixed(1)} mm`;
  document.querySelectorAll('[data-angle]').forEach((btn) =>
    btn.setAttribute('aria-pressed', String(Math.abs(Number(btn.dataset.angle) - angle) < 0.05)));
  app.dataset.angle = String(angle);
  app.dataset.exploded = String(exploded);

  if (selectedPartId) renderPartDetails(selectedPartId);
}

function renderPartDetails(partId) {
  const container = $('part-details');
  if (!partId || !partMeta.has(partId)) {
    container.innerHTML = '<p class="micro">Click any component in the viewport to highlight it and inspect its CAD dimensions, role, and live pose.</p>';
    $('clear-selection').hidden = true;
    return;
  }
  const part = partMeta.get(partId);
  const mesh = nodes.get(partId);
  const geom = geometryReceipt?.parts?.[partId];
  const bounds = geom?.bounds_mm;
  const dims = bounds
    ? `${(bounds[1][0] - bounds[0][0]).toFixed(1)} × ${(bounds[1][1] - bounds[0][1]).toFixed(1)} × ${(bounds[1][2] - bounds[0][2]).toFixed(1)} mm`
    : 'n/a';
  const posMm = mesh ? mesh.position.toArray().map((v) => (v * 1000).toFixed(1)).join(', ') : 'n/a';
  const rotDeg = mesh ? THREE.MathUtils.radToDeg(mesh.rotation.x).toFixed(1) : '0.0';
  $('clear-selection').hidden = false;
  container.innerHTML = `
    <div class="part-kv">
      <span>ID</span><span>${part.id}</span>
      <span>Label</span><span>${part.label}</span>
      <span>Role</span><span>${part.role} (${part.group})</span>
      <span>Bounds</span><span>${dims}</span>
      <span>Triangles</span><span>${geom?.triangles ?? 'n/a'}</span>
      <span>Node pos</span><span>[${posMm}] mm</span>
      <span>Node rotX</span><span>${rotDeg}°</span>
    </div>
  `;
}

function selectPart(partId) {
  if (selectedPartId && nodes.has(selectedPartId)) {
    nodes.get(selectedPartId).material = originalMaterials.get(selectedPartId);
  }
  selectedPartId = partId && nodes.has(partId) ? partId : null;
  if (selectedPartId) {
    const baseMat = originalMaterials.get(selectedPartId);
    const hl = baseMat.clone();
    if ('emissive' in hl) {
      hl.emissive = new THREE.Color(0x289080);
      hl.emissiveIntensity = 0.55;
    }
    nodes.get(selectedPartId).material = hl;
  }
  $('part-select').value = selectedPartId ?? '';
  app.dataset.selectedPart = selectedPartId ?? '';
  renderPartDetails(selectedPartId);
}

function stop() {
  playing = false;
  $('play').textContent = 'Autoplay';
  $('play').setAttribute('aria-pressed', 'false');
}

function resetAll() {
  stop();
  exploded = false;
  assembledCamera = null;
  $('explode').textContent = 'Explode';
  $('explode').setAttribute('aria-pressed', 'false');
  shadowsEnabled = true;
  $('shadows-toggle').checked = true;
  updateSun(45);
  selectPart(null);
  applyMotion(spec.motion.nominal_deg);
  setCameraPreset('hero');
}

function setupCallouts() {
  calloutLayer.innerHTML = '';
  calloutEls.clear();
  for (const item of CALLOUT_SPECS) {
    const el = document.createElement('div');
    el.className = 'callout-pin';
    el.textContent = item.label;
    calloutLayer.appendChild(el);
    calloutEls.set(item.id, { el, baseAnchor: new THREE.Vector3(...item.anchor) });
  }
}

const projVec = new THREE.Vector3();
function updateCallouts() {
  calloutLayer.style.display = labelsVisible ? 'block' : 'none';
  if (!labelsVisible || !spec) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  for (const [id, entry] of calloutEls.entries()) {
    const mesh = nodes.get(id);
    if (!mesh) continue;
    projVec.copy(entry.baseAnchor);
    if (exploded) {
      projVec.add(mesh.position);
      if (id === 'shade.slat_rotor_07') projVec.y -= 0.75;
      if (id === 'shade.slat_rotor_07' || id === 'shade.coupler' || id === 'shade.manual_handle') {
        projVec.z -= 0.098;
      }
    }
    projVec.project(camera);
    const inFront = projVec.z >= -1 && projVec.z <= 1;
    const x = (projVec.x * 0.5 + 0.5) * w;
    const y = (-projVec.y * 0.5 + 0.5) * h;
    const inside = inFront && x > 24 && x < w - 24 && y > 56 && y < h - 56;
    entry.el.style.display = inside ? 'block' : 'none';
    if (inside) {
      entry.el.style.left = `${x.toFixed(1)}px`;
      entry.el.style.top = `${y.toFixed(1)}px`;
    }
  }
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = null;
canvas.addEventListener('pointerdown', (ev) => { downPos = { x: ev.clientX, y: ev.clientY }; });
canvas.addEventListener('pointerup', (ev) => {
  if (!downPos || !spec) return;
  const dist = Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y);
  downPos = null;
  if (dist > 5) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects([...nodes.values()], false);
  if (hits.length > 0 && hits[0].object.userData.part_id) {
    selectPart(hits[0].object.userData.part_id);
  }
});

async function load() {
  try {
    const params = new URLSearchParams(location.search);
    const asset = params.get('asset') || 'shade_full.glb';
    const evidence = await loadEvidence(asset);
    const model = await new GLTFLoader().parseAsync(evidence.modelBytes, '');
    partMeta = new Map(evidence.spec.parts.map((p) => [p.id, p]));
    model.scene.traverse((entry) => {
      if (entry.isMesh) {
        const pid = entry.userData.part_id;
        if (!partMeta.has(pid)) throw new Error('Unexpected mesh in verified GLB');
        if (nodes.has(pid)) throw new Error(`Duplicate component ID ${pid}`);
        const role = entry.userData.role;
        if (role === 'glass') {
          entry.material = new THREE.MeshPhysicalMaterial({
            color: 0x8ad6e4,
            transparent: true,
            opacity: 0.24,
            roughness: 0.08,
            metalness: 0.05,
            depthWrite: false,
          });
          entry.castShadow = false;
          entry.receiveShadow = false;
        } else {
          entry.castShadow = true;
          entry.receiveShadow = true;
        }
        originalMaterials.set(pid, entry.material);
        nodes.set(pid, entry);
      }
    });

    const expected = evidence.spec.parts.map((p) => p.id).sort();
    if (JSON.stringify([...nodes.keys()].sort()) !== JSON.stringify(expected)) {
      throw new Error('Invalid component IDs');
    }

    spec = evidence.spec;
    geometryReceipt = evidence.receipt;
    const selectEl = $('part-select');
    for (const part of spec.parts) {
      const opt = document.createElement('option');
      opt.value = part.id;
      opt.textContent = `${part.label} (${part.id})`;
      selectEl.appendChild(opt);
    }

    scene.add(model.scene);
    setupCallouts();
    updateSun(45);
    applyMotion(spec.motion.nominal_deg);
    setCameraPreset('hero');

    ['angle', 'play', 'explode', 'labels-toggle', 'reset', 'sun-alt', 'shadows-toggle', 'part-select']
      .forEach((id) => { $(id).disabled = false; });
    document.querySelectorAll('[data-angle]').forEach((button) => { button.disabled = false; });
    $('part-count').textContent = String(nodes.size);
    app.dataset.components = String(nodes.size);
    app.dataset.state = 'ready';
    $('status').textContent = `Verified CAD-derived GLB (${geometryReceipt.part_count} solids · ${geometryReceipt.sample_count} sampled CAD poses · ${geometryReceipt.global_max_intersection_mm3.toFixed(3)} mm³ max overlap)`;
  } catch (error) {
    app.dataset.state = 'error';
    nodes.clear();
    spec = null;
    $('status').textContent = `Load failed: ${error.message}`;
  }
}

$('angle').addEventListener('input', (ev) => { stop(); applyMotion(Number(ev.target.value)); });
document.querySelectorAll('[data-angle]').forEach((btn) =>
  btn.addEventListener('click', () => { stop(); applyMotion(Number(btn.dataset.angle)); }));
document.querySelectorAll('[data-view]').forEach((btn) =>
  btn.addEventListener('click', () => setCameraPreset(btn.dataset.view)));
$('play').addEventListener('click', () => {
  if (playing) return stop();
  playing = true;
  playStart = performance.now();
  $('play').textContent = 'Pause';
  $('play').setAttribute('aria-pressed', 'true');
});
function setExploded(next) {
  if (!spec || next === exploded) return;
  stop();
  if (next) {
    assembledCamera = { position: camera.position.clone(), target: controls.target.clone(), name: activeView };
  }
  exploded = next;
  $('explode').textContent = exploded ? 'Reassemble' : 'Explode';
  $('explode').setAttribute('aria-pressed', String(exploded));
  applyMotion(angle);
  if (exploded) frameExploded();
  else if (assembledCamera) {
    setCamera(assembledCamera.position, assembledCamera.target);
    updateCameraState(assembledCamera.name);
    assembledCamera = null;
  }
}
$('explode').addEventListener('click', () => setExploded(!exploded));
$('labels-toggle').addEventListener('click', () => {
  labelsVisible = !labelsVisible;
  $('labels-toggle').textContent = labelsVisible ? 'Labels: On' : 'Labels: Off';
  $('labels-toggle').setAttribute('aria-pressed', String(labelsVisible));
});
$('sun-alt').addEventListener('input', (ev) => updateSun(Number(ev.target.value)));
$('shadows-toggle').addEventListener('change', (ev) => {
  shadowsEnabled = ev.target.checked;
  updateSun(sunAltDeg);
});
$('part-select').addEventListener('change', (ev) => selectPart(ev.target.value || null));
$('clear-selection').addEventListener('click', () => selectPart(null));
$('reset').addEventListener('click', resetAll);

let width = 0;
let height = 0;
renderer.setAnimationLoop((now) => {
  if (playing && spec) {
    const phase = ((now - playStart) / 3200) % 2;
    applyMotion((phase <= 1 ? phase : 2 - phase) * 60);
  }
  if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (width > 0 && height > 0) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (exploded && activeView === 'exploded') frameExploded();
    }
  }
  controls.update();
  updateCallouts();
  canvas.dataset.camera = camera.position.toArray().map((v) => v.toFixed(5)).join(',');
  renderer.render(scene, camera);
});

window.__LW_SHADE_002__ = {
  setAngle: (next) => applyMotion(next),
  setCamera: (preset) => setCameraPreset(preset),
  setExploded: (flag) => setExploded(Boolean(flag)),
  selectPart: (id) => selectPart(id),
  setSunAltitude: (deg) => updateSun(deg),
  state: () => {
    const slatRotationsX = [];
    for (let i = 1; i <= 13; i++) {
      const m = nodes.get(`shade.slat_rotor_${String(i).padStart(2, '0')}`);
      if (m) slatRotationsX.push(m.rotation.x);
    }
    return {
      angle,
      exploded,
      playing,
      activeView,
      sunAltDeg,
      shadowsEnabled,
      selectedPartId,
      componentCount: nodes.size,
      slatRotationsX,
      couplerPosition: nodes.get('shade.coupler')?.position.toArray(),
      handlePosition: nodes.get('shade.manual_handle')?.position.toArray(),
      framePosition: nodes.get('window.frame')?.position.toArray(),
      cameraPosition: camera.position.toArray(),
      cameraTarget: controls.target.toArray(),
      projectedAssembly: exploded ? corners(assemblyBounds()).map((point) => point.project(camera).toArray()) : null,
    };
  },
};

setCameraPreset('hero');
load();
