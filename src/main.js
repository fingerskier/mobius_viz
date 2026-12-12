import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  FACE_PALETTE,
  buildMobiusGroup,
  buildTracerTrailMesh,
  computeTopology,
  evaluateTracerPoint,
  mod,
  sampleFaceColor,
} from './geometry.js';
import { CrossSectionDiagram } from './diagram.js';

const POLYGON_NAMES = {
  2: 'Ribbon (Line)',
  3: 'Triangle',
  4: 'Square',
  5: 'Pentagon',
  6: 'Hexagon',
  7: 'Heptagon',
  8: 'Octagon',
  9: 'Nonagon',
  10: 'Decagon',
  11: 'Hendecagon',
  12: 'Dodecagon',
};

// Application state
const state = {
  n: 4,
  k: 1,
  R: 2.6,
  r: 0.68,
  colorMode: 'orbit', // 'orbit' (continuous surface) | 'side' (slice side cut at seam)
  opacity: 1.0,
  wireframe: false,
  showSeam: true,
  showFullPath: false,
  autoRotate: false,
  surfaceIndex: 0, // 0..distinctFaces-1 (canonical continuous surface S)
  s: 0, // continuous distance along surface in laps: [0, lapsToReturn)
  v: 0, // cross-width between bounding edges: [-1, +1]
  playing: true,
  speed: 1.0, // laps-factor per second
};

// DOM elements
const viewport = document.getElementById('viewport');
const statFaces = document.getElementById('stat-faces');
const statSides = document.getElementById('stat-sides');
const statLaps = document.getElementById('stat-laps');
const statTwist = document.getElementById('stat-twist');
const statCoord = document.getElementById('stat-coord');

const inputN = document.getElementById('input-n');
const valN = document.getElementById('val-n');
const inputK = document.getElementById('input-k');
const valK = document.getElementById('val-k');
const btnKDec = document.getElementById('btn-k-dec');
const btnKInc = document.getElementById('btn-k-inc');
const inputRadius = document.getElementById('input-radius');
const valRadius = document.getElementById('val-radius');
const inputOpacity = document.getElementById('input-opacity');
const valOpacity = document.getElementById('val-opacity');

const inputSurface = document.getElementById('input-surface');
const inputS = document.getElementById('input-s');
const inputV = document.getElementById('input-v');
const valV = document.getElementById('val-v');
const btnVCenter = document.getElementById('btn-v-center');

const chkSeam = document.getElementById('chk-seam');
const chkWireframe = document.getElementById('chk-wireframe');
const chkFullPath = document.getElementById('chk-full-path');
const chkAutoRotate = document.getElementById('chk-autorotate');

const btnPlay = document.getElementById('btn-play');
const btnReset = document.getElementById('btn-reset');
const inputProgress = document.getElementById('input-progress');
const inputSpeed = document.getElementById('input-speed');
const tracerLapLabel = document.getElementById('tracer-lap-label');
const tracerPctLabel = document.getElementById('tracer-pct-label');
const orbitSummary = document.getElementById('orbit-summary');

const presetButtons = Array.from(document.querySelectorAll('.preset-btn'));
const segButtons = Array.from(document.querySelectorAll('.seg-btn'));
const togglePanelBtn = document.getElementById('toggle-panel-btn');
const controlPanel = document.getElementById('control-panel');

// 2D Cross-section diagram
const diagram = new CrossSectionDiagram(document.getElementById('diagram-canvas'), (faceIndex, vClick) => {
  placeTracerAtFace(faceIndex, 0, vClick);
});

// Three.js scene setup
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 4.4, 6.8);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 2.8;
controls.maxDistance = 18;
controls.autoRotateSpeed = 1.2;

// Studio 3-point lighting + hemisphere fill
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.9);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
keyLight.position.set(6, 9, 7);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
fillLight.position.set(-7, 4, -5);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xfde68a, 0.45);
rimLight.position.set(0, -6, 4);
scene.add(rimLight);

// Subtle reference floor grid
const grid = new THREE.GridHelper(12, 24, 0x1e293b, 0x111827);
grid.position.y = -2.1;
scene.add(grid);

// Root containers for dynamic meshes
let mobiusGroup = null;
let faceMeshes = [];
let currentTopology = computeTopology(state.n, state.k);

let trailMesh = null;
let fullPathMesh = null;
let lastTrailBucket = -1;

