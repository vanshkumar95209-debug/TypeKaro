import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Camera } from 'lucide-react';
import { CAR_PALETTES, type CarColor } from '../types/game';
import {
  buildSportsCar3D,
  createAsphaltTrackTexture,
  createCheckerFinishTexture,
  createContactShadowTexture,
  createCurbTexture,
  createStudioContext,
  projectWorldToScreen,
  type SportsCarRig,
} from '../lib/threeEngine';

export interface TrackRacer {
  id: string;
  name: string;
  carColor: CarColor;
  progress: number; // 0 to 100
  wpm: number;
  isPlayer?: boolean;
  boosting?: boolean;
  stalling?: boolean;
  finishRank?: number | null;
}

interface RaceTrackCanvasProps {
  racers: TrackRacer[];
  isRacing: boolean;
  speedKmh: number;
}

type CamMode = 'chase' | 'broadcast';

interface Spark3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface Confetti3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
}

const TRACK_START_Z = 10;
const TRACK_END_Z = -190;
const TRACK_LENGTH = TRACK_START_Z - TRACK_END_Z; // 200 world units

const _labelWorldPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();

export const RaceTrackCanvas: React.FC<RaceTrackCanvasProps> = ({
  racers,
  isRacing,
  speedKmh,
}) => {
  const [camMode, setCamMode] = useState<CamMode>('chase');
  const mountRef = useRef<HTMLDivElement | null>(null);
  const racersRef = useRef(racers);
  const isRacingRef = useRef(isRacing);
  const speedRef = useRef(speedKmh);
  const camModeRef = useRef<CamMode>('chase');
  const labelElsRef = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    racersRef.current = racers;
  }, [racers]);

  useEffect(() => {
    isRacingRef.current = isRacing;
  }, [isRacing]);

  useEffect(() => {
    speedRef.current = speedKmh;
  }, [speedKmh]);

  useEffect(() => {
    camModeRef.current = camMode;
  }, [camMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const studio = createStudioContext(container, {
      backgroundColor: 0x090f1d,
      fogColor: 0x090f1d,
      fogDensity: 0.0085,
      exposure: 1.18,
    });
    const { renderer, scene, isSoftwareGl } = studio;

    const initW = Math.max(320, container.clientWidth);
    const initH = Math.max(260, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(56, initW / initH, 0.4, 340);
    camera.position.set(0, 5.2, TRACK_START_Z + 11);

    // Warm/cool 3-point stadium lighting rig
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1db, 2.2);
    keyLight.position.set(22, 34, 20);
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

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.95);
    rimLight.position.set(-20, 14, -40);
    scene.add(rimLight);

    // Dynamic headlight ground glow pool moving ahead of the player car
    const headlightPool = new THREE.PointLight(0xfef3c7, 2.2, 24);
    headlightPool.position.set(0, 1.4, TRACK_START_Z - 6);
    scene.add(headlightPool);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createContactShadowTexture();
    const asphaltTex = createAsphaltTrackTexture(4, maxAniso);
    asphaltTex.repeat.set(1, 28);
    const curbTex = createCurbTexture(maxAniso);
    curbTex.repeat.set(1, 36);
    const checkerTex = createCheckerFinishTexture(maxAniso);
    checkerTex.repeat.set(3, 1);

    // Wide surrounding night-circuit terrain apron (extends to horizon fog)
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 420),
      new THREE.MeshStandardMaterial({
        color: 0x0d1524,
        roughness: 0.95,
        metalness: 0.05,
      })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(0, -0.04, -100);
    outerGround.receiveShadow = true;
    scene.add(outerGround);

    // Main 4-lane wet-sheen racing asphalt (width = 16 units, 4 lanes of 4 units)
    const trackWidth = 16;
    const roadMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(trackWidth, TRACK_LENGTH + 90),
      new THREE.MeshStandardMaterial({
        map: asphaltTex,
        roughness: 0.42,
        metalness: 0.16,
      })
    );
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0, -90);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    // Beveled FIA 3D Red/White Curbs + Metallic Guardrails
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.55,
      metalness: 0.1,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.85,
      roughness: 0.3,
    });
    const ledCrimsonMat = new THREE.MeshBasicMaterial({ color: 0xe11d48 });
    const ledAmberMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.14, TRACK_LENGTH + 90),
        curbMat
      );
      curb.position.set(side * (trackWidth / 2 + 0.45), 0.05, -90);
      curb.receiveShadow = true;
      scene.add(curb);

      // Guardrail beam
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.72, TRACK_LENGTH + 90),
        railMat
      );
      rail.position.set(side * (trackWidth / 2 + 1.9), 0.48, -90);
      scene.add(rail);

      // Illuminated LED accent ribbon along barrier wall
      const ledStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.1, TRACK_LENGTH + 90),
        side === -1 ? ledCrimsonMat : ledAmberMat
      );
      ledStrip.position.set(side * (trackWidth / 2 + 1.72), 0.62, -90);
      scene.add(ledStrip);
    }

    // Starting line & Checkered Finish Strip + 3D Finish Gantry Arch
    const startStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(trackWidth, 0.7),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, polygonOffset: true, polygonOffsetFactor: -1 })
    );
    startStrip.rotation.x = -Math.PI / 2;
    startStrip.position.set(0, 0.02, TRACK_START_Z - 2.2);
    scene.add(startStrip);

    const finishStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(trackWidth, 3.2),
      new THREE.MeshBasicMaterial({ map: checkerTex, polygonOffset: true, polygonOffsetFactor: -1 })
    );
    finishStrip.rotation.x = -Math.PI / 2;
    finishStrip.position.set(0, 0.02, TRACK_END_Z);
    scene.add(finishStrip);

    // 3D Finish Arch Structure
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, TRACK_END_Z);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.75,
      roughness: 0.3,
    });
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.2, 1.1), pillarMat);
      pillar.position.set(side * (trackWidth / 2 + 1.2), 4.1, 0);
      pillar.castShadow = true;
      archGroup.add(pillar);
    }
    const crossBeam = new THREE.Mesh(
      new THREE.BoxGeometry(trackWidth + 3.6, 1.5, 1.3),
      pillarMat
    );
    crossBeam.position.set(0, 7.8, 0);
    archGroup.add(crossBeam);

    const archBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(trackWidth + 1.8, 0.85),
      new THREE.MeshBasicMaterial({ map: checkerTex })
    );
    archBanner.position.set(0, 7.8, 0.68);
    archGroup.add(archBanner);

    const archGlow = new THREE.Mesh(
      new THREE.BoxGeometry(trackWidth + 3.2, 0.14, 1.35),
      ledCrimsonMat
    );
    archGlow.position.set(0, 7.0, 0);
    archGroup.add(archGlow);
    scene.add(archGroup);

    // Instanced Stadium Floodlight Towers + Overhead Gantry Arches along circuit
    const poleCount = 24;
    const poleGeo = new THREE.CylinderGeometry(0.16, 0.22, 9.5, 8);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.78,
      roughness: 0.35,
    });
    const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);
    const lampGeo = new THREE.BoxGeometry(1.6, 0.25, 0.65);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const lampsInst = new THREE.InstancedMesh(lampGeo, lampMat, poleCount);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < poleCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = TRACK_START_Z + 12 - Math.floor(i / 2) * 19;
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
    scene.add(polesInst);
    scene.add(lampsInst);

    // Distant 3D City Skyline Towers & Natural Horizon Mountains (Instanced)
    const bldgCount = 56;
    const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
    const bldgMat = new THREE.MeshStandardMaterial({
      color: 0x162137,
      roughness: 0.72,
      metalness: 0.25,
    });
    const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);
    const winColor = new THREE.Color();
    for (let i = 0; i < bldgCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = 20 + ((i * 17) % 34);
      const h = 10 + ((i * 23) % 34);
      const w = 5 + ((i * 7) % 8);
      const d = 5 + ((i * 11) % 9);
      const z = 25 - (i / bldgCount) * 260;
      dummy.position.set(side * dist, h / 2 - 0.1, z);
      dummy.scale.set(w, h, d);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      bldgInst.setMatrixAt(i, dummy.matrix);

      winColor.setHSL(0.61 + (i % 5) * 0.015, 0.32, 0.12 + (i % 4) * 0.025);
      bldgInst.setColorAt(i, winColor);
    }
    bldgInst.computeBoundingSphere();
    scene.add(bldgInst);

    // Dynamic Car Rigs Pool (keyed by racer.id) with smooth forward velocity state
    const carRigs = new Map<
      string,
      { rig: SportsCarRig; colorKey: CarColor; z: number; velZ: number }
    >();
    const sparks: Spark3D[] = [];
    const confetti: Confetti3D[] = [];
    const celebrated = new Set<string>();

    const sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.45);
    const sparkMatA = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const sparkMatB = new THREE.MeshBasicMaterial({ color: 0xfde68a });

    const confGeo = new THREE.BoxGeometry(0.28, 0.04, 0.16);
    const confMats = [0xe11d48, 0xf59e0b, 0x10b981, 0x38bdf8, 0xf8fafc].map(
      (c) => new THREE.MeshBasicMaterial({ color: c })
    );

    const handleResize = () => {
      const { width, height } = studio.resize();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    let smoothedPlayerZ = TRACK_START_Z;
    let smoothedPlayerX = -6;
    let smoothedFov = 56;

    studio.startLoop((dt, elapsed) => {
      const list = racersRef.current;
      const laneCount = Math.max(1, list.length);
      const laneStep = trackWidth / Math.max(2, laneCount);

      if (list.length > 0 && list.every((r) => r.progress < 5)) {
        celebrated.clear();
      }

      // Sync car rigs with current racers
      const activeIds = new Set<string>();
      let playerTargetX = 0;
      let playerTargetZ = TRACK_START_Z;
      let playerBoosting = false;
      let playerStalling = false;

      const rectW = Math.max(300, container.clientWidth);
      const rectH = Math.max(240, container.clientHeight);

      list.forEach((racer, idx) => {
        activeIds.add(racer.id);
        const palette = CAR_PALETTES[racer.carColor] || CAR_PALETTES.crimson;
        let entry = carRigs.get(racer.id);
        if (!entry) {
          const rig = buildSportsCar3D(palette.body, palette.stripe, shadowTex);
          scene.add(rig.group);
          const initZ =
            TRACK_START_Z - (Math.max(0, Math.min(100, racer.progress)) / 100) * TRACK_LENGTH;
          entry = { rig, colorKey: racer.carColor, z: initZ, velZ: 0 };
          carRigs.set(racer.id, entry);
        } else if (entry.colorKey !== racer.carColor) {
          entry.rig.setColor(palette.body, palette.stripe);
          entry.colorKey = racer.carColor;
        }

        const laneX =
          laneCount === 1
            ? 0
            : -trackWidth / 2 + laneStep * (idx + 0.5);
        const clampedProg = Math.max(0, Math.min(100, racer.progress));
        const targetZ = TRACK_START_Z - (clampedProg / 100) * TRACK_LENGTH;

        // Clean instant reset when a new race starts (progress returned to 0)
        if (clampedProg < 0.5 && entry.z < TRACK_START_Z - 2) {
          entry.z = TRACK_START_Z;
          entry.velZ = 0;
        } else {
          // Smooth velocity-driven forward running physics (zero jumping/teleporting)
          const distAhead = entry.z - targetZ;
          const desiredSpeed = distAhead > 0.01 ? Math.min(54, distAhead * 4.8) : 0;
          entry.velZ = THREE.MathUtils.damp(entry.velZ, desiredSpeed, 8.5, dt);
          if (distAhead > 0) {
            const step = Math.min(distAhead, entry.velZ * dt);
            entry.z -= step;
          } else if (distAhead < -0.5) {
            entry.z = THREE.MathUtils.damp(entry.z, targetZ, 6, dt);
            entry.velZ = 0;
          }
        }

        const carGroup = entry.rig.group;
        const actualSpeed = Math.max(0, entry.velZ);
        // Subtle aerodynamic squat on acceleration / nose dive on typo brake; tires planted at y = 0
        const targetPitch = racer.stalling
          ? -0.022
          : actualSpeed > 3
            ? Math.min(0.018, actualSpeed * 0.0012)
            : 0;

        carGroup.position.set(laneX, 0, entry.z);
        carGroup.rotation.x = THREE.MathUtils.damp(carGroup.rotation.x, targetPitch, 7, dt);

        // True ground-locked wheel rolling rotation directly matching car forward motion
        const wheelSpin = (actualSpeed / 0.35) * dt;
        for (const w of entry.rig.wheels) {
          w.rotation.x -= wheelSpin;
        }

        // Animate twin nitro exhaust flames & brake light bar
        const showFlame = Boolean(
          actualSpeed > 2.5 &&
            (racer.boosting || (isRacingRef.current && racer.wpm >= 45 && racer.progress < 100))
        );
        const flameLen = showFlame
          ? (racer.boosting ? 1.35 : 0.72) + Math.sin(elapsed * 42 + idx) * 0.18
          : 0.001;
        for (const fl of entry.rig.flames) {
          fl.scale.set(showFlame ? 1 : 0.001, showFlame ? 1 : 0.001, flameLen);
        }
        entry.rig.brakeBar.emissiveIntensity = racer.stalling ? 4.2 : 1.3;

        // Emit 3D exhaust sparks on boost
        if (showFlame && Math.random() < 0.45 && sparks.length < 48) {
          const spMesh = new THREE.Mesh(sparkGeo, Math.random() > 0.5 ? sparkMatA : sparkMatB);
          spMesh.position.set(laneX + (Math.random() - 0.5) * 0.9, 0.36, entry.z + 2.2);
          scene.add(spMesh);
          sparks.push({
            mesh: spMesh,
            vx: (Math.random() - 0.5) * 2.4,
            vy: 0.8 + Math.random() * 1.8,
            vz: 8 + Math.random() * 8,
            life: 0.45 + Math.random() * 0.25,
          });
        }

        // Trigger 3D confetti burst when crossing finish line
        if (racer.progress >= 100 && !celebrated.has(racer.id)) {
          celebrated.add(racer.id);
          for (let c = 0; c < 24; c++) {
            const cm = new THREE.Mesh(confGeo, confMats[c % confMats.length]);
            cm.position.set(laneX + (Math.random() - 0.5) * 3, 2.2 + Math.random() * 2, TRACK_END_Z);
            scene.add(cm);
            confetti.push({
              mesh: cm,
              vx: (Math.random() - 0.5) * 8,
              vy: 3 + Math.random() * 5,
              vz: (Math.random() - 0.5) * 6,
              rx: (Math.random() - 0.5) * 9,
              ry: (Math.random() - 0.5) * 9,
              life: 1.6 + Math.random() * 0.6,
            });
          }
        }

        if (racer.isPlayer) {
          playerTargetX = laneX;
          playerTargetZ = entry.z;
          playerBoosting = Boolean(racer.boosting);
          playerStalling = Boolean(racer.stalling);
        }
      });

      // Remove stale cars if room players changed
      for (const [id, entry] of carRigs.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(entry.rig.group);
          carRigs.delete(id);
        }
      }

      // Smooth cinematic camera choreography (Chase 3D vs Broadcast 3D)
      smoothedPlayerZ = THREE.MathUtils.damp(smoothedPlayerZ, playerTargetZ, 5.5, dt);
      smoothedPlayerX = THREE.MathUtils.damp(smoothedPlayerX, playerTargetX, 4.5, dt);

      const speedRatio = isRacingRef.current ? Math.min(1, speedRef.current / 280) : 0;
      const targetFov =
        camModeRef.current === 'chase'
          ? 54 + speedRatio * 13 + (playerBoosting ? 4 : 0)
          : 46 + speedRatio * 5;
      smoothedFov = THREE.MathUtils.damp(smoothedFov, targetFov, 5, dt);
      if (Math.abs(camera.fov - smoothedFov) > 0.05) {
        camera.fov = smoothedFov;
        camera.updateProjectionMatrix();
      }

      const shakeAmt = playerStalling ? 0.06 : 0;
      const sx = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;
      const sy = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;

      if (camModeRef.current === 'chase') {
        _camDesired.set(
          smoothedPlayerX * 0.55 + sx,
          4.5 + sy,
          smoothedPlayerZ + 10.6 - speedRatio * 0.9
        );
        _camTarget.set(smoothedPlayerX * 0.35, 1.05, smoothedPlayerZ - 14);
      } else {
        _camDesired.set(16 + sx, 11.5 + sy, smoothedPlayerZ + 9.5);
        _camTarget.set(0, 0.8, smoothedPlayerZ - 9);
      }

      camera.position.lerp(_camDesired, 1 - Math.exp(-6.5 * dt));
      camera.lookAt(_camTarget);

      // Keep headlight glow & shadow frustum riding smoothly with the player car
      headlightPool.position.set(smoothedPlayerX, 1.35, smoothedPlayerZ - 6.5);
      keyLight.position.set(22, 34, smoothedPlayerZ + 22);
      keyLight.target.position.set(0, 0, smoothedPlayerZ - 8);
      keyLight.target.updateMatrixWorld();

      // Update 3D sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life -= dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.vy -= 6 * dt;
        sp.mesh.scale.setScalar(Math.max(0.01, sp.life * 1.8));
        if (sp.life <= 0) {
          scene.remove(sp.mesh);
          sparks.splice(i, 1);
        }
      }

      // Update 3D confetti
      for (let i = confetti.length - 1; i >= 0; i--) {
        const cf = confetti[i];
        cf.life -= dt;
        cf.mesh.position.x += cf.vx * dt;
        cf.mesh.position.y += cf.vy * dt;
        cf.mesh.position.z += cf.vz * dt;
        cf.vy -= 5.8 * dt;
        cf.mesh.rotation.x += cf.rx * dt;
        cf.mesh.rotation.y += cf.ry * dt;
        if (cf.life <= 0 || cf.mesh.position.y < 0.05) {
          scene.remove(cf.mesh);
          confetti.splice(i, 1);
        }
      }

      renderer.render(scene, camera);

      // Project crisp DOM nameplates directly onto each car's 3D position (zero React re-renders)
      list.forEach((racer) => {
        const el = labelElsRef.current[racer.id];
        const entry = carRigs.get(racer.id);
        if (!el || !entry) return;
        _labelWorldPos.set(entry.rig.group.position.x, 2.05, entry.rig.group.position.z);
        const proj = projectWorldToScreen(_labelWorldPos, camera, rectW, rectH);
        if (proj.visible && proj.x > -40 && proj.x < rectW + 40 && proj.y > 6 && proj.y < rectH - 6) {
          el.style.opacity = '1';
          el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
        } else {
          el.style.opacity = '0';
        }
      });
    });

    return () => {
      resizeObs.disconnect();
      studio.dispose();
    };
  }, []);

  return (
    <div className="relative w-full h-[290px] sm:h-[330px] rounded-xl overflow-hidden border border-slate-800/90 bg-[#090F1D] shadow-[0_14px_40px_rgba(0,0,0,0.5)]">
      {/* Dedicated empty Three.js WebGL mount container */}
      <div
        ref={mountRef}
        className="w-full h-full"
        aria-label="Live 3D Grand Prix typing race circuit"
      />

      {/* Semantic DOM projected racer nameplates (zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {racers.map((r) => (
          <div
            key={r.id}
            ref={(el) => {
              labelElsRef.current[r.id] = el;
            }}
            style={{ opacity: 0 }}
            className={`absolute top-0 left-0 px-2 py-0.5 rounded text-[11px] font-mono-tabular whitespace-nowrap border ${
              r.isPlayer
                ? 'bg-[#0B0F17]/90 border-[#E11D48] text-white font-semibold'
                : 'bg-[#0B0F17]/80 border-slate-700/80 text-slate-300'
            }`}
          >
            <span>{r.isPlayer ? `${r.name} (You)` : r.name}</span>
            <span className="mx-1.5 text-slate-500">·</span>
            <span className={r.finishRank ? 'text-amber-400 font-bold' : r.isPlayer ? 'text-[#FB7185]' : 'text-slate-400'}>
              {r.finishRank ? `#${r.finishRank}` : `${r.wpm} WPM`}
            </span>
          </div>
        ))}
      </div>

      {/* Discreet 3D Camera View Toggle */}
      <button
        type="button"
        onClick={() => setCamMode((m) => (m === 'chase' ? 'broadcast' : 'chase'))}
        className="absolute top-3 right-3 z-20 px-2.5 py-1.5 rounded-lg bg-[#0B0F17]/90 border border-slate-700/80 hover:border-slate-500 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
        title="Switch 3D Camera Angle"
      >
        <Camera className="w-3.5 h-3.5 text-[#FB7185]" />
        <span>{camMode === 'chase' ? 'Chase 3D' : 'Broadcast 3D'}</span>
      </button>
    </div>
  );
};
