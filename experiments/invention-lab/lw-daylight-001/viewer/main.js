import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  loadVerifiedBundle,
  REQUIRED_SKY_CASES,
  REQUIRED_WINDOW_STATES,
} from './evidence.js';
import { buildJapandiLivingRoom, buildScientificBareRoom } from './japandi.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const canvas = $('scene-canvas');

// --- Color ramp for perceptually clear lux mapping (0 -> 2000+ lux, log-compressed) ---
const LUX_STOPS = [
  [0.0, new THREE.Color('#1a2d42')],
  [0.25, new THREE.Color('#246a73')],
  [0.5, new THREE.Color('#73a968')],
  [0.76, new THREE.Color('#e6b85c')],
  [1.0, new THREE.Color('#fff3c4')],
];

function luxToColor(lux) {
  const clamped = Math.max(0, Number(lux) || 0);
  // Log mapping emphasizes 50..2000 lux indoor architectural range while distinguishing direct sun peaks
  const t = Math.min(1, Math.log1p(clamped / 45) / Math.log1p(2500 / 45));
  for (let i = 0; i < LUX_STOPS.length - 1; i += 1) {
    const [t0, c0] = LUX_STOPS[i];
    const [t1, c1] = LUX_STOPS[i + 1];
    if (t <= t1) {
      const f = (t - t0) / Math.max(1e-6, t1 - t0);
      return c0.clone().lerp(c1, f);
    }
  }
  return LUX_STOPS[LUX_STOPS.length - 1][1].clone();
}