// Tracer marker: glowing puck + normal pin + direction arrow
const tracerGroup = new THREE.Group();
const puckMesh = new THREE.Mesh(
  new THREE.SphereGeometry(0.115, 24, 24),
  new THREE.MeshBasicMaterial({ color: 0xffffff })
);
const haloMesh = new THREE.Mesh(
  new THREE.SphereGeometry(0.17, 20, 20),
  new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.35,
  })
);
const normalPin = new THREE.Mesh(
  new THREE.ConeGeometry(0.055, 0.24, 14),
  new THREE.MeshBasicMaterial({ color: 0xfef08a })
);
normalPin.position.y = 0.2; // points along +Y in tracer local frame
tracerGroup.add(puckMesh, haloMesh, normalPin);
scene.add(tracerGroup);

// Helper to recursively dispose Three.js groups/meshes
function disposeObject(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m.dispose());
      } else {
        child.material.dispose();
      }
    }
  });
}

function getFaceDisplayColor(faceIndex, uFrac = 0) {
  return `#${sampleFaceColor(faceIndex, uFrac, currentTopology, state.colorMode).getHexString()}`;
}

function getCanonicalStartFace() {
  const orbit = currentTopology.orbits[state.surfaceIndex] || currentTopology.orbits[0];
  return orbit ? orbit[0] : 0;
}

function rebuildGeometry() {
  if (mobiusGroup) {
    scene.remove(mobiusGroup);
    disposeObject(mobiusGroup);
  }

  const built = buildMobiusGroup({
    n: state.n,
    k: state.k,
    R: state.R,
    r: state.r,
    colorMode: state.colorMode,
    opacity: state.opacity,
    wireframe: state.wireframe,
    showSeam: state.showSeam,
  });

  mobiusGroup = built.group;
  faceMeshes = built.faceMeshes;
  currentTopology = built.topology;
  scene.add(mobiusGroup);

  state.surfaceIndex = mod(state.surfaceIndex, currentTopology.distinctFaces);
  state.s = ((state.s % currentTopology.lapsToReturn) + currentTopology.lapsToReturn) % currentTopology.lapsToReturn;

  rebuildFullPath();
  lastTrailBucket = -1;
  updateUIReadouts();
  updateTracerVisuals(true);
}

function rebuildFullPath() {
  if (fullPathMesh) {
    scene.remove(fullPathMesh);
    disposeObject(fullPathMesh);
    fullPathMesh = null;
  }
  if (!state.showFullPath) return;

  const totalAngle = Math.PI * 2 * currentTopology.lapsToReturn;
  fullPathMesh = buildTracerTrailMesh({
    n: state.n,
    k: state.k,
    R: state.R,
    r: state.r,
    startFace: getCanonicalStartFace(),
    tEnd: totalAngle,
    lateral: state.v,
    color: '#38bdf8',
  });
  if (fullPathMesh) {
    fullPathMesh.material.opacity = 0.32;
    scene.add(fullPathMesh);
  }
}

const upVec = new THREE.Vector3(0, 1, 0);
const tmpQuat = new THREE.Quaternion();

