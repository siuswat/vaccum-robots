import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function makeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Deterministic seeded pseudo-random helper for repeatable organic grain
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createOakFloorTextures(repeatX = 4, repeatY = 3): PBRTextureSet {
  const size = 512;
  const [cColor, ctx] = createCanvas(size);
  const [cBump, bCtx] = createCanvas(size);
  const [cRough, rCtx] = createCanvas(size);
  const rand = mulberry32(101);

  const plankCount = 8;
  const plankH = size / plankCount;

  ctx.fillStyle = '#c8aa84';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#b0b0b0';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#a8a8a8';
  rCtx.fillRect(0, 0, size, size);

  for (let row = 0; row < plankCount; row++) {
    const y0 = row * plankH;
    const joints = row % 2 === 0 ? [0, size * 0.56] : [size * 0.28, size * 0.82];
    const segs =
      row % 2 === 0
        ? [
            [0, joints[1]],
            [joints[1], size],
          ]
        : [
            [0, joints[0]],
            [joints[0], joints[1]],
            [joints[1], size],
          ];

    for (const [x0, x1] of segs) {
      const toneShift = (rand() - 0.5) * 18;
      const baseR = Math.round(199 + toneShift);
      const baseG = Math.round(169 + toneShift * 0.85);
      const baseB = Math.round(131 + toneShift * 0.7);
      ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      ctx.fillRect(x0, y0, x1 - x0, plankH);

      const roughBase = Math.round(155 + (rand() - 0.5) * 32);
      rCtx.fillStyle = `rgb(${roughBase},${roughBase},${roughBase})`;
      rCtx.fillRect(x0, y0, x1 - x0, plankH);

      // Subtle wood grain waves
      for (let g = 0; g < 18; g++) {
        const gy = y0 + rand() * plankH;
        const alpha = 0.04 + rand() * 0.08;
        ctx.strokeStyle =
          rand() > 0.35
            ? `rgba(128, 92, 54, ${alpha})`
            : `rgba(235, 215, 185, ${alpha * 0.8})`;
        ctx.lineWidth = 0.8 + rand() * 1.6;
        ctx.beginPath();
        ctx.moveTo(x0, gy);
        const midY = gy + (rand() - 0.5) * 4;
        ctx.quadraticCurveTo((x0 + x1) * 0.5, midY, x1, gy + (rand() - 0.5) * 2.5);
        ctx.stroke();

        bCtx.strokeStyle = `rgba(90,90,90,${alpha * 0.9})`;
        bCtx.lineWidth = 1;
        bCtx.beginPath();
        bCtx.moveTo(x0, gy);
        bCtx.lineTo(x1, gy + (rand() - 0.5) * 2);
        bCtx.stroke();
      }

      // Plank seams (horizontal & end joints)
      ctx.strokeStyle = 'rgba(92, 68, 44, 0.38)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, plankH - 1);

      bCtx.strokeStyle = '#404040';
      bCtx.lineWidth = 2.0;
      bCtx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, plankH - 1);

      rCtx.strokeStyle = '#e0e0e0';
      rCtx.lineWidth = 2.0;
      rCtx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, plankH - 1);
    }
  }

  return {
    map: makeTexture(cColor, true, repeatX, repeatY),
    bumpMap: makeTexture(cBump, false, repeatX, repeatY),
    roughnessMap: makeTexture(cRough, false, repeatX, repeatY),
  };
}

export function createTravertineTileTextures(
  repeatX = 3,
  repeatY = 2.5,
): PBRTextureSet {
  const size = 512;
  const [cColor, ctx] = createCanvas(size);
  const [cBump, bCtx] = createCanvas(size);
  const [cRough, rCtx] = createCanvas(size);
  const rand = mulberry32(202);

  // Grout background
  ctx.fillStyle = '#bfb9ae';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#555555';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#ebebeb';
  rCtx.fillRect(0, 0, size, size);

  const tiles = 2;
  const tileSize = size / tiles;
  const grout = 5;

  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const x = tx * tileSize + grout;
      const y = ty * tileSize + grout;
      const w = tileSize - grout * 2;
      const h = tileSize - grout * 2;
      const shift = (rand() - 0.5) * 10;
      const r = Math.round(231 + shift);
      const g = Math.round(226 + shift);
      const b = Math.round(217 + shift * 0.9);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, w, h);

      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(x, y, w, h);

      const rough = Math.round(135 + (rand() - 0.5) * 20);
      rCtx.fillStyle = `rgb(${rough},${rough},${rough})`;
      rCtx.fillRect(x, y, w, h);

      // Subtle mottled travertine veins
      for (let i = 0; i < 24; i++) {
        const vx = x + rand() * w;
        const vy = y + rand() * h;
        const vw = 25 + rand() * 80;
        const vh = 6 + rand() * 20;
        ctx.fillStyle =
          rand() > 0.5
            ? 'rgba(196, 188, 174, 0.12)'
            : 'rgba(248, 245, 240, 0.14)';
        ctx.fillRect(
          vx,
          vy,
          Math.min(vw, x + w - vx),
          Math.min(vh, y + h - vy),
        );
      }
    }
  }

  return {
    map: makeTexture(cColor, true, repeatX, repeatY),
    bumpMap: makeTexture(cBump, false, repeatX, repeatY),
    roughnessMap: makeTexture(cRough, false, repeatX, repeatY),
  };
}

export function createRugTextures(
  baseHex: string,
  accentHex: string,
  repeatX = 3,
  repeatY = 2.5,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const [cColor, ctx] = createCanvas(size);
  const [cBump, bCtx] = createCanvas(size);
  const rand = mulberry32(baseHex.charCodeAt(1) * 17);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x / cell + y / cell) & 1) === 0;
      const alpha = alt ? 0.16 + rand() * 0.1 : 0.05 + rand() * 0.08;
      ctx.fillStyle = accentHex;
      ctx.globalAlpha = alpha;
      ctx.fillRect(x + 1, y + (alt ? 1 : 3), cell - 2, alt ? 3 : 4);

      bCtx.fillStyle = alt ? '#c2c2c2' : '#5e5e5e';
      bCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }
  ctx.globalAlpha = 1;

  // Soft woven stripes
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 3;
  for (let y = 24; y < size; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  return {
    map: makeTexture(cColor, true, repeatX, repeatY),
    bumpMap: makeTexture(cBump, false, repeatX, repeatY),
  };
}

export function createFabricTexture(baseHex: string): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = createCanvas(size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1.5);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.045)';
  for (let x = 0; x < size; x += 4) {
    ctx.fillRect(x, 0, 1.5, size);
  }
  return makeTexture(c, true, 3, 3);
}

export function createMopPadTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = createCanvas(size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#dce2e7';
  ctx.fillRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, cx);
  grad.addColorStop(0, '#eef3f6');
  grad.addColorStop(0.28, '#c5cdd4');
  grad.addColorStop(0.75, '#b6bfc8');
  grad.addColorStop(1, '#99a4b0');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, cx, 0, Math.PI * 2);
  ctx.fill();

  // Radial microfiber seam tufts (clearly readable when spinning)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(85,99,112,0.42)' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = i % 4 === 0 ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20);
    ctx.lineTo(cx + Math.cos(a) * (cx - 4), cy + Math.sin(a) * (cx - 4));
    ctx.stroke();
  }

  // Concentric scrub rings
  ctx.strokeStyle = 'rgba(100,115,130,0.32)';
  ctx.lineWidth = 3;
  for (const r of [42, 74, 102]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Center mounting hub
  ctx.fillStyle = '#6c7782';
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
