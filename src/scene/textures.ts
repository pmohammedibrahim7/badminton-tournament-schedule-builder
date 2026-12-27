import * as THREE from 'three';

export interface CourtTextureSet {
  matAlbedo: THREE.CanvasTexture;
  matBump: THREE.CanvasTexture;
  matRoughness: THREE.CanvasTexture;
  apronAlbedo: THREE.CanvasTexture;
  netMesh: THREE.CanvasTexture;
  stringBed: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function createMatAlbedo(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d')!;

  // Rich tournament BWF emerald-green PVC court mat base
  ctx.fillStyle = '#0f7348';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle rolled PVC panel bands
  const panels = 4;
  const panelW = 512 / panels;
  for (let i = 0; i < panels; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.025)' : 'rgba(0, 0, 0, 0.03)';
    ctx.fillRect(i * panelW, 0, panelW, 512);
    // Faint seam line
    ctx.fillStyle = 'rgba(4, 28, 18, 0.22)';
    ctx.fillRect(i * panelW, 0, 2, 512);
  }

  // Fine rubberized pebble grain
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6500; i += 1) {
    const x = Math.floor(rand() * 512);
    const y = Math.floor(rand() * 512);
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? 'rgba(180, 255, 215, 0.045)' : 'rgba(4, 30, 18, 0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createMatBumpAndRoughness(maxAnisotropy: number): {
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const bumpCanvas = makeCanvas(256, 256);
  const bumpCtx = bumpCanvas.getContext('2d')!;
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, 256, 256);

  const roughCanvas = makeCanvas(256, 256);
  const roughCtx = roughCanvas.getContext('2d')!;
  roughCtx.fillStyle = '#b8b8b8'; // ~0.72 matte-satin rubber base
  roughCtx.fillRect(0, 0, 256, 256);

  let seed = 4201;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 5500; i += 1) {
    const x = Math.floor(rand() * 256);
    const y = Math.floor(rand() * 256);
    const v = Math.floor(105 + rand() * 55);
    bumpCtx.fillStyle = `rgb(${v},${v},${v})`;
    bumpCtx.fillRect(x, y, 2, 2);

    const rv = Math.floor(155 + rand() * 55);
    roughCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    roughCtx.fillRect(x, y, 3, 3);
  }

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(6, 10);
  bump.anisotropy = maxAnisotropy;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(4, 7);
  roughness.anisotropy = maxAnisotropy;

  return { bump, roughness };
}

function createApronAlbedo(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = makeCanvas(512, 512);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#072a1e';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle wide modular arena flooring strips
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(255,255,255,0.015)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(0, y, 512, 64);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(0, y, 512, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createNetMeshTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(220, 232, 224, 0.62)';
  ctx.lineWidth = 4;

  const step = 32;
  for (let x = 0; x <= 256; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  // Slight dark twine core contrast
  ctx.strokeStyle = 'rgba(20, 32, 26, 0.65)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 2.8);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createStringBedTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = makeCanvas(256, 256);
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(244, 244, 236, 0.85)';
  ctx.lineWidth = 2.2;
  const step = 16;
  for (let x = step; x < 256; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = step; y < 256; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = makeCanvas(128, 128);
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(2, 12, 8, 0.65)');
  grad.addColorStop(0.55, 'rgba(2, 12, 8, 0.28)');
  grad.addColorStop(1, 'rgba(2, 12, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function createCourtTextures(maxAnisotropy: number): CourtTextureSet {
  const matAlbedo = createMatAlbedo(maxAnisotropy);
  const { bump: matBump, roughness: matRoughness } = createMatBumpAndRoughness(maxAnisotropy);
  const apronAlbedo = createApronAlbedo(maxAnisotropy);
  const netMesh = createNetMeshTexture(maxAnisotropy);
  const stringBed = createStringBedTexture(maxAnisotropy);
  const contactShadow = createContactShadowTexture();

  return {
    matAlbedo,
    matBump,
    matRoughness,
    apronAlbedo,
    netMesh,
    stringBed,
    contactShadow,
    dispose: () => {
      matAlbedo.dispose();
      matBump.dispose();
      matRoughness.dispose();
      apronAlbedo.dispose();
      netMesh.dispose();
      stringBed.dispose();
      contactShadow.dispose();
    },
  };
}
