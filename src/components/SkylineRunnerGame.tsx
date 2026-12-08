import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Heart, RotateCcw, Wind } from 'lucide-react';
import { createFreshWordQueue, TEST_WORDS } from '../data/typingContent';
import { soundEngine } from '../lib/sound';
import {
  buildRunner3D,
  createContactShadowTexture,
  createStudioContext,
  createTacticalGroundTexture,
  projectWorldToScreen,
} from '../lib/threeEngine';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import type { Difficulty } from '../types/game';

interface SkylineRunnerGameProps {
  onGameComplete: (result: {
    wpm: number;
    rawWpm: number;
    accuracy: number;
    score: number;
    difficulty: Difficulty;
    durationSec: number;
    errors: number;
    consistency: number;
  }) => Promise<void>;
}

type RunnerPhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';
type ObstacleKind = 'barrier' | 'drone' | 'laser';

interface Obstacle3D {
  id: number;
  kind: ObstacleKind;
  word: string;
  typed: number;
  z: number;
  cleared: boolean;
  clearAnim: number;
  group: THREE.Group;
  ring: THREE.Mesh;
  spinParts: THREE.Object3D[];
}

interface Spark3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface DashRing3D {
  mesh: THREE.Mesh;
  life: number;
}

interface ObstacleLabel {
  id: number;
  word: string;
  typed: number;
  active: boolean;
}

function buildObstacleMesh(kind: ObstacleKind): {
  group: THREE.Group;
  ring: THREE.Mesh;
  spinParts: THREE.Object3D[];
} {
  const group = new THREE.Group();
  const spinParts: THREE.Object3D[] = [];

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.7,
    roughness: 0.35,
  });

  // Ground target ring (illuminates when this is the active front obstacle)
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.45, 1.72, 24),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  ring.visible = false;
  group.add(ring);

  if (kind === 'drone') {
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.25,
      clearcoat: 0.6,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.4,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.75,
    });

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 1), bodyMat);
    core.scale.set(1.45, 0.58, 1.15);
    core.position.y = 2.05;
    core.castShadow = true;
    group.add(core);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), eyeMat);
    eye.position.set(0, 2.05, 0.62);
    group.add(eye);

    for (const side of [-1.25, 1.25]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.22), frameMat);
      arm.position.set(side * 0.65, 2.1, 0);
      group.add(arm);

      const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 18), frameMat);
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(side, 2.1, 0);
      group.add(shroud);

      const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 0.1), glowMat);
      rotor.position.set(side, 2.12, 0);
      group.add(rotor);
      spinParts.push(rotor);

      const thruster = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 10), glowMat);
      thruster.rotation.x = Math.PI;
      thruster.position.set(side, 1.68, 0);
      group.add(thruster);
    }
  } else if (kind === 'laser') {
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 2.8,
      roughness: 0.15,
    });

    for (const side of [-2.25, 2.25]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.65, 0.42), frameMat);
      pylon.position.set(side, 1.325, 0);
      pylon.castShadow = true;
      group.add(pylon);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.5), beamMat);
      cap.position.set(side, 2.68, 0);
      group.add(cap);
    }

    for (const by of [0.65, 1.35, 2.05]) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.4, 8), beamMat);
      beam.rotation.z = Math.PI / 2;
      beam.position.set(0, by, 0);
      group.add(beam);
    }
  } else {
    // Armored energy barrier
    const holoMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.82,
      roughness: 0.2,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.55, 0.72), frameMat);
    base.position.y = 0.275;
    base.castShadow = true;
    group.add(base);

    const panel = new THREE.Mesh(new THREE.BoxGeometry(3.55, 1.15, 0.22), holoMat);
    panel.position.y = 1.12;
    group.add(panel);

    for (const sx of [-1.75, 0, 1.75]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.72, 0.45), frameMat);
      rib.position.set(sx, 0.86, 0);
      rib.castShadow = true;
      group.add(rib);
    }
  }

  return { group, ring, spinParts };
}

