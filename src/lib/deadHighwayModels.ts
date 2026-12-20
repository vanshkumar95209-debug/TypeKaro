import * as THREE from 'three';
import type { HighwayBiome, HighwayGunId, ZombieSizeClass } from '../data/deadHighwayData';

export interface TruckBedRig {
  group: THREE.Group;
  gunMount: THREE.Group;
  gunnerUpper: THREE.Group;
  brakeMats: THREE.MeshStandardMaterial[];
  exhaustFlames: THREE.Mesh[];
  wheels: THREE.Object3D[];
}

export interface HighwayGunRig {
  group: THREE.Group;
  muzzleTip: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  spinBarrels?: THREE.Group;
}

export interface RealisticZombieRig {
  group: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  skinMat: THREE.MeshStandardMaterial;
  clothMat: THREE.MeshStandardMaterial;
  lockRing: THREE.Mesh;
}

/**
 * Procedural gradient sky dome texture so each biome map feels distinct and atmospheric.
 */
export function createHighwaySkyTexture(topHex: number, horizonHex: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const top = new THREE.Color(topHex);
  const horizon = new THREE.Color(horizonHex);
  const mid = top.clone().lerp(horizon, 0.56);

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, `#${top.getHexString()}`);
  grad.addColorStop(0.48, `#${mid.getHexString()}`);
  grad.addColorStop(0.84, `#${horizon.getHexString()}`);
  grad.addColorStop(1, '#090b12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural biome-specific road surface (cracked asphalt, forest dirt track, desert dusty highway, ice glacier road).
 */
export function createBiomeRoadTexture(biome: HighwayBiome, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const palette = {
    highway: { base: '#1a202c', grain: '#2d3748', line: '#e2a03f', edge: '#cbd5e1', crack: '#0b0e14' },
    forest: { base: '#2b241c', grain: '#3f3426', line: '#6b705c', edge: '#4a5d3f', crack: '#1c1610' },
    desert: { base: '#4a3a2a', grain: '#695138', line: '#e9c46a', edge: '#d4a373', crack: '#2e2217' },
    ice: { base: '#4a6578', grain: '#8eb1c9', line: '#e0f2fe', edge: '#f8fafc', crack: '#223847' },
  }[biome];

  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, 512, 512);

  // Surface aggregate / snow streaks / sand ripples
  for (let i = 0; i < 4500; i++) {
    ctx.fillStyle = Math.random() > 0.45 ? palette.grain : palette.crack;
    ctx.globalAlpha = 0.14 + Math.random() * 0.22;
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillRect(x, y, biome === 'ice' ? 4 : 2, biome === 'forest' ? 5 : 2);
  }
  ctx.globalAlpha = 1;

  // Shoulders
  ctx.fillStyle = palette.edge;
  ctx.globalAlpha = biome === 'forest' ? 0.45 : 0.72;
  ctx.fillRect(24, 0, 12, 512);
  ctx.fillRect(476, 0, 12, 512);
  ctx.globalAlpha = 1;

  // Dashed center lines
  ctx.fillStyle = palette.line;
  ctx.globalAlpha = biome === 'forest' ? 0.35 : 0.85;
  for (let y = 0; y < 512; y += 96) {
    ctx.fillRect(172, y + 12, 8, 46);
    ctx.fillRect(332, y + 12, 8, 46);
  }
  ctx.globalAlpha = 1;

  // Tire tracks / cracks
  ctx.strokeStyle = palette.crack;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.38;
  ctx.beginPath();
  ctx.moveTo(118, 0);
  ctx.lineTo(106, 170);
  ctx.lineTo(124, 340);
  ctx.lineTo(110, 512);
  ctx.moveTo(392, 0);
  ctx.lineTo(405, 210);
  ctx.lineTo(385, 390);
  ctx.lineTo(400, 512);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a realistic armored off-road pickup truck bed with spinning tires,
 * rollbar floodlights, spare wheel, diamond-plate tailgate, tow hooks,
 * cab rear glass frame, and a sculpted seated tactical gunner character.
 * Positive Z looks backward down the road toward approaching zombies.
 */
export function buildConvoyTruckBed3D(): TruckBedRig {
  const group = new THREE.Group();

  const bodyPaint = new THREE.MeshStandardMaterial({ color: 0x222a38, metalness: 0.52, roughness: 0.36 });
  const bodyAccent = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.62, roughness: 0.38 });
  const bedLiner = new THREE.MeshStandardMaterial({ color: 0x10141c, metalness: 0.14, roughness: 0.9 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x525f73, metalness: 0.84, roughness: 0.28 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.92, roughness: 0.18 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x141518, metalness: 0.05, roughness: 0.92 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.86, roughness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.9, roughness: 0.1 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x3f4f3c, metalness: 0.16, roughness: 0.8 });
  const jerryMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, metalness: 0.28, roughness: 0.48 });
  const hookMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, metalness: 0.5, roughness: 0.35 });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0xff1e42,
    emissiveIntensity: 2.4,
    roughness: 0.18,
  });
  const amberLedMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const floodLensMat = new THREE.MeshBasicMaterial({ color: 0xfff7ed });

  // Underbody chassis frame + differential axle
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 3.6), bedLiner);
  chassis.position.set(0, 0.54, 0.55);
  group.add(chassis);

  const rearAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.2, 12), bedLiner);
  rearAxle.rotation.z = Math.PI / 2;
  rearAxle.position.set(0, 0.48, 0.95);
  group.add(rearAxle);

  const diffHousing = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), bodyAccent);
  diffHousing.position.set(0, 0.48, 0.95);
  group.add(diffHousing);

  // Heavy off-road spinning rear tires with alloy rims & tread lugs
  const wheels: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(side * 1.54, 0.48, 0.95);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.38, 22), rubberMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wheelGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.4, 14), rimMat);
    rim.rotation.z = Math.PI / 2;
    wheelGroup.add(rim);

    // 5-spoke lug bolts for visible wheel rotation
    for (let s = 0; s < 5; s++) {
      const ang = (s / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.22), steelMat);
      spoke.rotation.x = ang;
      wheelGroup.add(spoke);
    }
    group.add(wheelGroup);
    wheels.push(wheelGroup);

    // Heavy rubber mudflap behind rear tire
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.05), rubberMat);
    flap.position.set(side * 1.54, 0.38, 1.58);
    group.add(flap);
  }

  // Truck cargo bed floor & metallic tie-down ribs
  const floor = new THREE.Mesh(new THREE.BoxGeometry(3.04, 0.18, 3.2), bedLiner);
  floor.position.set(0, 0.78, 0.62);
  floor.receiveShadow = true;
  group.add(floor);

  for (let i = -3; i <= 3; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 2.9), steelMat);
    rib.position.set(i * 0.38, 0.88, 0.62);
    group.add(rib);
  }

  // Rear cab bulkhead + tinted rear window + rollbar cage
  const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.72, 0.26), bodyPaint);
  bulkhead.position.set(0, 1.22, -0.92);
  group.add(bulkhead);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.56, 0.08), glassMat);
  rearGlass.position.set(0, 1.72, -0.95);
  group.add(rearGlass);

  // Side armored walls, rounded fenders, utility rails, LED taillights, rollbars
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.66, 3.22), bodyPaint);
    wall.position.set(side * 1.52, 1.15, 0.62);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    // Brushed top armored rail cap + tie cleats
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 3.24), bodyAccent);
    cap.position.set(side * 1.52, 1.5, 0.62);
    group.add(cap);

    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.9, 10), chromeMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(side * 1.52, 1.62, 0.6);
    group.add(rail);

    // Wide off-road curved wheel arch flare
    const flareTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 1.22), rubberMat);
    flareTop.position.set(side * 1.66, 1.08, 0.95);
    const flareFront = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.2), rubberMat);
    flareFront.position.set(side * 1.65, 0.85, 0.38);
    const flareRear = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.2), rubberMat);
    flareRear.position.set(side * 1.65, 0.85, 1.52);
    group.add(flareTop, flareFront, flareRear);

    // Vertical armored LED taillight cluster + amber turn strip
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.12), bedLiner);
    housing.position.set(side * 1.56, 1.14, 2.2);
    const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.38, 0.07), brakeMat);
    taillight.position.set(side * 1.56, 1.18, 2.25);
    const turnSig = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.07), amberLedMat);
    turnSig.position.set(side * 1.56, 0.92, 2.25);
    group.add(housing, taillight, turnSig);

    // Rollbar diagonal steel tube framing the cab
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.98, 12), steelMat);
    post.position.set(side * 1.48, 1.66, -0.56);
    const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.38, 10), steelMat);
    brace.rotation.x = 0.72;
    brace.position.set(side * 1.48, 1.72, -0.02);
    group.add(post, brace);

    // Red heavy recovery tow shackle on bumper
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 8, 14), hookMat);
    shackle.position.set(side * 0.95, 0.62, 2.42);
    group.add(shackle);
  }

  // Rollbar crossbar + rear-facing LED worklights
  const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 3.04, 12), steelMat);
  crossbar.rotation.z = Math.PI / 2;
  crossbar.position.set(0, 2.15, -0.56);
  group.add(crossbar);

  for (const lx of [-0.75, 0.75]) {
    const lampBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.12), bedLiner);
    lampBox.position.set(lx, 2.25, -0.52);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.09), floodLensMat);
    lens.position.set(lx, 2.25, -0.45);
    group.add(lampBox, lens);
  }

  // Flexible radio whip antenna
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 1.45, 6), steelMat);
  antenna.position.set(1.48, 2.8, -0.56);
  antenna.rotation.x = -0.18;
  group.add(antenna);

  // Side-mounted off-road spare wheel strapped inside cargo bed
  const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 18), rubberMat);
  spare.rotation.z = Math.PI / 2;
  spare.position.set(1.24, 1.24, 0.45);
  group.add(spare);
  const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.26, 12), rimMat);
  spareRim.rotation.z = Math.PI / 2;
  spareRim.position.set(1.24, 1.24, 0.45);
  group.add(spareRim);

  // Armored diamond-plate tailgate + embossed latch handle + bumper
  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(3.14, 0.6, 0.22), bodyPaint);
  tailgate.position.set(0, 1.12, 2.14);
  tailgate.castShadow = true;
  tailgate.receiveShadow = true;
  group.add(tailgate);

  const tailgatePanel = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.38, 0.06), bodyAccent);
  tailgatePanel.position.set(0, 1.1, 2.26);
  group.add(tailgatePanel);

  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.05), chromeMat);
  latch.position.set(0, 1.28, 2.29);
  group.add(latch);

  const tailgateCap = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.09, 0.28), steelMat);
  tailgateCap.position.set(0, 1.44, 2.15);
  group.add(tailgateCap);

  const bumper = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.28, 0.34), bedLiner);
  bumper.position.set(0, 0.68, 2.28);
  group.add(bumper);

  // Cargo props (olive ammo crate + red jerry can)
  const ammoCrate = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.72), crateMat);
  ammoCrate.position.set(-1.08, 1.05, 1.44);
  ammoCrate.rotation.y = 0.08;
  ammoCrate.castShadow = true;
  group.add(ammoCrate);

  const crateStrap = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.74), steelMat);
  crateStrap.position.set(-1.08, 1.16, 1.44);
  crateStrap.rotation.y = 0.08;
  group.add(crateStrap);

  const jerryCan = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.34), jerryMat);
  jerryCan.position.set(1.16, 1.09, 1.5);
  jerryCan.rotation.y = -0.14;
  jerryCan.castShadow = true;
  group.add(jerryCan);

  // Dual chrome exhaust tips + glowing heat flames
  const exhaustFlames: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.38, 12), chromeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * 1.18, 0.52, 2.38);
    group.add(pipe);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.3, 8),
      new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.75 })
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.set(side * 1.18, 0.52, 2.62);
    group.add(flame);
    exhaustFlames.push(flame);
  }

  // ---------- SCULPTED TACTICAL GUNNER CHARACTER SEATED IN TRUCK BED ----------
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x3b4836, roughness: 0.85, metalness: 0.08 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.72, metalness: 0.22 });
  const jeansMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.9, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc99674, roughness: 0.72, metalness: 0.04 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x2e362c, roughness: 0.42, metalness: 0.38 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x17191f, roughness: 0.8, metalness: 0.1 });
  const packStripMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.85,
    roughness: 0.4,
  });

  const seatBox = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.34, 0.54), bedLiner);
  seatBox.position.set(-0.22, 1.04, 1.0);
  group.add(seatBox);

  // Rounded thighs + boots
  for (const lx of [-0.4, -0.04]) {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.38, 6, 10), jeansMat);
    thigh.rotation.x = Math.PI / 2;
    thigh.position.set(lx, 1.18, 1.32);
    group.add(thigh);
    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.22, 6, 10), gloveMat);
    boot.position.set(lx, 1.02, 1.56);
    group.add(boot);
  }

  const gunnerUpper = new THREE.Group();
  gunnerUpper.position.set(-0.22, 1.24, 1.08);
  group.add(gunnerUpper);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.32, 8, 14), jacketMat);
  torso.scale.set(1.18, 1.0, 0.72);
  torso.position.set(0, 0.34, 0);
  torso.castShadow = true;
  gunnerUpper.add(torso);

  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.36), vestMat);
  vest.position.set(0, 0.34, 0);
  gunnerUpper.add(vest);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.18), jacketMat);
  backpack.position.set(0, 0.34, -0.24);
  gunnerUpper.add(backpack);

  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.03), packStripMat);
  patch.position.set(0, 0.46, -0.34);
  gunnerUpper.add(patch);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.12, 12), skinMat);
  neck.position.set(0, 0.66, 0.02);
  gunnerUpper.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 14), skinMat);
  head.position.set(0, 0.8, 0.03);
  head.scale.set(0.92, 1.04, 1.0);
  gunnerUpper.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.64),
    helmetMat
  );
  helmet.position.set(0, 0.82, 0.01);
  helmet.rotation.x = -0.1;
  gunnerUpper.add(helmet);

  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.12), gloveMat);
  goggles.position.set(0, 0.84, 0.14);
  gunnerUpper.add(goggles);

  // Rounded capsule shoulders & arms gripping the mounted weapon
  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.44, 6, 10), jacketMat);
  rightArm.rotation.x = Math.PI / 2 - 0.08;
  rightArm.rotation.z = 0.12;
  rightArm.position.set(0.32, 0.46, 0.28);
  gunnerUpper.add(rightArm);

  const rightGlove = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), gloveMat);
  rightGlove.position.set(0.28, 0.44, 0.56);
  gunnerUpper.add(rightGlove);

  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.48, 6, 10), jacketMat);
  leftArm.rotation.x = Math.PI / 2 - 0.08;
  leftArm.rotation.z = -0.44;
  leftArm.position.set(-0.22, 0.45, 0.3);
  gunnerUpper.add(leftArm);

  const leftGlove = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), gloveMat);
  leftGlove.position.set(0.06, 0.44, 0.58);
  gunnerUpper.add(leftGlove);

  // Gun pintle mount perched right in front of gunner's hands
  const pintleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.24, 14), steelMat);
  pintleBase.position.set(0.1, 1.54, 2.02);
  group.add(pintleBase);

  const gunMount = new THREE.Group();
  gunMount.position.set(0.1, 1.69, 1.68);
  group.add(gunMount);

  return { group, gunMount, gunnerUpper, brakeMats: [brakeMat], exhaustFlames, wheels };
}

