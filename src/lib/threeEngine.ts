import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let cachedSoftwareGl: boolean | null = null;

/**
 * Detects software WebGL (SwiftShader, llvmpipe, WARP) once from GPU renderer string.
 * Used strictly for rendering cost (pixel ratio, shadows, frame pacing).
 */
export function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

export interface StudioContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  isSoftwareGl: boolean;
  envTexture: THREE.Texture;
  startLoop: (onFrame: (dt: number, elapsed: number) => void) => void;
  resize: () => { width: number; height: number };
  dispose: () => void;
}

/**
 * Creates a standardized PBR studio WebGL renderer with RoomEnvironment reflections,
 * ACES Filmic tone mapping, software-WebGL fence pacing, and safe React lifecycle cleanup.
 */
export function createStudioContext(
  container: HTMLElement,
  options: {
    backgroundColor: number;
    fogColor?: number;
    fogDensity?: number;
    fogNear?: number;
    fogFar?: number;
    exposure?: number;
  }
): StudioContext {
  const isSoftwareGl = detectSoftwareGl();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = options.exposure ?? 1.15;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const initW = Math.max(300, container.clientWidth);
  const initH = Math.max(240, container.clientHeight);
  renderer.setSize(initW, initH, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';

  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(options.backgroundColor);

  if (options.fogDensity !== undefined) {
    scene.fog = new THREE.FogExp2(options.fogColor ?? options.backgroundColor, options.fogDensity);
  } else if (options.fogNear !== undefined && options.fogFar !== undefined) {
    scene.fog = new THREE.Fog(
      options.fogColor ?? options.backgroundColor,
      options.fogNear,
      options.fogFar
    );
  }

  // Procedural studio environment reflections on every device
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  const envTexture = envTarget.texture;
  scene.environment = envTexture;
  roomEnv.dispose();
  pmrem.dispose();

  let disposed = false;
  let frameId = 0;
  let contextLost = false;

  const handleContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
  };
  const handleContextRestored = () => {
    contextLost = false;
  };
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

  const resize = () => {
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    renderer.setSize(width, height, false);
    return { width, height };
  };

  const afterDraw = (cb: () => void) => {
    if (disposed) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  };

  const startLoop = (onFrame: (dt: number, elapsed: number) => void) => {
    let lastTime = performance.now();
    const startTime = lastTime;

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.06, Math.max(0.001, (now - lastTime) / 1000));
      const elapsed = (now - startTime) / 1000;
      lastTime = now;

      if (!contextLost) {
        onFrame(dt, elapsed);
      }

      if (disposed) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      frameId = window.setTimeout(tick, 16);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  const dispose = () => {
    disposed = true;
    cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
    renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        obj.geometry?.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => disposeMaterial(m));
        } else if (mat) {
          disposeMaterial(mat);
        }
      }
    });

    envTarget.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return { renderer, scene, isSoftwareGl, envTexture, startLoop, resize, dispose };
}

function disposeMaterial(mat: THREE.Material) {
  const anyMat = mat as unknown as Record<string, unknown>;
  for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
    const tex = anyMat[key];
    if (tex instanceof THREE.Texture) {
      tex.dispose();
    }
  }
  mat.dispose();
}

// ---------- PROCEDURAL PBR TEXTURES (ZERO EXTERNAL ASSETS) ----------

