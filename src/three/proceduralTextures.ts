import * as THREE from 'three';

export interface ProceduralMaterialTextures {
  floorMap: THREE.CanvasTexture;
  floorRoughnessMap: THREE.CanvasTexture;
  floorBumpMap: THREE.CanvasTexture;
  wallMap: THREE.CanvasTexture;
  wallRoughnessMap: THREE.CanvasTexture;
  wallBumpMap: THREE.CanvasTexture;
  metalMap: THREE.CanvasTexture;
  metalRoughnessMap: THREE.CanvasTexture;
  metalBumpMap: THREE.CanvasTexture;
  dustSpriteMap: THREE.CanvasTexture;
  dispose: () => void;
}

/** Deterministic PRNG for repeatable procedural surface detail */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function generateDampConcreteFloor(anisotropy: number, size: number) {
  const rand = mulberry32(4207);
  const k = size / 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  aCtx.fillStyle = '#252930';
  aCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = 'rgb(205, 205, 205)';
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  const blotchCount = Math.round(450 * k);
  for (let i = 0; i < blotchCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (6 + rand() * 34) * k;
    const shade = Math.floor(26 + rand() * 28);
    aCtx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, ${0.08 + rand() * 0.14})`;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    const bShade = Math.floor(105 + rand() * 48);
    bCtx.fillStyle = `rgba(${bShade}, ${bShade}, ${bShade}, 0.18)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    bCtx.fill();
  }

  for (let i = 0; i < 18; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = (38 + rand() * 95) * k;
    const ry = (28 + rand() * 75) * k;
    const rot = rand() * Math.PI;

    rCtx.save();
    rCtx.translate(x, y);
    rCtx.rotate(rot);
    const grad = rCtx.createRadialGradient(0, 0, 4 * k, 0, 0, rx);
    grad.addColorStop(0, 'rgba(32, 32, 32, 0.92)');
    grad.addColorStop(0.6, 'rgba(72, 72, 72, 0.65)');
    grad.addColorStop(1, 'rgba(205, 205, 205, 0)');
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();

    aCtx.save();
    aCtx.translate(x, y);
    aCtx.rotate(rot);
    const aGrad = aCtx.createRadialGradient(0, 0, 4 * k, 0, 0, rx);
    aGrad.addColorStop(0, 'rgba(11, 13, 17, 0.55)');
    aGrad.addColorStop(1, 'rgba(11, 13, 17, 0)');
    aCtx.fillStyle = aGrad;
    aCtx.beginPath();
    aCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.restore();
  }

  const drawJoints = (ctx: CanvasRenderingContext2D, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, width * k);
    for (const pos of [0, size / 2]) {
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }
  };
  drawJoints(aCtx, 'rgba(8, 10, 13, 0.72)', 3);
  drawJoints(bCtx, 'rgb(30, 30, 30)', 4);
  drawJoints(rCtx, 'rgb(240, 240, 240)', 4);

  const pitCount = Math.round(2200 * k);
  for (let i = 0; i < pitCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.5 ? 255 : 0;
    aCtx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.045)`;
    aCtx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.14)`;
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    floorMap: configureTexture(albedoCanvas, true, 5, 7, anisotropy),
    floorRoughnessMap: configureTexture(roughCanvas, false, 5, 7, anisotropy),
    floorBumpMap: configureTexture(bumpCanvas, false, 5, 7, anisotropy),
  };
}

function generateBrutalistConcreteWall(anisotropy: number, size: number) {
  const rand = mulberry32(8813);
  const k = size / 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  aCtx.fillStyle = '#2d3138';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(225, 225, 225)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  const plankCount = 8;
  const plankH = size / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const y = i * plankH;
    const tone = Math.floor(38 + rand() * 14);
    aCtx.fillStyle = `rgb(${tone}, ${tone + 2}, ${tone + 5})`;
    aCtx.fillRect(0, y, size, plankH - 1.5);

    for (let s = 0; s < 12; s++) {
      const sx = rand() * size;
      const sw = (4 + rand() * 14) * k;
      const sh = (18 + rand() * plankH * 1.4);
      aCtx.fillStyle = `rgba(12, 14, 18, ${0.06 + rand() * 0.1})`;
      aCtx.fillRect(sx, y, sw, sh);
      rCtx.fillStyle = `rgba(140, 140, 140, ${0.15 + rand() * 0.15})`;
      rCtx.fillRect(sx, y, sw, sh);
    }

    aCtx.fillStyle = 'rgba(10, 12, 15, 0.7)';
    aCtx.fillRect(0, y, size, Math.max(1.5, 2.5 * k));
    bCtx.fillStyle = 'rgb(45, 45, 45)';
    bCtx.fillRect(0, y, size, Math.max(1.5, 3 * k));
    bCtx.fillStyle = 'rgb(175, 175, 175)';
    bCtx.fillRect(0, y + Math.max(1.5, 3 * k), size, Math.max(1, 1.5 * k));
  }

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const cx = (col + 0.5) * (size / 4);
      const cy = (row + 0.5) * (size / 4);
      aCtx.fillStyle = 'rgba(8, 10, 12, 0.85)';
      aCtx.beginPath();
      aCtx.arc(cx, cy, Math.max(2, 4.5 * k), 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = 'rgb(22, 22, 22)';
      bCtx.beginPath();
      bCtx.arc(cx, cy, Math.max(2.5, 5 * k), 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  const noiseCount = Math.round(2800 * k);
  for (let i = 0; i < noiseCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = rand() > 0.48 ? 220 : 15;
    aCtx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.05)`;
    aCtx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.2)`;
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    wallMap: configureTexture(albedoCanvas, true, 4, 2, anisotropy),
    wallRoughnessMap: configureTexture(roughCanvas, false, 4, 2, anisotropy),
    wallBumpMap: configureTexture(bumpCanvas, false, 4, 2, anisotropy),
  };
}

