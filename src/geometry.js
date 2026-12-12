import * as THREE from 'three';

/**
 * High-contrast perceptual palette for up to 12 distinct faces/orbits.
 */
export const FACE_PALETTE = [
  '#ff595e', // 0: Coral Red
  '#19c2e8', // 1: Electric Cyan
  '#ffca3a', // 2: Amber Gold
  '#2ec4b6', // 3: Emerald Teal
  '#9b5de5', // 4: Violet Purple
  '#f15bb5', // 5: Hot Magenta
  '#4ea8de', // 6: Sky Blue
  '#ff924c', // 7: Tangerine
  '#8ac926', // 8: Lime Chartreuse
  '#ff758f', // 9: Rose Pink
  '#00bbf9', // 10: Cerulean
  '#72efdd', // 11: Aquamarine
];

export function gcd(a, b) {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b !== 0) {
    const t = b;
    b = a % b;
    a = t;
  }
  return a;
}

export function mod(a, n) {
  return ((a % n) + n) % n;
}

/**
 * Compute topological invariants for an n-sided cross-section twisted by k clicks.
 * One click = 360 / n degrees (2*pi / n radians).
 */
export function computeTopology(n, k) {
  const distinctFaces = k === 0 ? n : gcd(n, Math.abs(k));
  const lapsToReturn = n / distinctFaces;
  const twistDegrees = (k * 360) / n;
  const twistTurns = k / n;

  // Build orbits: each orbit is an ordered sequence of face indices visited per lap
  const visited = new Array(n).fill(false);
  const orbits = [];
  const faceToOrbit = new Array(n).fill(0);
  const faceOrbitStep = new Array(n).fill(0);

  for (let start = 0; start < n; start++) {
    if (visited[start]) continue;
    const orbitIndex = orbits.length;
    const cycle = [];
    let curr = start;
    while (!visited[curr]) {
      visited[curr] = true;
      faceToOrbit[curr] = orbitIndex;
      faceOrbitStep[curr] = cycle.length;
      cycle.push(curr);
      curr = mod(curr + k, n);
    }
    orbits.push(cycle);
  }

  // Edge cycles: for n=2 a flat ribbon has 2 edges that connect with parity of k;
  // for n>=3 vertices/edges permute identically to faces: gcd(n, |k|) distinct ridge edges.
  const distinctEdges = k === 0 ? n : gcd(n, Math.abs(k));

  // Orientability: for n=2, odd k is non-orientable (classic Möbius strip);
  // for n>=3, a solid prism torus embedded in R^3 is always an orientable 2-manifold boundary,
  // though its faces twist into gcd(n, |k|) continuous bands.
  const isNonOrientable = n === 2 && Math.abs(k) % 2 === 1;

  return {
    n,
    k,
    distinctFaces,
    distinctEdges,
    lapsToReturn,
    twistDegrees,
    twistTurns,
    orbits,
    faceToOrbit,
    faceOrbitStep,
    isNonOrientable,
  };
}

const _hsl = { h: 0, s: 0, l: 0 };

/**
 * Sample the surface color at (faceIndex, uFrac in [0, 1]).
 * - In 'orbit' mode: each continuous surface uses one base hue with a smooth cyclic gradient
 *   over its full L-lap cycle so there is zero color seam at u = 0, while each lap of the
 *   same continuous surface remains visually distinguishable.
 * - In 'side' mode: each local cross-section slice side gets a distinct solid color.
 */
export function sampleFaceColor(faceIndex, uFrac, topology, colorMode, target = new THREE.Color()) {
  if (colorMode === 'side') {
    return target.set(FACE_PALETTE[faceIndex % FACE_PALETTE.length]);
  }

  const orbitIdx = topology.faceToOrbit[faceIndex];
  const baseHex = FACE_PALETTE[orbitIdx % FACE_PALETTE.length];
  target.set(baseHex);

  const L = topology.lapsToReturn;
  if (L <= 1) return target;

  const step = topology.faceOrbitStep[faceIndex];
  const s = (step + uFrac) / L; // continuous in [0, 1] across all L laps
  const angle = Math.PI * 2 * s;

  target.getHSL(_hsl);
  const h = (_hsl.h + 0.045 * Math.sin(angle) + 1) % 1;
  const sat = Math.max(0.5, Math.min(0.96, _hsl.s));
  const l = Math.max(0.24, Math.min(0.76, _hsl.l + 0.16 * Math.cos(angle)));
  target.setHSL(h, sat, l);
  return target;
}

/**
 * Return the 2D local coordinates of the cross-section edges for face i.
 * Each face is defined by two endpoints p0, p1 and an outward unit normal in the local (x, y) cross-section plane.
 * For n = 2 (flat ribbon), we give it a small thickness so the two faces are cleanly separated
 * with opposite outward normals and no z-fighting.
 */
