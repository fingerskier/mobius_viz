# Möbius Polygon Visualizer

An interactive 3D web app for exploring **generalized Möbius strips** with regular $n$-gon cross-sections ($n = 2$ flat ribbon through $n = 12$ dodecagon) twisted by $k$ "clicks" ($k \cdot \frac{360^\circ}{n}$) before joining end-to-end.

Built as a zero-build static site with Three.js (ESM) for direct hosting on **GitHub Pages** (`https://fingerskier.github.io/mobius_viz/`).

## Features

- **Arbitrary Regular Polygon Cross-Sections ($n = 2 \dots 12$)**: From a classic flat Möbius strip ($n = 2$) to twisted triangles, squares, pentagons, hexagons, and up to 12-sided prisms.
- **Configurable Twist Clicks ($k$)**: Rotate one end by any integer number of clicks (positive, zero, or negative) where 1 click $= 360^\circ / n$, so face $i$ joins seamlessly to face $(i + k) \bmod n$.
- **Dual Face Coloring Modes**:
  - **Continuous Surface (default)**: Each of the $\gcd(n, |k|)$ continuous surfaces uses one hue family with a smooth cyclic gradient across all $L$ laps—zero artificial color jump at the seam while keeping every lap distinguishable.
  - **Slice Side (Cut)**: Each of the $n$ local cross-section sides gets a distinct solid color so you can inspect how sides reconnect across the seam.
- **Intrinsic Surface Coordinate System `(S, s, v)`**: Track and place the tracer dot anywhere using Surface index $S$, distance along the surface $s \in [0, L)$ in laps, and edge-to-edge offset $v \in [-1, +1]$. Click anywhere directly on the 3D strip or 2D slice diagram to place the dot at that exact `(S, s, v)`.
- **Animated Surface Tracer**: Watch a glowing marker and ribbon trail travel along a continuous surface lap-by-lap until it returns to its exact starting point after $n / \gcd(n, |k|)$ laps (including off-center loops when $v \neq 0$).
- **Live Topology Readout & 2D Cross-Section Slice**: Distinguishes Continuous Surfaces from Slice Sides, shows laps per surface, twist angle, a clickable Surface Legend, and an interactive 2D cross-section diagram with twist permutation arrows.
- **Inspection Controls**: Seam ring highlight, wireframe overlay, surface opacity slider, full-path preview, auto-rotate, and quick presets.

## Local Development

Serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080) in your browser.

## Deploying to GitHub Pages

This repository includes a GitHub Actions workflow ([.github/workflows/pages.yml](.github/workflows/pages.yml)) that deploys the static site automatically on pushes to `main`.

In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions** (or **Deploy from a branch** → `main` / `(root)`).