function formatSigned(num) {
  const rounded = Math.abs(num) < 0.005 ? 0 : num;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(2)}`;
}

function updateTracerVisuals(forceTrailRebuild = false) {
  const L = currentTopology.lapsToReturn;
  const progress = state.s / L;
  const t = state.s * Math.PI * 2;
  const canonicalStart = getCanonicalStartFace();

  const sample = evaluateTracerPoint({
    n: state.n,
    k: state.k,
    R: state.R,
    r: state.r,
    startFace: canonicalStart,
    t,
    lateral: state.v,
    lift: 0.085,
  });

  tracerGroup.position.copy(sample.pos);
  tmpQuat.setFromUnitVectors(upVec, sample.normal);
  tracerGroup.quaternion.copy(tmpQuat);

  // Update halo tint to match current continuous surface color
  const uFrac = state.s - Math.floor(state.s);
  const faceColor = getFaceDisplayColor(sample.currentFace, uFrac);
  haloMesh.material.color.set(faceColor);

  // Rebuild ribbon trail at ~180 discrete steps across the full cycle for smooth performance
  const bucket = Math.round(progress * 180);
  if (forceTrailRebuild || bucket !== lastTrailBucket) {
    lastTrailBucket = bucket;
    if (trailMesh) {
      scene.remove(trailMesh);
      disposeObject(trailMesh);
      trailMesh = null;
    }
    if (t > 0.02) {
      trailMesh = buildTracerTrailMesh({
        n: state.n,
        k: state.k,
        R: state.R,
        r: state.r,
        startFace: canonicalStart,
        tEnd: t,
        lateral: state.v,
        color: '#ffffff',
      });
      if (trailMesh) scene.add(trailMesh);
    }
  }

  // Update live HUD & 2D diagram
  const surfNum = state.surfaceIndex + 1;
  statCoord.textContent = `S${surfNum} · ${state.s.toFixed(2)} · ${formatSigned(state.v)}`;
  statCoord.style.color = faceColor;

  tracerLapLabel.textContent = `s = ${state.s.toFixed(2)} / ${L.toFixed(2)} laps · v = ${formatSigned(state.v)} · S${surfNum} (Side ${sample.currentFace + 1})`;
  tracerPctLabel.textContent = `${Math.round(progress * 100)}%`;
  inputProgress.value = progress.toFixed(3);

  if (document.activeElement !== inputS) {
    inputS.value = state.s.toFixed(2);
  }
  const vDesc = Math.abs(state.v) < 0.01 ? '0.00 (center)' : formatSigned(state.v);
  valV.textContent = vDesc;
  inputV.value = String(state.v);

  diagram.update({
    n: state.n,
    k: state.k,
    colorMode: state.colorMode,
    currentFace: sample.currentFace,
    startFace: canonicalStart,
    v: state.v,
  });
}

function updateUIReadouts() {
  const { n, k, distinctFaces, lapsToReturn, twistDegrees, orbits } = currentTopology;

  valN.textContent = `${n} — ${POLYGON_NAMES[n] || `${n}-gon`}`;
  const sign = k > 0 ? '+' : '';
  const degStr = Number.isInteger(twistDegrees) ? `${sign}${twistDegrees}°` : `${sign}${twistDegrees.toFixed(1)}°`;
  valK.textContent = `${sign}${k} ${Math.abs(k) === 1 ? 'click' : 'clicks'} (${degStr})`;
  valRadius.textContent = state.r.toFixed(2);
  valOpacity.textContent = `${Math.round(state.opacity * 100)}%`;

  statFaces.textContent = String(distinctFaces);
  statSides.textContent = String(n);
  statLaps.textContent = String(lapsToReturn);
  statTwist.textContent = degStr;

  // Sync coordinate inputs
  inputS.max = String(lapsToReturn);
  inputSurface.innerHTML = '';
  for (let i = 0; i < distinctFaces; i++) {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = `S${i + 1} (Surface ${i + 1})`;
    if (i === state.surfaceIndex) opt.selected = true;
    inputSurface.appendChild(opt);
  }

  // Render clickable Surface Legend showing each continuous surface and its slice-side cycle
  const activeOrbitIdx = state.surfaceIndex;
  orbitSummary.innerHTML = '';
  orbits.forEach((cycle, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `orbit-item${idx === activeOrbitIdx ? ' active' : ''}`;
    btn.title = `Trace Surface ${idx + 1}`;

    const swatchColor = FACE_PALETTE[idx % FACE_PALETTE.length];
    const lapLabel = cycle.length === 1 ? '1 lap' : `${cycle.length} laps`;
    const seq = cycle.map((f) => `${f + 1}`).join(' → ') + ` → ${cycle[0] + 1}`;

    btn.innerHTML = `
      <span class="orbit-swatch" style="background:${swatchColor}"></span>
      <span class="orbit-text">
        <span class="orbit-title">Surface ${idx + 1} (${lapLabel})</span>
        <span class="orbit-seq">Sides: ${seq}</span>
      </span>
    `;
    btn.addEventListener('click', () => selectSurface(idx));
    orbitSummary.appendChild(btn);
  });

  // Sync preset active highlight
  presetButtons.forEach((btn) => {
    const pn = Number(btn.dataset.n);
    const pk = Number(btn.dataset.k);
    btn.classList.toggle('active', pn === n && pk === k);
  });

  // Sync range inputs
  inputN.value = String(n);
  inputK.value = String(k);
}

function selectSurface(surfaceIdx) {
  state.surfaceIndex = mod(surfaceIdx, currentTopology.distinctFaces);
  state.s = 0;
  rebuildFullPath();
  lastTrailBucket = -1;
  updateUIReadouts();
  updateTracerVisuals(true);
}

function placeTracerAtFace(faceIndex, uFrac, vVal) {
  const f = mod(faceIndex, state.n);
  const surfIdx = currentTopology.faceToOrbit[f];
  const step = currentTopology.faceOrbitStep[f];
  const L = currentTopology.lapsToReturn;

  state.surfaceIndex = surfIdx;
  state.s = (((step + uFrac) % L) + L) % L;
  state.v = Math.max(-1, Math.min(1, Math.round(vVal * 50) / 50));

  rebuildFullPath();
  lastTrailBucket = -1;
  updateUIReadouts();
  updateTracerVisuals(true);
}

// Event bindings
inputN.addEventListener('input', () => {
  state.n = Number(inputN.value);
  state.s = 0;
  rebuildGeometry();
});

inputK.addEventListener('input', () => {
  state.k = Number(inputK.value);
  state.s = 0;
  rebuildGeometry();
});

btnKDec.addEventListener('click', () => {
  state.k = Math.max(-12, state.k - 1);
  state.s = 0;
  rebuildGeometry();
});

btnKInc.addEventListener('click', () => {
  state.k = Math.min(12, state.k + 1);
  state.s = 0;
  rebuildGeometry();
});

inputRadius.addEventListener('input', () => {
  state.r = Number(inputRadius.value);
  rebuildGeometry();
});

inputOpacity.addEventListener('input', () => {
  state.opacity = Number(inputOpacity.value);
  rebuildGeometry();
});

inputSurface.addEventListener('change', () => {
  selectSurface(Number(inputSurface.value));
});

inputS.addEventListener('input', () => {
  const raw = Number(inputS.value);
  if (!Number.isFinite(raw)) return;
  const L = currentTopology.lapsToReturn;
  state.s = Math.max(0, Math.min(L - 0.0001, raw));
  updateTracerVisuals(true);
});

inputV.addEventListener('input', () => {
  state.v = Number(inputV.value);
  rebuildFullPath();
  updateTracerVisuals(true);
});

btnVCenter.addEventListener('click', () => {
  state.v = 0;
  rebuildFullPath();
  updateTracerVisuals(true);
});

chkSeam.addEventListener('change', () => {
  state.showSeam = chkSeam.checked;
  rebuildGeometry();
});

chkWireframe.addEventListener('change', () => {
  state.wireframe = chkWireframe.checked;
  rebuildGeometry();
});

chkFullPath.addEventListener('change', () => {
  state.showFullPath = chkFullPath.checked;
  rebuildFullPath();
});

chkAutoRotate.addEventListener('change', () => {
  state.autoRotate = chkAutoRotate.checked;
  controls.autoRotate = state.autoRotate;
});

segButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.colorMode = btn.dataset.colorMode;
    segButtons.forEach((b) => b.classList.toggle('active', b === btn));
    rebuildGeometry();
  });
});

presetButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.n = Number(btn.dataset.n);
    state.k = Number(btn.dataset.k);
    state.surfaceIndex = 0;
    state.s = 0;
    rebuildGeometry();
  });
});

btnPlay.addEventListener('click', () => {
  state.playing = !state.playing;
  btnPlay.textContent = state.playing ? 'Pause' : 'Play';
});

btnReset.addEventListener('click', () => {
  state.s = 0;
  lastTrailBucket = -1;
  updateTracerVisuals(true);
});

inputProgress.addEventListener('input', () => {
  const frac = Number(inputProgress.value);
  state.s = frac * currentTopology.lapsToReturn;
  updateTracerVisuals(false);
});

inputSpeed.addEventListener('input', () => {
  state.speed = Number(inputSpeed.value);
});

togglePanelBtn.addEventListener('click', () => {
  controlPanel.classList.toggle('open');
});

// Keyboard shortcut: Space to play/pause
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    state.playing = !state.playing;
    btnPlay.textContent = state.playing ? 'Pause' : 'Play';
  }
});

// Click a face in 3D to jump the tracer to start on that face
const raycaster = new THREE.Raycaster();
const pointerDownPos = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos.x = e.clientX;
  pointerDownPos.y = e.clientY;
});

renderer.domElement.addEventListener('pointerup', (e) => {
  const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (moved > 6) return; // user was orbiting

  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(faceMeshes, false);
  if (hits.length > 0 && typeof hits[0].object.userData.faceIndex === 'number') {
    const hit = hits[0];
    const uFrac = hit.uv ? hit.uv.x : 0;
    const vVal = hit.uv ? hit.uv.y * 2 - 1 : 0;
    placeTracerAtFace(hit.object.userData.faceIndex, uFrac, vVal);
  }
});

// Resize handler
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  diagram.render();
});

// Initial build
rebuildGeometry();

// Animation loop
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (state.playing) {
    // Advance at constant angular speed around the ring (~0.22 laps/sec at speed=1)
    const lapsPerSec = 0.22 * state.speed;
    state.s = (state.s + dt * lapsPerSec) % currentTopology.lapsToReturn;
    updateTracerVisuals(false);
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