export function getCrossSectionFaces(n, r) {
  const faces = [];

  if (n === 2) {
    const halfThick = Math.max(0.035 * r, 0.015);
    // Face 0: top side (+y), from (-r, +h) to (+r, +h)
    faces.push({
      index: 0,
      p0: { x: -r, y: halfThick },
      p1: { x: r, y: halfThick },
      mid: { x: 0, y: halfThick },
      normal: { x: 0, y: 1 },
    });
    // Face 1: bottom side (-y), from (+r, -h) to (-r, -h) so outward winding is consistent
    faces.push({
      index: 1,
      p0: { x: r, y: -halfThick },
      p1: { x: -r, y: -halfThick },
      mid: { x: 0, y: -halfThick },
      normal: { x: 0, y: -1 },
    });
    return faces;
  }

  // Regular n-gon: orient vertex 0 so the polygon sits nicely (e.g., flat bottom or symmetric)
  const baseAngle = -Math.PI / 2 - Math.PI / n;
  const verts = [];
  for (let i = 0; i < n; i++) {
    const theta = baseAngle + (2 * Math.PI * i) / n;
    verts.push({
      x: r * Math.cos(theta),
      y: r * Math.sin(theta),
    });
  }

  for (let i = 0; i < n; i++) {
    const p0 = verts[i];
    const p1 = verts[(i + 1) % n];
    const mid = { x: (p0.x + p1.x) * 0.5, y: (p0.y + p1.y) * 0.5 };
    const len = Math.hypot(mid.x, mid.y) || 1;
    faces.push({
      index: i,
      p0,
      p1,
      mid,
      normal: { x: mid.x / len, y: mid.y / len },
    });
  }

  return faces;
}

/**
 * Map a local 2D cross-section point (lx, ly) at ring angle u with twist angle phi to 3D world space.
 * Ring lies in the XZ plane with radius R.
 */
export function mapLocalToWorld(lx, ly, u, phi, R, target = new THREE.Vector3()) {
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);
  const rx = lx * cosP - ly * sinP;
  const ry = lx * sinP + ly * cosP;

  const cosU = Math.cos(u);
  const sinU = Math.sin(u);
  const radial = R + rx;

  target.set(radial * cosU, ry, radial * sinU);
  return target;
}

/**
 * Map a local 2D direction vector (nx, ny) rotated by phi into 3D world space at ring angle u.
 */
export function mapLocalDirToWorld(nx, ny, u, phi, target = new THREE.Vector3()) {
  const cosP = Math.cos(phi);
  const sinP = Math.sin(phi);
  const rx = nx * cosP - ny * sinP;
  const ry = nx * sinP + ny * cosP;

  const cosU = Math.cos(u);
  const sinU = Math.sin(u);

  target.set(rx * cosU, ry, rx * sinU).normalize();
  return target;
}

/**
 * Evaluate the 3D surface position and outward normal for a continuous tracer parameter t >= 0.
 * - startFace: initial face index (0..n-1)
 * - t: continuous angle along the ring (0 to 2*pi * lapsToReturn)
 * - lateral: normalized position across the face width in [-1, 1] (0 = centerline of face)
 * - lift: distance along the outward normal above the surface
 */
export function evaluateTracerPoint({ n, k, R, r, startFace, t, lateral = 0, lift = 0.04 }) {
  const faces = getCrossSectionFaces(n, r);
  const face = faces[mod(startFace, n)];

  const lx = face.mid.x + (face.p1.x - face.p0.x) * 0.5 * lateral;
  const ly = face.mid.y + (face.p1.y - face.p0.y) * 0.5 * lateral;

  const u = t; // cos/sin are 2*pi periodic
  const phi = (k * t) / n;

  const pos = mapLocalToWorld(lx, ly, u, phi, R, new THREE.Vector3());
  const normal = mapLocalDirToWorld(face.normal.x, face.normal.y, u, phi, new THREE.Vector3());

  // Compute approximate tangent via small forward step
  const dt = 0.002;
  const nextPos = mapLocalToWorld(lx, ly, u + dt, (k * (t + dt)) / n, R, new THREE.Vector3());
  const tangent = nextPos.sub(pos).normalize();

  // Which canonical face index is the tracer currently on?
  const completedLaps = Math.floor(t / (2 * Math.PI) + 1e-9);
  const currentFace = mod(startFace + completedLaps * k, n);

  pos.addScaledVector(normal, lift);

  return { pos, normal, tangent, currentFace, completedLaps };
}

/**
 * Build the complete Three.js group for the generalized Möbius strip:
 * - One Mesh per cross-section face (so each face has independent color, sharp normals, raycast userData.faceIndex)
 * - Thin side-edge caps when n = 2
 * - Crisp ridge edge lines along the polygon corners
 * - Optional seam highlight ring & markers at u = 0
 */
