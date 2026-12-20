import * as THREE from 'three';
import { CAR_PALETTES } from '../types/game';
import { RACE_MAP_LOOKUP, type RaceMapId } from './raceMaps';

export interface CockpitRig {
  group: THREE.Group;
  setCarColor: (bodyHex: string, stripeHex: string) => void;
  setMapTheme: (mapId: RaceMapId) => void;
  update: (params: {
    elapsed: number;
    dt: number;
    speedKmh: number;
    wpm: number;
    progressPct: number;
    rank: number;
    totalRacers: number;
    boosting: boolean;
    stalling: boolean;
    isRacing: boolean;
    hasRivalBehind: boolean;
  }) => void;
  dispose: () => void;
}

// H-pattern 6-speed gear lever coordinates relative to the gated shifter center
const GEAR_POSITIONS: Array<{ x: number; z: number }> = [
  { x: 0, z: 0 }, // Neutral (0)
  { x: -0.028, z: -0.032 }, // 1st
  { x: -0.028, z: 0.032 }, // 2nd
  { x: 0, z: -0.032 }, // 3rd
  { x: 0, z: 0.032 }, // 4th
  { x: 0.028, z: -0.032 }, // 5th
  { x: 0.028, z: 0.032 }, // 6th
];

export function buildRealisticCockpit(initialMapId: RaceMapId): CockpitRig {
  const group = new THREE.Group();
  group.visible = false;

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x0e131c,
    roughness: 0.42,
    metalness: 0.48,
  });
  const alcantaraMat = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    roughness: 0.86,
    metalness: 0.06,
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xb0bccb,
    roughness: 0.24,
    metalness: 0.92,
  });
  const darkAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x2c3645,
    roughness: 0.35,
    metalness: 0.85,
  });
  const crimsonAnodized = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    roughness: 0.28,
    metalness: 0.65,
  });
  const cockpitBodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(CAR_PALETTES.crimson.body),
    metalness: 0.56,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const cockpitStripeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(CAR_PALETTES.crimson.stripe),
    roughness: 0.3,
    metalness: 0.25,
  });

  // ── 1. Sculpted exterior hood + center stripe + side aero vents ──
  const hoodMesh = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.09, 1.92), cockpitBodyMat);
  hoodMesh.position.set(0, -0.35, -1.72);
  hoodMesh.rotation.x = 0.075;
  group.add(hoodMesh);

  const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.096, 1.93), cockpitStripeMat);
  hoodStripe.position.set(0, -0.346, -1.72);
  hoodStripe.rotation.x = 0.075;
  group.add(hoodStripe);

  for (const side of [-1, 1]) {
    const crease = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.115, 1.48), cockpitBodyMat);
    crease.position.set(side * 0.61, -0.33, -1.66);
    crease.rotation.x = 0.075;
    crease.rotation.y = side * -0.05;
    group.add(crease);

    const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.34), carbonMat);
    hoodVent.position.set(side * 0.42, -0.32, -1.48);
    hoodVent.rotation.x = 0.075;
    group.add(hoodVent);
  }

  // Resting windshield wiper blade along bottom windshield cowl
  const wiperGroup = new THREE.Group();
  wiperGroup.position.set(-0.22, -0.175, -0.98);
  const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.014, 0.016), darkAlloyMat);
  wiperArm.rotation.z = 0.06;
  wiperGroup.add(wiperArm);
  group.add(wiperGroup);

  // ── 2. Carbon dashboard deck, upper alcantara binnacle & red stitching strip ──
  const dashDeck = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.36, 0.66), alcantaraMat);
  dashDeck.position.set(0, -0.4, -0.82);
  group.add(dashDeck);

  const dashUpperLip = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.04, 0.56), carbonMat);
  dashUpperLip.position.set(0, -0.22, -0.8);
  dashUpperLip.rotation.x = 0.05;
  group.add(dashUpperLip);

  const dashCowling = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 0.44), alcantaraMat);
  dashCowling.position.set(-0.08, -0.17, -0.77);
  dashCowling.rotation.x = 0.05;
  group.add(dashCowling);

  const dashAccentStrip = new THREE.Mesh(
    new THREE.BoxGeometry(1.78, 0.011, 0.018),
    new THREE.MeshBasicMaterial({ color: 0xe11d48 })
  );
  dashAccentStrip.position.set(0, -0.255, -0.495);
  group.add(dashAccentStrip);

  // Dual circular brushed-alloy air vents
  for (const vx of [-0.58, 0.36]) {
    const ventBezel = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 10, 22), alloyMat);
    ventBezel.position.set(vx, -0.265, -0.498);
    group.add(ventBezel);
    const ventCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.02, 18),
      new THREE.MeshBasicMaterial({ color: 0x05080f })
    );
    ventCore.rotation.x = Math.PI / 2;
    ventCore.position.set(vx, -0.265, -0.506);
    group.add(ventCore);
    for (let s = -1; s <= 1; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.007, 0.008), darkAlloyMat);
      slat.position.set(vx, -0.265 + s * 0.018, -0.494);
      group.add(slat);
    }
  }

  // ── 3. High-Res Live Digital Instrument Cluster CanvasTexture ──
  const clusterCanvas = document.createElement('canvas');
  clusterCanvas.width = 512;
  clusterCanvas.height = 160;
  const clusterCtx = clusterCanvas.getContext('2d');
  const clusterTex = new THREE.CanvasTexture(clusterCanvas);
  clusterTex.colorSpace = THREE.SRGBColorSpace;
  clusterTex.minFilter = THREE.LinearFilter;

  const clusterPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.49, 0.145),
    new THREE.MeshBasicMaterial({ map: clusterTex })
  );
  clusterPlane.position.set(-0.08, -0.215, -0.585);
  clusterPlane.rotation.x = -0.15;
  group.add(clusterPlane);

  // 9 Physical LED shift-lights along top brow of instrument cluster
  const rpmLedMats: THREE.MeshBasicMaterial[] = [];
  const rpmBaseColors = [
    0x10b981, 0x10b981, 0x10b981,
    0x84cc16, 0xf59e0b, 0xf59e0b,
    0xf97316, 0xe11d48, 0xe11d48,
  ];
  for (let i = 0; i < 9; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    rpmLedMats.push(mat);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.014, 0.01), mat);
    led.position.set(-0.08 + (i - 4) * 0.043, -0.128, -0.576);
    led.rotation.x = -0.15;
    group.add(led);
  }

  // ── 4. Center Console, Infotainment Telemetry Screen, Start/Stop Button & Gated Gear Shifter ──
  const consoleTunnel = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.92), carbonMat);
  consoleTunnel.position.set(0.38, -0.49, -0.46);
  consoleTunnel.rotation.x = -0.18;
  group.add(consoleTunnel);

  // Center telemetry infotainment screen
  const infoCanvas = document.createElement('canvas');
  infoCanvas.width = 256;
  infoCanvas.height = 128;
  const infoCtx = infoCanvas.getContext('2d');
  const infoTex = new THREE.CanvasTexture(infoCanvas);
  infoTex.colorSpace = THREE.SRGBColorSpace;
  const infoFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.165, 0.025), darkAlloyMat);
  infoFrame.position.set(0.56, -0.25, -0.545);
  infoFrame.rotation.y = -0.22;
  infoFrame.rotation.x = -0.12;
  group.add(infoFrame);
  const infoScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.285, 0.135),
    new THREE.MeshBasicMaterial({ map: infoTex })
  );
  infoScreen.position.set(0.556, -0.25, -0.531);
  infoScreen.rotation.y = -0.22;
  infoScreen.rotation.x = -0.12;
  group.add(infoScreen);

  // Brushed aluminum gated H-pattern plate
  const gatePlate = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.014, 0.145), alloyMat);
  gatePlate.position.set(0.38, -0.312, -0.465);
  gatePlate.rotation.x = -0.18;
  group.add(gatePlate);

  // Engraved dark shift gate slots (3 vertical + 1 horizontal bar)
  const slotMat = new THREE.MeshBasicMaterial({ color: 0x05080f });
  for (const sx of [-0.032, 0, 0.032]) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.016, 0.088), slotMat);
    slot.position.set(0.38 + sx, -0.308, -0.465);
    slot.rotation.x = -0.18;
    group.add(slot);
  }
  const hSlot = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.016, 0.012), slotMat);
  hSlot.position.set(0.38, -0.308, -0.465);
  hSlot.rotation.x = -0.18;
  group.add(hSlot);

  // Animated Gear Lever (moves cleanly inside the gated H-pattern!)
  const gearLeverGroup = new THREE.Group();
  gearLeverGroup.position.set(0.38, -0.312, -0.465);

  const boot = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.055, 10), alcantaraMat);
  boot.position.set(0, 0.025, 0);
  gearLeverGroup.add(boot);

  const shaftPivot = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.14, 10), alloyMat);
  shaft.position.set(0, 0.07, 0);
  shaftPivot.add(shaft);

  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.027, 16, 12), crimsonAnodized);
  knob.position.set(0, 0.145, 0);
  knob.scale.set(1, 0.92, 1);
  shaftPivot.add(knob);

  const knobCap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 14), alloyMat);
  knobCap.position.set(0, 0.169, 0);
  shaftPivot.add(knobCap);
  gearLeverGroup.add(shaftPivot);
  group.add(gearLeverGroup);

  // Red Engine START/STOP Push Button
  const startRing = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.004, 8, 18), alloyMat);
  startRing.position.set(0.245, -0.30, -0.485);
  startRing.rotation.x = Math.PI / 2 - 0.18;
  group.add(startRing);
  const startBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.017, 0.017, 0.012, 16),
    new THREE.MeshBasicMaterial({ color: 0xe11d48 })
  );
  startBtn.position.set(0.245, -0.3, -0.485);
  startBtn.rotation.x = -0.18;
  group.add(startBtn);

  // ── 5. Sculpted Flat-Bottom Motorsport Steering Wheel (aligned left-of-center GT seat) ──
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(-0.08, -0.335, -0.475);
  wheelPivot.rotation.x = -0.22;

  const wheelRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.165, 0.02, 14, 34, Math.PI * 1.62),
    alcantaraMat
  );
  wheelRim.rotation.z = -Math.PI * 0.31;
  wheelPivot.add(wheelRim);

  const flatBottom = new THREE.Mesh(new THREE.BoxGeometry(0.195, 0.036, 0.036), carbonMat);
  flatBottom.position.set(0, -0.145, 0);
  wheelPivot.add(flatBottom);

  const centerMark = new THREE.Mesh(
    new THREE.BoxGeometry(0.026, 0.044, 0.042),
    new THREE.MeshBasicMaterial({ color: 0xe11d48 })
  );
  centerMark.position.set(0, 0.165, 0);
  wheelPivot.add(centerMark);

  // Sculpted thumb bolster grips at 9 & 3 o'clock
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.068, 0.042), carbonMat);
    grip.position.set(side * 0.155, 0.035, 0);
    grip.rotation.z = side * -0.2;
    wheelPivot.add(grip);

    // Aluminum paddle shifters behind wheel
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.095, 0.008), alloyMat);
    paddle.position.set(side * 0.118, 0.022, -0.04);
    wheelPivot.add(paddle);
  }

  const spokeH = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.032, 0.02), alloyMat);
  spokeH.position.set(0, -0.012, -0.006);
  wheelPivot.add(spokeH);
  const spokeV = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.14, 0.02), alloyMat);
  spokeV.position.set(0, -0.078, -0.006);
  wheelPivot.add(spokeV);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.034, 20), carbonMat);
  hub.rotation.x = Math.PI / 2;
  wheelPivot.add(hub);
  const hubBadge = new THREE.Mesh(
    new THREE.CircleGeometry(0.016, 16),
    new THREE.MeshBasicMaterial({ color: 0xe11d48 })
  );
  hubBadge.position.set(0, 0, 0.018);
  wheelPivot.add(hubBadge);

  // 3 colorful GT rotary drive-mode dials on steering wheel
  const dialSpecs = [
    { x: -0.08, y: -0.055, col: 0xe11d48 },
    { x: 0.08, y: -0.055, col: 0xf59e0b },
    { x: 0.08, y: 0.025, col: 0x38bdf8 },
  ];
  for (const d of dialSpecs) {
    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.018, 12),
      new THREE.MeshBasicMaterial({ color: d.col })
    );
    dial.rotation.x = Math.PI / 2;
    dial.position.set(d.x, d.y, 0.012);
    wheelPivot.add(dial);
  }
  group.add(wheelPivot);

  // ── 6. Three Animated Mirrors (Overhead Rear-View + Left & Right Wing Side Mirrors) ──
  const mirrorCanvas = document.createElement('canvas');
  mirrorCanvas.width = 256;
  mirrorCanvas.height = 96;
  const mirrorCtx = mirrorCanvas.getContext('2d');
  const mirrorTex = new THREE.CanvasTexture(mirrorCanvas);
  mirrorTex.colorSpace = THREE.SRGBColorSpace;
  const mirrorGlassMat = new THREE.MeshBasicMaterial({ map: mirrorTex });

  // Central overhead rear-view mirror
  const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.088, 0.024), darkAlloyMat);
  mirrorStem.position.set(0, 0.435, -0.56);
  group.add(mirrorStem);
  const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.088, 0.032), carbonMat);
  mirrorHousing.position.set(0, 0.382, -0.538);
  group.add(mirrorHousing);
  const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.068), mirrorGlassMat);
  mirrorGlass.position.set(0, 0.382, -0.52);
  group.add(mirrorGlass);

  // Sloped Left/Right A-Pillars + Exterior Wing Side Mirrors
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.095, 1.08, 0.14), alcantaraMat);
    pillar.position.set(side * 0.9, 0.14, -0.62);
    pillar.rotation.z = side * 0.24;
    pillar.rotation.x = -0.35;
    group.add(pillar);

    // Sculpted Wing Mirror Shell mounted outside A-pillar
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.05), carbonMat);
    stalk.position.set(side * 0.89, -0.155, -0.78);
    group.add(stalk);

    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.115, 0.085), cockpitBodyMat);
    shell.position.set(side * 1.02, -0.135, -0.79);
    shell.rotation.y = side * -0.22;
    group.add(shell);

    const sideMirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.085), mirrorGlassMat);
    sideMirrorGlass.position.set(side * 1.01, -0.135, -0.745);
    sideMirrorGlass.rotation.y = side * -0.22;
    group.add(sideMirrorGlass);

    // Subtle door panel trim at far bottom left/right
    const doorCard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.32, 0.72), carbonMat);
    doorCard.position.set(side * 0.96, -0.39, -0.45);
    group.add(doorCard);
  }

  // Top windshield header & subtle dark tinted sunstrip
  const roofHeader = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.12, 0.24), alcantaraMat);
  roofHeader.position.set(0, 0.52, -0.52);
  group.add(roofHeader);
  const sunStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(1.68, 0.085),
    new THREE.MeshBasicMaterial({
      color: 0x050814,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  sunStrip.position.set(0, 0.435, -0.56);
  group.add(sunStrip);

  // State tracking
  let activeMapId: RaceMapId = initialMapId;
  let lastHudDraw = 0;
  let currentLeverX = 0;
  let currentLeverZ = 0;

  const drawMirror = (elapsed: number, speedRatio: number, hasRivalBehind: boolean) => {
    if (!mirrorCtx) return;
    const m = RACE_MAP_LOOKUP[activeMapId] || RACE_MAP_LOOKUP.city;
    // Sky
    mirrorCtx.fillStyle = m.mirrorSky;
    mirrorCtx.fillRect(0, 0, 256, 44);
    // Ground / Horizon
    mirrorCtx.fillStyle = m.mirrorGround;
    mirrorCtx.fillRect(0, 44, 256, 52);
    // Perspective trailing road trapezoid
    mirrorCtx.fillStyle = '#181c26';
    mirrorCtx.beginPath();
    mirrorCtx.moveTo(104, 44);
    mirrorCtx.lineTo(152, 44);
    mirrorCtx.lineTo(246, 96);
    mirrorCtx.lineTo(10, 96);
    mirrorCtx.closePath();
    mirrorCtx.fill();

    // Animated receding lane dashes
    mirrorCtx.strokeStyle = m.mirrorLine;
    mirrorCtx.lineWidth = 3;
    const phase = (elapsed * (1.2 + speedRatio * 5.2)) % 1;
    for (let i = 0; i < 4; i++) {
      const t = (i + phase) / 4;
      const y1 = 44 + t * t * 50;
      const y2 = Math.min(96, y1 + 5 + t * 11);
      mirrorCtx.beginPath();
      mirrorCtx.moveTo(128, y1);
      mirrorCtx.lineTo(128, y2);
      mirrorCtx.stroke();
    }

    // Distant rival headlights glowing in mirror
    if (hasRivalBehind) {
      mirrorCtx.fillStyle = 'rgba(254, 240, 138, 0.9)';
      mirrorCtx.beginPath();
      mirrorCtx.arc(102, 54, 4, 0, Math.PI * 2);
      mirrorCtx.arc(118, 54, 4, 0, Math.PI * 2);
      mirrorCtx.fill();
      mirrorCtx.fillStyle = 'rgba(251, 146, 60, 0.72)';
      mirrorCtx.beginPath();
      mirrorCtx.arc(146, 56, 3.5, 0, Math.PI * 2);
      mirrorCtx.arc(160, 56, 3.5, 0, Math.PI * 2);
      mirrorCtx.fill();
    }

    mirrorTex.needsUpdate = true;
  };

  const drawCluster = (
    speedKmh: number,
    gear: number,
    wpm: number,
    boosting: boolean,
    isRacing: boolean,
    progressPct: number,
    rank: number,
    totalRacers: number
  ) => {
    if (clusterCtx) {
      const w = 512;
      const h = 160;
      clusterCtx.fillStyle = '#050811';
      clusterCtx.fillRect(0, 0, w, h);

      // Subtle grid rim border
      clusterCtx.strokeStyle = boosting ? '#f59e0b' : '#1e293b';
      clusterCtx.lineWidth = 4;
      clusterCtx.strokeRect(4, 4, w - 8, h - 8);

      // Left Radial Tachometer
      const cx = 108;
      const cy = 96;
      const r = 64;
      clusterCtx.lineWidth = 11;
      clusterCtx.strokeStyle = '#1e293b';
      clusterCtx.beginPath();
      clusterCtx.arc(cx, cy, r, Math.PI * 0.8, Math.PI * 2.15);
      clusterCtx.stroke();

      const gearFloor = (Math.max(1, gear) - 1) * 55;
      const rpmFrac = isRacing
        ? Math.min(1, Math.max(0.18, (speedKmh - gearFloor) / 55 + (boosting ? 0.16 : 0)))
        : 0.08;
      clusterCtx.strokeStyle = rpmFrac > 0.82 ? '#e11d48' : rpmFrac > 0.62 ? '#f59e0b' : '#38bdf8';
      clusterCtx.beginPath();
      clusterCtx.arc(cx, cy, r, Math.PI * 0.8, Math.PI * 0.8 + rpmFrac * Math.PI * 1.35);
      clusterCtx.stroke();

      // Tach needle
      const ang = Math.PI * 0.8 + rpmFrac * Math.PI * 1.35;
      clusterCtx.strokeStyle = '#f8fafc';
      clusterCtx.lineWidth = 3;
      clusterCtx.beginPath();
      clusterCtx.moveTo(cx, cy);
      clusterCtx.lineTo(cx + Math.cos(ang) * (r - 10), cy + Math.sin(ang) * (r - 10));
      clusterCtx.stroke();

      clusterCtx.fillStyle = '#94a3b8';
      clusterCtx.font = 'bold 14px monospace';
      clusterCtx.textAlign = 'center';
      clusterCtx.fillText('RPM', cx, 134);

      // Center Digital Speedometer
      clusterCtx.fillStyle = boosting ? '#fde047' : '#f8fafc';
      clusterCtx.font = 'bold 58px monospace';
      clusterCtx.textAlign = 'center';
      clusterCtx.fillText(`${Math.max(0, Math.round(speedKmh))}`, 256, 94);
      clusterCtx.fillStyle = '#64748b';
      clusterCtx.font = 'bold 16px monospace';
      clusterCtx.fillText('KM/H', 256, 122);

      // Right Giant Gear Readout Box
      clusterCtx.fillStyle = gear >= 5 ? 'rgba(225,29,72,0.22)' : 'rgba(56,189,248,0.14)';
      clusterCtx.fillRect(366, 28, 110, 102);
      clusterCtx.strokeStyle = gear >= 5 ? '#e11d48' : '#38bdf8';
      clusterCtx.lineWidth = 2.5;
      clusterCtx.strokeRect(366, 28, 110, 102);
      clusterCtx.fillStyle = '#94a3b8';
      clusterCtx.font = 'bold 13px monospace';
      clusterCtx.fillText('GEAR', 421, 50);
      clusterCtx.fillStyle = '#f8fafc';
      clusterCtx.font = 'bold 56px monospace';
      clusterCtx.fillText(isRacing && speedKmh > 3 ? `${gear}` : 'N', 421, 108);

      // Bottom Nitro bar
      const barW = 148;
      clusterCtx.fillStyle = '#1e293b';
      clusterCtx.fillRect(182, 134, barW, 10);
      clusterCtx.fillStyle = boosting ? '#f59e0b' : '#10b981';
      clusterCtx.fillRect(182, 134, barW * Math.min(1, wpm / 110), 10);

      clusterTex.needsUpdate = true;
    }

    if (infoCtx) {
      const m = RACE_MAP_LOOKUP[activeMapId] || RACE_MAP_LOOKUP.city;
      infoCtx.fillStyle = '#070b14';
      infoCtx.fillRect(0, 0, 256, 128);
      infoCtx.strokeStyle = m.accentHex;
      infoCtx.lineWidth = 3;
      infoCtx.strokeRect(3, 3, 250, 122);

      infoCtx.fillStyle = m.accentHex;
      infoCtx.font = 'bold 19px monospace';
      infoCtx.textAlign = 'left';
      infoCtx.fillText(m.label.toUpperCase(), 16, 32);

      infoCtx.fillStyle = '#f8fafc';
      infoCtx.font = 'bold 20px monospace';
      infoCtx.textAlign = 'right';
      infoCtx.fillText(`P${rank}/${totalRacers}`, 240, 32);

      infoCtx.fillStyle = '#94a3b8';
      infoCtx.font = '14px monospace';
      infoCtx.textAlign = 'left';
      infoCtx.fillText(`SPEED ${wpm} WPM`, 16, 68);

      // Track progress bar
      infoCtx.fillStyle = '#1e293b';
      infoCtx.fillRect(16, 84, 224, 18);
      infoCtx.fillStyle = m.accentHex;
      infoCtx.fillRect(16, 84, (224 * Math.max(0, Math.min(100, progressPct))) / 100, 18);

      infoCtx.fillStyle = '#e2e8f0';
      infoCtx.font = 'bold 11px monospace';
      infoCtx.textAlign = 'center';
      infoCtx.fillText(`${Math.round(progressPct)}% COMPLETE`, 128, 117);

      infoTex.needsUpdate = true;
    }
  };

  // Seed initial textures cleanly so frame 1 is sharp
  drawCluster(0, 1, 0, false, false, 0, 1, 4);
  drawMirror(0, 0, false);

  return {
    group,
    setCarColor: (bodyHex, stripeHex) => {
      cockpitBodyMat.color.set(bodyHex);
      cockpitStripeMat.color.set(stripeHex);
    },
    setMapTheme: (mapId) => {
      activeMapId = mapId;
      drawMirror(0, 0, false);
    },
    update: ({
      elapsed,
      dt,
      speedKmh,
      wpm,
      progressPct,
      rank,
      totalRacers,
      boosting,
      stalling,
      isRacing,
      hasRivalBehind,
    }) => {
      const speedRatio = isRacing ? Math.min(1, speedKmh / 320) : 0;
      const gear = isRacing && speedKmh > 3 ? Math.min(6, Math.max(1, Math.floor(speedKmh / 55) + 1)) : 0;

      // Subtle steering wheel vibration & slight road feel
      const steerAngle =
        Math.sin(elapsed * 2.1) * (0.03 + speedRatio * 0.055) +
        (stalling ? Math.sin(elapsed * 45) * 0.09 : 0);
      wheelPivot.rotation.z = THREE.MathUtils.damp(wheelPivot.rotation.z, steerAngle, 10, dt);

      // Animate gated manual gear shifter into exact H-pattern gear slot!
      const targetSlot = GEAR_POSITIONS[gear] || GEAR_POSITIONS[0];
      currentLeverX = THREE.MathUtils.damp(currentLeverX, targetSlot.x, 12, dt);
      currentLeverZ = THREE.MathUtils.damp(currentLeverZ, targetSlot.z, 12, dt);
      shaftPivot.rotation.z = -currentLeverX * 8.5;
      shaftPivot.rotation.x = currentLeverZ * 8.5;

      // 9 Live RPM shift LEDs
      const activeLeds = isRacing
        ? Math.min(9, Math.round(speedRatio * 9 + (boosting ? 1.5 : 0)))
        : 0;
      for (let i = 0; i < 9; i++) {
        rpmLedMats[i].color.setHex(i < activeLeds ? rpmBaseColors[i] : 0x1e293b);
      }

      // Refresh cluster + infotainment + live mirrors smoothly (~20 FPS throttle)
      if (elapsed - lastHudDraw > 0.05) {
        lastHudDraw = elapsed;
        drawCluster(speedKmh, gear || 1, wpm, boosting, isRacing, progressPct, rank, totalRacers);
        drawMirror(elapsed, speedRatio, hasRivalBehind);
      }
    },
    dispose: () => {
      clusterTex.dispose();
      infoTex.dispose();
      mirrorTex.dispose();
    },
  };
}
