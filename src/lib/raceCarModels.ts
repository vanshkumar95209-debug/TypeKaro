import * as THREE from 'three';
import { buildSportsCar3D, type SportsCarRig } from './threeEngine';
import { RACE_CAR_LOOKUP, type RaceCarId } from './raceCarCatalog';

interface WheelSpec {
  x: number;
  y: number;
  z: number;
  r: number;
  w: number;
  caliper?: boolean;
}

function attachWheels(
  group: THREE.Group,
  specs: WheelSpec[],
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  trimMat: THREE.Material,
  caliperMat: THREE.Material
): THREE.Object3D[] {
  const wheels: THREE.Object3D[] = [];
  specs.forEach(({ x, y, z, r, w, caliper = true }) => {
    const wPivot = new THREE.Group();
    wPivot.position.set(x, y, z);

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 22), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wPivot.add(tire);

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.65, r * 0.65, w + 0.02, 14),
      rimMat
    );
    rim.rotation.z = Math.PI / 2;
    wPivot.add(rim);

    // 6-spoke racing alloy pattern so wheel spin reads clearly
    for (let sp = 0; sp < 3; sp++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(w + 0.045, r * 1.18, r * 0.16), trimMat);
      spoke.rotation.x = (sp / 3) * Math.PI;
      wPivot.add(spoke);
    }

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.2, r * 0.2, w + 0.055, 10),
      caliperMat
    );
    hub.rotation.z = Math.PI / 2;
    wPivot.add(hub);

    group.add(wPivot);
    if (caliper) {
      const cal = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.72, r * 0.42, r * 0.34),
        caliperMat
      );
      cal.position.set(x, y + r * 0.2, z - 0.02);
      group.add(cal);
    }
    wheels.push(wPivot);
  });
  return wheels;
}

function attachExhausts(
  group: THREE.Group,
  positions: Array<[number, number, number]>,
  rimMat: THREE.Material,
  flameHex = 0xf59e0b
): THREE.Mesh[] {
  const flames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.16, 1.48, 12);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: flameHex,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  positions.forEach(([x, y, z]) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.105, 0.3, 14), rimMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(x, y, z);
    group.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(x, y, z + 0.85);
    flame.scale.set(0.001, 0.001, 0.001);
    group.add(flame);
    flames.push(flame);
  });
  return flames;
}

function addUnderglow(group: THREE.Group, hex: number | undefined, width = 1.85, len = 3.6) {
  if (!hex) return;
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(width, len),
    new THREE.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(0, 0.03, 0);
  group.add(glow);
}

function addContactShadow(group: THREE.Group, shadowTex: THREE.Texture, w = 2.9, l = 5.4) {
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(w, l),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.015;
  group.add(plane);
}

/**
 * Factory creating 10 distinct high-detail composite 3D PBR vehicle rigs.
 * All rigs share the exact SportsCarRig contract and sit flush at y = 0.
 */