export function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAsphaltTrackTexture(
  laneCount: number,
  maxAniso: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Rich textured dark tarmac base
  ctx.fillStyle = '#151C28';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt aggregate noise
  for (let i = 0; i < 4200; i++) {
    const x = (i * 97) % 512;
    const y = (i * 53 + Math.floor(i / 7) * 19) % 512;
    const shade = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.09)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, 2, 2);
  }

  // Rubber racing grooves per lane
  const safeLanes = Math.max(2, laneCount);
  const laneW = 512 / safeLanes;
  for (let i = 0; i < safeLanes; i++) {
    const cx = laneW * i + laneW / 2;
    ctx.fillStyle = 'rgba(5, 8, 14, 0.28)';
    ctx.fillRect(cx - laneW * 0.28, 0, laneW * 0.14, 512);
    ctx.fillRect(cx + laneW * 0.14, 0, laneW * 0.14, 512);
  }

  // Crisp outer white boundary lines
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.fillRect(6, 0, 6, 512);
  ctx.fillRect(500, 0, 6, 512);

  // Dashed lane separators
  ctx.fillStyle = 'rgba(203, 213, 225, 0.48)';
  for (let i = 1; i < safeLanes; i++) {
    const x = Math.round(laneW * i) - 2;
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(x, y, 4, 34);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

export function createCurbTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#DC2626' : '#E2E8F0';
    ctx.fillRect(0, i * 64, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

export function createCheckerFinishTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const sz = 16;
  for (let y = 0; y < 64; y += sz) {
    for (let x = 0; x < 256; x += sz) {
      ctx.fillStyle = ((x / sz + y / sz) % 2 === 0) ? '#F8FAFC' : '#0B0F17';
      ctx.fillRect(x, y, sz, sz);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

export function createTacticalGroundTexture(
  accentHex: string,
  maxAniso: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0F1728';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle metallic floor panels
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 252, 252);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  // Corner accent rivets
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(6, 6, 8, 8);
  ctx.fillRect(242, 242, 8, 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

// ---------- COMPOSITE 3–12 PART PROCEDURAL 3D MODELS ----------

export interface SportsCarRig {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  flames: THREE.Mesh[];
  brakeBar: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshPhysicalMaterial;
  setColor: (hex: string, trimHex: string) => void;
}

/**
 * 11-part GT / F1 Supercar THREE.Group oriented facing -Z (forward down track).
 * Bottom-center pivot sits cleanly at y = 0.
 */
export function buildSportsCar3D(
  bodyHex: string,
  trimHex: string,
  shadowTex: THREE.Texture
): SportsCarRig {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(bodyHex),
    metalness: 0.62,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(trimHex),
    metalness: 0.35,
    roughness: 0.42,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.2,
    roughness: 0.72,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x12161f,
    metalness: 0.05,
    roughness: 0.88,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4f0,
    metalness: 0.92,
    roughness: 0.18,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfef3c7,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  const brakeBar = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    emissive: 0xe11d48,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });

  // 1. Contact shadow plane directly under chassis
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.5, 4.7),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.025;
  group.add(shadowMesh);

  // 2. Lower matte carbon floor & front splitter
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.16, 4.15), carbonMat);
  floor.position.set(0, 0.28, 0);
  floor.castShadow = true;
  floor.receiveShadow = true;
  group.add(floor);

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.08, 0.6), carbonMat);
  splitter.position.set(0, 0.22, -2.02);
  group.add(splitter);

  // 3. Sculpted primary clearcoat fuselage
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.44, 3.65), bodyMat);
  mainBody.position.set(0, 0.56, 0.05);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  group.add(mainBody);

  // 4. Tapered aero nose cone
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.3, 1.05), bodyMat);
  nose.position.set(0, 0.46, -1.78);
  nose.rotation.x = 0.14;
  nose.castShadow = true;
  group.add(nose);

  // 5. Center racing stripe trim
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 3.9), trimMat);
  stripe.position.set(0, 0.79, -0.08);
  group.add(stripe);

  // 6. Teardrop cockpit cabin & glass canopy
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.38, 1.58), glassMat);
  cabin.position.set(0, 0.94, 0.12);
  cabin.castShadow = true;
  group.add(cabin);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 1.05), bodyMat);
  roofCap.position.set(0, 1.15, 0.22);
  group.add(roofCap);

  // 7. Side aero skirts & wheel fenders
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 1.95), bodyMat);
    pod.position.set(side * 0.96, 0.48, 0.08);
    pod.castShadow = true;
    group.add(pod);
  }

  // 8. Elevated twin-strut carbon GT rear wing
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.08, 0.42), carbonMat);
  wingBlade.position.set(0, 1.16, 1.78);
  wingBlade.rotation.x = 0.12;
  wingBlade.castShadow = true;
  group.add(wingBlade);

  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.22), carbonMat);
    strut.position.set(side * 0.56, 0.95, 1.74);
    group.add(strut);
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.48), bodyMat);
    endplate.position.set(side * 0.99, 1.14, 1.78);
    group.add(endplate);
  }

  // 9. Headlights, aero hood scoop, wing mirrors, rear diffuser fins & LED light bar
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.11, 0.14), headlightMat);
    hl.position.set(side * 0.56, 0.54, -2.22);
    group.add(hl);

    // Sculpted wing mirrors
    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.08), carbonMat);
    mirrorStem.position.set(side * 0.84, 0.86, -0.45);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.14), bodyMat);
    mirrorCap.position.set(side * 0.94, 0.89, -0.46);
    group.add(mirrorStem, mirrorCap);

    // Side air intake scoop accents
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.52), carbonMat);
    scoop.position.set(side * 1.07, 0.5, 0.35);
    group.add(scoop);

    // Rear aero diffuser fins
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.32), carbonMat);
    fin.position.set(side * 0.65, 0.26, 1.94);
    group.add(fin);
  }

  // Hood aero vent
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.44), carbonMat);
  hoodVent.position.set(0, 0.68, -1.24);
  hoodVent.rotation.x = 0.08;
  group.add(hoodVent);

  const roofScoop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.58), carbonMat);
  roofScoop.position.set(0, 1.21, 0.32);
  group.add(roofScoop);

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.11, 0.08), brakeBar);
  tailLight.position.set(0, 0.64, 1.9);
  group.add(tailLight);

  // 10. Dual twin-exhaust tips + animated nitro flame cones
  const flames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.17, 1.5, 12);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (const side of [-0.42, 0.42]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.3, 14), rimMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side, 0.34, 1.98);
    group.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(side, 0.34, 2.82);
    flame.scale.set(0.001, 0.001, 0.001);
    group.add(flame);
    flames.push(flame);
  }

  // 11. 4 Multi-part rotating wheels (tire + alloy hub + center cap + brake caliper)
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, metalness: 0.4, roughness: 0.35 });
  const wheels: THREE.Object3D[] = [];
  const wheelPositions: [number, number, number][] = [
    [-0.98, 0.34, -1.26],
    [0.98, 0.34, -1.26],
    [-1.0, 0.36, 1.24],
    [1.0, 0.36, 1.24],
  ];

  wheelPositions.forEach(([wx, wy, wz], idx) => {
    const wPivot = new THREE.Group();
    wPivot.position.set(wx, wy, wz);
    const radius = idx >= 2 ? 0.36 : 0.34;
    const width = idx >= 2 ? 0.32 : 0.28;

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wPivot.add(tire);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.02, 12),
      rimMat
    );
    rim.rotation.z = Math.PI / 2;
    wPivot.add(rim);

    // 5-spoke racing alloys so wheel rotation pops clearly!
    for (let sp = 0; sp < 3; sp++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, radius * 1.18, 0.065), trimMat);
      spoke.rotation.x = (sp / 3) * Math.PI;
      wPivot.add(spoke);
    }

    // Subtle glowing brake caliper tucked inside wheel
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, radius * 0.42, radius * 0.35), caliperMat);
    caliper.position.set(0, radius * 0.25, radius * 0.16);
    group.add(wPivot);
    caliper.position.set(wx, wy + radius * 0.22, wz - 0.02);
    group.add(caliper);
    wheels.push(wPivot);
  });

  const setColor = (hex: string, nextTrimHex: string) => {
    bodyMat.color.set(hex);
    trimMat.color.set(nextTrimHex);
  };

  return { group, wheels, flames, brakeBar, bodyMat, setColor };
}

