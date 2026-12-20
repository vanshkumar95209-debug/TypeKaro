import * as THREE from 'three';
import {
  createAsphaltTrackTexture,
  createCheckerFinishTexture,
  createCurbTexture,
} from './threeEngine';

export type RaceMapId = 'city' | 'forest' | 'ice' | 'space' | 'moon' | 'sun';

export interface RaceMapMeta {
  id: RaceMapId;
  label: string;
  accentHex: string;
  skyTop: string;
  skyHorizon: string;
  fogHex: number;
  fogDensity: number;
  bgHex: number;
  exposure: number;
  mirrorSky: string;
  mirrorGround: string;
  mirrorLine: string;
}

export const RACE_MAPS: RaceMapMeta[] = [
  {
    id: 'city',
    label: 'City',
    accentHex: '#E11D48',
    skyTop: '#050814',
    skyHorizon: '#9a362f',
    fogHex: 0x0b1121,
    fogDensity: 0.0072,
    bgHex: 0x090f1d,
    exposure: 1.2,
    mirrorSky: '#23193b',
    mirrorGround: '#0e1628',
    mirrorLine: '#fb7185',
  },
  {
    id: 'forest',
    label: 'Forest',
    accentHex: '#10B981',
    skyTop: '#163547',
    skyHorizon: '#d99a59',
    fogHex: 0x1e3832,
    fogDensity: 0.0074,
    bgHex: 0x172b28,
    exposure: 1.18,
    mirrorSky: '#2b514e',
    mirrorGround: '#1a2e22',
    mirrorLine: '#fbbf24',
  },
  {
    id: 'ice',
    label: 'Ice',
    accentHex: '#38BDF8',
    skyTop: '#061529',
    skyHorizon: '#38bdf8',
    fogHex: 0x112b45,
    fogDensity: 0.0068,
    bgHex: 0x0b1f33,
    exposure: 1.22,
    mirrorSky: '#164e63',
    mirrorGround: '#1e3a5f',
    mirrorLine: '#7dd3fc',
  },
  {
    id: 'space',
    label: 'Space',
    accentHex: '#A855F7',
    skyTop: '#02020a',
    skyHorizon: '#3b0764',
    fogHex: 0x090418,
    fogDensity: 0.0046,
    bgHex: 0x04030e,
    exposure: 1.25,
    mirrorSky: '#1e1b4b',
    mirrorGround: '#0f172a',
    mirrorLine: '#22d3ee',
  },
  {
    id: 'moon',
    label: 'Moon',
    accentHex: '#CBD5E1',
    skyTop: '#02040a',
    skyHorizon: '#1e293b',
    fogHex: 0x0e131f,
    fogDensity: 0.0044,
    bgHex: 0x060911,
    exposure: 1.2,
    mirrorSky: '#0b1120',
    mirrorGround: '#334155',
    mirrorLine: '#e2e8f0',
  },
  {
    id: 'sun',
    label: 'Sun',
    accentHex: '#F97316',
    skyTop: '#240502',
    skyHorizon: '#f97316',
    fogHex: 0x3f1206,
    fogDensity: 0.0066,
    bgHex: 0x260903,
    exposure: 1.26,
    mirrorSky: '#7c2d12',
    mirrorGround: '#1c0b05',
    mirrorLine: '#fb923c',
  },
];

export const RACE_MAP_LOOKUP: Record<RaceMapId, RaceMapMeta> = RACE_MAPS.reduce(
  (acc, m) => {
    acc[m.id] = m;
    return acc;
  },
  {} as Record<RaceMapId, RaceMapMeta>
);

export interface BiomeParticleConfig {
  color: number;
  size: number;
  opacity: number;
  driftX: number;
  driftY: number;
  baseSpeed: number;
  maxOpacity: number;
}

export interface BuiltRaceMap {
  meta: RaceMapMeta;
  textures: THREE.Texture[];
  particleCfg: BiomeParticleConfig;
  update: (elapsed: number, dt: number, playerZ: number) => void;
}

