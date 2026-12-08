import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Crosshair, RotateCcw, Shield, Zap } from 'lucide-react';
import { createFreshWordQueue, METEOR_WORDS, TEST_WORDS } from '../data/typingContent';
import { soundEngine } from '../lib/sound';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import {
  buildDefenseTurret3D,
  buildZombie3D,
  createContactShadowTexture,
  createStudioContext,
  createTacticalGroundTexture,
  projectWorldToScreen,
  type ZombieRig,
} from '../lib/threeEngine';
import type { Difficulty } from '../types/game';

interface ZombieSiegeGameProps {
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

type SiegePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

interface ZombieEntity {
  id: number;
  word: string;
  typed: number;
  x: number;
  z: number;
  speed: number;
  isBrute: boolean;
  stepPhase: number;
  hitFlash: number;
  rig: ZombieRig;
}

interface ZombieLabelData {
  id: number;
  word: string;
  typed: number;
  isBrute: boolean;
  isLocked: boolean;
}

interface Tracer3D {
  mesh: THREE.Mesh;
  life: number;
}

interface BlastChunk3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface ScorePopup {
  id: number;
  text: string;
  color: string;
  x: number;
  y: number;
  z: number;
  life: number;
}

const WALL_X = -10.5;
const SPAWN_X = 14.5;
const TURRET_POS = new THREE.Vector3(WALL_X - 1.4, 2.3, 0);
const _projPos = new THREE.Vector3();
const _beamDir = new THREE.Vector3();
const _beamMid = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _aimTarget = new THREE.Vector3();

export const ZombieSiegeGame: React.FC<ZombieSiegeGameProps> = ({
  onGameComplete,
}) => {
  const [phase, setPhase] = useState<SiegePhase>('TITLE_MENU');
  const [score, setScore] = useState(0);
  const [wave, setWave] = useState(1);
  const [wallHp, setWallHp] = useState(100);
  const [kills, setKills] = useState(0);
  const [empCharge, setEmpCharge] = useState(0);
  const [wpm, setWpm] = useState(0);
  const [accuracy, setAccuracy] = useState(100);
  const [labels, setLabels] = useState<ZombieLabelData[]>([]);
  const [popups, setPopups] = useState<{ id: number; text: string; color: string }[]>([]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelElsRef = useRef<Record<number, HTMLDivElement | null>>({});
  const popupElsRef = useRef<Record<number, HTMLDivElement | null>>({});
  const sceneRef = useRef<THREE.Scene | null>(null);
  const shadowTexRef = useRef<THREE.Texture | null>(null);

  const phaseRef = useRef<SiegePhase>('TITLE_MENU');
  const zombiesRef = useRef<ZombieEntity[]>([]);
  const tracersRef = useRef<Tracer3D[]>([]);
  const chunksRef = useRef<BlastChunk3D[]>([]);
  const popupsRef = useRef<ScorePopup[]>([]);
  const activeIdRef = useRef<number | null>(null);
  const nextIdRef = useRef(1);
  const wordDeckRef = useRef<string[]>([]);
  const lastWordRef = useRef('');

  const scoreRef = useRef(0);
  const waveRef = useRef(1);
  const wallHpRef = useRef(100);
  const killsRef = useRef(0);
  const empChargeRef = useRef(0);
  const empWaveRef = useRef(0);
  const turretRecoilRef = useRef(0);
  const shakeRef = useRef(0);
  const correctCharsRef = useRef(0);
  const errorCharsRef = useRef(0);
  const startedAtRef = useRef(Date.now());
  const spawnCooldownRef = useRef(0.3);

  const syncLabels = useCallback(() => {
    setLabels(
      zombiesRef.current.map((z) => ({
        id: z.id,
        word: z.word,
        typed: z.typed,
        isBrute: z.isBrute,
        isLocked: z.id === activeIdRef.current,
      }))
    );
  }, []);

  const syncPopups = useCallback(() => {
    setPopups(popupsRef.current.map((p) => ({ id: p.id, text: p.text, color: p.color })));
  }, []);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const clearEntities = useCallback(() => {
    const scene = sceneRef.current;
    if (scene) {
      zombiesRef.current.forEach((z) => scene.remove(z.rig.group));
      tracersRef.current.forEach((t) => scene.remove(t.mesh));
      chunksRef.current.forEach((c) => scene.remove(c.mesh));
    }
    zombiesRef.current = [];
    tracersRef.current = [];
    chunksRef.current = [];
    popupsRef.current = [];
    setLabels([]);
    setPopups([]);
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
      const diff: Difficulty = waveRef.current >= 4 ? 'pro' : waveRef.current >= 2 ? 'intermediate' : 'beginner';
      try {
        await onGameComplete({
          wpm: finalWpm,
          rawWpm: Math.max(finalWpm, Math.round(total / 5 / (elapsedSec / 60))),
          accuracy: finalAcc,
          score: scoreRef.current,
          difficulty: diff,
          durationSec: elapsedSec,
          errors: errorCharsRef.current,
          consistency: finalAcc,
        });
      } catch {
        // Non-blocking save
      }
    }
  }, [onGameComplete]);

  const buildFreshDeck = useCallback(() => {
    const merged = Array.from(
      new Set([
        ...TEST_WORDS.beginner,
        ...TEST_WORDS.intermediate,
        ...METEOR_WORDS[3],
        ...METEOR_WORDS[4],
      ])
    );
    return createFreshWordQueue(merged, merged.length, lastWordRef.current);
  }, []);

  const startGame = useCallback(() => {
    clearEntities();
    activeIdRef.current = null;
    wordDeckRef.current = buildFreshDeck();
    scoreRef.current = 0;
    waveRef.current = 1;
    wallHpRef.current = 100;
    killsRef.current = 0;
    empChargeRef.current = 0;
    empWaveRef.current = 0;
    turretRecoilRef.current = 0;
    shakeRef.current = 0;
    correctCharsRef.current = 0;
    errorCharsRef.current = 0;
    spawnCooldownRef.current = 0.25;
    startedAtRef.current = Date.now();

    setScore(0);
    setWave(1);
    setWallHp(100);
    setKills(0);
    setEmpCharge(0);
    setWpm(0);
    setAccuracy(100);
    phaseRef.current = 'PLAYING';
    setPhase('PLAYING');
    soundEngine.playCountdown(true);
  }, [buildFreshDeck, clearEntities]);

  const { tabArmed } = useTabEnterRestart(startGame, phase !== 'TITLE_MENU');

  // Keyboard sniper targeting & 3D bullet tracers
  useEffect(() => {
    const tracerGeo = new THREE.CylinderGeometry(0.06, 0.09, 1, 6);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const chunkGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    const chunkMats = [0x34d399, 0xfb7185, 0xf59e0b].map(
      (c) => new THREE.MeshBasicMaterial({ color: c })
    );

    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'PLAYING') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.length !== 1) return;
      const ch = e.key.toLowerCase();
      if (!/^[a-z]$/.test(ch)) return;

      e.preventDefault();
      const scene = sceneRef.current;

      let target = zombiesRef.current.find((z) => z.id === activeIdRef.current) || null;
      if (!target) {
        const candidates = zombiesRef.current
          .filter((z) => z.word[0] === ch)
          .sort((a, b) => a.x - b.x);
        if (candidates.length > 0) {
          target = candidates[0];
          activeIdRef.current = target.id;
        }
      }

      if (target && target.word[target.typed] === ch) {
        target.typed += 1;
        target.hitFlash = 1;
        target.x += 0.36; // tactile 3D knockback
        correctCharsRef.current += 1;
        turretRecoilRef.current = 1;
        soundEngine.playLaser();

        if (scene) {
          const end = new THREE.Vector3(target.x, 1.35, target.z);
          _beamDir.subVectors(end, TURRET_POS);
          const len = _beamDir.length();
          _beamMid.addVectors(TURRET_POS, end).multiplyScalar(0.5);
          const bolt = new THREE.Mesh(tracerGeo, tracerMat.clone());
          bolt.position.copy(_beamMid);
          bolt.scale.set(1, len, 1);
          bolt.quaternion.setFromUnitVectors(_upAxis, _beamDir.normalize());
          scene.add(bolt);
          tracersRef.current.push({ mesh: bolt, life: 1 });
        }

        if (target.typed >= target.word.length) {
          if (scene) {
            for (let i = 0; i < 14; i++) {
              const cm = new THREE.Mesh(
                chunkGeo,
                chunkMats[target.isBrute ? 2 : i % 2]
              );
              cm.position.set(target.x, 1.25, target.z);
              scene.add(cm);
              chunksRef.current.push({
                mesh: cm,
                vx: (Math.random() - 0.5) * 9,
                vy: 2 + Math.random() * 5,
                vz: (Math.random() - 0.5) * 9,
                life: 0.75 + Math.random() * 0.3,
              });
            }
            scene.remove(target.rig.group);
          }

          zombiesRef.current = zombiesRef.current.filter((z) => z.id !== target!.id);
          activeIdRef.current = null;
          killsRef.current += 1;
          empChargeRef.current += 1;
          const pts = target.word.length * (target.isBrute ? 45 : 25);
          scoreRef.current += pts;

          popupsRef.current.push({
            id: nextIdRef.current++,
            text: `+${pts}`,
            color: target.isBrute ? '#F59E0B' : '#34D399',
            x: target.x,
            y: 2.6,
            z: target.z,
            life: 1,
          });
          syncPopups();

          waveRef.current = Math.min(6, 1 + Math.floor(killsRef.current / 9));

          if (empChargeRef.current >= 10) {
            empChargeRef.current = 0;
            empWaveRef.current = 1;
            soundEngine.playVictory();
            zombiesRef.current.forEach((z) => {
              z.x = Math.min(SPAWN_X, z.x + 5.5);
            });
          } else {
            soundEngine.playWordBoost();
          }

          setScore(scoreRef.current);
          setKills(killsRef.current);
          setWave(waveRef.current);
          setEmpCharge(empChargeRef.current);
        }

        syncLabels();
      } else {
        errorCharsRef.current += 1;
        soundEngine.playError();
      }

      const elapsedMin = Math.max((Date.now() - startedAtRef.current) / 60000, 1 / 60);
      const total = correctCharsRef.current + errorCharsRef.current;
      setWpm(Math.round(correctCharsRef.current / 5 / elapsedMin));
      setAccuracy(total > 0 ? Math.round((correctCharsRef.current / total) * 100) : 100);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      tracerGeo.dispose();
      tracerMat.dispose();
      chunkGeo.dispose();
      chunkMats.forEach((m) => m.dispose());
    };
  }, [syncLabels, syncPopups]);

  // 3D Moonlit Fortified Outpost Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const studio = createStudioContext(container, {
      backgroundColor: 0x09101e,
      fogColor: 0x09101e,
      fogDensity: 0.022,
      exposure: 1.15,
    });
    const { renderer, scene, isSoftwareGl } = studio;
    sceneRef.current = scene;

    const initW = Math.max(320, container.clientWidth);
    const initH = Math.max(340, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(44, initW / initH, 0.5, 160);
    camera.position.set(-0.5, 11.5, 19.5);
    camera.lookAt(0.5, 0.8, 0);

    // Moonlit tactical 3-point lighting rig
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.9);
    scene.add(hemi);

    const moonLight = new THREE.DirectionalLight(0xe2e8f0, 1.9);
    moonLight.position.set(16, 22, -10);
    if (!isSoftwareGl) {
      moonLight.castShadow = true;
      moonLight.shadow.mapSize.set(1024, 1024);
      moonLight.shadow.camera.left = -20;
      moonLight.shadow.camera.right = 20;
      moonLight.shadow.camera.top = 16;
      moonLight.shadow.camera.bottom = -16;
      moonLight.shadow.bias = -0.0005;
      moonLight.shadow.normalBias = 0.02;
    }
    scene.add(moonLight);

    const outpostLamp = new THREE.PointLight(0x38bdf8, 4.5, 22);
    outpostLamp.position.set(WALL_X + 1.2, 4.5, 0);
    scene.add(outpostLamp);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createContactShadowTexture();
    shadowTexRef.current = shadowTex;
    const groundTex = createTacticalGroundTexture('#38BDF8', maxAniso);
    groundTex.repeat.set(22, 16);

    // Extended battlefield terrain floor
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 100),
      new THREE.MeshStandardMaterial({
        map: groundTex,
        roughness: 0.78,
        metalness: 0.18,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Luminous Full Moon Sphere in Distant Back-Right Sky
    const moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 20, 18),
      new THREE.MeshBasicMaterial({ color: 0xf1f5f9 })
    );
    moonMesh.position.set(22, 14, -26);
    scene.add(moonMesh);

    // Natural perimeter ruined concrete barriers / boulders far back so arena never feels boxed
    const rockGeo = new THREE.DodecahedronGeometry(1.5, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.92,
      metalness: 0.08,
      flatShading: true,
    });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 18);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 18; i++) {
      const z = i % 2 === 0 ? -11.5 - (i % 4) * 1.4 : 11.5 + (i % 4) * 1.2;
      const x = -6 + i * 1.8;
      dummy.position.set(x, 0.7, z);
      dummy.scale.set(0.8 + (i % 3) * 0.4, 0.6 + (i % 4) * 0.35, 0.8 + (i % 2) * 0.5);
      dummy.rotation.set(i * 0.4, i * 0.9, 0);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    }
    rocks.computeBoundingSphere();
    scene.add(rocks);

    // Fortified Left Outpost Armored Barricade Wall (Composite)
    const wallGroup = new THREE.Group();
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.72,
      metalness: 0.35,
    });
    const mainWall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.5, 19), concreteMat);
    mainWall.position.set(WALL_X - 1.1, 1.25, 0);
    mainWall.castShadow = true;
    mainWall.receiveShadow = true;
    wallGroup.add(mainWall);

    // Armored buttress ribs
    for (let bz = -8; bz <= 8; bz += 3.2) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.65, 2.8, 0.9), concreteMat);
      rib.position.set(WALL_X + 0.15, 1.4, bz);
      rib.castShadow = true;
      wallGroup.add(rib);
    }

    // Glowing Energy Shield Strip along wall front
    const wallStripMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.2,
    });
    const wallStrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 18.8), wallStripMat);
    wallStrip.position.set(WALL_X + 0.08, 2.25, 0);
    wallGroup.add(wallStrip);
    scene.add(wallGroup);

    // Sweeping Tactical 3D Ground Radar Pulse Ring
    const radarMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const radarRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 40), radarMat);
    radarRing.rotation.x = -Math.PI / 2;
    radarRing.position.set(WALL_X + 0.2, 0.05, 0);
    scene.add(radarRing);

    // Expanding 3D EMP Dome Shockwave
    const empMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const empDome = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), empMat);
    empDome.position.set(WALL_X, 0.5, 0);
    empDome.visible = false;
    scene.add(empDome);

    // Mounted 9-part Outpost Sniper Turret
    const turret = buildDefenseTurret3D(0xe11d48);
    turret.group.position.set(WALL_X - 1.2, 2.35, 0);
    turret.group.scale.setScalar(0.85);
    scene.add(turret.group);

    const spawnZombie = () => {
      if (wordDeckRef.current.length === 0) {
        wordDeckRef.current = buildFreshDeck();
      }
      const existingStarts = new Set(zombiesRef.current.map((z) => z.word[0]));
      const idx = wordDeckRef.current.findIndex((w) => !existingStarts.has(w[0]));
      const word = idx >= 0 ? wordDeckRef.current.splice(idx, 1)[0] : wordDeckRef.current.pop()!;
      lastWordRef.current = word;

      const isBrute = waveRef.current >= 2 && Math.random() < 0.24;
      const zLane = (Math.random() - 0.5) * 12.2;
      const rig = buildZombie3D(isBrute, shadowTex);
      rig.group.position.set(SPAWN_X, 0, zLane);
      scene.add(rig.group);

      zombiesRef.current.push({
        id: nextIdRef.current++,
        word,
        typed: 0,
        x: SPAWN_X,
        z: zLane,
        speed: (isBrute ? 1.15 : 1.72) + waveRef.current * 0.34 + Math.random() * 0.4,
        isBrute,
        stepPhase: Math.random() * Math.PI * 2,
        hitFlash: 0,
        rig,
      });
      syncLabels();
    };

    const handleResize = () => {
      const { width, height } = studio.resize();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    studio.startLoop((dt, elapsed) => {
      turretRecoilRef.current = Math.max(0, turretRecoilRef.current - dt * 8);
      empWaveRef.current = Math.max(0, empWaveRef.current - dt * 1.6);
      shakeRef.current = Math.max(0, shakeRef.current - dt * 14);

      // Sweeping ground radar pulse
      const radarT = (elapsed * 0.42) % 1;
      radarRing.scale.setScalar(0.5 + radarT * 24);
      radarMat.opacity = (1 - radarT) * 0.28;

      // Wall energy color based on HP
      const healthy = wallHpRef.current > 40;
      wallStripMat.color.setHex(healthy ? 0x38bdf8 : 0xf43f5e);
      wallStripMat.emissive.setHex(healthy ? 0x38bdf8 : 0xf43f5e);
      outpostLamp.color.setHex(healthy ? 0x38bdf8 : 0xf43f5e);

      // EMP 3D Dome Wave
      if (empWaveRef.current > 0.02) {
        empDome.visible = true;
        empDome.scale.setScalar(1 + (1 - empWaveRef.current) * 26);
        empMat.opacity = empWaveRef.current * 0.65;
      } else {
        empDome.visible = false;
      }

      // Gameplay simulation
      if (phaseRef.current === 'PLAYING') {
        spawnCooldownRef.current -= dt;
        const maxActive = Math.min(7, 3 + waveRef.current);
        if (spawnCooldownRef.current <= 0 && zombiesRef.current.length < maxActive) {
          spawnZombie();
          spawnCooldownRef.current = Math.max(0.85, 2.0 - waveRef.current * 0.18);
        }

        let changed = false;
        const remaining: ZombieEntity[] = [];
        for (const z of zombiesRef.current) {
          z.x -= z.speed * dt;
          z.stepPhase += dt * (z.isBrute ? 5 : 7.8);
          z.hitFlash = Math.max(0, z.hitFlash - dt * 6);

          const bob = Math.abs(Math.sin(z.stepPhase)) * 0.14;
          z.rig.group.position.set(z.x, bob, z.z);
          z.rig.leftLeg.rotation.z = Math.sin(z.stepPhase) * 0.55;
          z.rig.rightLeg.rotation.z = -Math.sin(z.stepPhase) * 0.55;
          z.rig.arms.rotation.z = Math.sin(z.stepPhase * 0.8) * 0.14;

          const isLocked = z.id === activeIdRef.current;
          z.rig.lockRing.visible = isLocked;
          if (isLocked) {
            z.rig.lockRing.rotation.z = elapsed * 3;
          }

          if (z.hitFlash > 0.2) {
            z.rig.bodyMat.emissive.setHex(0xfde047);
            z.rig.bodyMat.emissiveIntensity = z.hitFlash * 1.5;
          } else {
            z.rig.bodyMat.emissive.setHex(0x000000);
            z.rig.bodyMat.emissiveIntensity = 0;
          }

          if (z.x <= WALL_X + 0.9) {
            if (activeIdRef.current === z.id) activeIdRef.current = null;
            scene.remove(z.rig.group);
            changed = true;
            wallHpRef.current = Math.max(0, wallHpRef.current - (z.isBrute ? 25 : 15));
            shakeRef.current = 0.65;
            setWallHp(wallHpRef.current);
            soundEngine.playError();
            if (wallHpRef.current <= 0) finishGame();
          } else {
            remaining.push(z);
          }
        }
        zombiesRef.current = remaining;
        if (changed) syncLabels();
      }

      // Smooth 3D turret tracking
      const locked = zombiesRef.current.find((z) => z.id === activeIdRef.current);
      if (locked) {
        _aimTarget.set(locked.x, 1.35, locked.z);
      } else {
        _aimTarget.set(4, 1.2, Math.sin(elapsed * 0.9) * 5);
      }
      turret.head.lookAt(_aimTarget);
      turret.head.rotateY(Math.PI);
      turret.barrels.position.z = turretRecoilRef.current * 0.42;
      turret.muzzleLight.intensity = turretRecoilRef.current * 5.2;

      // Update tracers
      for (let i = tracersRef.current.length - 1; i >= 0; i--) {
        const t = tracersRef.current[i];
        t.life -= dt * 7.5;
        const mat = t.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, t.life);
        if (t.life <= 0) {
          scene.remove(t.mesh);
          mat.dispose();
          tracersRef.current.splice(i, 1);
        }
      }

      // Update blast chunks
      for (let i = chunksRef.current.length - 1; i >= 0; i--) {
        const c = chunksRef.current[i];
        c.life -= dt * 1.8;
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.y += c.vy * dt;
        c.mesh.position.z += c.vz * dt;
        c.vy -= 11 * dt;
        c.mesh.rotation.x += 6 * dt;
        c.mesh.scale.setScalar(Math.max(0.01, c.life));
        if (c.life <= 0 || c.mesh.position.y < 0.05) {
          scene.remove(c.mesh);
          chunksRef.current.splice(i, 1);
        }
      }

      // Update floating score popups
      let popChanged = false;
      for (let i = popupsRef.current.length - 1; i >= 0; i--) {
        const p = popupsRef.current[i];
        p.y += 1.6 * dt;
        p.life -= dt * 1.4;
        if (p.life <= 0) {
          popupsRef.current.splice(i, 1);
          popChanged = true;
        }
      }
      if (popChanged) syncPopups();

      // Subtle camera shake on wall impact
      camera.position.x = -0.5 + (shakeRef.current > 0.02 ? (Math.random() - 0.5) * shakeRef.current : 0);
      camera.position.y = 11.5 + (shakeRef.current > 0.02 ? (Math.random() - 0.5) * shakeRef.current : 0);

      renderer.render(scene, camera);

      // Project DOM word plates & score popups cleanly above 3D zombies
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      for (const z of zombiesRef.current) {
        const el = labelElsRef.current[z.id];
        if (!el) continue;
        _projPos.set(z.x, z.isBrute ? 3.05 : 2.45, z.z);
        const proj = projectWorldToScreen(_projPos, camera, w, h);
        if (proj.visible) {
          const cx = Math.max(52, Math.min(w - 52, proj.x));
          const cy = Math.max(16, Math.min(h - 24, proj.y));
          el.style.opacity = '1';
          el.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        } else {
          el.style.opacity = '0';
        }
      }

      for (const p of popupsRef.current) {
        const el = popupElsRef.current[p.id];
        if (!el) continue;
        _projPos.set(p.x, p.y, p.z);
        const proj = projectWorldToScreen(_projPos, camera, w, h);
        if (proj.visible) {
          el.style.opacity = String(Math.max(0, p.life));
          el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }
    });

    return () => {
      resizeObs.disconnect();
      sceneRef.current = null;
      studio.dispose();
    };
  }, [buildFreshDeck, finishGame, syncLabels, syncPopups]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 font-mono-tabular text-sm">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <span className="text-slate-500 mr-1.5">SCORE</span>
            <strong className="text-white text-lg">{score}</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">WAVE</span>
            <strong className="text-amber-400 text-lg">{wave}</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">WALL</span>
            <strong className={`text-lg ${wallHp > 40 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {wallHp}%
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-sky-400" />
            <span className="text-slate-500">EMP</span>
            <strong className="text-sky-400 text-lg">{empCharge}/10</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">WPM</span>
            <strong className="text-slate-200 text-lg">{wpm}</strong>
          </div>
        </div>

        {phase === 'PLAYING' && (
          <button
            type="button"
            onClick={startGame}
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

      <div className="relative h-[400px] rounded-xl overflow-hidden border border-slate-800/90 bg-[#09101E] shadow-[0_14px_40px_rgba(0,0,0,0.5)]">
        <div ref={mountRef} className="w-full h-full" aria-label="3D Zombie Siege tactical outpost" />

        {/* Projected Word Plates & Floating Score Popups */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
          {labels.map((z) => (
            <div
              key={z.id}
              ref={(el) => {
                labelElsRef.current[z.id] = el;
              }}
              style={{ opacity: 0 }}
              className={`absolute top-0 left-0 px-2 py-0.5 rounded font-mono text-xs sm:text-sm font-semibold whitespace-nowrap border ${
                z.isLocked
                  ? 'bg-[#0B0F17]/95 border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.35)]'
                  : z.isBrute
                    ? 'bg-[#0B0F17]/90 border-rose-500/80'
                    : 'bg-[#0B0F17]/88 border-slate-700'
              }`}
            >
              <span className="text-emerald-400">{z.word.slice(0, z.typed)}</span>
              <span className={z.isLocked ? 'text-white' : 'text-slate-200'}>
                {z.word.slice(z.typed)}
              </span>
            </div>
          ))}

          {popups.map((p) => (
            <div
              key={p.id}
              ref={(el) => {
                popupElsRef.current[p.id] = el;
              }}
              style={{ opacity: 0, color: p.color }}
              className="absolute top-0 left-0 font-mono text-sm font-bold whitespace-nowrap"
            >
              {p.text}
            </div>
          ))}
        </div>

        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 z-20 bg-[#09101E]/82 flex flex-col items-center justify-center p-6 text-center space-y-4 animate-pop-in">
            <Crosshair className="w-7 h-7 text-[#E11D48]" />
            <h3 className="font-display text-3xl font-bold text-white">Zombie Siege 3D</h3>
            <button
              type="button"
              onClick={startGame}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] active:scale-[0.98] rounded-lg transition-all whitespace-nowrap cursor-pointer"
            >
              Defend Outpost
            </button>
          </div>
        )}

        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 z-20 bg-[#09101E]/88 flex flex-col items-center justify-center p-6 text-center space-y-4 animate-pop-in">
            <Shield className="w-7 h-7 text-rose-400" />
            <h3 className="font-display text-3xl font-bold text-white">Barricade Breached</h3>
            <div className="flex flex-wrap items-center justify-center gap-5 font-mono-tabular text-sm text-slate-200">
              <span>Score <strong>{score}</strong></span>
              <span>Eliminated <strong>{kills}</strong></span>
              <span><strong>{wpm}</strong> WPM</span>
              <span><strong>{accuracy}%</strong> Acc</span>
            </div>
            <button
              type="button"
              onClick={startGame}
              title="Shortcut: Tab + Enter"
              className={`px-6 py-2.5 text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                tabArmed
                  ? 'bg-amber-500 text-slate-950 animate-tab-armed'
                  : 'text-white bg-[#E11D48] hover:bg-[#BE123C]'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              {tabArmed ? 'Press Enter' : 'Play Again'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