// ---------- ORBITAL / OUTPOST DEFENSE TURRET (9-PART COMPOSITE) ----------

export interface DefenseTurretRig {
  group: THREE.Group;
  head: THREE.Group;
  barrels: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  muzzleLight: THREE.PointLight;
}

export function buildDefenseTurret3D(accentHex = 0x38bdf8): DefenseTurretRig {
  const group = new THREE.Group();

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.72,
    roughness: 0.35,
  });
  const darkBaseMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.45,
    roughness: 0.7,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.92,
    roughness: 0.2,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.8,
    metalness: 0.6,
    roughness: 0.3,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 2.0,
    roughness: 0.15,
  });

  // Heavy hexagonal base
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.85, 0.75, 6), darkBaseMat);
  plinth.position.y = 0.375;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.12, 8, 18), armorMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.78;
  group.add(ring);

  // Rotating turret head (aims along +Z or -Z depending on scene)
  const head = new THREE.Group();
  head.position.y = 1.15;
  group.add(head);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), armorMat);
  dome.position.y = -0.15;
  dome.castShadow = true;
  head.add(dome);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.65, 1.55), darkBaseMat);
  housing.position.set(0, 0.15, 0.1);
  head.add(housing);

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 12), coreMat);
  core.position.set(0, 0.56, 0.05);
  head.add(core);

  // Twin recoiling plasma barrels pointing toward -Z
  const barrels = new THREE.Group();
  head.add(barrels);

  for (const xOff of [-0.38, 0.38]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.1, 10), steelMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(xOff, 0.16, -1.25);
    tube.castShadow = true;
    barrels.add(tube);

    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.36, 10), tipMat);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(xOff, 0.16, -2.2);
    barrels.add(muzzle);
  }

  const muzzleLight = new THREE.PointLight(0xf59e0b, 0, 12);
  muzzleLight.position.set(0, 0.3, -2.5);
  head.add(muzzleLight);

  return { group, head, barrels, coreMat, muzzleLight };
}