function createSkyTextureForMap(mapId: RaceMapId): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    if (mapId === 'city') {
      grad.addColorStop(0.0, '#040712');
      grad.addColorStop(0.32, '#0d1a38');
      grad.addColorStop(0.48, '#2b1a40');
      grad.addColorStop(0.58, '#73243b');
      grad.addColorStop(0.65, '#ad3a2e');
      grad.addColorStop(0.75, '#191426');
      grad.addColorStop(1.0, '#060a14');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);
      drawStars(ctx, 130, 108);
      drawRadialGlow(ctx, 256, 156, 130, 'rgba(251,146,60,0.48)', 'rgba(225,29,72,0.18)');
    } else if (mapId === 'forest') {
      grad.addColorStop(0.0, '#0f2b42');
      grad.addColorStop(0.34, '#24586a');
      grad.addColorStop(0.52, '#86a77e');
      grad.addColorStop(0.60, '#e39e59');
      grad.addColorStop(0.68, '#b4623c');
      grad.addColorStop(0.78, '#173026');
      grad.addColorStop(1.0, '#091913');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);
      drawRadialGlow(ctx, 256, 152, 115, 'rgba(254,240,138,0.62)', 'rgba(251,146,60,0.22)');
      // Soft distant sunset clouds
      ctx.fillStyle = 'rgba(255,237,213,0.16)';
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.ellipse((i * 73 + 20) % 512, 92 + (i % 3) * 16, 46, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mapId === 'ice') {
      grad.addColorStop(0.0, '#040c1f');
      grad.addColorStop(0.32, '#0b2545');
      grad.addColorStop(0.54, '#155e75');
      grad.addColorStop(0.64, '#38bdf8');
      grad.addColorStop(0.72, '#1e3a5f');
      grad.addColorStop(1.0, '#071426');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);
      drawStars(ctx, 110, 96);
      // Shimmering Aurora Borealis ribbons
      const aur1 = ctx.createLinearGradient(0, 32, 0, 118);
      aur1.addColorStop(0, 'rgba(16,185,129,0)');
      aur1.addColorStop(0.45, 'rgba(52,211,153,0.42)');
      aur1.addColorStop(0.72, 'rgba(56,189,248,0.34)');
      aur1.addColorStop(1, 'rgba(125,211,252,0)');
      ctx.fillStyle = aur1;
      for (let band = 0; band < 3; band++) {
        ctx.beginPath();
        ctx.moveTo(0, 72 + band * 14);
        for (let x = 0; x <= 512; x += 24) {
          const y = 62 + band * 12 + Math.sin(x * 0.02 + band * 1.8) * 18;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(512, 128);
        ctx.lineTo(0, 128);
        ctx.closePath();
        ctx.fill();
      }
    } else if (mapId === 'space') {
      grad.addColorStop(0.0, '#010108');
      grad.addColorStop(0.42, '#0d0724');
      grad.addColorStop(0.58, '#2e1065');
      grad.addColorStop(0.68, '#0f172a');
      grad.addColorStop(1.0, '#010106');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);
      drawRadialGlow(ctx, 165, 110, 140, 'rgba(168,85,247,0.42)', 'rgba(56,189,248,0.16)');
      drawRadialGlow(ctx, 355, 128, 120, 'rgba(34,211,238,0.36)', 'rgba(236,72,153,0.15)');
      drawStars(ctx, 290, 210);
    } else if (mapId === 'moon') {
      grad.addColorStop(0.0, '#010205');
      grad.addColorStop(0.62, '#03060f');
      grad.addColorStop(0.75, '#111827');
      grad.addColorStop(1.0, '#06090f');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);
      drawStars(ctx, 320, 168);
    } else {
      // Sun / Solar Flare
      grad.addColorStop(0.0, '#1f0302');
      grad.addColorStop(0.30, '#4c0b05');
      grad.addColorStop(0.48, '#9a1e08');
      grad.addColorStop(0.60, '#ea580c');
      grad.addColorStop(0.67, '#fde047');
      grad.addColorStop(0.76, '#7c2d12');
      grad.addColorStop(1.0, '#1c0602');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);
      drawRadialGlow(ctx, 256, 152, 160, 'rgba(254,240,138,0.88)', 'rgba(249,115,22,0.42)');
      // Solar flare streaks
      ctx.fillStyle = 'rgba(253,186,116,0.22)';
      for (let i = 0; i < 10; i++) {
        ctx.beginPath();
        ctx.ellipse((i * 57 + 15) % 512, 118 + (i % 4) * 10, 52, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawStars(ctx: CanvasRenderingContext2D, count: number, maxY: number) {
  for (let i = 0; i < count; i++) {
    const sx = (i * 97 + (i % 7) * 31) % 512;
    const sy = (i * 53 + (i % 5) * 19) % maxY;
    const alpha = 0.25 + (i % 6) * 0.13;
    ctx.fillStyle =
      i % 13 === 0
        ? `rgba(186,230,253,${alpha.toFixed(2)})`
        : i % 17 === 0
          ? `rgba(254,240,138,${alpha.toFixed(2)})`
          : `rgba(241,245,249,${alpha.toFixed(2)})`;
    const size = i % 11 === 0 ? 2.1 : i % 5 === 0 ? 1.4 : 1.0;
    ctx.fillRect(sx, sy, size, size);
  }
}

function drawRadialGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  inner: string,
  mid: string
) {
  const g = ctx.createRadialGradient(x, y, 4, x, y, r);
  g.addColorStop(0, inner);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
}

function createRoadTextureForMap(mapId: RaceMapId, maxAniso: number): THREE.CanvasTexture {
  if (mapId === 'city') {
    const t = createAsphaltTrackTexture(4, maxAniso);
    t.repeat.set(1, 28);
    return t;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const bgMap: Record<Exclude<RaceMapId, 'city'>, string> = {
      forest: '#1f2924',
      ice: '#1f364d',
      space: '#0b0a1f',
      moon: '#363b45',
      sun: '#1f1210',
    };
    ctx.fillStyle = bgMap[mapId];
    ctx.fillRect(0, 0, 512, 512);

    // Subtle aggregate/surface grain
    for (let i = 0; i < 4200; i++) {
      const gx = (i * 197 + 17) % 512;
      const gy = (i * 313 + 29) % 512;
      if (mapId === 'ice') {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(186,230,253,0.14)' : 'rgba(15,23,42,0.18)';
      } else if (mapId === 'space') {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(168,85,247,0.08)' : 'rgba(56,189,248,0.06)';
      } else if (mapId === 'sun') {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(249,115,22,0.12)' : 'rgba(10,5,3,0.28)';
      } else if (mapId === 'moon') {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(203,213,225,0.13)' : 'rgba(15,23,42,0.2)';
      } else {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(167,243,208,0.06)' : 'rgba(10,14,12,0.24)';
      }
      ctx.fillRect(gx, gy, mapId === 'ice' ? 4 : 2, mapId === 'ice' ? 2 : 2);
    }

    // Space holographic cross-grid lines
    if (mapId === 'space') {
      ctx.strokeStyle = 'rgba(56,189,248,0.26)';
      ctx.lineWidth = 2;
      for (let y = 0; y < 512; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();
      }
    }

    // Sun glowing heat fissures
    if (mapId === 'sun') {
      ctx.strokeStyle = 'rgba(251,146,60,0.24)';
      ctx.lineWidth = 2;
      for (let y = 0; y < 512; y += 128) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(160, y + 18);
        ctx.lineTo(352, y - 10);
        ctx.lineTo(512, y + 6);
        ctx.stroke();
      }
    }

    // Lane dividers (4 lanes)
    const dividerColors: Record<Exclude<RaceMapId, 'city'>, string> = {
      forest: 'rgba(254,243,199,0.7)',
      ice: 'rgba(125,211,252,0.78)',
      space: 'rgba(34,211,238,0.85)',
      moon: 'rgba(250,204,21,0.76)',
      sun: 'rgba(253,186,116,0.85)',
    };
    ctx.fillStyle = dividerColors[mapId];
    for (let lane = 1; lane < 4; lane++) {
      const lx = (lane / 4) * 512;
      for (let dash = 0; dash < 4; dash++) {
        ctx.fillRect(lx - 4, dash * 128 + 20, 8, 66);
      }
    }
    // Shoulder lines
    ctx.fillStyle = mapId === 'space' ? '#c084fc' : mapId === 'sun' ? '#f97316' : '#f8fafc';
    ctx.fillRect(10, 0, 8, 512);
    ctx.fillRect(494, 0, 8, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 28);
  tex.anisotropy = maxAniso;
  return tex;
}

function createBuildingFacadeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#111a2e';
    ctx.fillRect(0, 0, 128, 256);
    for (let y = 10; y < 248; y += 14) {
      for (let x = 8; x < 120; x += 14) {
        const seed = (x * 31 + y * 17) % 11;
        if (seed > 4) {
          ctx.fillStyle =
            seed > 8
              ? 'rgba(253,224,71,0.78)'
              : seed > 6
                ? 'rgba(147,197,253,0.62)'
                : 'rgba(251,146,60,0.48)';
          ctx.fillRect(x, y, 7, 7);
        } else {
          ctx.fillStyle = 'rgba(30,41,59,0.55)';
          ctx.fillRect(x, y, 7, 7);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createCustomCurbTexture(
  colorA: string,
  colorB: string,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.fillRect(0, i * 64, 64, 64);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 36);
  tex.anisotropy = maxAniso;
  return tex;
}

export function buildRaceMapEnvironment(
  mapId: RaceMapId,
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  maxAniso: number,
  trackWidth: number,
  trackStartZ: number,
  trackEndZ: number
): BuiltRaceMap {
  const meta = RACE_MAP_LOOKUP[mapId] || RACE_MAP_LOOKUP.city;
  const trackLength = trackStartZ - trackEndZ;
  const textures: THREE.Texture[] = [];
  const dummy = new THREE.Object3D();
  const updaters: Array<(elapsed: number, dt: number, playerZ: number) => void> = [];

  scene.background = new THREE.Color(meta.bgHex);
  scene.fog = new THREE.FogExp2(meta.fogHex, meta.fogDensity);

  // Biome-calibrated 3-point lighting rig
  const hemiColors: Record<RaceMapId, [number, number, number]> = {
    city: [0x93c5fd, 0x1e293b, 0.95],
    forest: [0xfde68a, 0x1f3a2a, 1.15],
    ice: [0xbae6fd, 0x1e3a5f, 1.25],
    space: [0xc084fc, 0x0f172a, 1.0],
    moon: [0xe2e8f0, 0x1f2937, 0.85],
    sun: [0xfdba74, 0x451a03, 1.2],
  };
  const [skyCol, groundCol, hemiInt] = hemiColors[mapId];
  const hemi = new THREE.HemisphereLight(skyCol, groundCol, hemiInt);
  scene.add(hemi);

  const keyColors: Record<RaceMapId, [number, number]> = {
    city: [0xfff1db, 2.2],
    forest: [0xfef08a, 2.5],
    ice: [0xe0f2fe, 2.3],
    space: [0x38bdf8, 2.1],
    moon: [0xf8fafc, 2.6],
    sun: [0xfde047, 2.8],
  };
  const [keyHex, keyInt] = keyColors[mapId];
  const keyLight = new THREE.DirectionalLight(keyHex, keyInt);
  keyLight.position.set(22, 34, 22);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 140;
    keyLight.shadow.camera.left = -24;
    keyLight.shadow.camera.right = 24;
    keyLight.shadow.camera.top = 36;
    keyLight.shadow.camera.bottom = -36;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);
  scene.add(keyLight.target);

  const rimHex: Record<RaceMapId, number> = {
    city: 0x38bdf8,
    forest: 0x34d399,
    ice: 0x2dd4bf,
    space: 0xe879f9,
    moon: 0x93c5fd,
    sun: 0xf97316,
  };
  const rimLight = new THREE.DirectionalLight(rimHex[mapId], 1.0);
  rimLight.position.set(-20, 14, -40);
  scene.add(rimLight);

  updaters.push((_e, _dt, pz) => {
    keyLight.position.set(22, 34, pz + 22);
    keyLight.target.position.set(0, 0, pz - 8);
    keyLight.target.updateMatrixWorld();
  });

  // Sky Dome
  const skyTex = createSkyTextureForMap(mapId);
  textures.push(skyTex);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(295, 22, 14),
    new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    })
  );
  skyDome.position.set(0, 0, -90);
  scene.add(skyDome);

  // Surrounding Ground Plane
  const groundMatMap: Record<RaceMapId, { color: number; rough: number; metal: number }> = {
    city: { color: 0x0b1222, rough: 0.94, metal: 0.06 },
    forest: { color: 0x162e20, rough: 0.95, metal: 0.02 },
    ice: { color: 0x93b8d9, rough: 0.34, metal: 0.14 },
    space: { color: 0x04030d, rough: 0.9, metal: 0.2 },
    moon: { color: 0x525866, rough: 0.96, metal: 0.04 },
    sun: { color: 0x2d0d05, rough: 0.78, metal: 0.18 },
  };
  const gm = groundMatMap[mapId];
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 480),
    new THREE.MeshStandardMaterial({
      color: gm.color,
      roughness: gm.rough,
      metalness: gm.metal,
    })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.set(0, mapId === 'space' ? -6.5 : -0.04, -100);
  outerGround.receiveShadow = true;
  if (mapId !== 'space') {
    scene.add(outerGround);
  }

  // Main 4-Lane Racing Track
  const roadTex = createRoadTextureForMap(mapId, maxAniso);
  textures.push(roadTex);
  const roadMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(trackWidth, trackLength + 90),
    new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: mapId === 'ice' ? 0.18 : mapId === 'city' ? 0.42 : mapId === 'sun' ? 0.36 : 0.62,
      metalness: mapId === 'ice' ? 0.42 : mapId === 'space' ? 0.55 : mapId === 'sun' ? 0.3 : 0.16,
    })
  );
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.position.set(0, 0, -90);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // Under-deck chassis for floating Space highway
  if (mapId === 'space') {
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(trackWidth + 3.4, 0.9, trackLength + 90),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.8, roughness: 0.3 })
    );
    deck.position.set(0, -0.48, -90);
    scene.add(deck);
  }

  // Curbs, Guardrails & glowing accent LED strips
  const curbTex =
    mapId === 'city'
      ? (() => {
          const t = createCurbTexture(maxAniso);
          t.repeat.set(1, 36);
          return t;
        })()
      : mapId === 'forest'
        ? createCustomCurbTexture('#d97706', '#fef3c7', maxAniso)
        : mapId === 'ice'
          ? createCustomCurbTexture('#0284c7', '#e0f2fe', maxAniso)
          : mapId === 'space'
            ? createCustomCurbTexture('#a855f7', '#06b6d4', maxAniso)
            : mapId === 'moon'
              ? createCustomCurbTexture('#eab308', '#1e293b', maxAniso)
              : createCustomCurbTexture('#f97316', '#1c0b05', maxAniso);
  textures.push(curbTex);

  const curbMat = new THREE.MeshStandardMaterial({
    map: curbTex,
    roughness: 0.5,
    metalness: mapId === 'space' ? 0.5 : 0.12,
  });
  const railColorMap: Record<RaceMapId, number> = {
    city: 0x64748b,
    forest: 0x5c3a21,
    ice: 0x7dd3fc,
    space: 0x4c1d95,
    moon: 0x94a3b8,
    sun: 0x431407,
  };
  const railMat = new THREE.MeshStandardMaterial({
    color: railColorMap[mapId],
    metalness: mapId === 'forest' ? 0.08 : 0.78,
    roughness: mapId === 'forest' ? 0.88 : 0.28,
  });
  const ledColors: Record<RaceMapId, [number, number]> = {
    city: [0xe11d48, 0xf59e0b],
    forest: [0xfbbf24, 0x34d399],
    ice: [0x38bdf8, 0x2dd4bf],
    space: [0xe879f9, 0x22d3ee],
    moon: [0xe2e8f0, 0xfacc15],
    sun: [0xf97316, 0xfde047],
  };
  const ledLeftMat = new THREE.MeshBasicMaterial({ color: ledColors[mapId][0] });
  const ledRightMat = new THREE.MeshBasicMaterial({ color: ledColors[mapId][1] });

  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.14, trackLength + 90), curbMat);
    curb.position.set(side * (trackWidth / 2 + 0.48), 0.05, -90);
    curb.receiveShadow = true;
    scene.add(curb);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.74, trackLength + 90), railMat);
    rail.position.set(side * (trackWidth / 2 + 1.9), 0.48, -90);
    scene.add(rail);

    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.12, trackLength + 90),
      side === -1 ? ledLeftMat : ledRightMat
    );
    ledStrip.position.set(side * (trackWidth / 2 + 1.72), 0.64, -90);
    scene.add(ledStrip);
  }

  // Starting line + Checkered Finish Line + Finish Arch
  const checkerTex = createCheckerFinishTexture(maxAniso);
  checkerTex.repeat.set(3, 1);
  textures.push(checkerTex);

  const startStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(trackWidth, 0.7),
    new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  startStrip.rotation.x = -Math.PI / 2;
  startStrip.position.set(0, 0.02, trackStartZ - 2.2);
  scene.add(startStrip);

  const finishStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(trackWidth, 3.2),
    new THREE.MeshBasicMaterial({
      map: checkerTex,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.position.set(0, 0.02, trackEndZ);
  scene.add(finishStrip);

  const archGroup = new THREE.Group();
  archGroup.position.set(0, 0, trackEndZ);
  const pillarMat = new THREE.MeshStandardMaterial({
    color: mapId === 'forest' ? 0x452b18 : 0x1e293b,
    metalness: mapId === 'forest' ? 0.1 : 0.75,
    roughness: mapId === 'forest' ? 0.85 : 0.3,
  });
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.2, 1.1), pillarMat);
    pillar.position.set(side * (trackWidth / 2 + 1.2), 4.1, 0);
    pillar.castShadow = true;
    archGroup.add(pillar);
  }
  const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(trackWidth + 3.6, 1.5, 1.3), pillarMat);
  crossBeam.position.set(0, 7.8, 0);
  archGroup.add(crossBeam);
  const archBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(trackWidth + 1.8, 0.85),
    new THREE.MeshBasicMaterial({ map: checkerTex })
  );
  archBanner.position.set(0, 7.8, 0.68);
  archGroup.add(archBanner);
  const archGlow = new THREE.Mesh(
    new THREE.BoxGeometry(trackWidth + 3.2, 0.16, 1.38),
    ledLeftMat
  );
  archGlow.position.set(0, 7.0, 0);
  archGroup.add(archGlow);
  scene.add(archGroup);

  // Overhead themed gantry / warp / solar arches every ~32 units
  const gantryPositions = [-18, -50, -82, -114, -146, -172];
  gantryPositions.forEach((gz, gIdx) => {
    const gGroup = new THREE.Group();
    gGroup.position.set(0, 0, gz);
    if (mapId === 'space' || mapId === 'sun') {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(trackWidth / 2 + 2.6, 0.24, 10, 42, Math.PI),
        gIdx % 2 === 0 ? ledLeftMat : ledRightMat
      );
      ring.position.set(0, 0.2, 0);
      gGroup.add(ring);
      const outer = new THREE.Mesh(
        new THREE.TorusGeometry(trackWidth / 2 + 3.1, 0.16, 8, 42, Math.PI),
        pillarMat
      );
      outer.position.set(0, 0.2, 0);
      gGroup.add(outer);
    } else {
      const span = trackWidth + 4.4;
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.6, 0.55), pillarMat);
        leg.position.set(side * (span / 2), 3.8, 0);
        gGroup.add(leg);
        const legGlow = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 6.2, 0.6),
          gIdx % 2 === 0 ? ledRightMat : ledLeftMat
        );
        legGlow.position.set(side * (span / 2 - 0.26 * side), 3.6, 0);
        gGroup.add(legGlow);
      }
      const header = new THREE.Mesh(new THREE.BoxGeometry(span + 0.5, 0.55, 0.7), pillarMat);
      header.position.set(0, 7.55, 0);
      gGroup.add(header);
      const glowBar = new THREE.Mesh(
        new THREE.BoxGeometry(span - 0.6, 0.16, 0.74),
        gIdx % 2 === 0 ? ledRightMat : ledLeftMat
      );
      glowBar.position.set(0, 7.22, 0);
      gGroup.add(glowBar);
    }
    scene.add(gGroup);
  });

  // Biome-Specific 3D World Scenery
  let particleCfg: BiomeParticleConfig = {
    color: 0xe2e8f0,
    size: 0.14,
    opacity: 0,
    driftX: 0,
    driftY: 0,
    baseSpeed: 28,
    maxOpacity: 0.42,
  };

  if (mapId === 'city') {
    // Floodlight poles + grandstands + lit skyline towers
    const poleCount = 24;
    const polesInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.16, 0.22, 9.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.35 }),
      poleCount
    );
    const lampsInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.6, 0.25, 0.65),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
      poleCount
    );
    for (let i = 0; i < poleCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = trackStartZ + 12 - Math.floor(i / 2) * 19;
      dummy.position.set(side * (trackWidth / 2 + 3.1), 4.75, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      polesInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(side * (trackWidth / 2 + 2.2), 9.45, z);
      dummy.updateMatrix();
      lampsInst.setMatrixAt(i, dummy.matrix);
    }
    polesInst.computeBoundingSphere();
    lampsInst.computeBoundingSphere();
    scene.add(polesInst, lampsInst);

    // Grandstands with spectators
    const standMat = new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.85, metalness: 0.15 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.65, roughness: 0.35 });
    const standZones = [
      { z: -4, len: 34 },
      { z: -176, len: 34 },
    ];
    const crowdInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.55, 0.55, 0.45),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      standZones.length * 2 * 3 * 22
    );
    const crowdCol = new THREE.Color();
    const palette = [0xf8fafc, 0xe11d48, 0xf59e0b, 0x38bdf8, 0x94a3b8, 0xf472b6];
    let cIdx = 0;
    for (const zone of standZones) {
      for (const side of [-1, 1]) {
        const baseX = side * (trackWidth / 2 + 5.8);
        for (let tier = 0; tier < 3; tier++) {
          const stepMesh = new THREE.Mesh(
            new THREE.BoxGeometry(2.2, 1.4 + tier * 1.1, zone.len),
            standMat
          );
          stepMesh.position.set(baseX + side * (tier * 2.1), (1.4 + tier * 1.1) / 2, zone.z);
          scene.add(stepMesh);
          for (let s = 0; s < 22; s++) {
            dummy.position.set(
              baseX + side * (tier * 2.1) - side * 0.35,
              1.68 + tier * 1.1 + (s % 2) * 0.12,
              zone.z - zone.len / 2 + 1.5 + (s / 21) * (zone.len - 3)
            );
            dummy.scale.set(0.85 + (s % 3) * 0.12, 0.8 + (s % 2) * 0.25, 0.9);
            dummy.updateMatrix();
            crowdInst.setMatrixAt(cIdx, dummy.matrix);
            crowdCol.setHex(palette[(cIdx * 7 + tier * 3) % palette.length]);
            crowdInst.setColorAt(cIdx, crowdCol);
            cIdx++;
          }
        }
        const roof = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.28, zone.len + 1.4), roofMat);
        roof.position.set(baseX + side * 2.2, 5.9, zone.z);
        roof.rotation.z = side * 0.12;
        scene.add(roof);
        const rLed = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.14, zone.len + 1.2),
          side === -1 ? ledLeftMat : ledRightMat
        );
        rLed.position.set(baseX - side * 1.35, 5.42, zone.z);
        scene.add(rLed);
      }
    }
    crowdInst.computeBoundingSphere();
    scene.add(crowdInst);

    // Lit skyscrapers
    const facadeTex = createBuildingFacadeTexture();
    textures.push(facadeTex);
    const bldgCount = 60;
    const bldgInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: facadeTex,
        emissive: 0x3b4d71,
        emissiveMap: facadeTex,
        emissiveIntensity: 0.78,
        roughness: 0.6,
        metalness: 0.35,
      }),
      bldgCount
    );
    const col = new THREE.Color();
    for (let i = 0; i < bldgCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = 24 + ((i * 17) % 36);
      const h = 14 + ((i * 23) % 42);
      const w = 5.5 + ((i * 7) % 8);
      const d = 5.5 + ((i * 11) % 9);
      const z = 28 - (i / bldgCount) * 270;
      dummy.position.set(side * dist, h / 2 - 0.1, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      bldgInst.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.6 + (i % 5) * 0.02, 0.25, 0.74 + (i % 4) * 0.06);
      bldgInst.setColorAt(i, col);
    }
    bldgInst.computeBoundingSphere();
    scene.add(bldgInst);
  } else if (mapId === 'forest') {
    // Dense multi-tier composite pine trees (trunk + 3 layered cone canopies) + moss boulders
    const treeCount = 120;
    const trunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.24, 0.38, 3.2, 7),
      new THREE.MeshStandardMaterial({ color: 0x4b2f1c, roughness: 0.92 }),
      treeCount
    );
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
    const leafBot = new THREE.InstancedMesh(new THREE.ConeGeometry(2.3, 4.2, 7), leafMat, treeCount);
    const leafMid = new THREE.InstancedMesh(new THREE.ConeGeometry(1.75, 3.6, 7), leafMat, treeCount);
    const leafTop = new THREE.InstancedMesh(new THREE.ConeGeometry(1.15, 2.9, 7), leafMat, treeCount);
    const tCol = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = trackWidth / 2 + 5.2 + ((i * 19) % 34);
      const z = 28 - (i / treeCount) * 265;
      const sc = 0.85 + (i % 5) * 0.16;
      dummy.position.set(side * dist, 1.6 * sc, z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(side * dist, 3.8 * sc, z);
      dummy.updateMatrix();
      leafBot.setMatrixAt(i, dummy.matrix);

      dummy.position.set(side * dist, 6.0 * sc, z);
      dummy.updateMatrix();
      leafMid.setMatrixAt(i, dummy.matrix);

      dummy.position.set(side * dist, 7.9 * sc, z);
      dummy.updateMatrix();
      leafTop.setMatrixAt(i, dummy.matrix);

      tCol.setHSL(0.32 + (i % 4) * 0.03, 0.45, 0.22 + (i % 5) * 0.04);
      leafBot.setColorAt(i, tCol);
      tCol.setHSL(0.31 + (i % 4) * 0.03, 0.48, 0.27 + (i % 5) * 0.04);
      leafMid.setColorAt(i, tCol);
      tCol.setHSL(0.3 + (i % 4) * 0.03, 0.5, 0.33 + (i % 5) * 0.04);
      leafTop.setColorAt(i, tCol);
    }
    [trunkInst, leafBot, leafMid, leafTop].forEach((m) => {
      m.computeBoundingSphere();
      scene.add(m);
    });
    // Distant forest mountains
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x163829, roughness: 0.95 });
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const hill = new THREE.Mesh(
        new THREE.ConeGeometry(18 + (i % 4) * 6, 22 + (i % 3) * 10, 7),
        hillMat
      );
      hill.position.set(side * (56 + (i % 3) * 14), 10, 20 - i * 16);
      scene.add(hill);
    }
    particleCfg = {
      color: 0xfde68a,
      size: 0.2,
      opacity: 0.55,
      driftX: 1.4,
      driftY: 0.5,
      baseSpeed: 10,
      maxOpacity: 0.72,
    };
  } else if (mapId === 'ice') {
    // Faceted glowing ice crystal spires + snow-dusted mountains + drifting snow particles
    const spireCount = 90;
    const spireInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.4, 9.5, 5),
      new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        roughness: 0.16,
        metalness: 0.12,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.9,
      }),
      spireCount
    );
    const col = new THREE.Color();
    for (let i = 0; i < spireCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = trackWidth / 2 + 5.5 + ((i * 23) % 38);
      const z = 28 - (i / spireCount) * 265;
      const sc = 0.65 + (i % 6) * 0.34;
      dummy.position.set(side * dist, 3.6 * sc, z);
      dummy.rotation.set((i % 3 - 1) * 0.18, i * 0.9, side * 0.16);
      dummy.scale.set(sc * 0.9, sc * 1.15, sc * 0.9);
      dummy.updateMatrix();
      spireInst.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.54 + (i % 4) * 0.025, 0.72, 0.68 + (i % 4) * 0.06);
      spireInst.setColorAt(i, col);
    }
    spireInst.computeBoundingSphere();
    scene.add(spireInst);

    // Snow-capped glacier peaks in the distance
    const peakMat = new THREE.MeshStandardMaterial({ color: 0x6495c2, roughness: 0.6, metalness: 0.1 });
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const pk = new THREE.Mesh(
        new THREE.ConeGeometry(16 + (i % 4) * 7, 26 + (i % 4) * 9, 6),
        peakMat
      );
      pk.position.set(side * (54 + (i % 3) * 14), 11, 22 - i * 15);
      scene.add(pk);
    }
    particleCfg = {
      color: 0xf0f9ff,
      size: 0.22,
      opacity: 0.68,
      driftX: 3.2,
      driftY: -4.5,
      baseSpeed: 18,
      maxOpacity: 0.85,
    };
  } else if (mapId === 'space') {
    // Giant ringed cosmic gas planet looming at the end of the track + rotating asteroids
    const planetGroup = new THREE.Group();
    planetGroup.position.set(36, 42, -238);
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(28, 28, 20),
      new THREE.MeshStandardMaterial({
        color: 0x7e22ce,
        emissive: 0x3b0764,
        emissiveIntensity: 0.6,
        roughness: 0.65,
        metalness: 0.15,
      })
    );
    planetGroup.add(planet);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(36, 54, 48),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
      })
    );
    ring.rotation.x = Math.PI * 0.42;
    ring.rotation.y = 0.28;
    planetGroup.add(ring);
    scene.add(planetGroup);

    // Distant companion moon
    const miniPlanet = new THREE.Mesh(
      new THREE.SphereGeometry(11, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0x4c0519, emissiveIntensity: 0.4 })
    );
    miniPlanet.position.set(-48, 26, -210);
    scene.add(miniPlanet);

    // Floating asteroid rocks outside the glowing deck
    const rockCount = 72;
    const rockInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(2.2, 0),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85, metalness: 0.28 }),
      rockCount
    );
    for (let i = 0; i < rockCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = trackWidth / 2 + 10 + ((i * 21) % 36);
      const y = -4 + ((i * 11) % 24);
      const z = 20 - (i / rockCount) * 245;
      const sc = 0.55 + (i % 5) * 0.35;
      dummy.position.set(side * dist, y, z);
      dummy.rotation.set(i * 0.6, i * 0.9, i * 0.4);
      dummy.scale.set(sc * 1.1, sc * 0.85, sc);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    }
    rockInst.computeBoundingSphere();
    scene.add(rockInst);

    updaters.push((elapsed) => {
      planet.rotation.y = elapsed * 0.04;
      ring.rotation.z = elapsed * 0.02;
    });
    particleCfg = {
      color: 0xe0f2fe,
      size: 0.2,
      opacity: 0.65,
      driftX: 0,
      driftY: 0,
      baseSpeed: 36,
      maxOpacity: 0.85,
    };
  } else if (mapId === 'moon') {
    // Glowing blue Earthrise on the lunar horizon + crater rims + boulders + solar panel arrays
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(24, 28, 20),
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x0c4a6e,
        emissiveIntensity: 0.72,
        roughness: 0.45,
        metalness: 0.1,
      })
    );
    earth.position.set(-28, 36, -242);
    scene.add(earth);
    const earthHalo = new THREE.Mesh(
      new THREE.SphereGeometry(26.2, 24, 16),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.22,
        side: THREE.BackSide,
      })
    );
    earthHalo.position.copy(earth.position);
    scene.add(earthHalo);

    // Lunar crater rings
    const craterMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.95 });
    for (let i = 0; i < 26; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = trackWidth / 2 + 12 + ((i * 19) % 34);
      const r = 3.2 + (i % 4) * 1.9;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.7, 7, 18), craterMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(side * dist, 0.1, 18 - i * 9);
      scene.add(ring);
    }

    // Scattered regolith rocks
    const bCount = 65;
    const bInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.1, 0),
      new THREE.MeshStandardMaterial({ color: 0x7b8394, roughness: 0.96 }),
      bCount
    );
    for (let i = 0; i < bCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = trackWidth / 2 + 5 + ((i * 13) % 30);
      const z = 24 - (i / bCount) * 245;
      const sc = 0.6 + (i % 5) * 0.35;
      dummy.position.set(side * dist, 0.3 * sc, z);
      dummy.rotation.set(i * 0.4, i * 0.8, 0);
      dummy.scale.set(sc * 1.2, sc * 0.75, sc);
      dummy.updateMatrix();
      bInst.setMatrixAt(i, dummy.matrix);
    }
    bInst.computeBoundingSphere();
    scene.add(bInst);

    // Solar panels & lunar outpost dome
    const panelMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      metalness: 0.88,
      roughness: 0.18,
    });
    for (const side of [-1, 1]) {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(5.5, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.35, roughness: 0.35 })
      );
      dome.position.set(side * (trackWidth / 2 + 12), 0, -165);
      scene.add(dome);
      for (let p = 0; p < 4; p++) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 1.8), panelMat);
        panel.position.set(side * (trackWidth / 2 + 7.5), 1.6, -24 - p * 42);
        panel.rotation.x = 0.42;
        scene.add(panel);
      }
    }
    particleCfg = {
      color: 0xcbd5e1,
      size: 0.15,
      opacity: 0.35,
      driftX: 0.5,
      driftY: 0.3,
      baseSpeed: 20,
      maxOpacity: 0.52,
    };
  } else {
    // Sun / Solar Flare: Giant blazing sun sphere on horizon + molten lava rivers + obsidian volcanic spires
    const sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(38, 28, 20),
      new THREE.MeshBasicMaterial({ color: 0xfde047, fog: false })
    );
    sunOrb.position.set(0, 26, -255);
    scene.add(sunOrb);
    const corona = new THREE.Mesh(
      new THREE.SphereGeometry(48, 24, 16),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.32,
        side: THREE.BackSide,
        fog: false,
      })
    );
    corona.position.copy(sunOrb.position);
    scene.add(corona);

    // Molten lava glowing trenches flanking the track
    const lavaMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    for (const side of [-1, 1]) {
      const lava = new THREE.Mesh(new THREE.PlaneGeometry(5.5, trackLength + 90), lavaMat);
      lava.rotation.x = -Math.PI / 2;
      lava.position.set(side * (trackWidth / 2 + 5.6), 0.01, -90);
      scene.add(lava);
    }

    // Obsidian spires with ember tips
    const spCount = 74;
    const spInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(2.1, 14, 5),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.72, metalness: 0.35 }),
      spCount
    );
    for (let i = 0; i < spCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = trackWidth / 2 + 11.5 + ((i * 19) % 34);
      const z = 24 - (i / spCount) * 255;
      const sc = 0.75 + (i % 5) * 0.32;
      dummy.position.set(side * dist, 5.2 * sc, z);
      dummy.rotation.set(0, i * 0.7, side * 0.14);
      dummy.scale.set(sc, sc * 1.15, sc);
      dummy.updateMatrix();
      spInst.setMatrixAt(i, dummy.matrix);
    }
    spInst.computeBoundingSphere();
    scene.add(spInst);

    updaters.push((elapsed) => {
      const pulse = 1 + Math.sin(elapsed * 2.2) * 0.04;
      corona.scale.setScalar(pulse);
    });
    particleCfg = {
      color: 0xfdba74,
      size: 0.24,
      opacity: 0.7,
      driftX: 1.5,
      driftY: 3.6,
      baseSpeed: 24,
      maxOpacity: 0.85,
    };
  }

  return {
    meta,
    textures,
    particleCfg,
    update: (elapsed, dt, playerZ) => {
      for (const u of updaters) u(elapsed, dt, playerZ);
    },
  };
}