function disposeGroup(group: THREE.Object3D) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    }
  });
}

export const SkylineRunnerGame: React.FC<SkylineRunnerGameProps> = ({
  onGameComplete,
}) => {
  const [phase, setPhase] = useState<RunnerPhase>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('intermediate');
  const [score, setScore] = useState(0);
  const [distance, setDistance] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [combo, setCombo] = useState(0);
  const [wpm, setWpm] = useState(0);
  const [accuracy, setAccuracy] = useState(100);
  const [labels, setLabels] = useState<ObstacleLabel[]>([]);
  const [damageFlash, setDamageFlash] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const labelElsRef = useRef<Map<number, HTMLDivElement>>(new Map());

  const phaseRef = useRef<RunnerPhase>('TITLE_MENU');
  const diffRef = useRef<Difficulty>('intermediate');
  const obstaclesRef = useRef<Obstacle3D[]>([]);
  const sparksRef = useRef<Spark3D[]>([]);
  const dashRingsRef = useRef<DashRing3D[]>([]);
  const nextIdRef = useRef(1);
  const wordDeckRef = useRef<string[]>([]);
  const lastWordRef = useRef('');

  const scoreRef = useRef(0);
  const distanceRef = useRef(0);
  const lastReportedDistRef = useRef(0);
  const heartsRef = useRef(3);
  const comboRef = useRef(0);
  const correctCharsRef = useRef(0);
  const errorCharsRef = useRef(0);
  const startedAtRef = useRef(Date.now());

  const runnerJumpRef = useRef(0); // 1 -> 0 vault & flip arc
  const runnerDashRef = useRef(0);
  const hurtFlashRef = useRef(0);
  const shakeRef = useRef(0);
  const spawnTimerRef = useRef(0.5);

  const RUNNER_Z = 2.8;

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    diffRef.current = difficulty;
  }, [difficulty]);

  const syncLabels = useCallback(() => {
    const activeObs = obstaclesRef.current.filter((o) => !o.cleared);
    const frontId = activeObs[0]?.id ?? null;
    setLabels(
      activeObs.map((o) => ({
        id: o.id,
        word: o.word,
        typed: o.typed,
        active: o.id === frontId,
      }))
    );
  }, []);

  const clearWorldEntities = useCallback(() => {
    const scene = sceneRef.current;
    if (scene) {
      obstaclesRef.current.forEach((o) => {
        scene.remove(o.group);
        disposeGroup(o.group);
      });
      sparksRef.current.forEach((sp) => {
        scene.remove(sp.mesh);
        sp.mesh.geometry.dispose();
        (sp.mesh.material as THREE.Material).dispose();
      });
      dashRingsRef.current.forEach((dr) => {
        scene.remove(dr.mesh);
        dr.mesh.geometry.dispose();
        (dr.mesh.material as THREE.Material).dispose();
      });
    }
    obstaclesRef.current = [];
    sparksRef.current = [];
    dashRingsRef.current = [];
    setLabels([]);
  }, []);

  const spawnClearEffects = useCallback((zPos: number) => {
    const scene = sceneRef.current;
    if (!scene) return;

    // 3D spark cubes exploding from cleared obstacle
    const sparkGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xf59e0b : 0xfb7185,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(sparkGeo.clone(), mat);
      mesh.position.set(
        (Math.random() - 0.5) * 2.2,
        1.1 + Math.random() * 0.9,
        zPos
      );
      scene.add(mesh);
      sparksRef.current.push({
        mesh,
        vx: (Math.random() - 0.5) * 11,
        vy: 3.5 + Math.random() * 7.5,
        vz: (Math.random() - 0.5) * 8,
        life: 0.75 + Math.random() * 0.35,
      });
    }
    sparkGeo.dispose();

    // Expanding golden vault shockwave ring around runner
    const ringMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.07, 8, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.95,
      })
    );
    ringMesh.position.set(0, 1.4, RUNNER_Z);
    scene.add(ringMesh);
    dashRingsRef.current.push({ mesh: ringMesh, life: 1 });
  }, []);

  const finishGame = useCallback(async () => {
    if (phaseRef.current === 'GAME_OVER') return;
    phaseRef.current = 'GAME_OVER';
    setPhase('GAME_OVER');

    const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    const total = correctCharsRef.current + errorCharsRef.current;
    const finalWpm = Math.max(1, Math.round(correctCharsRef.current / 5 / (elapsedSec / 60)));
    const finalAcc = total > 0 ? Math.round((correctCharsRef.current / total) * 100) : 100;
    setWpm(finalWpm);
    setAccuracy(finalAcc);

    if (scoreRef.current > 0) {
      try {
        await onGameComplete({
          wpm: finalWpm,
          rawWpm: Math.max(finalWpm, Math.round(total / 5 / (elapsedSec / 60))),
          accuracy: finalAcc,
          score: scoreRef.current,
          difficulty: diffRef.current,
          durationSec: elapsedSec,
          errors: errorCharsRef.current,
          consistency: finalAcc,
        });
      } catch {
        // Non-blocking save
      }
    }
  }, [onGameComplete]);

  const startGame = useCallback(
    (diff: Difficulty = difficulty) => {
      diffRef.current = diff;
      clearWorldEntities();
      wordDeckRef.current = createFreshWordQueue(
        TEST_WORDS[diff],
        TEST_WORDS[diff].length,
        lastWordRef.current
      );
      scoreRef.current = 0;
      distanceRef.current = 0;
      lastReportedDistRef.current = 0;
      heartsRef.current = 3;
      comboRef.current = 0;
      correctCharsRef.current = 0;
      errorCharsRef.current = 0;
      runnerJumpRef.current = 0;
      runnerDashRef.current = 0;
      hurtFlashRef.current = 0;
      shakeRef.current = 0;
      spawnTimerRef.current = 0.4;
      startedAtRef.current = Date.now();

      setScore(0);
      setDistance(0);
      setHearts(3);
      setCombo(0);
      setWpm(0);
      setAccuracy(100);
      setDamageFlash(false);
      phaseRef.current = 'PLAYING';
      setPhase('PLAYING');
      soundEngine.playCountdown(true);
    },
    [clearWorldEntities, difficulty]
  );

  const { tabArmed } = useTabEnterRestart(
    () => startGame(diffRef.current),
    phase !== 'TITLE_MENU'
  );

  // Direct keyboard typing targeting the closest uncleared 3D obstacle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'PLAYING') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.length !== 1) return;
      const ch = e.key.toLowerCase();
      if (!/^[a-z]$/.test(ch)) return;

      e.preventDefault();
      const active = obstaclesRef.current.find((o) => !o.cleared);
      if (!active) return;

      if (active.word[active.typed] === ch) {
        active.typed += 1;
        correctCharsRef.current += 1;
        soundEngine.playKeyClick(comboRef.current);

        if (active.typed >= active.word.length) {
          active.cleared = true;
          active.clearAnim = 1;
          runnerJumpRef.current = 1;
          runnerDashRef.current = 1;
          comboRef.current += 1;
          const mult = Math.min(5, 1 + Math.floor(comboRef.current / 4));
          scoreRef.current += active.word.length * 30 * mult;
          setScore(scoreRef.current);
          setCombo(comboRef.current);
          soundEngine.playWordBoost();
          spawnClearEffects(active.z);
        }
        syncLabels();
      } else {
        errorCharsRef.current += 1;
        comboRef.current = 0;
        setCombo(0);
        soundEngine.playError();
      }

      const elapsedMin = Math.max((Date.now() - startedAtRef.current) / 60000, 1 / 60);
      const total = correctCharsRef.current + errorCharsRef.current;
      setWpm(Math.round(correctCharsRef.current / 5 / elapsedMin));
      setAccuracy(total > 0 ? Math.round((correctCharsRef.current / total) * 100) : 100);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [spawnClearEffects, syncLabels]);

  // 3D Rooftop Cyber-Parkour Three.js Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const studio = createStudioContext(container, {
      backgroundColor: 0x060a14,
      fogColor: 0x091124,
      fogDensity: 0.0135,
      exposure: 1.18,
    });
    const { renderer, scene } = studio;
    sceneRef.current = scene;

    let viewW = Math.max(320, container.clientWidth);
    let viewH = Math.max(360, container.clientHeight);

    const camera = new THREE.PerspectiveCamera(56, viewW / viewH, 0.4, 240);
    camera.position.set(-2.9, 4.3, 9.6);
    camera.lookAt(0.3, 2.0, -14);

    // Three-point twilight cyberpunk lighting
    scene.add(new THREE.HemisphereLight(0x88b4e6, 0x0f172a, 0.95));

    const keyLight = new THREE.DirectionalLight(0xfef3c7, 1.9);
    keyLight.position.set(-14, 24, 16);
    if (!studio.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 80;
      keyLight.shadow.camera.left = -18;
      keyLight.shadow.camera.right = 18;
      keyLight.shadow.camera.top = 18;
      keyLight.shadow.camera.bottom = -18;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const crimsonRim = new THREE.DirectionalLight(0xe11d48, 1.25);
    crimsonRim.position.set(16, 10, -28);
    scene.add(crimsonRim);

    const runnerLight = new THREE.PointLight(0xe11d48, 2.2, 14);
    runnerLight.position.set(0, 2.5, RUNNER_Z + 0.5);
    scene.add(runnerLight);

    // Scrolling rooftop skyway deck
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const deckTex = createTacticalGroundTexture('#E11D48', maxAniso);
    deckTex.repeat.set(2.5, 28);

    const deckMesh = new THREE.Mesh(
      new THREE.BoxGeometry(6.6, 1.4, 180),
      new THREE.MeshStandardMaterial({
        map: deckTex,
        roughness: 0.45,
        metalness: 0.48,
      })
    );
    deckMesh.position.set(0, -0.7, -70);
    deckMesh.receiveShadow = true;
    scene.add(deckMesh);

    // Glowing rooftop neon edge rails
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0xe11d48,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    const cyanRailMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    for (const side of [-3.32, 3.32]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 180), railMat);
      rail.position.set(side, 0.08, -70);
      scene.add(rail);

      const lowerStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 180), cyanRailMat);
      lowerStrip.position.set(side * 1.03, -0.45, -70);
      scene.add(lowerStrip);
    }

    // Instanced glowing neon skyscraper skyline flanking the rooftop highway
    const BLDG_COUNT = 56;
    const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
    const bldgMat = new THREE.MeshStandardMaterial({
      color: 0x111b2e,
      roughness: 0.65,
      metalness: 0.42,
    });
    const bldgInst = new THREE.InstancedMesh(bldgGeo, bldgMat, BLDG_COUNT);
    scene.add(bldgInst);

    const beaconGeo = new THREE.BoxGeometry(1, 0.25, 1);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.4,
    });
    const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, BLDG_COUNT);
    scene.add(beaconInst);

    const buildings = Array.from({ length: BLDG_COUNT }, (_, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = i % 3;
      return {
        x: side * (11 + tier * 8 + (i % 5) * 1.8),
        z: -155 + (i / BLDG_COUNT) * 175,
        w: 4.5 + (i % 4) * 1.9,
        d: 5.0 + ((i * 3) % 5) * 1.6,
        h: 18 + ((i * 17) % 34),
      };
    });

    const dummy = new THREE.Object3D();
    const updateBuildings = (dz: number) => {
      for (let i = 0; i < BLDG_COUNT; i++) {
        const b = buildings[i];
        b.z += dz;
        if (b.z > 22) b.z -= 176;

        dummy.position.set(b.x, b.h / 2 - 14, b.z);
        dummy.scale.set(b.w, b.h, b.d);
        dummy.updateMatrix();
        bldgInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(b.x, b.h - 13.85, b.z);
        dummy.scale.set(b.w * 0.86, 1, b.d * 0.86);
        dummy.updateMatrix();
        beaconInst.setMatrixAt(i, dummy.matrix);
      }
      bldgInst.instanceMatrix.needsUpdate = true;
      beaconInst.instanceMatrix.needsUpdate = true;
    };
    updateBuildings(0);

    // Distant twilight moon glow
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(7.5, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
    );
    moon.position.set(36, 42, -135);
    scene.add(moon);

    // Sweeping volumetric skyline searchlights
    const beamGeo = new THREE.ConeGeometry(7, 68, 12, 1, true);
    beamGeo.translate(0, 34, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamLeft = new THREE.Mesh(beamGeo, beamMat);
    beamLeft.position.set(-22, -10, -82);
    scene.add(beamLeft);

    const beamRight = new THREE.Mesh(beamGeo, beamMat);
    beamRight.position.set(24, -10, -96);
    scene.add(beamRight);

    // 3D atmospheric rain particles
    const RAIN_COUNT = studio.isSoftwareGl ? 120 : 260;
    const rainPos = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 32;
      rainPos[i * 3 + 1] = Math.random() * 18;
      rainPos[i * 3 + 2] = -60 + Math.random() * 72;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainPts = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({
        color: 0x94a3b8,
        size: 0.12,
        transparent: true,
        opacity: 0.45,
      })
    );
    scene.add(rainPts);

    // 10-part Articulated 3D Cyber-Parkour Runner
    const shadowTex = createContactShadowTexture();
    const runner = buildRunner3D(shadowTex);
    runner.group.position.set(0, 0, RUNNER_Z);
    scene.add(runner.group);

    const drawNextWord = (): string => {
      const pool = TEST_WORDS[diffRef.current];
      if (wordDeckRef.current.length === 0) {
        wordDeckRef.current = createFreshWordQueue(pool, pool.length, lastWordRef.current);
      }
      const w = wordDeckRef.current.pop()!;
      lastWordRef.current = w;
      return w;
    };

    const handleResize = () => {
      const dims = studio.resize();
      viewW = dims.width;
      viewH = dims.height;
      camera.aspect = viewW / viewH;
      camera.updateProjectionMatrix();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    const projTarget = new THREE.Vector3();

    studio.startLoop((dt, elapsed) => {
      const playing = phaseRef.current === 'PLAYING';
      const baseSpeed =
        diffRef.current === 'pro' ? 28 : diffRef.current === 'intermediate' ? 23 : 19;
      const runSpeed = playing
        ? baseSpeed + Math.min(14, distanceRef.current * 0.018) + runnerDashRef.current * 10
        : 8.5;

      // Scroll rooftop deck & city towers smoothly
      deckTex.offset.y -= runSpeed * dt * 0.165;
      updateBuildings(runSpeed * dt * 0.62);

      // Animate searchlights & falling rain
      beamLeft.rotation.z = Math.sin(elapsed * 0.65) * 0.35;
      beamRight.rotation.z = Math.sin(elapsed * 0.55 + 2.1) * 0.38;

      const rArr = rainGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < RAIN_COUNT; i++) {
        rArr[i * 3 + 1] -= dt * 16;
        rArr[i * 3 + 2] += runSpeed * dt * 0.85;
        if (rArr[i * 3 + 1] < 0) rArr[i * 3 + 1] = 17;
        if (rArr[i * 3 + 2] > 14) rArr[i * 3 + 2] = -60;
      }
      rainGeo.attributes.position.needsUpdate = true;

      // Decay animation timers
      runnerJumpRef.current = Math.max(0, runnerJumpRef.current - dt * 1.9);
      runnerDashRef.current = Math.max(0, runnerDashRef.current - dt * 2.4);
      hurtFlashRef.current = Math.max(0, hurtFlashRef.current - dt * 2.6);
      shakeRef.current = Math.max(0, shakeRef.current - dt * 6);

      // Animate 3D Runner (sprint stride + acrobatic vault flip + waving scarf)
      const jumpArc = Math.sin(runnerJumpRef.current * Math.PI);
      const stride = Math.sin(elapsed * (playing ? 18 : 9));
      runner.group.position.y = jumpArc * 3.55 + Math.abs(stride) * 0.08;
      runner.group.rotation.x = runnerJumpRef.current > 0.01 ? -(1 - runnerJumpRef.current) * Math.PI * 2 : 0;
      runner.leftLeg.rotation.x = stride * 0.82;
      runner.rightLeg.rotation.x = -stride * 0.82;
      runner.leftArm.rotation.x = -stride * 0.72;
      runner.rightArm.rotation.x = stride * 0.72;
      runner.scarf.rotation.y = Math.sin(elapsed * 16) * 0.22;
      runner.scarf.rotation.x = 0.14 + Math.cos(elapsed * 14) * 0.12 + runnerDashRef.current * 0.25;

      const isGoldCombo = comboRef.current >= 5;
      runner.visorMat.color.setHex(isGoldCombo ? 0xf59e0b : 0xe11d48);
      runner.visorMat.emissive.setHex(isGoldCombo ? 0xf59e0b : 0xe11d48);
      runnerLight.color.setHex(isGoldCombo ? 0xf59e0b : 0xe11d48);
      runnerLight.intensity = 2.0 + runnerDashRef.current * 3.5;

      // Dynamic chase camera with FOV boost & collision shake
      const targetFov = playing ? 56 + Math.min(10, (runSpeed - 18) * 0.45) + runnerDashRef.current * 5 : 54;
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();

      const shakeX = shakeRef.current > 0.05 ? (Math.random() - 0.5) * shakeRef.current * 0.35 : 0;
      const shakeY = shakeRef.current > 0.05 ? (Math.random() - 0.5) * shakeRef.current * 0.25 : 0;
      camera.position.set(
        -2.9 + Math.sin(elapsed * 1.4) * 0.18 + shakeX,
        4.3 + jumpArc * 0.75 + shakeY,
        9.6
      );
      camera.lookAt(0.3, 1.9 + jumpArc * 0.4, -14);

      // Gameplay spawn & movement
      if (playing) {
        distanceRef.current += runSpeed * dt * 0.65;
        const flooredDist = Math.floor(distanceRef.current);
        if (flooredDist !== lastReportedDistRef.current) {
          lastReportedDistRef.current = flooredDist;
          setDistance(flooredDist);
        }

        spawnTimerRef.current -= dt;
        const activeCount = obstaclesRef.current.filter((o) => !o.cleared).length;
        if (spawnTimerRef.current <= 0 && activeCount < 3) {
          const kinds: ObstacleKind[] = ['barrier', 'drone', 'laser'];
          const kind = kinds[Math.floor(Math.random() * kinds.length)];
          const built = buildObstacleMesh(kind);
          built.group.position.set(0, 0, -68);
          scene.add(built.group);

          obstaclesRef.current.push({
            id: nextIdRef.current++,
            kind,
            word: drawNextWord(),
            typed: 0,
            z: -68,
            cleared: false,
            clearAnim: 0,
            group: built.group,
            ring: built.ring,
            spinParts: built.spinParts,
          });
          spawnTimerRef.current = Math.max(1.05, 2.05 - Math.min(0.85, distanceRef.current / 550));
          syncLabels();
        }

        const firstUncleared = obstaclesRef.current.find((o) => !o.cleared);
        const remaining: Obstacle3D[] = [];
        let labelsDirty = false;

        for (const obs of obstaclesRef.current) {
          obs.z += runSpeed * dt;
          obs.group.position.z = obs.z;
          obs.ring.visible = !obs.cleared && firstUncleared?.id === obs.id;
          if (obs.ring.visible) {
            obs.ring.rotation.z = elapsed * 2.5;
          }

          if (obs.kind === 'drone') {
            obs.group.position.y = Math.sin(elapsed * 5 + obs.id) * 0.25;
            obs.spinParts.forEach((p) => {
              p.rotation.y += dt * 24;
            });
          }

          if (obs.cleared) {
            obs.clearAnim = Math.max(0, obs.clearAnim - dt * 3.2);
            obs.group.scale.setScalar(Math.max(0.01, obs.clearAnim));
            obs.group.position.y += dt * 4.5;
          } else if (obs.z >= RUNNER_Z - 0.8) {
            // Collision with runner!
            obs.cleared = true;
            obs.clearAnim = 0.35;
            heartsRef.current = Math.max(0, heartsRef.current - 1);
            comboRef.current = 0;
            hurtFlashRef.current = 1;
            shakeRef.current = 1.6;
            setHearts(heartsRef.current);
            setCombo(0);
            setDamageFlash(true);
            window.setTimeout(() => setDamageFlash(false), 320);
            soundEngine.playError();
            labelsDirty = true;
            if (heartsRef.current <= 0) {
              finishGame();
            }
          }

          if (obs.z > 12 || (obs.cleared && obs.clearAnim <= 0.02)) {
            scene.remove(obs.group);
            disposeGroup(obs.group);
            labelsDirty = true;
          } else {
            remaining.push(obs);
          }
        }
        obstaclesRef.current = remaining;
        if (labelsDirty) syncLabels();
      }

      // Animate 3D sparks
      sparksRef.current = sparksRef.current.filter((sp) => {
        sp.life -= dt * 1.9;
        if (sp.life <= 0) {
          scene.remove(sp.mesh);
          sp.mesh.geometry.dispose();
          (sp.mesh.material as THREE.Material).dispose();
          return false;
        }
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.vy -= 18 * dt;
        sp.mesh.rotation.x += dt * 8;
        sp.mesh.rotation.y += dt * 6;
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, sp.life);
        return true;
      });

      // Animate 3D dash shockwave rings
      dashRingsRef.current = dashRingsRef.current.filter((dr) => {
        dr.life -= dt * 2.5;
        if (dr.life <= 0) {
          scene.remove(dr.mesh);
          dr.mesh.geometry.dispose();
          (dr.mesh.material as THREE.Material).dispose();
          return false;
        }
        const scale = 1 + (1 - dr.life) * 3.4;
        dr.mesh.scale.setScalar(scale);
        dr.mesh.position.z += dt * 9;
        (dr.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, dr.life * 0.9);
        return true;
      });

      renderer.render(scene, camera);

      // Update projected DOM word plates smoothly without React re-renders
      for (const obs of obstaclesRef.current) {
        if (obs.cleared) continue;
        const el = labelElsRef.current.get(obs.id);
        if (!el) continue;
        projTarget.set(0, obs.kind === 'drone' ? 3.55 : 3.2, obs.z);
        const p = projectWorldToScreen(projTarget, camera, viewW, viewH);
        if (!p.visible || obs.z < -66 || obs.z > 6) {
          el.style.opacity = '0';
        } else {
          const clampedX = Math.max(66, Math.min(viewW - 66, p.x));
          const clampedY = Math.max(24, Math.min(viewH - 28, p.y));
          el.style.opacity = '1';
          el.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0) translate(-50%, -50%)`;
        }
      }
    });

    return () => {
      resizeObs.disconnect();
      clearWorldEntities();
      shadowTex.dispose();
      studio.dispose();
      sceneRef.current = null;
    };
  }, [clearWorldEntities, finishGame, syncLabels]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-6 font-mono-tabular text-sm">
          <div>
            <span className="text-slate-500 mr-1.5">SCORE</span>
            <strong className="text-white text-lg">{score}</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">DIST</span>
            <strong className="text-amber-400 text-lg">{distance}m</strong>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">HP</span>
            <span className="flex items-center gap-0.5">
              {Array.from({ length: 3 }, (_, i) => (
                <Heart
                  key={i}
                  className={`w-4 h-4 ${i < hearts ? 'text-[#E11D48] fill-[#E11D48]' : 'text-slate-700'}`}
                />
              ))}
            </span>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">COMBO</span>
            <strong className="text-emerald-400 text-lg">{combo}x</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">WPM</span>
            <strong className="text-slate-200 text-lg">{wpm}</strong>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#121826] border border-slate-800/80 rounded-lg">
            {(['beginner', 'intermediate', 'pro'] as Difficulty[]).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => {
                  setDifficulty(level);
                  if (phase === 'PLAYING') startGame(level);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap cursor-pointer ${
                  difficulty === level
                    ? 'bg-slate-200 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
          {phase === 'PLAYING' && (
            <button
              type="button"
              onClick={() => startGame(difficulty)}
              className={`px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                tabArmed
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400 animate-tab-armed'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
              title="Shortcut: Tab + Enter"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {tabArmed ? 'Press Enter' : 'Restart'}
            </button>
          )}
        </div>
      </div>

      <div
        className={`relative rounded-xl overflow-hidden border shadow-[0_12px_36px_rgba(0,0,0,0.45)] transition-colors ${
          damageFlash ? 'border-rose-500' : 'border-slate-800/90'
        }`}
      >
        {/* Dedicated Three.js 3D WebGL mount */}
        <div ref={mountRef} className="w-full h-[390px] block bg-[#060A14]" />

        {/* Projected 3D Obstacle Word Plates */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {labels.map((lbl) => (
            <div
              key={lbl.id}
              ref={(el) => {
                if (el) labelElsRef.current.set(lbl.id, el);
                else labelElsRef.current.delete(lbl.id);
              }}
              style={{ opacity: 0, willChange: 'transform' }}
              className={`absolute top-0 left-0 px-3 py-1 rounded-md font-mono text-sm font-bold tracking-wide border shadow-lg whitespace-nowrap ${
                lbl.active
                  ? 'bg-[#0B0F17]/95 border-[#E11D48] shadow-[0_0_16px_rgba(225,29,72,0.4)]'
                  : 'bg-[#0F172A]/85 border-slate-700/90'
              }`}
            >
              <span className="text-emerald-400">{lbl.word.slice(0, lbl.typed)}</span>
              <span className={lbl.active ? 'text-white' : 'text-slate-300'}>
                {lbl.word.slice(lbl.typed)}
              </span>
            </div>
          ))}
        </div>

        {/* Damage flash overlay (no backdrop-blur) */}
        {damageFlash && (
          <div className="pointer-events-none absolute inset-0 bg-rose-600/20" />
        )}

        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-[#070B16]/75 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <Wind className="w-7 h-7 text-[#E11D48]" />
            <h3 className="font-display text-3xl font-bold text-white">Skyline Runner 3D</h3>
            <button
              type="button"
              onClick={() => startGame(difficulty)}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Start Run
            </button>
          </div>
        )}

        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 bg-[#070B16]/88 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <h3 className="font-display text-3xl font-bold text-white">Run Ended</h3>
            <div className="flex flex-wrap items-center justify-center gap-5 font-mono-tabular text-sm text-slate-200">
              <span>Score <strong>{score}</strong></span>
              <span>Distance <strong>{distance}m</strong></span>
              <span><strong>{wpm}</strong> WPM</span>
              <span><strong>{accuracy}%</strong> Acc</span>
            </div>
            <button
              type="button"
              onClick={() => startGame(difficulty)}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Run Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