function fmtLux(val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${Math.round(val).toLocaleString('en-US')} lux`;
}

// --- Three.js Renderer, Scene & Camera ---
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#e6dfd5');

const camera = new THREE.PerspectiveCamera(48, 1, 0.05, 60);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxDistance = 14;
controls.minDistance = 0.35;

// --- Architectural & Engineering Lighting (Visual-Only) ---
const hemiLight = new THREE.HemisphereLight(0xf8f3eb, 0x7c6e5c, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.8);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 0.5;
sunLight.shadow.camera.far = 18;
sunLight.shadow.camera.left = -4.0;
sunLight.shadow.camera.right = 4.0;
sunLight.shadow.camera.top = 3.5;
sunLight.shadow.camera.bottom = -3.0;
sunLight.shadow.bias = -0.0005;
sunLight.target.position.set(0, 0.8, -1.8);
scene.add(sunLight);
scene.add(sunLight.target);

const bounceFill = new THREE.DirectionalLight(0xf3e8d8, 0.55);
bounceFill.position.set(-2.5, 2.2, -3.5);
scene.add(bounceFill);

// --- Build Japandi Room + Bare Scientific Room ---
const japandi = buildJapandiLivingRoom();
scene.add(japandi.archShell);
scene.add(japandi.furnishings);

const sciRoom = buildScientificBareRoom();
sciRoom.group.visible = false;
scene.add(sciRoom.group);

// Engineering coordinate axes helper (Three.js [X, Z_up, -Y_in])
const engAxes = new THREE.AxesHelper(0.95);
engAxes.position.set(-0.6, 0.6, 0.0);
engAxes.visible = false;
scene.add(engAxes);

// --- Frozen 51-part CAD Window Mount Container ---
const windowMount = new THREE.Group();
windowMount.name = 'cad_living_window_mount';
scene.add(windowMount);

// --- Workplane 285-Sensor Heatmap & Clickable Nodes Group ---
const workplaneGroup = new THREE.Group();
workplaneGroup.name = 'scientific_workplane_overlay';
workplaneGroup.visible = false;
scene.add(workplaneGroup);

const CAMERA_PRESETS = {
  living: { pos: [1.62, 1.56, -4.55], target: [-0.22, 0.88, -1.65] },
  window: { pos: [1.35, 1.46, 2.08], target: [0.0, 1.35, 0.0] },
  exterior: { pos: [2.55, 1.65, 3.25], target: [0.0, 1.22, -0.2] },
  plan: { pos: [2.75, 3.45, -5.45], target: [0.0, 0.92, -1.85] },
};

// --- Application State ---
let bundle = null;
let cadNodes = new Map();
let originalCadMaterials = new Map();
let heatmapMesh = null;
let sensorPointsMesh = null;
let sensorMetaList = [];
let slatsRemovedHiddenSet = new Set();

const state = {
  mode: 'architectural',
  sky: 'la_equinox_noon_pst',
  windowState: 'nominal_025',
  layer: 'standard_total',
  camera: 'living',
  lampOn: true,
  sunShadowsOn: true,
  archOverlayOn: false,
  exploded: false,
  axesOn: true,
  freeAngleDeg: null, // non-null only when Engineering slider moves off verified poses
};

// Neutral diffuse materials matching Radiance simulation assumptions for Scientific mode
const SCI_MAT_FRAME = new THREE.MeshStandardMaterial({ color: 0x7b7b7b, roughness: 1.0, metalness: 0.0 });
const SCI_MAT_SLAT = new THREE.MeshStandardMaterial({ color: 0xbcbcbc, roughness: 1.0, metalness: 0.0 });
const SCI_MAT_GLASS = new THREE.MeshStandardMaterial({
  color: 0xdbe9ef,
  transparent: true,
  opacity: 0.24,
  roughness: 0.15,
  metalness: 0.0,
});

function showFatalError(title, message) {
  $('error-title').textContent = title;
  $('error-message').textContent = message;
  $('error-banner').hidden = false;
  $('integrity-badge').textContent = 'Verification Failed';
  $('integrity-badge').className = 'pill pill-error';
  app.dataset.error = 'true';
  app.dataset.ready = 'error';
  workplaneGroup.visible = false;
}

function setCameraPreset(name) {
  const preset = CAMERA_PRESETS[name];
  if (!preset) return;
  state.camera = name;
  controls.enableDamping = false;
  controls.update();
  camera.position.set(...preset.pos);
  controls.target.set(...preset.target);
  controls.update();
  controls.enableDamping = true;
  camera.updateMatrixWorld();

  // Hide ceilings in overhead plan view so room interior and sensor grid are clearly visible
  const isPlan = name === 'plan';
  japandi.archCeiling.visible = !isPlan;
  japandi.archBeams.visible = !isPlan;
  sciRoom.sciCeiling.visible = !isPlan;

  document.querySelectorAll('.cam-btn').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.cam === name));
  });
  app.dataset.cam = name;
}

function isMatchedScientificConfig() {
  if (!bundle) return false;
  if (state.freeAngleDeg !== null) return false;
  if (!REQUIRED_SKY_CASES.includes(state.sky)) return false;
  if (!REQUIRED_WINDOW_STATES.includes(state.windowState)) return false;
  return Boolean(bundle.results.sky_cases?.[state.sky]?.states?.[state.windowState]);
}

function activeAngleForWindowState(winState) {
  if (winState === 'pose_000' || winState === 'slats_removed') return 0;
  if (winState === 'nominal_025') return 25;
  if (winState === 'pose_060') return 60;
  return null;
}

function applyCadWindowState() {
  if (!bundle || cadNodes.size === 0) return;
  const spec = bundle.shadeSpec;
  const hideSlats = state.freeAngleDeg === null && state.windowState === 'slats_removed';
  const thetaDeg = state.freeAngleDeg !== null ? state.freeAngleDeg : activeAngleForWindowState(state.windowState) ?? 25;
  const rad = THREE.MathUtils.degToRad(thetaDeg);
  const py = spec.motion.pivot_y_mm / 1000;
  const cr = spec.motion.crank_length_mm / 1000;
  const couplerY = -cr * Math.sin(rad);
  const couplerZ = -(py + cr * Math.cos(rad) - cr);
  const exploded = state.mode === 'engineering' && state.exploded;
  const isScientific = state.mode === 'scientific';

  for (const part of spec.parts) {
    const mesh = cadNodes.get(part.id);
    if (!mesh) continue;

    // Exact simulation parity: in slats_removed, hide ONLY the 13 shade.slat_rotor_01..13 parts.
    // All 35 non-slat opaque solids (frame, trim, vents, supports, mounts, stops, coupler, handle, washers) remain!
    mesh.visible = !(hideSlats && slatsRemovedHiddenSet.has(part.id));

    // Material parity: Scientific mode uses neutral assumed diffuse optics; Arch/Eng use realistic GLB finishes
    if (isScientific) {
      if (part.role === 'glass' || part.role === 'gasket') mesh.material = SCI_MAT_GLASS;
      else if (part.role === 'rotor') mesh.material = SCI_MAT_SLAT;
      else mesh.material = SCI_MAT_FRAME;
    } else {
      const orig = originalCadMaterials.get(part.id);
      if (orig) mesh.material = orig;
    }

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
        x += part.role === 'coupler' ? 0.1 : 0.24;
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
          y = part.id.includes('lower') ? -0.1 : 0.1;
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
}

function updateVisualSunlight() {
  if (!bundle) return;
  const skyData = bundle.results.sky_cases[state.sky];
  if (!skyData) return;
  // Ladybug sun_vector_toward_sun is in optical [X_east, Y_north_in, Z_up];
  // map to Three.js [X, Z_up, -Y_in] so real-time visual sun matches exact Ladybug direction.
  const [sx, sy, sz] = skyData.sun.sun_vector_toward_sun;
  const dist = 9.0;
  sunLight.position.set(sx * dist, sz * dist, -sy * dist);
  sunLight.castShadow = state.mode === 'architectural' ? state.sunShadowsOn : state.mode === 'engineering';
  sunLight.intensity = state.mode === 'scientific' ? 1.15 : 3.6;
  hemiLight.intensity = state.mode === 'scientific' ? 1.45 : 1.02;
  japandi.lampLight.visible = state.mode === 'architectural' && state.lampOn;
}

function buildWorkplaneOverlay(roomGeometry) {
  const grid = roomGeometry.sensor_grid;
  const nx = grid.x_count;
  const ny = grid.y_count;
  sensorMetaList = grid.sensors;

  // 1. Continuous quad mesh across the 15 x 19 sensor vertices with per-vertex colors
  const positions = new Float32Array(nx * ny * 3);
  const colors = new Float32Array(nx * ny * 3);
  for (let i = 0; i < sensorMetaList.length; i += 1) {
    const [tx, ty, tz] = sensorMetaList[i].position_threejs_m;
    positions[i * 3] = tx;
    positions[i * 3 + 1] = ty;
    positions[i * 3 + 2] = tz;
  }

  const indices = [];
  for (let iy = 0; iy < ny - 1; iy += 1) {
    for (let ix = 0; ix < nx - 1; ix += 1) {
      const a = iy * nx + ix;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();

  heatmapMesh = new THREE.Mesh(
    geom,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    }),
  );
  heatmapMesh.name = 'workplane_heatmap_mesh';
  workplaneGroup.add(heatmapMesh);

  // 2. Crisp instanced sensor discs slightly above heatmap for interactive hover/click inspection
  const discGeom = new THREE.CylinderGeometry(0.028, 0.028, 0.008, 12);
  const discMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  sensorPointsMesh = new THREE.InstancedMesh(discGeom, discMat, sensorMetaList.length);
  sensorPointsMesh.name = 'workplane_sensor_nodes';
  const dummy = new THREE.Object3D();
  for (let i = 0; i < sensorMetaList.length; i += 1) {
    const [tx, ty, tz] = sensorMetaList[i].position_threejs_m;
    dummy.position.set(tx, ty + 0.008, tz);
    dummy.updateMatrix();
    sensorPointsMesh.setMatrixAt(i, dummy.matrix);
  }
  sensorPointsMesh.instanceMatrix.needsUpdate = true;
  workplaneGroup.add(sensorPointsMesh);
}

function getActiveLuxArray() {
  if (!isMatchedScientificConfig()) return null;
  const st = bundle.results.sky_cases[state.sky].states[state.windowState];
  if (state.layer === 'direct_only') return st.direct_only.sensor_lux;
  if (state.layer === 'standard_total') return st.standard_total.sensor_lux;
  // Diffuse + reflected derived strictly as max(0, total - direct) from verified arrays
  const tot = st.standard_total.sensor_lux;
  const dir = st.direct_only.sensor_lux;
  return tot.map((v, idx) => Math.max(0, v - dir[idx]));
}

function updateScientificOverlayAndReadouts() {
  const matched = isMatchedScientificConfig();
  const showOverlay = matched && (state.mode === 'scientific' || (state.mode === 'architectural' && state.archOverlayOn));
  workplaneGroup.visible = showOverlay;
  $('lux-legend').hidden = !showOverlay;
  $('unmatched-banner').hidden = matched;
  app.dataset.matched = String(matched);

  if (!matched) {
    $('metric-mean').textContent = 'Unavailable';
    $('metric-median').textContent = 'Unavailable';
    $('metric-max').textContent = 'Unavailable';
    $('metric-gt300').textContent = 'Unavailable';
    $('cmp-base-mean').textContent = '—';
    $('cmp-ratio').textContent = 'Unmatched pose';
    $('cmp-delta').textContent = '—';
    $('cmp-direct-share').textContent = '—';
    $('unmatched-reason').textContent =
      state.freeAngleDeg !== null
        ? `Free CAD inspection at ${state.freeAngleDeg.toFixed(1)}° has no precomputed Radiance dataset. Select Slats Removed, 0°, 25°, or 60° for calculated lux (never interpolated).`
        : 'Selected configuration has no precomputed Radiance dataset (never interpolated).';
    return;
  }

  const luxArr = getActiveLuxArray();
  const colorAttr = heatmapMesh.geometry.getAttribute('color');
  for (let i = 0; i < luxArr.length; i += 1) {
    const c = luxToColor(luxArr[i]);
    colorAttr.setXYZ(i, c.r, c.g, c.b);
    sensorPointsMesh.setColorAt(i, c);
  }
  colorAttr.needsUpdate = true;
  if (sensorPointsMesh.instanceColor) sensorPointsMesh.instanceColor.needsUpdate = true;

  const skyData = bundle.results.sky_cases[state.sky];
  const stData = skyData.states[state.windowState];
  const baseData = skyData.states.slats_removed;

  const summary =
    state.layer === 'direct_only'
      ? stData.direct_only.summary
      : state.layer === 'diffuse_reflected'
        ? stData.diffuse_plus_reflected_component.summary
        : stData.standard_total.summary;

  const layerLabel =
    state.layer === 'direct_only'
      ? 'Direct-Only Illuminance (-ab 0, lux)'
      : state.layer === 'diffuse_reflected'
        ? 'Diffuse + Reflected Illuminance (lux)'
        : 'Converged Total Illuminance (-ab 7, lux)';
  $('legend-title').textContent = layerLabel;

  $('metric-mean').textContent = fmtLux(summary.mean_lux);
  $('metric-median').textContent = fmtLux(summary.median_lux);
  $('metric-max').textContent = fmtLux(summary.max_lux);
  $('metric-gt300').textContent = `${summary.sensors_gt_300lux} / ${summary.sensor_count}`;

  const baseSummary =
    state.layer === 'direct_only'
      ? baseData.direct_only.summary
      : state.layer === 'diffuse_reflected'
        ? baseData.diffuse_plus_reflected_component.summary
        : baseData.standard_total.summary;

  const ratio = baseSummary.mean_lux > 0 ? summary.mean_lux / baseSummary.mean_lux : 0;
  const delta = summary.mean_lux - baseSummary.mean_lux;
  const directShare =
    stData.standard_total.summary.mean_lux > 0
      ? (stData.direct_only.summary.mean_lux / stData.standard_total.summary.mean_lux) * 100
      : 0;

  $('cmp-base-mean').textContent = fmtLux(baseSummary.mean_lux);
  $('cmp-ratio').textContent = `${(ratio * 100).toFixed(1)}% of baseline`;
  $('cmp-delta').textContent = `${delta >= 0 ? '+' : ''}${Math.round(delta).toLocaleString('en-US')} lux`;
  $('cmp-direct-share').textContent = `${directShare.toFixed(1)}% direct`;

  // Populate comparison table across all 4 verified states
  const tbody = $('comparison-table-body');
  tbody.innerHTML = '';
  const labels = {
    slats_removed: 'Slats Removed',
    pose_000: '0° Horizontal',
    nominal_025: '25° Nominal',
    pose_060: '60° Steep',
  };
  for (const sid of REQUIRED_WINDOW_STATES) {
    const rowData = skyData.states[sid];
    const tr = document.createElement('tr');
    if (sid === state.windowState) tr.className = 'active-row';
    const pct = `${((rowData.vs_slats_removed.standard_mean_ratio ?? 0) * 100).toFixed(1)}%`;
    tr.innerHTML = `<td>${labels[sid]}</td><td>${Math.round(rowData.standard_total.summary.mean_lux).toLocaleString('en-US')}</td><td>${Math.round(rowData.standard_total.summary.median_lux).toLocaleString('en-US')}</td><td>${pct}</td>`;
    tbody.appendChild(tr);
  }
}

function syncModeSceneVisibility() {
  const isArch = state.mode === 'architectural';
  const isEng = state.mode === 'engineering';
  const isSci = state.mode === 'scientific';

  japandi.archShell.visible = isArch;
  japandi.furnishings.visible = isArch;
  sciRoom.group.visible = isSci;
  engAxes.visible = isEng && state.axesOn;

  scene.background = new THREE.Color(isArch ? '#e6dfd5' : isEng ? '#ebe8e2' : '#dfe4e8');

  const badge = $('physics-badge');
  const disc = $('mode-disclosure');
  if (isArch) {
    badge.textContent = 'Visual Interior Preview';
    badge.className = 'pill pill-visual';
    disc.innerHTML =
      '<strong>Architectural Preview (Visual-Only)</strong>' +
      '<span>Japandi oak, linen furnishings &amp; real-time Three.js shadows are visual-only. Switch to <em>Scientific</em> for calculated Radiance lux.</span>';
  } else if (isEng) {
    badge.textContent = 'CAD Mechanism Inspection';
    badge.className = 'pill pill-visual';
    disc.innerHTML =
      '<strong>Engineering CAD View (51 Frozen Solids)</strong>' +
      '<span>Actual LW-SHADE-002 STEP/GLB geometry mounted at Z = 0.60 m. Slats Removed hides only the 13 slat rotors (35 opaque parts remain).</span>';
  } else {
    badge.textContent = 'Calculated Radiance Data';
    badge.className = 'pill pill-science';
    disc.innerHTML =
      '<strong>Scientific Bare-Room Physics (285 Sensors)</strong>' +
      '<span>Exact bare 4 × 5 × 2.7 m Honeybee room (0.80 / 0.50 / 0.20 diffuse; glass T<sub>vis</sub> = 0.70). Furnishings omitted to match Radiance octree.</span>';
  }

  // Update tabs and tabpanels per WAI-ARIA tabs pattern
  document.querySelectorAll('.mode-tabs [role="tab"]').forEach((tab) => {
    const selected = tab.dataset.mode === state.mode;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });
  for (const m of ['architectural', 'engineering', 'scientific']) {
    const panel = $(`panel-${m}`);
    if (m === state.mode) panel.removeAttribute('hidden');
    else panel.setAttribute('hidden', 'until-found');
  }
  app.dataset.mode = state.mode;
  applyCadWindowState();
  updateVisualSunlight();
  updateScientificOverlayAndReadouts();
}

function setMode(nextMode) {
  if (!['architectural', 'engineering', 'scientific'].includes(nextMode)) return;
  state.mode = nextMode;
  // Leaving Engineering returns cleanly to verified pose if user had moved free slider
  if (nextMode !== 'engineering' && state.freeAngleDeg !== null) {
    state.freeAngleDeg = null;
    syncWindowStateButtons();
  }
  syncModeSceneVisibility();
  if (nextMode === 'engineering') setCameraPreset('window');
  else if (nextMode === 'scientific') setCameraPreset('plan');
  else setCameraPreset('living');
}

function syncWindowStateButtons() {
  document.querySelectorAll('[data-state]').forEach((btn) => {
    const active = state.freeAngleDeg === null && btn.dataset.state === state.windowState;
    btn.setAttribute('aria-pressed', String(active));
  });
  const ang = state.freeAngleDeg !== null ? state.freeAngleDeg : activeAngleForWindowState(state.windowState) ?? 25;
  $('free-angle-slider').value = String(ang);
  $('free-angle-output').textContent = `${Number(ang).toFixed(1)}°`;
  app.dataset.state = state.freeAngleDeg !== null ? `unmatched_${state.freeAngleDeg}` : state.windowState;
}

function selectSky(skyId) {
  if (!REQUIRED_SKY_CASES.includes(skyId)) {
    showFatalError('Invalid Scenario Selection', `Unknown solar scenario "${skyId}". Supported: ${REQUIRED_SKY_CASES.join(', ')}.`);
    return;
  }
  state.sky = skyId;
  app.dataset.sky = skyId;
  document.querySelectorAll('[data-sky]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sky === skyId)));
  updateVisualSunlight();
  updateScientificOverlayAndReadouts();
}

function selectWindowState(stateId) {
  if (!REQUIRED_WINDOW_STATES.includes(stateId)) {
    showFatalError('Invalid Window State', `Unknown window state "${stateId}". Supported: ${REQUIRED_WINDOW_STATES.join(', ')}.`);
    return;
  }
  state.windowState = stateId;
  state.freeAngleDeg = null;
  syncWindowStateButtons();
  applyCadWindowState();
  updateScientificOverlayAndReadouts();
}

function selectLayer(layerId) {
  if (!['standard_total', 'direct_only', 'diffuse_reflected'].includes(layerId)) return;
  state.layer = layerId;
  app.dataset.layer = layerId;
  document.querySelectorAll('[data-layer]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.layer === layerId)));
  updateScientificOverlayAndReadouts();
}

// --- Raycast Sensor Hover / Click Readout ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function inspectSensorAtEvent(ev) {
  if (!workplaneGroup.visible || !sensorPointsMesh || !isMatchedScientificConfig()) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(sensorPointsMesh, false);
  if (!hits.length) return;
  const idx = hits[0].instanceId;
  if (idx === undefined || idx < 0 || idx >= sensorMetaList.length) return;
  const meta = sensorMetaList[idx];
  const st = bundle.results.sky_cases[state.sky].states[state.windowState];
  const tot = st.standard_total.sensor_lux[idx];
  const dir = st.direct_only.sensor_lux[idx];
  const diff = Math.max(0, tot - dir);
  const [rx, ry, rz] = meta.position_room_m;
  $('sensor-readout').textContent =
    `${meta.sensor_id} (X=${rx.toFixed(2)} m, Y=${ry.toFixed(2)} m, Z=${rz.toFixed(2)} m): Total ${Math.round(tot)} lux · Direct ${Math.round(dir)} lux · Diff+Refl ${Math.round(diff)} lux`;
}

canvas.addEventListener('pointermove', inspectSensorAtEvent);
canvas.addEventListener('click', inspectSensorAtEvent);

// --- Bind UI Controls ---
const tabButtons = Array.from(document.querySelectorAll('.mode-tabs [role="tab"]'));
tabButtons.forEach((tab, idx) => {
  tab.addEventListener('click', () => setMode(tab.dataset.mode));
  tab.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = tabButtons[(idx + (e.key === 'ArrowRight' ? 1 : -1) + tabButtons.length) % tabButtons.length];
      next.focus();
      setMode(next.dataset.mode);
    }
  });
});

document.querySelectorAll('[data-sky]').forEach((b) => b.addEventListener('click', () => selectSky(b.dataset.sky)));
document.querySelectorAll('[data-state]').forEach((b) => b.addEventListener('click', () => selectWindowState(b.dataset.state)));
document.querySelectorAll('[data-layer]').forEach((b) => b.addEventListener('click', () => selectLayer(b.dataset.layer)));
document.querySelectorAll('.cam-btn').forEach((b) => b.addEventListener('click', () => setCameraPreset(b.dataset.cam)));

$('toggle-lamp').addEventListener('click', (e) => {
  state.lampOn = !state.lampOn;
  e.currentTarget.setAttribute('aria-pressed', String(state.lampOn));
  e.currentTarget.textContent = state.lampOn ? 'On' : 'Off';
  updateVisualSunlight();
});

$('toggle-sun-preview').addEventListener('click', (e) => {
  state.sunShadowsOn = !state.sunShadowsOn;
  e.currentTarget.setAttribute('aria-pressed', String(state.sunShadowsOn));
  e.currentTarget.textContent = state.sunShadowsOn ? 'On' : 'Off';
  updateVisualSunlight();
});

$('toggle-arch-overlay').addEventListener('click', (e) => {
  state.archOverlayOn = !state.archOverlayOn;
  e.currentTarget.setAttribute('aria-pressed', String(state.archOverlayOn));
  e.currentTarget.textContent = state.archOverlayOn ? 'On' : 'Off';
  updateScientificOverlayAndReadouts();
});

$('toggle-exploded').addEventListener('click', (e) => {
  state.exploded = !state.exploded;
  e.currentTarget.setAttribute('aria-pressed', String(state.exploded));
  e.currentTarget.textContent = state.exploded ? 'On' : 'Off';
  applyCadWindowState();
});

$('toggle-axes').addEventListener('click', (e) => {
  state.axesOn = !state.axesOn;
  e.currentTarget.setAttribute('aria-pressed', String(state.axesOn));
  e.currentTarget.textContent = state.axesOn ? 'On' : 'Off';
  engAxes.visible = state.mode === 'engineering' && state.axesOn;
});

$('free-angle-slider').addEventListener('input', (e) => {
  const val = Number(e.target.value);
  // Only match calculated datasets if user explicitly clicks a verified pose button or lands exactly on {0, 25, 60}
  if (val === 0) selectWindowState('pose_000');
  else if (val === 25) selectWindowState('nominal_025');
  else if (val === 60) selectWindowState('pose_060');
  else {
    state.freeAngleDeg = val;
    syncWindowStateButtons();
    applyCadWindowState();
    updateScientificOverlayAndReadouts();
  }
});

// --- Resize & Render Loop ---
function resize() {
  const stage = canvas.parentElement;
  const w = Math.max(1, stage.clientWidth);
  const h = Math.max(1, stage.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

new ResizeObserver(resize).observe(canvas.parentElement);
resize();

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();

// --- Bootstrap Verified Bundle + Frozen 51-Part CAD GLB ---
async function init() {
  try {
    bundle = await loadVerifiedBundle();
    const { manifest, roomGeometry, results, glbBytes, verifiedHashes } = bundle;

    slatsRemovedHiddenSet = new Set(roomGeometry.simulation_component_contract.slats_removed_hidden_part_ids);

    // Mount frozen CAD GLB at exact room_geometry.json transform [-0.60, +0.60, 0.0]
    const [gx, gy, gz] = roomGeometry.window_mount.glb_position_threejs_m;
    windowMount.position.set(gx, gy, gz);

    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => loader.parse(glbBytes, '', resolve, reject));
    const partById = new Map(bundle.shadeSpec.parts.map((p) => [p.id, p]));
    gltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        const pid = obj.userData?.part_id || obj.name;
        if (!partById.has(pid)) {
          throw new Error(`Unexpected mesh in verified GLB: ${pid}`);
        }
        const role = obj.userData?.role || partById.get(pid).role;
        if (role === 'glass') {
          obj.material = new THREE.MeshPhysicalMaterial({
            color: 0xd8ecf2,
            transparent: true,
            opacity: 0.22,
            roughness: 0.08,
            metalness: 0.04,
            depthWrite: false,
          });
          obj.castShadow = false;
          obj.receiveShadow = false;
        } else {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
        cadNodes.set(pid, obj);
        originalCadMaterials.set(pid, obj.material);
      }
    });
    windowMount.add(gltf.scene);

    // Verify all 51 named CAD solids are present in the loaded GLB
    if (cadNodes.size !== 51) {
      throw new Error(`Expected 51 named CAD parts in shade_full.glb, loaded ${cadNodes.size}`);
    }

    buildWorkplaneOverlay(roomGeometry);

    // Populate Provenance panel
    $('prov-bundle').textContent = manifest.bundle_id;
    $('prov-solver').textContent = results.radiance_version;
    const maxM1Diff = Math.max(...Object.values(results.m1_direct_crosscheck.states).map((s) => s.abs_diff_pp));
    $('prov-m1').textContent = `PASS (max ${maxM1Diff.toFixed(2)} pp ≤ 1.0)`;
    const maxConv = Math.max(...results.convergence_audit.checks.map((c) => Math.max(c.mean_rel_delta, c.median_rel_delta)));
    $('prov-conv').textContent = `PASS (max ${(maxConv * 100).toFixed(2)}% < 5%)`;
    $('prov-glb').textContent = `${verifiedHashes.glb.slice(0, 14)}…`;

    $('integrity-badge').textContent = 'SHA-256 Verified';
    $('integrity-badge').className = 'pill pill-ok';

    // Validate optional URL query parameters fail-closed
    const params = new URLSearchParams(window.location.search);
    const qMode = params.get('mode');
    const qSky = params.get('sky');
    const qState = params.get('state');
    if (qSky) {
      if (!REQUIRED_SKY_CASES.includes(qSky)) {
        throw new Error(`Invalid URL sky parameter: "${qSky}"`);
      }
      state.sky = qSky;
    }
    if (qState) {
      if (!REQUIRED_WINDOW_STATES.includes(qState)) {
        throw new Error(`Invalid URL window state parameter: "${qState}"`);
      }
      state.windowState = qState;
    }
    if (qMode) {
      if (!['architectural', 'engineering', 'scientific'].includes(qMode)) {
        throw new Error(`Invalid URL mode parameter: "${qMode}"`);
      }
      state.mode = qMode;
    }

    selectSky(state.sky);
    syncWindowStateButtons();
    syncModeSceneVisibility();
    setCameraPreset(state.mode === 'engineering' ? 'window' : state.mode === 'scientific' ? 'plan' : 'living');
    app.dataset.ready = 'true';

    // Expose read-only inspection API for Playwright QA
    window.__lwDaylight = {
      getState: () => ({ ...state, matched: isMatchedScientificConfig(), cadPartCount: cadNodes.size }),
      setMode,
      selectSky,
      selectWindowState,
      selectLayer,
      setCameraPreset,
      setFreeAngle: (deg) => {
        state.mode = 'engineering';
        state.freeAngleDeg = deg;
        syncModeSceneVisibility();
        syncWindowStateButtons();
      },
      getVisibleCadParts: () => Array.from(cadNodes.entries()).filter(([, m]) => m.visible).map(([id]) => id),
      getWindowMountPosition: () => windowMount.position.toArray(),
    };
  } catch (err) {
    showFatalError('Dataset or CAD Verification Failed', err instanceof Error ? err.message : String(err));
  }
}

init();