// ---------- FACETED MOLTEN METEOR (COMPOSITE) ----------

export function buildMeteor3D(radius: number): {
  group: THREE.Group;
  rock: THREE.Mesh;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  // Displaced jagged icosahedron rock
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const noise = 0.78 + ((Math.sin(vx * 7.3 + vy * 5.1 + vz * 11.7) + 1) * 0.22);
    pos.setXYZ(i, vx * noise, vy * noise, vz * noise);
  }
  geo.computeVertexNormals();

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.92,
    metalness: 0.12,
    flatShading: true,
  });
  const rock = new THREE.Mesh(geo, rockMat);
  rock.castShadow = true;
  group.add(rock);

  // Glowing molten magma core peeking through fractures
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 1.6,
    roughness: 0.4,
  });
  const innerCore = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 0.82, 0), coreMat);
  group.add(innerCore);

  // Re-entry plasma cone rising behind meteor (+Y)
  const tailGeo = new THREE.ConeGeometry(radius * 0.9, radius * 3.1, 10);
  const tailMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const tail = new THREE.Mesh(tailGeo, tailMat);
  tail.position.y = radius * 1.6;
  group.add(tail);

  // Target lock-on HUD ring (hidden unless locked)
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.48, 0.08, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  ring.visible = false;
  group.add(ring);

  return { group, rock, ring, coreMat };
}

// ---------- ARTICULATED CYBER-PARKOUR RUNNER (10-PART COMPOSITE) ----------

export interface RunnerRig {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  scarf: THREE.Mesh;
  visorMat: THREE.MeshStandardMaterial;
}

export function buildRunner3D(shadowTex: THREE.Texture): RunnerRig {
  const group = new THREE.Group();

  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.35,
    roughness: 0.62,
  });
  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    metalness: 0.55,
    roughness: 0.22,
    clearcoat: 0.8,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0xe11d48,
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0xbe123c,
    emissiveIntensity: 0.8,
    roughness: 0.45,
  });

  // Contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 1.4),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  // Torso leaning forward into sprint (-Z forward)
  const torso = new THREE.Group();
  torso.position.set(0, 1.05, 0);
  torso.rotation.x = -0.22;
  group.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.38), armorMat);
  chest.position.y = 0.36;
  chest.castShadow = true;
  torso.add(chest);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.2), suitMat);
  pack.position.set(0, 0.4, 0.25);
  torso.add(pack);

  // Helmeted head + glowing visor
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), armorMat);
  head.position.set(0, 0.96, -0.04);
  head.castShadow = true;
  torso.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.22), visorMat);
  visor.position.set(0, 0.97, -0.18);
  torso.add(visor);

  // Flowing speed scarf trailing behind (+Z)
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 1.15), scarfMat);
  scarf.position.set(0, 0.76, 0.62);
  torso.add(scarf);

  // Articulated arms
  const makeLimb = (w: number, h: number, mat: THREE.Material) => {
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
    mesh.position.y = -h / 2;
    mesh.castShadow = true;
    pivot.add(mesh);
    return pivot;
  };

  const leftArm = makeLimb(0.17, 0.66, suitMat);
  leftArm.position.set(-0.42, 0.65, 0);
  torso.add(leftArm);

  const rightArm = makeLimb(0.17, 0.66, suitMat);
  rightArm.position.set(0.42, 0.65, 0);
  torso.add(rightArm);

  // Articulated legs
  const leftLeg = makeLimb(0.21, 0.95, suitMat);
  leftLeg.position.set(-0.19, 1.0, 0);
  group.add(leftLeg);

  const rightLeg = makeLimb(0.21, 0.95, suitMat);
  rightLeg.position.set(0.19, 1.0, 0);
  group.add(rightLeg);

  return { group, leftLeg, rightLeg, leftArm, rightArm, scarf, visorMat };
}

// ---------- ARTICULATED CYBER-ZOMBIE (9-PART COMPOSITE) ----------

export interface ZombieRig {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  arms: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  lockRing: THREE.Mesh;
}