export function buildMobiusGroup({
  n,
  k,
  R = 2.6,
  r = 0.68,
  uSegments = 180,
  colorMode = 'side',
  opacity = 1.0,
  wireframe = false,
  showSeam = true,
  activeFace = 0,
}) {
  const group = new THREE.Group();
  const topology = computeTopology(n, k);
  const faces = getCrossSectionFaces(n, r);
  const faceMeshes = [];

  const isTransparent = opacity < 0.99;

  // Build each face as its own BufferGeometry with exact per-vertex outward normals & vertex colors
  const widthSubdivs = n === 2 ? 4 : 2;
  const vertColor = new THREE.Color();

  for (let f = 0; f < n; f++) {
    const face = faces[f];
    const positions = [];
    const normals = [];
    const colors = [];
    const uvs = [];
    const indices = [];

    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const pC = new THREE.Vector3();
    const duVec = new THREE.Vector3();
    const dvVec = new THREE.Vector3();
    const nrm = new THREE.Vector3();

    const cols = widthSubdivs + 1;
    const du = 0.001;

    for (let iu = 0; iu <= uSegments; iu++) {
      const uFrac = iu / uSegments;
      const u = uFrac * Math.PI * 2;
      const phi = (k * u) / n;
      sampleFaceColor(f, uFrac, topology, colorMode, vertColor);

      for (let iv = 0; iv <= widthSubdivs; iv++) {
        const vFrac = iv / widthSubdivs;
        const lx = face.p0.x + (face.p1.x - face.p0.x) * vFrac;
        const ly = face.p0.y + (face.p1.y - face.p0.y) * vFrac;

        mapLocalToWorld(lx, ly, u, phi, R, pA);

        // Compute true geometric surface normal via partial derivatives dP/du x dP/dv
        const u2 = u + du;
        const phi2 = (k * u2) / n;
        mapLocalToWorld(lx, ly, u2, phi2, R, pB);
        duVec.subVectors(pB, pA);

        const dv = 0.001;
        const lx2 = face.p0.x + (face.p1.x - face.p0.x) * (vFrac + dv);
        const ly2 = face.p0.y + (face.p1.y - face.p0.y) * (vFrac + dv);
        mapLocalToWorld(lx2, ly2, u, phi, R, pC);
        dvVec.subVectors(pC, pA);

        // Orient normal to match outward local normal direction
        nrm.crossVectors(duVec, dvVec).normalize();
        const refNormal = mapLocalDirToWorld(face.normal.x, face.normal.y, u, phi, new THREE.Vector3());
        if (nrm.dot(refNormal) < 0) {
          nrm.negate();
        }

        positions.push(pA.x, pA.y, pA.z);
        normals.push(nrm.x, nrm.y, nrm.z);
        colors.push(vertColor.r, vertColor.g, vertColor.b);
        uvs.push(uFrac, vFrac);
      }
    }

    for (let iu = 0; iu < uSegments; iu++) {
      for (let iv = 0; iv < widthSubdivs; iv++) {
        const a = iu * cols + iv;
        const b = (iu + 1) * cols + iv;
        const c = (iu + 1) * cols + (iv + 1);
        const d = iu * cols + (iv + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.12,
      side: THREE.DoubleSide,
      transparent: isTransparent,
      opacity,
      depthWrite: !isTransparent,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.userData = {
      faceIndex: f,
      orbitIndex: topology.faceToOrbit[f],
    };
    group.add(mesh);
    faceMeshes.push(mesh);

    // Optional wireframe overlay
    if (wireframe) {
      const wireMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        wireframe: true,
        transparent: true,
        opacity: 0.22,
      });
      const wireMesh = new THREE.Mesh(geom, wireMat);
      group.add(wireMesh);
    }
  }

  // For n = 2 (flat ribbon), add thin metallic edge walls along x = +r and x = -r
  if (n === 2) {
    const halfThick = Math.max(0.035 * r, 0.015);
    const edgeSpecs = [
      { x: r, y0: -halfThick, y1: halfThick },
      { x: -r, y0: halfThick, y1: -halfThick },
    ];
    for (const edge of edgeSpecs) {
      const pos = [];
      const idx = [];
      const p = new THREE.Vector3();
      for (let iu = 0; iu <= uSegments; iu++) {
        const u = (iu / uSegments) * Math.PI * 2;
        const phi = (k * u) / n;
        mapLocalToWorld(edge.x, edge.y0, u, phi, R, p);
        pos.push(p.x, p.y, p.z);
        mapLocalToWorld(edge.x, edge.y1, u, phi, R, p);
        pos.push(p.x, p.y, p.z);
      }
      for (let iu = 0; iu < uSegments; iu++) {
        const a = iu * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idx.push(a, c, b);
        idx.push(b, c, d);
      }
      const edgeGeom = new THREE.BufferGeometry();
      edgeGeom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      edgeGeom.setIndex(idx);
      edgeGeom.computeVertexNormals();
      const edgeMat = new THREE.MeshStandardMaterial({
        color: 0xdbe7f5,
        roughness: 0.3,
        metalness: 0.5,
        side: THREE.DoubleSide,
        transparent: isTransparent,
        opacity,
      });
      group.add(new THREE.Mesh(edgeGeom, edgeMat));
    }
  }

  // Crisp corner ridge lines along the polygon vertices
  const ridgeMaterial = new THREE.LineBasicMaterial({
    color: 0x0b1020,
    transparent: true,
    opacity: isTransparent ? Math.max(0.35, opacity) : 0.75,
  });

  const ridgeVertices = n === 2 ? [{ x: -r, y: 0 }, { x: r, y: 0 }] : faces.map((f) => f.p0);
  for (const v of ridgeVertices) {
    const pts = [];
    for (let iu = 0; iu <= uSegments; iu++) {
      const u = (iu / uSegments) * Math.PI * 2;
      const phi = (k * u) / n;
      pts.push(mapLocalToWorld(v.x * 1.003, v.y * 1.003, u, phi, R, new THREE.Vector3()));
    }
    const lineGeom = new THREE.BufferGeometry().setFromPoints(pts);
    group.add(new THREE.Line(lineGeom, ridgeMaterial));
  }

  // Seam highlight ring at u = 0 (where the strip connects end-to-end)
  if (showSeam) {
    const seamGroup = new THREE.Group();
    const seamScale = 1.045;
    const seamPts = [];

    if (n === 2) {
      const h = Math.max(0.035 * r, 0.015) * 1.8;
      const box = [
        { x: -r * seamScale, y: -h },
        { x: r * seamScale, y: -h },
        { x: r * seamScale, y: h },
        { x: -r * seamScale, y: h },
        { x: -r * seamScale, y: -h },
      ];
      for (const pt of box) {
        seamPts.push(mapLocalToWorld(pt.x, pt.y, 0, 0, R, new THREE.Vector3()));
      }
    } else {
      for (let i = 0; i <= n; i++) {
        const pt = faces[i % n].p0;
        seamPts.push(mapLocalToWorld(pt.x * seamScale, pt.y * seamScale, 0, 0, R, new THREE.Vector3()));
      }
    }

    const seamCurve = new THREE.CatmullRomCurve3(seamPts, false, 'catmullrom', 0.01);
    const seamTube = new THREE.TubeGeometry(seamCurve, n * 16, 0.022, 8, false);
    const seamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
    });
    seamGroup.add(new THREE.Mesh(seamTube, seamMat));

    // Small colored face-center pips on the seam to show which face is where at u=0
    const pipGeom = new THREE.SphereGeometry(0.042, 12, 12);
    for (let f = 0; f < n; f++) {
      const face = faces[f];
      const pipPos = mapLocalToWorld(
        face.mid.x + face.normal.x * 0.05,
        face.mid.y + face.normal.y * 0.05,
        0,
        0,
        R,
        new THREE.Vector3()
      );
      const pipMat = new THREE.MeshBasicMaterial({
        color: sampleFaceColor(f, 0, topology, colorMode, new THREE.Color()),
      });
      const pip = new THREE.Mesh(pipGeom, pipMat);
      pip.position.copy(pipPos);
      seamGroup.add(pip);
    }

    group.add(seamGroup);
  }

  return { group, faceMeshes, topology };
}