/**
 * Smooth, human-proportioned sculpted 3D zombie with 3 distinct sizes:
 * - `small`: fast lean runner (0.78x)
 * - `normal`: standard infected human (1.0x)
 * - `big`: towering armored Titan Brute (1.48x) yielding massive coin payouts!
 */
export function buildRealisticZombie3D(
  sizeClass: ZombieSizeClass,
  biome: HighwayBiome,
  shadowTex: THREE.Texture
): RealisticZombieRig {
  const group = new THREE.Group();
  const isBig = sizeClass === 'big';
  const s = isBig ? 1.48 : sizeClass === 'small' ? 0.78 : 1.0;

  const skinHex =
    biome === 'ice'
      ? 0x7ea6be
      : biome === 'desert'
        ? 0x9b8669
        : biome === 'forest'
          ? 0x5c7256
          : 0x6f7f6d;

  const clothHex = isBig
    ? 0x252c38
    : sizeClass === 'small'
      ? 0x4b2e2e
      : biome === 'ice'
        ? 0x334155
        : biome === 'desert'
          ? 0x5c432c
          : biome === 'forest'
            ? 0x31402a
            : 0x3d3332;

  const eyeHex = biome === 'ice' ? 0x38bdf8 : isBig ? 0xff3b00 : sizeClass === 'small' ? 0xfacc15 : 0xef4444;

  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.68, metalness: 0.06 });
  const clothMat = new THREE.MeshStandardMaterial({ color: clothHex, roughness: 0.9, metalness: 0.05 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.92, metalness: 0.04 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1714, roughness: 0.95, metalness: 0.02 });
  const bloodMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.42, metalness: 0.14 });
  const armorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.34, metalness: 0.78 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: eyeHex });

  // Ground contact shadow + target lock ring
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45 * s, 1.45 * s),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.82 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  const lockRing = new THREE.Mesh(
    new THREE.RingGeometry(0.76 * s, 0.94 * s, 32),
    new THREE.MeshBasicMaterial({
      color: isBig ? 0xf97316 : 0xf59e0b,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    })
  );
  lockRing.rotation.x = -Math.PI / 2;
  lockRing.position.y = 0.06;
  lockRing.visible = false;
  group.add(lockRing);

  // Sculpted human legs (thighs + knees + tapered calves + boots)
  const makeLeg = (xOff: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOff * s, 0.88 * s, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.115 * s, 0.28 * s, 6, 10), pantsMat);
    thigh.position.y = -0.22 * s;
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.1 * s, 8, 8), bloodMat);
    knee.position.set(0, -0.44 * s, 0.02 * s);
    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.092 * s, 0.26 * s, 6, 10), pantsMat);
    calf.position.y = -0.62 * s;
    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.088 * s, 0.14 * s, 6, 10), hairMat);
    shoe.rotation.x = Math.PI / 2;
    shoe.position.set(0, -0.82 * s, 0.07 * s);
    leg.add(thigh, knee, calf, shoe);
    return leg;
  };
  const leftLeg = makeLeg(-0.18);
  const rightLeg = makeLeg(0.18);
  group.add(leftLeg, rightLeg);

  // Sculpted human torso (pelvis + waist + broad chest + bloody tears)
  const torso = new THREE.Group();
  torso.position.set(0, 0.9 * s, 0);
  torso.rotation.x = isBig ? 0.18 : 0.26;
  group.add(torso);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.24 * s, 0.23 * s, 0.18 * s, 12), pantsMat);
  pelvis.position.y = 0.04 * s;
  torso.add(pelvis);

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.25 * s, 0.34 * s, 8, 14), clothMat);
  chest.scale.set(isBig ? 1.32 : 1.12, 1.0, 0.72);
  chest.position.y = 0.42 * s;
  chest.castShadow = true;
  torso.add(chest);

  // Bloodied wound + torn shirt front smear
  const wound = new THREE.Mesh(new THREE.SphereGeometry(0.16 * s, 10, 8), bloodMat);
  wound.scale.set(1.15, 0.85, 0.32);
  wound.position.set(0.05 * s, 0.4 * s, 0.165 * s);
  torso.add(wound);

  if (isBig) {
    // Heavy riot armor vest + steel shoulder pauldrons + back spine plate
    for (const side of [-1, 1]) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.22 * s, 10, 10), armorMat);
      pad.scale.set(1.1, 0.75, 1.15);
      pad.position.set(side * 0.39 * s, 0.62 * s, 0);
      torso.add(pad);
    }
    const vestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, 0.34 * s, 0.1 * s), armorMat);
    vestPlate.position.set(0, 0.46 * s, 0.19 * s);
    torso.add(vestPlate);
  }

  // Sculpted human neck & head (cranium, jaw, ears, hair/helmet, sunken glowing eyes)
  const head = new THREE.Group();
  head.position.set(0, 0.76 * s, 0.07 * s);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.078 * s, 0.095 * s, 0.14 * s, 10), skinMat);
  neck.position.y = 0.02 * s;
  head.add(neck);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.168 * s, 16, 14), skinMat);
  cranium.scale.set(0.92, 1.08, 1.02);
  cranium.position.y = 0.18 * s;
  cranium.castShadow = true;
  head.add(cranium);

  const jaw = new THREE.Mesh(new THREE.CapsuleGeometry(0.088 * s, 0.07 * s, 6, 10), bloodMat);
  jaw.rotation.z = Math.PI / 2;
  jaw.position.set(0, 0.065 * s, 0.09 * s);
  head.add(jaw);

  // Ears
  for (const ex of [-0.155, 0.155]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.036 * s, 6, 6), skinMat);
    ear.position.set(ex * s, 0.17 * s, 0.01 * s);
    head.add(ear);
  }

  // Hair or heavy cracked riot helmet on Big Brutes
  if (isBig) {
    const riotHelm = new THREE.Mesh(
      new THREE.SphereGeometry(0.195 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      armorMat
    );
    riotHelm.position.set(0, 0.21 * s, 0);
    head.add(riotHelm);
  } else {
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.172 * s, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48),
      hairMat
    );
    hair.position.set(0, 0.2 * s, -0.02 * s);
    hair.rotation.x = -0.22;
    head.add(hair);
  }

  // Sunken dark sockets + piercing glowing eyes
  for (const ex of [-0.056, 0.056]) {
    const socket = new THREE.Mesh(
      new THREE.SphereGeometry(0.034 * s, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0x050508 })
    );
    socket.scale.set(1.1, 0.85, 0.5);
    socket.position.set(ex * s, 0.2 * s, 0.152 * s);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018 * s, 6, 6), eyeMat);
    eye.position.set(ex * s, 0.2 * s, 0.168 * s);
    head.add(socket, eye);
  }

  // Sculpted reaching human arms (shoulder deltoid -> bicep -> tapered forearm -> bloodied hand)
  const makeArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(side * (isBig ? 0.42 : 0.34) * s, 0.6 * s, 0.04 * s);
    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.1 * s, 10, 8), clothMat);
    const bicep = new THREE.Mesh(new THREE.CapsuleGeometry(0.08 * s, 0.26 * s, 6, 10), clothMat);
    bicep.rotation.x = Math.PI / 2;
    bicep.position.set(0, -0.01 * s, 0.2 * s);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068 * s, 0.26 * s, 6, 10), skinMat);
    forearm.rotation.x = Math.PI / 2 + 0.16;
    forearm.position.set(0, -0.045 * s, 0.48 * s);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065 * s, 8, 8), bloodMat);
    hand.scale.set(0.85, 0.72, 1.35);
    hand.position.set(0, -0.085 * s, 0.68 * s);
    arm.add(deltoid, bicep, forearm, hand);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  torso.add(leftArm, rightArm);

  return { group, torso, head, leftArm, rightArm, leftLeg, rightLeg, skinMat, clothMat, lockRing };
}