function generateBrushedDarkMetal(anisotropy: number, size: number) {
  const rand = mulberry32(9911);
  const k = size / 256;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  aCtx.fillStyle = '#262b33';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(112, 112, 112)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128, 128, 128)';
  bCtx.fillRect(0, 0, size, size);

  const streakCount = Math.round(700 * k);
  for (let i = 0; i < streakCount; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = (30 + rand() * 140) * k;
    const shade = Math.floor(30 + rand() * 34);
    aCtx.fillStyle = `rgba(${shade}, ${shade + 4}, ${shade + 9}, 0.22)`;
    aCtx.fillRect(x, y, len, 1.2);

    const rVal = Math.floor(70 + rand() * 80);
    rCtx.fillStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.25)`;
    rCtx.fillRect(x, y, len, 1.2);

    const bVal = Math.floor(105 + rand() * 48);
    bCtx.fillStyle = `rgba(${bVal}, ${bVal}, ${bVal}, 0.3)`;
    bCtx.fillRect(x, y, len, 1);
  }

  aCtx.strokeStyle = 'rgba(10, 12, 16, 0.7)';
  aCtx.lineWidth = Math.max(1.5, 2 * k);
  aCtx.strokeRect(2, 2, size - 4, size - 4);
  bCtx.strokeStyle = 'rgb(55, 55, 55)';
  bCtx.lineWidth = Math.max(1.5, 2 * k);
  bCtx.strokeRect(2, 2, size - 4, size - 4);

  const inset = Math.round(14 * k);
  const rivets = [
    [inset, inset],
    [size - inset, inset],
    [inset, size - inset],
    [size - inset, size - inset],
  ];
  for (const [rx, ry] of rivets) {
    aCtx.fillStyle = '#3b424d';
    aCtx.beginPath();
    aCtx.arc(rx, ry, Math.max(1.8, 3 * k), 0, Math.PI * 2);
    aCtx.fill();
    bCtx.fillStyle = 'rgb(215, 215, 215)';
    bCtx.beginPath();
    bCtx.arc(rx, ry, Math.max(2, 3.5 * k), 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    metalMap: configureTexture(albedoCanvas, true, 2, 2, anisotropy),
    metalRoughnessMap: configureTexture(roughCanvas, false, 2, 2, anisotropy),
    metalBumpMap: configureTexture(bumpCanvas, false, 2, 2, anisotropy),
  };
}

function generateDustSpriteTexture(): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 250, 235, 1)');
  grad.addColorStop(0.35, 'rgba(255, 240, 210, 0.55)');
  grad.addColorStop(1, 'rgba(255, 240, 210, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralVaultTextures(
  renderer: THREE.WebGLRenderer,
  options: { textureSize?: number; maxAnisotropy?: number } = {},
): ProceduralMaterialTextures {
  const maxAniso = options.maxAnisotropy ?? 4;
  const anisotropy = Math.min(maxAniso, renderer.capabilities.getMaxAnisotropy());
  const mainSize = options.textureSize ?? 512;
  const metalSize = mainSize <= 256 ? 128 : 256;

  const floor = generateDampConcreteFloor(anisotropy, mainSize);
  const wall = generateBrutalistConcreteWall(anisotropy, mainSize);
  const metal = generateBrushedDarkMetal(anisotropy, metalSize);
  const dustSpriteMap = generateDustSpriteTexture();

  return {
    ...floor,
    ...wall,
    ...metal,
    dustSpriteMap,
    dispose: () => {
      floor.floorMap.dispose();
      floor.floorRoughnessMap.dispose();
      floor.floorBumpMap.dispose();
      wall.wallMap.dispose();
      wall.wallRoughnessMap.dispose();
      wall.wallBumpMap.dispose();
      metal.metalMap.dispose();
      metal.metalRoughnessMap.dispose();
      metal.metalBumpMap.dispose();
      dustSpriteMap.dispose();
    },
  };
}