/**
 * Build a smooth ribbon trail along the surface from t = 0 to t = tEnd at cross-width lateral v in [-1, 1].
 */
export function buildTracerTrailMesh({ n, k, R, r, startFace, tEnd, lateral = 0, color = '#ffffff' }) {
  if (tEnd <= 0.01) return null;

  const steps = Math.max(24, Math.ceil((tEnd / (Math.PI * 2)) * 120));
  const ribbonHalfWidth = Math.min(0.05, r * 0.12);
  const lift = 0.032;

  const positions = [];
  const indices = [];

  const sideVec = new THREE.Vector3();
  const pLeft = new THREE.Vector3();
  const pRight = new THREE.Vector3();

  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * tEnd;
    const sample = evaluateTracerPoint({ n, k, R, r, startFace, t, lateral, lift });

    sideVec.crossVectors(sample.normal, sample.tangent).normalize();
    pLeft.copy(sample.pos).addScaledVector(sideVec, -ribbonHalfWidth);
    pRight.copy(sample.pos).addScaledVector(sideVec, ribbonHalfWidth);

    positions.push(pLeft.x, pLeft.y, pLeft.z);
    positions.push(pRight.x, pRight.y, pRight.z);
  }

  for (let i = 0; i < steps; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, c, b);
    indices.push(b, c, d);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });

  return new THREE.Mesh(geom, mat);
}