/**
 * Generates roadside 3D props tailored to Highway, Forest, Desert, or Ice biome.
 */
export function buildBiomePropsGroup(biome: HighwayBiome): {
  group: THREE.Group;
  scrollItems: THREE.Object3D[];
} {
  const group = new THREE.Group();
  const scrollItems: THREE.Object3D[] = [];

  if (biome === 'highway') {
    const railMat = new THREE.MeshStandardMaterial({ color: 0x525c6d, metalness: 0.65, roughness: 0.45 });
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 94), railMat);
      beam.position.set(side * 5.85, 0.72, 32);
      group.add(beam);
    }
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.42 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 6.2, 8), poleMat);
      pole.position.y = 3.1;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.1), poleMat);
      arm.position.set(-side * 0.85, 6.0, 0);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.25), bulbMat);
      lamp.position.set(-side * 1.55, 5.9, 0);
      g.add(pole, arm, lamp);
      g.position.set(side * 6.5, 0, i * 11 - 4);
      group.add(g);
      scrollItems.push(g);
    }
  } else if (biome === 'forest') {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.94 });
    const pineMat1 = new THREE.MeshStandardMaterial({ color: 0x1b3a28, roughness: 0.88 });
    const pineMat2 = new THREE.MeshStandardMaterial({ color: 0x264d33, roughness: 0.84 });
    for (let i = 0; i < 20; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tree = new THREE.Group();
      const hScale = 0.85 + Math.random() * 0.7;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 2.2 * hScale, 7), trunkMat);
      trunk.position.y = 1.1 * hScale;
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.85 * hScale, 3.2 * hScale, 8), pineMat1);
      c1.position.y = 2.8 * hScale;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.4 * hScale, 2.8 * hScale, 8), pineMat2);
      c2.position.y = 4.6 * hScale;
      const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.88 * hScale, 2.2 * hScale, 8), pineMat1);
      c3.position.y = 6.2 * hScale;
      tree.add(trunk, c1, c2, c3);
      tree.position.set(side * (7.2 + Math.random() * 11), 0, i * 4.4 - 4);
      group.add(tree);
      scrollItems.push(tree);
    }
  } else if (biome === 'desert') {
    const mesaMat = new THREE.MeshStandardMaterial({ color: 0x8f4d2c, roughness: 0.96 });
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x3b6e3f, roughness: 0.86 });
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const g = new THREE.Group();
      if (i % 3 === 0) {
        // Saguaro cactus
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.8, 8), cactusMat);
        stem.position.y = 1.9;
        const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.4, 7), cactusMat);
        armL.position.set(-0.55, 2.2, 0);
        const armLJ = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.26), cactusMat);
        armLJ.position.set(-0.28, 1.65, 0);
        const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 1.1, 7), cactusMat);
        armR.position.set(0.52, 2.5, 0);
        const armRJ = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.25), cactusMat);
        armRJ.position.set(0.28, 2.05, 0);
        g.add(stem, armL, armLJ, armR, armRJ);
        g.position.set(side * (7.2 + Math.random() * 5), 0, i * 7 - 4);
      } else {
        // Layered desert canyon mesa boulder
        const s = 1.5 + Math.random() * 2.2;
        const base = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.9, s * 1.45, s * 1.8, 7), mesaMat);
        base.position.y = s * 0.8;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.65, s * 0.95, s * 0.9, 7), mesaMat);
        cap.position.y = s * 2.05;
        g.add(base, cap);
        g.position.set(side * (12 + Math.random() * 14), 0, i * 7 - 4);
      }
      group.add(g);
      scrollItems.push(g);
    }
  } else {
    // Ice glaciers + frozen snowbanks
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      roughness: 0.22,
      metalness: 0.18,
    });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xe2eef7, roughness: 0.88, metalness: 0.04 });
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const g = new THREE.Group();
      const s = 1.1 + Math.random() * 1.8;
      const shard = new THREE.Mesh(new THREE.ConeGeometry(s * 1.1, s * 3.8, 5), iceMat);
      shard.position.y = s * 1.65;
      shard.rotation.z = side * -0.18;
      const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(s * 1.0, 0), snowMat);
      mound.scale.set(1.5, 0.55, 1.2);
      mound.position.y = s * 0.22;
      g.add(shard, mound);
      g.position.set(side * (7.5 + Math.random() * 12), 0, i * 5.6 - 4);
      group.add(g);
      scrollItems.push(g);
    }
  }

  return { group, scrollItems };
}