export function buildRaceCar3D(
  carId: RaceCarId,
  bodyHex: string,
  stripeHex: string,
  shadowTex: THREE.Texture
): SportsCarRig {
  const spec = RACE_CAR_LOOKUP[carId] || RACE_CAR_LOOKUP.apex_gt;

  if (carId === 'apex_gt') {
    return buildSportsCar3D(bodyHex, stripeHex, shadowTex);
  }

  const group = new THREE.Group();
  addContactShadow(group, shadowTex, carId === 'truck_titan' ? 3.3 : 3.0, carId === 'f1_aero' ? 5.8 : 5.4);
  addUnderglow(group, spec.underglowHex);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(bodyHex),
    metalness: carId === 'solar_omega' || carId === 'cyber_wedge' ? 0.72 : 0.56,
    roughness: carId === 'solar_omega' ? 0.28 : 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(stripeHex),
    roughness: 0.28,
    metalness: 0.35,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x0f141e,
    roughness: 0.42,
    metalness: 0.5,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x091322,
    metalness: 0.85,
    roughness: 0.08,
    clearcoat: 1.0,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.9,
    metalness: 0.06,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.2,
    metalness: 0.92,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentHex),
    roughness: 0.32,
    metalness: 0.55,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfef3c7,
    emissiveIntensity: 2.8,
  });
  const brakeBar = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0xe11d48,
    emissiveIntensity: 1.8,
  });

  let wheels: THREE.Object3D[] = [];
  let flames: THREE.Mesh[] = [];

  if (carId === 'muscle_v8') {
    // Classic widebody V8 muscle car with exposed chrome supercharger blower
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.14, 4.35), carbonMat);
    base.position.set(0, 0.25, 0);
    group.add(base);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.5, 4.2), bodyMat);
    chassis.position.set(0, 0.54, 0);
    chassis.castShadow = true;
    group.add(chassis);

    // Dual broad racing stripes
    for (const sx of [-0.28, 0.28]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 4.18), trimMat);
      st.position.set(sx, 0.8, 0);
      group.add(st);
    }

    // Exposed V8 Supercharger blower sticking out of the hood
    const blower = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.28, 0.68), rimMat);
    blower.position.set(0, 0.9, -1.12);
    group.add(blower);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.18), caliperMat);
    intake.position.set(0, 0.96, -1.48);
    group.add(intake);

    // Squared muscle cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.42, 1.56), glassMat);
    cabin.position.set(0, 0.98, 0.35);
    group.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.09, 1.24), bodyMat);
    roof.position.set(0, 1.2, 0.4);
    group.add(roof);

    // Ducktail rear spoiler
    const duck = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.24, 0.18), trimMat);
    duck.position.set(0, 0.86, 2.02);
    duck.rotation.x = -0.38;
    group.add(duck);

    // Quad round muscle headlights + rear bar
    for (const hx of [-0.72, -0.44, 0.44, 0.72]) {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12), headlightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(hx, 0.54, -2.12);
      group.add(hl);
    }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.13, 0.1), brakeBar);
    tail.position.set(0, 0.6, 2.1);
    group.add(tail);

    flames = attachExhausts(group, [[-0.56, 0.3, 2.18], [0.56, 0.3, 2.18]], rimMat);
    wheels = attachWheels(
      group,
      [
        { x: -1.02, y: 0.35, z: -1.3, r: 0.35, w: 0.3 },
        { x: 1.02, y: 0.35, z: -1.3, r: 0.35, w: 0.3 },
        { x: -1.06, y: 0.4, z: 1.28, r: 0.4, w: 0.38 },
        { x: 1.06, y: 0.4, z: 1.28, r: 0.4, w: 0.38 },
      ],
      tireMat,
      rimMat,
      trimMat,
      caliperMat
    );
  } else if (carId === 'rally_rs') {
    // Wide-fender Group-B Rally hatch with 4 roof rally floodlights & tall box wing
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.56, 3.85), bodyMat);
    chassis.position.set(0, 0.58, 0.05);
    chassis.castShadow = true;
    group.add(chassis);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.14, 3.86), trimMat);
    stripe.position.set(0, 0.62, 0.05);
    group.add(stripe);

    // Tall hatchback cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.52, 2.1), glassMat);
    cabin.position.set(0, 1.08, 0.25);
    group.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 1.85), bodyMat);
    roof.position.set(0, 1.36, 0.3);
    group.add(roof);

    // Roof scoop + 4 rally pod lamps on front bumper/roof
    const rScoop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.54), carbonMat);
    rScoop.position.set(0, 1.44, -0.15);
    group.add(rScoop);
    for (const lx of [-0.52, -0.18, 0.18, 0.52]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 12), headlightMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(lx, 0.62, -1.92);
      group.add(pod);
      const roofPod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 10), headlightMat);
      roofPod.rotation.x = Math.PI / 2;
      roofPod.position.set(lx * 0.9, 1.42, -0.56);
      group.add(roofPod);
    }

    // Box rally rear wing
    const rWing = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.1, 0.44), trimMat);
    rWing.position.set(0, 1.38, 1.65);
    group.add(rWing);
    for (const sx of [-0.88, 0.88]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.48), bodyMat);
      plate.position.set(sx, 1.18, 1.62);
      group.add(plate);
      // Red mudflaps
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.06), caliperMat);
      flap.position.set(sx, 0.22, 1.72);
      group.add(flap);
    }

    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.14, 0.08), brakeBar);
    tail.position.set(0, 0.72, 1.98);
    group.add(tail);

    flames = attachExhausts(group, [[0.52, 0.28, 2.04]], rimMat, 0x38bdf8);
    wheels = attachWheels(
      group,
      [
        { x: -1.0, y: 0.36, z: -1.16, r: 0.36, w: 0.32 },
        { x: 1.0, y: 0.36, z: -1.16, r: 0.36, w: 0.32 },
        { x: -1.0, y: 0.36, z: 1.18, r: 0.36, w: 0.32 },
        { x: 1.0, y: 0.36, z: 1.18, r: 0.36, w: 0.32 },
      ],
      tireMat,
      rimMat,
      trimMat,
      caliperMat
    );
  } else if (carId === 'drift_jdm') {
    // Widebody JDM Drift spec with swan-neck GT wing, splitter & cyan glow
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.1, 4.48), carbonMat);
    splitter.position.set(0, 0.21, -0.04);
    group.add(splitter);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.44, 4.18), bodyMat);
    body.position.set(0, 0.48, 0);
    body.castShadow = true;
    group.add(body);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 1.24), carbonMat);
    hood.position.set(0, 0.71, -1.25);
    group.add(hood);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.38, 1.6), glassMat);
    cabin.position.set(0, 0.88, 0.16);
    group.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.08, 1.05), bodyMat);
    roof.position.set(0, 1.09, 0.22);
    group.add(roof);

    // Tall swan-neck drift wing
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.08, 0.48), carbonMat);
    wing.position.set(0, 1.38, 1.92);
    wing.rotation.x = 0.16;
    group.add(wing);
    for (const sx of [-0.52, 0.52]) {
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.2), trimMat);
      neck.position.set(sx, 1.05, 1.88);
      group.add(neck);
    }

    // Glowing side skirt neon rails
    const neonMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 2.3), neonMat);
      rail.position.set(side * 1.08, 0.23, 0);
      group.add(rail);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.12), headlightMat);
      hl.position.set(side * 0.6, 0.52, -2.12);
      group.add(hl);
    }

    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.12, 0.08), brakeBar);
    tail.position.set(0, 0.58, 2.1);
    group.add(tail);

    flames = attachExhausts(group, [[-0.58, 0.26, 2.18], [0.58, 0.26, 2.18]], rimMat, 0x22d3ee);
    wheels = attachWheels(
      group,
      [
        { x: -1.08, y: 0.34, z: -1.28, r: 0.34, w: 0.32 },
        { x: 1.08, y: 0.34, z: -1.28, r: 0.34, w: 0.32 },
        { x: -1.1, y: 0.36, z: 1.24, r: 0.36, w: 0.36 },
        { x: 1.1, y: 0.36, z: 1.24, r: 0.36, w: 0.36 },
      ],
      tireMat,
      rimMat,
      trimMat,
      caliperMat
    );
  } else if (carId === 'truck_titan') {
    // Raised Dakar Trophy Truck with rollcage, lightbar & huge off-road tires
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.26, 4.35), carbonMat);
    frame.position.set(0, 0.48, 0);
    group.add(frame);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.62, 4.2), bodyMat);
    body.position.set(0, 0.9, 0);
    body.castShadow = true;
    group.add(body);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.14, 4.22), trimMat);
    stripe.position.set(0, 0.96, 0);
    group.add(stripe);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.54, 1.56), glassMat);
    cab.position.set(0, 1.44, -0.32);
    group.add(cab);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.1, 1.4), bodyMat);
    roof.position.set(0, 1.72, -0.32);
    group.add(roof);

    // Roof LED floodlight bar
    const lbar = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.12, 0.18), headlightMat);
    lbar.position.set(0, 1.82, -0.92);
    group.add(lbar);

    // Rear bed roll cage bars + angled spare wheel
    for (const sx of [-0.74, 0.74]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.78, 8), rimMat);
      bar.rotation.x = Math.PI * 0.38;
      bar.position.set(sx, 1.44, 1.12);
      group.add(bar);
    }
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16), tireMat);
    spare.rotation.x = 0.55;
    spare.position.set(0, 1.32, 1.42);
    group.add(spare);

    for (const sx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.14), headlightMat);
      hl.position.set(sx, 0.96, -2.12);
      group.add(hl);
    }
    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.16, 0.08), brakeBar);
    tail.position.set(0, 0.98, 2.12);
    group.add(tail);

    flames = attachExhausts(group, [[-0.64, 0.54, 2.16], [0.64, 0.54, 2.16]], rimMat);
    wheels = attachWheels(
      group,
      [
        { x: -1.16, y: 0.48, z: -1.32, r: 0.48, w: 0.38 },
        { x: 1.16, y: 0.48, z: -1.32, r: 0.48, w: 0.38 },
        { x: -1.16, y: 0.48, z: 1.34, r: 0.48, w: 0.38 },
        { x: 1.16, y: 0.48, z: 1.34, r: 0.48, w: 0.38 },
      ],
      tireMat,
      rimMat,
      trimMat,
      caliperMat
    );
  } else if (carId === 'cyber_wedge') {
    // Angular cyberpunk wedge hypercar with full-width glowing lightbars & turbine rims
    const wedge = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.38, 4.46), bodyMat);
    wedge.position.set(0, 0.44, 0);
    wedge.castShadow = true;
    group.add(wedge);

    const roofSlope = new THREE.Mesh(new THREE.ConeGeometry(1.52, 2.6, 4), glassMat);
    roofSlope.rotation.y = Math.PI / 4;
    roofSlope.rotation.x = -Math.PI * 0.08;
    roofSlope.scale.set(1.15, 0.32, 1.35);
    roofSlope.position.set(0, 0.84, 0.25);
    group.add(roofSlope);

    // Full-width cyan neon front lightbar
    const frontLed = new THREE.Mesh(
      new THREE.BoxGeometry(2.04, 0.08, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    frontLed.position.set(0, 0.5, -2.24);
    group.add(frontLed);

    // Full-width glowing rear blade & twin cyber fins
    const rearBlade = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.09, 0.22), trimMat);
    rearBlade.position.set(0, 0.92, 2.08);
    group.add(rearBlade);
    for (const sx of [-1.02, 1.02]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 1.15), bodyMat);
      fin.position.set(sx, 0.78, 1.62);
      group.add(fin);
    }

    const tail = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.11, 0.09), brakeBar);
    tail.position.set(0, 0.54, 2.24);
    group.add(tail);

    flames = attachExhausts(group, [[-0.45, 0.34, 2.28], [0.45, 0.34, 2.28]], rimMat, 0x38bdf8);
    wheels = attachWheels(
      group,
      [
        { x: -1.04, y: 0.35, z: -1.35, r: 0.35, w: 0.3 },
        { x: 1.04, y: 0.35, z: -1.35, r: 0.35, w: 0.3 },
        { x: -1.08, y: 0.38, z: 1.32, r: 0.38, w: 0.36 },
        { x: 1.08, y: 0.38, z: 1.32, r: 0.38, w: 0.36 },
      ],
      tireMat,
      rimMat,
      trimMat,
      caliperMat
    );
  } else if (carId === 'lemans_lmp') {
    // Low-slung Le Mans LMP1 prototype with bubble canopy & giant dorsal shark fin
    const floor = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.12, 4.78), carbonMat);
    floor.position.set(0, 0.2, 0);
    group.add(floor);

    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.46, 3.85), bodyMat);
    tub.position.set(0, 0.48, -0.15);
    group.add(tub);

    // Sculpted wheel fenders left & right
    for (const sx of [-0.82, 0.82]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 4.32), bodyMat);
      pod.position.set(sx, 0.46, -0.02);
      pod.castShadow = true;
      group.add(pod);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.14), headlightMat);
      hl.position.set(sx, 0.56, -2.18);
      group.add(hl);
    }

    // Fighter-jet bubble canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 12), glassMat);
    canopy.scale.set(0.95, 0.68, 1.55);
    canopy.position.set(0, 0.78, -0.06);
    group.add(canopy);

    // Iconic LMP1 dorsal shark fin connecting into the massive rear wing
    const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 1.9), trimMat);
    sharkFin.position.set(0, 0.98, 1.24);
    group.add(sharkFin);

    const rearWing = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.08, 0.5), carbonMat);
    rearWing.position.set(0, 1.26, 2.15);
    group.add(rearWing);
    for (const sx of [-1.06, 1.06]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.64, 0.68), bodyMat);
      ep.position.set(sx, 1.02, 2.14);
      group.add(ep);
    }

    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.1, 0.08), brakeBar);
    tail.position.set(0, 0.54, 2.18);
    group.add(tail);

    flames = attachExhausts(group, [[-0.28, 0.36, 2.24], [0.28, 0.36, 2.24]], rimMat, 0x34d399);
    wheels = attachWheels(
      group,
      [
        { x: -1.04, y: 0.34, z: -1.42, r: 0.34, w: 0.32 },
        { x: 1.04, y: 0.34, z: -1.42, r: 0.34, w: 0.32 },
        { x: -1.06, y: 0.37, z: 1.38, r: 0.37, w: 0.38 },
        { x: 1.06, y: 0.37, z: 1.38, r: 0.37, w: 0.38 },
      ],
      tireMat,
      rimMat,
      trimMat,
      caliperMat
    );
  } else if (carId === 'f1_aero') {
    // True open-wheel Formula 1 racing car with wide front wing, halo & DRS rear wing
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 3.85), carbonMat);
    floor.position.set(0, 0.18, 0.2);
    group.add(floor);

    // Narrow aerodynamic monocoque nose cone
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 2.4), bodyMat);
    nose.position.set(0, 0.42, -1.25);
    nose.rotation.x = 0.08;
    group.add(nose);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.46, 2.4), bodyMat);
    chassis.position.set(0, 0.46, 0.52);
    chassis.castShadow = true;
    group.add(chassis);

    // Sculpted sidepods
    for (const sx of [-0.56, 0.56]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 1.8), bodyMat);
      pod.position.set(sx, 0.38, 0.48);
      group.add(pod);
      const podStripe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.09, 1.72), trimMat);
      podStripe.position.set(sx, 0.44, 0.48);
      group.add(podStripe);
      // Exposed front/rear carbon suspension wishbones
      for (const wz of [-1.48, 1.48]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.06, 0.09), carbonMat);
        arm.position.set(sx * 0.85, 0.34, wz);
        group.add(arm);
      }
    }

    // Wide multi-plane front aero wing
    const fWing = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.08, 0.52), carbonMat);
    fWing.position.set(0, 0.18, -2.35);
    group.add(fWing);
    const fFlap = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.07, 0.24), trimMat);
    fFlap.position.set(0, 0.28, -2.28);
    fFlap.rotation.x = 0.28;
    group.add(fFlap);

    // Cockpit opening, driver helmet, Titanium Halo & tall airbox
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), trimMat);
    helmet.position.set(0, 0.82, 0.05);
    group.add(helmet);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 8, 20, Math.PI), carbonMat);
    halo.rotation.x = Math.PI / 2 - 0.16;
    halo.position.set(0, 0.86, 0.05);
    group.add(halo);
    const airbox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.46, 0.92), bodyMat);
    airbox.position.set(0, 0.92, 0.72);
    group.add(airbox);

    // Tall DRS rear wing & rain light
    const rWing = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.1, 0.42), carbonMat);
    rWing.position.set(0, 1.18, 2.22);
    group.add(rWing);
    for (const sx of [-0.68, 0.68]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.54), bodyMat);
      ep.position.set(sx, 0.92, 2.22);
      group.add(ep);
    }
    const rainLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.1), brakeBar);
    rainLight.position.set(0, 0.44, 2.15);
    group.add(rainLight);

    flames = attachExhausts(group, [[0, 0.48, 2.02]], rimMat, 0xf59e0b);
    wheels = attachWheels(
      group,
      [
        { x: -1.08, y: 0.36, z: -1.48, r: 0.36, w: 0.34, caliper: false },
        { x: 1.08, y: 0.36, z: -1.48, r: 0.36, w: 0.34, caliper: false },
        { x: -1.1, y: 0.4, z: 1.48, r: 0.4, w: 0.46, caliper: false },
        { x: 1.1, y: 0.4, z: 1.48, r: 0.4, w: 0.46, caliper: false },
      ],
      tireMat,
      rimMat,
      trimMat,
      caliperMat
    );
  } else if (carId === 'hyper_jet') {
    // Exotic quad-wing hypercar with fighter canopy & triple plasma exhausts
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.4, 4.5), bodyMat);
    body.position.set(0, 0.44, 0);
    body.castShadow = true;
    group.add(body);

    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.7, 18, 12), glassMat);
    canopy.scale.set(0.95, 0.56, 1.5);
    canopy.position.set(0, 0.82, 0.05);
    group.add(canopy);

    // Swept aero haunches & twin vertical jet stabilizer fins
    for (const side of [-1, 1]) {
      const haunch = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 2.2), bodyMat);
      haunch.position.set(side * 0.92, 0.64, 0.9);
      group.add(haunch);
      const jetFin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.66, 0.92), trimMat);
      jetFin.position.set(side * 0.84, 1.04, 1.65);
      jetFin.rotation.z = side * -0.26;
      group.add(jetFin);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.16), headlightMat);
      hl.position.set(side * 0.68, 0.52, -2.24);
      group.add(hl);
    }

    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.08, 0.48), carbonMat);
    wing.position.set(0, 1.32, 2.02);
    group.add(wing);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.12, 0.09), brakeBar);
    tail.position.set(0, 0.58, 2.26);
    group.add(tail);

    flames = attachExhausts(
      group,
      [[-0.28, 0.42, 2.3], [0, 0.48, 2.34], [0.28, 0.42, 2.3]],
      rimMat,
      0xa855f7
    );
    wheels = attachWheels(
      group,
      [
        { x: -1.06, y: 0.35, z: -1.36, r: 0.35, w: 0.32 },
        { x: 1.06, y: 0.35, z: -1.36, r: 0.35, w: 0.32 },
        { x: -1.1, y: 0.38, z: 1.34, r: 0.38, w: 0.38 },
        { x: 1.1, y: 0.38, z: 1.34, r: 0.38, w: 0.38 },
      ],
      tireMat,
      rimMat,
      trimMat,
      caliperMat
    );
  } else {
    // 'solar_omega' — Ultimate faceted stealth hyper-prototype with golden trim & quad thrusters
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.16, 4.78), carbonMat);
    base.position.set(0, 0.22, 0);
    group.add(base);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.42, 4.6), bodyMat);
    body.position.set(0, 0.48, 0);
    body.castShadow = true;
    group.add(body);

    const goldLine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 4.66), trimMat);
    goldLine.position.set(0, 0.71, 0);
    group.add(goldLine);

    // Faceted stealth glass dome
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.92, 0.44, 6), glassMat);
    dome.scale.set(1.0, 1.0, 1.6);
    dome.position.set(0, 0.88, 0.08);
    group.add(dome);

    // Twin hovering side aero diffusers + golden rim highlights
    for (const side of [-1, 1]) {
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 3.2), carbonMat);
      winglet.position.set(side * 1.18, 0.36, 0.18);
      group.add(winglet);
      const glowRail = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.08, 2.95),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      );
      glowRail.position.set(side * 1.31, 0.36, 0.18);
      group.add(glowRail);
      const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 1.0), bodyMat);
      tailFin.position.set(side * 1.02, 1.0, 1.72);
      tailFin.rotation.z = side * -0.18;
      group.add(tailFin);
      const hl = new THREE.Mesh(
        new THREE.BoxGeometry(0.54, 0.09, 0.16),
        new THREE.MeshBasicMaterial({ color: 0xfde047 })
      );
      hl.position.set(side * 0.68, 0.5, -2.32);
      group.add(hl);
    }

    const megaWing = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.09, 0.56), trimMat);
    megaWing.position.set(0, 1.34, 2.15);
    group.add(megaWing);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.13, 0.09), brakeBar);
    tail.position.set(0, 0.6, 2.32);
    group.add(tail);

    flames = attachExhausts(
      group,
      [
        [-0.62, 0.38, 2.34],
        [-0.22, 0.42, 2.38],
        [0.22, 0.42, 2.38],
        [0.62, 0.38, 2.34],
      ],
      rimMat,
      0xfbbf24
    );
    wheels = attachWheels(
      group,
      [
        { x: -1.1, y: 0.36, z: -1.42, r: 0.36, w: 0.34 },
        { x: 1.1, y: 0.36, z: -1.42, r: 0.36, w: 0.34 },
        { x: -1.14, y: 0.4, z: 1.4, r: 0.4, w: 0.4 },
        { x: 1.14, y: 0.4, z: 1.4, r: 0.4, w: 0.4 },
      ],
      tireMat,
      rimMat,
      trimMat,
      caliperMat
    );
  }

  const setColor = (hex: string, nextTrimHex: string) => {
    bodyMat.color.set(hex);
    trimMat.color.set(nextTrimHex);
  };

  return { group, wheels, flames, brakeBar, bodyMat, setColor };
}
