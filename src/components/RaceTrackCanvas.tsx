import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Camera } from 'lucide-react';
import { CAR_PALETTES, type CarColor } from '../types/game';
import { buildRealisticCockpit } from '../lib/cockpitBuilder';
import { type RaceCarId } from '../lib/raceCarCatalog';
import { buildRaceCar3D } from '../lib/raceCarModels';
import { buildRaceMapEnvironment, RACE_MAP_LOOKUP, type RaceMapId } from '../lib/raceMaps';
import {
  createContactShadowTexture,
  createStudioContext,
  projectWorldToScreen,
  type SportsCarRig,
} from '../lib/threeEngine';

export interface TrackRacer {
  id: string;
  name: string;
  carColor: CarColor;
  carModelId?: RaceCarId;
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
  mapId?: RaceMapId;
}

type CamMode = 'chase' | 'cockpit' | 'broadcast';

const CAM_LABELS: Record<CamMode, string> = {
  chase: 'Chase 3D',
  cockpit: 'Cockpit',
  broadcast: 'Broadcast 3D',
};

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
  mapId = 'city',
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

    const mapMeta = RACE_MAP_LOOKUP[mapId] || RACE_MAP_LOOKUP.city;
    const studio = createStudioContext(container, {
      backgroundColor: mapMeta.bgHex,
      fogColor: mapMeta.fogHex,
      fogDensity: mapMeta.fogDensity,
      exposure: mapMeta.exposure,
    });
    const { renderer, scene, isSoftwareGl } = studio;

    const initW = Math.max(320, container.clientWidth);
    const initH = Math.max(260, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(56, initW / initH, 0.1, 380);
    camera.position.set(0, 5.2, TRACK_START_Z + 11);
    scene.add(camera);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createContactShadowTexture();
    const trackWidth = 16;

    // Build selected 3D biome map (City / Forest / Ice / Space / Moon / Sun)
    const builtMap = buildRaceMapEnvironment(
      mapId,
      scene,
      isSoftwareGl,
      maxAniso,
      trackWidth,
      TRACK_START_Z,
      TRACK_END_Z
    );

    // Dynamic headlight ground glow pool moving ahead of the player car
    const headlightPool = new THREE.PointLight(0xfef3c7, mapId === 'sun' ? 1.4 : 2.3, 26);
    headlightPool.position.set(0, 1.4, TRACK_START_Z - 6);
    scene.add(headlightPool);

    // Dual soft additive headlight beam cones projecting ahead of the player car (chase/broadcast)
    const beamGroup = new THREE.Group();
    const beamGeo = new THREE.ConeGeometry(1.65, 11.5, 16, 1, true);
    beamGeo.translate(0, -5.75, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: mapId === 'space' ? 0xbae6fd : mapId === 'ice' ? 0xe0f2fe : 0xfef3c7,
      transparent: true,
      opacity: mapId === 'forest' ? 0.065 : mapId === 'sun' ? 0.055 : 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const bx of [-0.62, 0.62]) {
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.set(bx, 0.42, -2.0);
      beamGroup.add(beam);
    }
    scene.add(beamGroup);

    // Biome-aware ambient/speed particles (snowflakes, fireflies, embers, stars, dust, speed lines)
    const pCfg = builtMap.particleCfg;
    const streakCount = 110;
    const streakPos = new Float32Array(streakCount * 3);
    for (let i = 0; i < streakCount; i++) {
      streakPos[i * 3] = (Math.random() - 0.5) * 32;
      streakPos[i * 3 + 1] = 0.4 + Math.random() * 9.5;
      streakPos[i * 3 + 2] = TRACK_START_Z - Math.random() * 68;
    }
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
    const streakMat = new THREE.PointsMaterial({
      color: pCfg.color,
      size: pCfg.size,
      transparent: true,
      opacity: pCfg.opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const speedStreaks = new THREE.Points(streakGeo, streakMat);
    scene.add(speedStreaks);

    // Realistic GT Supercar Cockpit Rig (with live gauges, animated gated gear shifter & 3 mirrors)
    const cockpit = buildRealisticCockpit(mapId);
    camera.add(cockpit.group);
    let lastCockpitColor: CarColor | null = null;

    // Dynamic Car Rigs Pool (keyed by racer.id)
    const carRigs = new Map<
      string,
      { rig: SportsCarRig; colorKey: CarColor; modelId: RaceCarId; z: number; velZ: number }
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

      const activeIds = new Set<string>();
      let playerTargetX = 0;
      let playerTargetZ = TRACK_START_Z;
      let playerBoosting = false;
      let playerStalling = false;
      let playerProgress = 0;
      let playerWpm = 0;
      let playerColor: CarColor = 'crimson';
      let hasRivalBehind = false;

      const rectW = Math.max(300, container.clientWidth);
      const rectH = Math.max(240, container.clientHeight);

      list.forEach((racer, idx) => {
        activeIds.add(racer.id);
        const palette = CAR_PALETTES[racer.carColor] || CAR_PALETTES.crimson;
        const desiredModel: RaceCarId = racer.carModelId || 'apex_gt';
        let entry = carRigs.get(racer.id);
        if (entry && entry.modelId !== desiredModel) {
          scene.remove(entry.rig.group);
          carRigs.delete(racer.id);
          entry = undefined;
        }
        if (!entry) {
          const rig = buildRaceCar3D(desiredModel, palette.body, palette.stripe, shadowTex);
          scene.add(rig.group);
          const initZ =
            TRACK_START_Z - (Math.max(0, Math.min(100, racer.progress)) / 100) * TRACK_LENGTH;
          entry = { rig, colorKey: racer.carColor, modelId: desiredModel, z: initZ, velZ: 0 };
          carRigs.set(racer.id, entry);
        } else if (entry.colorKey !== racer.carColor) {
          entry.rig.setColor(palette.body, palette.stripe);
          entry.colorKey = racer.carColor;
        }

        const laneX =
          laneCount === 1 ? 0 : -trackWidth / 2 + laneStep * (idx + 0.5);
        const clampedProg = Math.max(0, Math.min(100, racer.progress));
        const targetZ = TRACK_START_Z - (clampedProg / 100) * TRACK_LENGTH;

        if (clampedProg < 0.5 && entry.z < TRACK_START_Z - 2) {
          entry.z = TRACK_START_Z;
          entry.velZ = 0;
        } else {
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
        const targetPitch = racer.stalling
          ? -0.022
          : actualSpeed > 3
            ? Math.min(0.018, actualSpeed * 0.0012)
            : 0;

        carGroup.position.set(laneX, 0, entry.z);
        carGroup.rotation.x = THREE.MathUtils.damp(carGroup.rotation.x, targetPitch, 7, dt);

        const wheelSpin = (actualSpeed / 0.35) * dt;
        for (const w of entry.rig.wheels) {
          w.rotation.x -= wheelSpin;
        }

        const showFlame = Boolean(
          actualSpeed > 2.5 &&
            (racer.boosting || (isRacingRef.current && racer.wpm >= 45 && racer.progress < 100))
        );
        const flameLen = showFlame
          ? (racer.boosting ? 1.38 : 0.74) + Math.sin(elapsed * 42 + idx) * 0.18
          : 0.001;
        for (const fl of entry.rig.flames) {
          fl.scale.set(showFlame ? 1 : 0.001, showFlame ? 1 : 0.001, flameLen);
        }
        entry.rig.brakeBar.emissiveIntensity = racer.stalling ? 4.2 : 1.3;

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
          playerProgress = clampedProg;
          playerWpm = racer.wpm;
          playerColor = racer.carColor;
          entry.rig.group.visible = camModeRef.current !== 'cockpit';
        } else {
          entry.rig.group.visible = true;
        }
      });

      const playerRankNow =
        list.filter((r) => !r.isPlayer && r.progress > playerProgress).length + 1;
      hasRivalBehind = list.some((r) => !r.isPlayer && r.progress <= playerProgress);

      if (lastCockpitColor !== playerColor) {
        lastCockpitColor = playerColor;
        const pal = CAR_PALETTES[playerColor] || CAR_PALETTES.crimson;
        cockpit.setCarColor(pal.body, pal.stripe);
      }

      for (const [id, entry] of carRigs.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(entry.rig.group);
          carRigs.delete(id);
        }
      }

      smoothedPlayerZ = THREE.MathUtils.damp(smoothedPlayerZ, playerTargetZ, 5.5, dt);
      smoothedPlayerX = THREE.MathUtils.damp(smoothedPlayerX, playerTargetX, 4.5, dt);

      const speedRatio = isRacingRef.current ? Math.min(1, speedRef.current / 300) : 0;
      const inCockpit = camModeRef.current === 'cockpit';
      const targetFov = inCockpit
        ? 66 + speedRatio * 11 + (playerBoosting ? 5 : 0)
        : camModeRef.current === 'chase'
          ? 54 + speedRatio * 13 + (playerBoosting ? 4 : 0)
          : 46 + speedRatio * 5;
      smoothedFov = THREE.MathUtils.damp(smoothedFov, targetFov, 5, dt);
      if (Math.abs(camera.fov - smoothedFov) > 0.05) {
        camera.fov = smoothedFov;
        camera.updateProjectionMatrix();
      }

      const shakeAmt = playerStalling ? 0.05 : playerBoosting ? 0.012 : 0;
      const sx = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;
      const sy = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt : 0;

      cockpit.group.visible = inCockpit;
      if (inCockpit) {
        camera.position.set(
          smoothedPlayerX + sx * 0.4,
          1.16 + sy * 0.35 + Math.sin(elapsed * 22) * speedRatio * 0.006,
          smoothedPlayerZ - 0.14
        );
        camera.lookAt(smoothedPlayerX * 0.97, 1.03 + sy * 0.25, smoothedPlayerZ - 42);

        cockpit.update({
          elapsed,
          dt,
          speedKmh: speedRef.current,
          wpm: playerWpm,
          progressPct: playerProgress,
          rank: playerRankNow,
          totalRacers: list.length,
          boosting: playerBoosting,
          stalling: playerStalling,
          isRacing: isRacingRef.current,
          hasRivalBehind,
        });
      } else {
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
      }

      // Sync map lighting, planet rotation, headlight pool & volumetric beams
      builtMap.update(elapsed, dt, smoothedPlayerZ);
      headlightPool.position.set(smoothedPlayerX, 1.35, smoothedPlayerZ - 6.5);
      beamGroup.position.set(smoothedPlayerX, 0, smoothedPlayerZ);
      beamGroup.visible = !inCockpit;

      // Update biome particles & speed-streaks
      streakMat.opacity = Math.min(
        pCfg.maxOpacity,
        pCfg.opacity + (isRacingRef.current ? speedRatio * 0.36 + (playerBoosting ? 0.14 : 0) : 0)
      );
      if (streakMat.opacity > 0.01) {
        const posAttr = streakGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const zSpeed =
          (isRacingRef.current ? pCfg.baseSpeed + speedRatio * 62 + (playerBoosting ? 22 : 0) : pCfg.baseSpeed * 0.35);
        for (let i = 0; i < streakCount; i++) {
          arr[i * 3] += pCfg.driftX * dt;
          arr[i * 3 + 1] += pCfg.driftY * dt;
          arr[i * 3 + 2] += zSpeed * dt;
          if (
            arr[i * 3 + 2] > smoothedPlayerZ + 14 ||
            arr[i * 3 + 1] < 0.15 ||
            arr[i * 3 + 1] > 11.5
          ) {
            arr[i * 3] = smoothedPlayerX + (Math.random() - 0.5) * 30;
            arr[i * 3 + 1] = pCfg.driftY < 0 ? 9.5 + Math.random() * 2 : 0.4 + Math.random() * 6.5;
            arr[i * 3 + 2] = smoothedPlayerZ - 32 - Math.random() * 34;
          }
        }
        posAttr.needsUpdate = true;
      }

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

      list.forEach((racer) => {
        const el = labelElsRef.current[racer.id];
        const entry = carRigs.get(racer.id);
        if (!el || !entry) return;
        if (racer.isPlayer && camModeRef.current === 'cockpit') {
          el.style.opacity = '0';
          return;
        }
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
      builtMap.textures.forEach((t) => t.dispose());
      cockpit.dispose();
      studio.dispose();
    };
  }, [mapId]);

  return (
    <div className="relative w-full h-[260px] sm:h-[320px] lg:h-[clamp(350px,46vh,540px)] rounded-xl overflow-hidden border border-slate-800/90 bg-[#090F1D] shadow-[0_14px_40px_rgba(0,0,0,0.5)]">
      {/* Dedicated empty Three.js WebGL mount container */}
      <div
        ref={mountRef}
        className="w-full h-full"
        aria-label={`Live 3D ${RACE_MAP_LOOKUP[mapId].label} racing circuit`}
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

      {/* Active Map Label Badge (Top-Left, minimal static) */}
      <div className="pointer-events-none absolute top-3 left-3 z-20 px-2.5 py-1 rounded-lg bg-[#0B0F17]/85 border border-slate-700/70 text-[11px] font-medium text-slate-200 flex items-center gap-1.5">
        <span
          className="w-2 h-2 rounded-full"
          style={{ backgroundColor: RACE_MAP_LOOKUP[mapId].accentHex }}
        />
        <span>{RACE_MAP_LOOKUP[mapId].label} Circuit</span>
      </div>

      {/* Discreet 3D Camera View Toggle */}
      <button
        type="button"
        onClick={() =>
          setCamMode((m) => (m === 'chase' ? 'cockpit' : m === 'cockpit' ? 'broadcast' : 'chase'))
        }
        className="absolute top-3 right-3 z-20 px-2.5 py-1.5 rounded-lg bg-[#0B0F17]/90 border border-slate-700/80 hover:border-slate-500 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
        title="Switch 3D Camera Angle (Chase / Cockpit / Broadcast)"
      >
        <Camera className="w-3.5 h-3.5 text-[#FB7185]" />
        <span>{CAM_LABELS[camMode]}</span>
      </button>
    </div>
  );
};