/**
 * Distinct multi-part PBR weapons mounted on the truck & rendered in the Shop.
 */
export function buildHighwayGun3D(gunId: HighwayGunId, muzzleHex: number): HighwayGunRig {
  const group = new THREE.Group();

  const gunMetal = new THREE.MeshStandardMaterial({ color: 0x1c212b, metalness: 0.84, roughness: 0.26 });
  const alloyMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.78, roughness: 0.32 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x171717, metalness: 0.08, roughness: 0.86 });
  const accentMat = new THREE.MeshStandardMaterial({
    color:
      gunId === 'rifle'
        ? 0x0ea5e9
        : gunId === 'shotgun'
          ? 0xe11d48
          : gunId === 'minigun'
            ? 0xf59e0b
            : gunId === 'smg'
              ? 0xfb923c
              : 0x94a3b8,
    metalness: 0.5,
    roughness: 0.35,
  });

  let muzzleZ = 0.82;
  let spinBarrels: THREE.Group | undefined;

  if (gunId === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.56), alloyMat);
    slide.position.set(0, 0.08, 0.18);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.075, 0.44), gunMetal);
    frame.position.set(0, 0, 0.12);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 10), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.085, 0.52);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.22, 0.11), gripMat);
    grip.position.set(0, -0.1, -0.02);
    grip.rotation.x = -0.22;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, 0.045), accentMat);
    sight.position.set(0, 0.15, 0.42);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.24), gunMetal);
    rail.position.set(0, -0.048, 0.22);
    group.add(slide, frame, barrel, grip, sight, rail);
    muzzleZ = 0.68;
  } else if (gunId === 'smg') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.68), gunMetal);
    body.position.set(0, 0.05, 0.18);
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.36), alloyMat);
    shroud.position.set(0, 0.06, 0.62);
    const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.035, 0.28), gunMetal);
    sideRail.position.set(0, 0.05, 0.62);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.28, 12), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, 0.87);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.32, 0.11), gunMetal);
    mag.position.set(0, -0.16, 0.34);
    mag.rotation.x = 0.24;
    const magStripe = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.05, 0.115), accentMat);
    magStripe.position.set(0, -0.25, 0.365);
    magStripe.rotation.x = 0.24;
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.095, 0.16), gunMetal);
    optic.position.set(0, 0.17, 0.16);
    const lens = new THREE.Mesh(
      new THREE.PlaneGeometry(0.06, 0.055),
      new THREE.MeshBasicMaterial({ color: 0xfb923c, side: THREE.DoubleSide })
    );
    lens.position.set(0, 0.175, 0.245);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.36), gripMat);
    stock.position.set(0, 0.03, -0.32);
    group.add(body, shroud, sideRail, barrel, mag, magStripe, optic, lens, stock);
    muzzleZ = 1.06;
  } else if (gunId === 'shotgun') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.17, 0.58), gunMetal);
    receiver.position.set(0, 0.05, 0.12);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.88, 12), alloyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.085, 0.72);
    const heatShield = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.52), gunMetal);
    heatShield.position.set(0, 0.135, 0.62);
    const underTube = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.74, 10), gunMetal);
    underTube.rotation.x = Math.PI / 2;
    underTube.position.set(0, -0.01, 0.62);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.32, 12), gripMat);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.01, 0.58);
    const pumpBand = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.05, 12), accentMat);
    pumpBand.rotation.x = Math.PI / 2;
    pumpBand.position.set(0, -0.01, 0.58);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.42), gripMat);
    stock.position.set(0, -0.02, -0.34);
    stock.rotation.x = -0.15;
    group.add(receiver, barrel, heatShield, underTube, pump, pumpBand, stock);
    muzzleZ = 1.24;
  } else if (gunId === 'rifle') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.66), gunMetal);
    receiver.position.set(0, 0.05, 0.14);
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.028, 1.05), alloyMat);
    topRail.position.set(0, 0.145, 0.38);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.13, 0.54), gunMetal);
    handguard.position.set(0, 0.06, 0.68);
    const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.12), gripMat);
    foregrip.position.set(0, -0.07, 0.68);
    foregrip.rotation.x = -0.25;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.52, 12), alloyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.065, 1.14);
    const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.036, 0.14, 8), accentMat);
    muzzleBrake.rotation.x = Math.PI / 2;
    muzzleBrake.position.set(0, 0.065, 1.42);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.34, 14), gunMetal);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.21, 0.18);
    const scopeLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.038, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    scopeLens.position.set(0, 0.21, 0.355);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.125), gunMetal);
    mag.position.set(0, -0.15, 0.34);
    mag.rotation.x = 0.22;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.4), gripMat);
    stock.position.set(0, 0.03, -0.35);
    group.add(receiver, topRail, handguard, foregrip, barrel, muzzleBrake, scope, scopeLens, mag, stock);
    muzzleZ = 1.52;
  } else {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.185, 0.6, 14), gunMetal);
    housing.rotation.x = Math.PI / 2;
    housing.position.set(0, 0.04, 0.08);
    const ammoDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.24, 14), gripMat);
    ammoDrum.position.set(-0.25, -0.07, 0.12);
    const brassBelt = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.055, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.85, roughness: 0.28 })
    );
    brassBelt.position.set(-0.14, 0.06, 0.14);
    brassBelt.rotation.z = -0.35;
    const topHandle = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.15, 0.32), alloyMat);
    topHandle.position.set(0, 0.24, 0.14);

    spinBarrels = new THREE.Group();
    spinBarrels.position.set(0, 0.04, 0.86);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.18, 10), alloyMat);
      b.rotation.x = Math.PI / 2;
      b.position.set(Math.cos(ang) * 0.088, Math.sin(ang) * 0.088, 0);
      spinBarrels.add(b);
    }
    for (const rz of [0.16, 0.44, 0.54]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.019, 8, 20), rz === 0.44 ? accentMat : gunMetal);
      ring.position.set(0, 0, rz);
      spinBarrels.add(ring);
    }

    group.add(housing, ammoDrum, brassBelt, topHandle, spinBarrels);
    muzzleZ = 1.52;
  }

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.06, muzzleZ);
  group.add(muzzleTip);

  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(gunId === 'shotgun' || gunId === 'minigun' ? 0.26 : 0.18, 0),
    new THREE.MeshBasicMaterial({
      color: muzzleHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  muzzleFlash.position.copy(muzzleTip.position);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(muzzleHex, 0, 12);
  muzzleLight.position.set(0, 0.12, muzzleZ + 0.15);
  group.add(muzzleLight);

  return { group, muzzleTip, muzzleFlash, muzzleLight, spinBarrels };
}
