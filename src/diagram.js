import { computeTopology, getCrossSectionFaces, mod, sampleFaceColor } from './geometry.js';

/**
 * Interactive 2D Cross-Section Diagram.
 * Shows the n-gon cross-section, each face colored to match the 3D mesh,
 * twist permutation arrows (face i -> (i + k) mod n), and the tracer's current face.
 * Clicking a face selects it as the tracer's starting face.
 */
export class CrossSectionDiagram {
  constructor(canvas, onSelectFace) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onSelectFace = onSelectFace;
    this.state = {
      n: 4,
      k: 1,
      colorMode: 'orbit',
      currentFace: 0,
      startFace: 0,
      v: 0,
    };
    this.hitSegments = [];

    this.canvas.addEventListener('click', (e) => this.handleClick(e));
    this.canvas.addEventListener('mousemove', (e) => this.handleHover(e));
  }

  getFaceColor(faceIndex, topology) {
    return `#${sampleFaceColor(faceIndex, 0, topology, this.state.colorMode).getHexString()}`;
  }

  update(nextState) {
    Object.assign(this.state, nextState);
    this.render();
  }

  getCanvasCoords(event) {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const x = (event.clientX - rect.left) * dpr;
    const y = (event.clientY - rect.top) * dpr;
    return { x, y };
  }

  findClosestFace(x, y) {
    let bestFace = -1;
    let bestT = 0.5;
    let bestDist = 26 * (window.devicePixelRatio || 1);

    for (const seg of this.hitSegments) {
      const { dist, t } = pointToSegmentInfo(x, y, seg.x0, seg.y0, seg.x1, seg.y1);
      if (dist < bestDist) {
        bestDist = dist;
        bestFace = seg.index;
        bestT = t;
      }
    }
    return { face: bestFace, v: bestT * 2 - 1 };
  }

  handleClick(e) {
    const { x, y } = this.getCanvasCoords(e);
    const hit = this.findClosestFace(x, y);
    if (hit.face !== -1 && this.onSelectFace) {
      this.onSelectFace(hit.face, hit.v);
    }
  }

  handleHover(e) {
    const { x, y } = this.getCanvasCoords(e);
    const hit = this.findClosestFace(x, y);
    this.canvas.style.cursor = hit.face !== -1 ? 'pointer' : 'default';
  }

  render() {
    const canvas = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth || 210;
    const cssH = canvas.clientHeight || 180;

    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    const ctx = this.ctx;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.52;
    const radius = Math.min(w, h) * 0.34;

    ctx.clearRect(0, 0, w, h);

    const { n, k, currentFace, startFace, v } = this.state;
    const topology = computeTopology(n, k);
    const faces = getCrossSectionFaces(n, 1.0);
    this.hitSegments = [];

    // Helper: local (lx, ly) -> canvas (px, py) (flip y so +y is up)
    const toPx = (lx, ly) => ({
      x: cx + lx * radius,
      y: cy - ly * radius,
    });

    // Subtle interior fill for polygon (n >= 3)
    if (n >= 3) {
      ctx.beginPath();
      faces.forEach((f, idx) => {
        const pt = toPx(f.p0.x, f.p0.y);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.fill();
    } else {
      // Flat ribbon interior bar for n = 2
      const barH = 12 * dpr;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(cx - radius, cy - barH * 0.5, radius * 2, barH);
    }

    // Draw twist permutation arrows inside the polygon (showing active orbit transitions)
    if (k !== 0) {
      const activeOrbit = topology.orbits[topology.faceToOrbit[startFace]] || [];
      for (let i = 0; i < activeOrbit.length; i++) {
        const fA = faces[activeOrbit[i]];
        const fB = faces[mod(activeOrbit[i] + k, n)];
        if (fA.index === fB.index) continue;

        const scaleIn = n === 2 ? 0.45 : 0.7;
        const pA = toPx(fA.mid.x * scaleIn, fA.mid.y * (n === 2 ? 4.2 : scaleIn));
        const pB = toPx(fB.mid.x * scaleIn, fB.mid.y * (n === 2 ? 4.2 : scaleIn));

        // Curve slightly toward center (or arc around for n=2)
        const ctrlX = n === 2 ? cx + (fA.index === 0 ? radius * 0.55 : -radius * 0.55) : cx;
        const ctrlY = cy;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.quadraticCurveTo(ctrlX, ctrlY, pB.x, pB.y);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1.5 * dpr;
        ctx.setLineDash([3 * dpr, 3 * dpr]);
        ctx.stroke();

        // Arrowhead at pB
        const angle = Math.atan2(pB.y - ctrlY, pB.x - ctrlX);
        const headLen = 5.5 * dpr;
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.beginPath();
        ctx.moveTo(pB.x, pB.y);
        ctx.lineTo(pB.x - headLen * Math.cos(angle - 0.45), pB.y - headLen * Math.sin(angle - 0.45));
        ctx.lineTo(pB.x - headLen * Math.cos(angle + 0.45), pB.y - headLen * Math.sin(angle + 0.45));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Draw each face segment
    for (const face of faces) {
      let p0, p1, mid;
      if (n === 2) {
        const yOff = face.index === 0 ? 7 * dpr : -7 * dpr;
        if (face.index === 0) {
          p0 = { x: cx - radius, y: cy - yOff };
          p1 = { x: cx + radius, y: cy - yOff };
        } else {
          // Match outward winding of Face 1: p0 is +r, p1 is -r
          p0 = { x: cx + radius, y: cy - yOff };
          p1 = { x: cx - radius, y: cy - yOff };
        }
        mid = { x: cx, y: cy - yOff };
      } else {
        p0 = toPx(face.p0.x, face.p0.y);
        p1 = toPx(face.p1.x, face.p1.y);
        mid = toPx(face.mid.x, face.mid.y);
      }

      this.hitSegments.push({
        index: face.index,
        x0: p0.x,
        y0: p0.y,
        x1: p1.x,
        y1: p1.y,
      });

      const color = this.getFaceColor(face.index, topology);
      const isCurrent = face.index === currentFace;
      const inActiveOrbit = topology.faceToOrbit[face.index] === topology.faceToOrbit[startFace];

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineCap = 'round';
      ctx.strokeStyle = color;
      ctx.lineWidth = (isCurrent ? 6.5 : inActiveOrbit ? 4.5 : 3.2) * dpr;
      ctx.globalAlpha = inActiveOrbit ? 1.0 : 0.42;
      if (isCurrent) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10 * dpr;
      }
      ctx.stroke();
      ctx.restore();

      // Face index label pushed slightly outward along normal
      const labelOffset = (n === 2 ? 22 : 16) * dpr;
      const lx = mid.x + face.normal.x * labelOffset;
      const ly = mid.y - face.normal.y * labelOffset;

      ctx.save();
      ctx.font = `${isCurrent ? '700' : '500'} ${11 * dpr}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isCurrent ? '#ffffff' : 'rgba(226, 232, 240, 0.75)';
      ctx.fillText(`${face.index + 1}`, lx, ly);
      ctx.restore();

      // Glowing tracer bead on the current face at cross-width position v in [-1, 1]
      if (isCurrent) {
        const vFrac = (Math.max(-1, Math.min(1, v)) + 1) * 0.5;
        const dotX = p0.x + (p1.x - p0.x) * vFrac;
        const dotY = p0.y + (p1.y - p0.y) * vFrac;
        ctx.save();
        ctx.beginPath();
        ctx.arc(dotX, dotY, 5.5 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 10 * dpr;
        ctx.fill();
        ctx.lineWidth = 2 * dpr;
        ctx.strokeStyle = '#0b0f1a';
        ctx.stroke();
        ctx.restore();
      }
    }

    // Center caption: twist per loop
    ctx.save();
    ctx.font = `600 ${10 * dpr}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
    const sign = k > 0 ? '+' : '';
    const degText = Number.isInteger(topology.twistDegrees)
      ? `${sign}${topology.twistDegrees}°`
      : `${sign}${topology.twistDegrees.toFixed(1)}°`;
    ctx.fillText(degText, cx, n === 2 ? h - 14 * dpr : cy);
    ctx.restore();
  }
}

function pointToSegmentInfo(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return { dist: Math.hypot(px - x0, py - y0), t: 0.5 };
  let t = ((px - x0) * dx + (py - y0) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return { dist: Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy)), t };
}