export function buildZombie3D(isBrute: boolean, shadowTex: THREE.Texture): ZombieRig {
  const group = new THREE.Group();
  const s = isBrute ? 1.32 : 1.0;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: isBrute ? 0x334155 : 0x1f2937,
    metalness: isBrute ? 0.55 : 0.2,
    roughness: isBrute ? 0.45 : 0.78,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: isBrute ? 0x475569 : 0x4b6358,
    metalness: 0.1,
    roughness: 0.85,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: isBrute ? 0xf59e0b : 0xf43f5e,
    emissive: isBrute ? 0xf59e0b : 0xf43f5e,
    emissiveIntensity: 2.6,
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4 * s, 1.4 * s),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  group.add(shadow);

  // Target lock-on ground ring
  const lockRing = new THREE.Mesh(
    new THREE.RingGeometry(0.75 * s, 0.94 * s, 20),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
  );
  lockRing.rotation.x = -Math.PI / 2;
  lockRing.position.y = 0.05;
  lockRing.visible = false;
  group.add(lockRing);

  const actor = new THREE.Group();
  actor.scale.setScalar(s);
  group.add(actor);

  // Hunched torso facing -X (marching toward left outpost wall)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.78, 0.64), bodyMat);
  torso.position.set(0, 1.18, 0);
  torso.rotation.z = 0.14;
  torso.castShadow = true;
  actor.add(torso);

  if (isBrute) {
    for (const zOff of [-0.42, 0.42]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.3), bodyMat);
      pad.position.set(0, 1.48, zOff);
      actor.add(pad);
    }
  }

  // Head + glowing eyes
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.4, 0.38), skinMat);
  head.position.set(-0.08, 1.78, 0);
  head.castShadow = true;
  actor.add(head);

  for (const zOff of [-0.09, 0.09]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.09), eyeMat);
    eye.position.set(-0.26, 1.82, zOff);
    actor.add(eye);
  }

  // Outstretched zombie arms reaching toward -X
  const arms = new THREE.Group();
  arms.position.set(-0.1, 1.42, 0);
  actor.add(arms);
  for (const zOff of [-0.38, 0.38]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.16, 0.16), skinMat);
    arm.position.set(-0.34, 0, zOff);
    arm.castShadow = true;
    arms.add(arm);
  }

  // Marching legs
  const makeLeg = (zOff: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.82, zOff);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.82, 0.22), bodyMat);
    leg.position.y = -0.41;
    leg.castShadow = true;
    pivot.add(leg);
    actor.add(pivot);
    return pivot;
  };
  const leftLeg = makeLeg(-0.18);
  const rightLeg = makeLeg(0.18);

  return { group, leftLeg, rightLeg, arms, bodyMat, lockRing };
}

// ---------- 3D TIME BOMB (FRIEND BOMB PASS) ----------

export interface BombRig {
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  sparkLight: THREE.PointLight;
  sparkMesh: THREE.Mesh;
}

export function buildBomb3D(): BombRig {
  const group = new THREE.Group();

  const shellMat = new THREE.MeshPhysicalMaterial({
    color: 0x181f2c,
    metalness: 0.85,
    roughness: 0.26,
    clearcoat: 0.6,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.88,
    roughness: 0.22,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0xe11d48,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.68, 20, 16), shellMat);
  sphere.castShadow = true;
  group.add(sphere);

  // Armored equatorial band & glowing danger core
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.69, 0.06, 8, 24), brassMat);
  band.rotation.x = Math.PI / 2;
  group.add(band);

  const indicator = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.055, 8, 20), coreMat);
  indicator.position.z = 0.5;
  group.add(indicator);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.26, 12), brassMat);
  collar.position.y = 0.72;
  group.add(collar);

  // Curved fuse
  const fuseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.82, 0),
    new THREE.Vector3(0.14, 1.12, 0.08),
    new THREE.Vector3(0.36, 1.24, -0.05),
  ]);
  const fuse = new THREE.Mesh(
    new THREE.TubeGeometry(fuseCurve, 12, 0.045, 8, false),
    new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.9 })
  );
  group.add(fuse);

  const sparkMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.15, 0),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  sparkMesh.position.set(0.36, 1.24, -0.05);
  group.add(sparkMesh);

  const sparkLight = new THREE.PointLight(0xf59e0b, 3, 10);
  sparkLight.position.set(0.36, 1.32, 0);
  group.add(sparkLight);

  return { group, coreMat, sparkLight, sparkMesh };
}

/**
 * Projects a 3D world point to 2D pixel coordinates inside a container.
 */
const _projVec = new THREE.Vector3();
export function projectWorldToScreen(
  worldPos: THREE.Vector3,
  camera: THREE.Camera,
  width: number,
  height: number
): { x: number; y: number; visible: boolean } {
  _projVec.copy(worldPos).project(camera);
  const visible = _projVec.z >= -1 && _projVec.z <= 1;
  return {
    x: (_projVec.x * 0.5 + 0.5) * width,
    y: (-_projVec.y * 0.5 + 0.5) * height,
    visible,
  };
}
