import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Crosshair, RotateCcw, Shield } from 'lucide-react';
import { createFreshWordQueue, METEOR_WORDS } from '../data/typingContent';
import { soundEngine } from '../lib/sound';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import {
  buildDefenseTurret3D,
  buildMeteor3D,
  createStudioContext,
  projectWorldToScreen,
} from '../lib/threeEngine';
import type { Difficulty } from '../types/game';

interface MeteorDefenseGameProps {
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

interface MeteorEntity {
  id: number;
  word: string;
  typed: number;
  x: number;
  y: number;
  z: number;
  speed: number;
  radius: number;
  rotSpeedX: number;
  rotSpeedY: number;
  group: THREE.Group;
  rock: THREE.Mesh;
  ring: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
}

interface MeteorLabelData {
  id: number;
  word: string;
  typed: number;
  isLocked: boolean;
}

interface LaserBeam3D {
  mesh: THREE.Mesh;
  life: number;
}

interface Shockwave3D {
  mesh: THREE.Mesh;
  maxScale: number;
  life: number;
}

interface Debris3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

type MeteorPhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

const _tmpPos = new THREE.Vector3();
const _beamDir = new THREE.Vector3();
const _beamMid = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _aimVec = new THREE.Vector3();

export const MeteorDefenseGame: React.FC<MeteorDefenseGameProps> = ({
  onGameComplete,
}) => {
  const [phase, setPhase] = useState<MeteorPhase>('TITLE_MENU');
  const [score, setScore] = useState(0);
  const [wave, setWave] = useState(1);
  const [shield, setShield] = useState(100);
  const [combo, setCombo] = useState(0);
  const [destroyed, setDestroyed] = useState(0);
  const [wpm, setWpm] = useState(0);
  const [accuracy, setAccuracy] = useState(100);
  const [labels, setLabels] = useState<MeteorLabelData[]>([]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelElsRef = useRef<Record<number, HTMLDivElement | null>>({});
  const sceneRef = useRef<THREE.Scene | null>(null);
  const meteorsRef = useRef<MeteorEntity[]>([]);
  const lasersRef = useRef<LaserBeam3D[]>([]);
  const shockwavesRef = useRef<Shockwave3D[]>([]);
  const debrisRef = useRef<Debris3D[]>([]);
  const activeTargetIdRef = useRef<number | null>(null);
  const nextIdRef = useRef(1);
  const scoreRef = useRef(0);
  const waveRef = useRef(1);
  const shieldRef = useRef(100);
  const comboRef = useRef(0);
  const destroyedRef = useRef(0);
  const correctCharsRef = useRef(0);
  const errorCharsRef = useRef(0);
  const startedAtRef = useRef<number>(Date.now());
  const phaseRef = useRef<MeteorPhase>('TITLE_MENU');
  const spawnCooldownRef = useRef(0);
  const turretRecoilRef = useRef(0);
  const shieldHitFlashRef = useRef(0);
  const shakeRef = useRef(0);
  const wordDecksRef = useRef<Record<number, string[]>>({});
  const lastSpawnedWordRef = useRef<string>('');

  const syncLabels = useCallback(() => {
    setLabels(
      meteorsRef.current.map((m) => ({
        id: m.id,
        word: m.word,
        typed: m.typed,
        isLocked: m.id === activeTargetIdRef.current,
      }))
    );
  }, []);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const clearSceneEntities = useCallback(() => {
    const scene = sceneRef.current;
    if (scene) {
      meteorsRef.current.forEach((m) => scene.remove(m.group));
      lasersRef.current.forEach((l) => scene.remove(l.mesh));
      shockwavesRef.current.forEach((s) => scene.remove(s.mesh));
      debrisRef.current.forEach((d) => scene.remove(d.mesh));
    }
    meteorsRef.current = [];
    lasersRef.current = [];
    shockwavesRef.current = [];
    debrisRef.current = [];
    setLabels([]);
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
      const diff: Difficulty =
        waveRef.current >= 4 ? 'pro' : waveRef.current >= 2 ? 'intermediate' : 'beginner';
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
        // Non-blocking save failure
      }
    }
  }, [onGameComplete]);

  const startGame = useCallback(() => {
    clearSceneEntities();
    activeTargetIdRef.current = null;
    scoreRef.current = 0;
    waveRef.current = 1;
    shieldRef.current = 100;
    comboRef.current = 0;
    destroyedRef.current = 0;
    correctCharsRef.current = 0;
    errorCharsRef.current = 0;
    turretRecoilRef.current = 0;
    shieldHitFlashRef.current = 0;
    shakeRef.current = 0;
    startedAtRef.current = Date.now();
    spawnCooldownRef.current = 0.2;

    const freshDecks: Record<number, string[]> = {};
    for (const key of Object.keys(METEOR_WORDS)) {
      const wNum = Number(key);
      freshDecks[wNum] = createFreshWordQueue(
        METEOR_WORDS[wNum],
        METEOR_WORDS[wNum].length,
        lastSpawnedWordRef.current
      );
    }
    wordDecksRef.current = freshDecks;

    setScore(0);
    setWave(1);
    setShield(100);
    setCombo(0);
    setDestroyed(0);
    setWpm(0);
    setAccuracy(100);
    phaseRef.current = 'PLAYING';
    setPhase('PLAYING');
    soundEngine.playCountdown(true);
  }, [clearSceneEntities]);

  const { tabArmed } = useTabEnterRestart(startGame, phase !== 'TITLE_MENU');

  // Keyboard target lock & 3D plasma laser firing
  useEffect(() => {
    const beamGeo = new THREE.CylinderGeometry(0.11, 0.16, 1, 8);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const swGeo = new THREE.TorusGeometry(1, 0.12, 8, 28);
    const swMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const debGeo = new THREE.DodecahedronGeometry(0.24, 0);
    const debMats = [0xfde68a, 0xf59e0b, 0xfb7185].map(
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

      let target = meteorsRef.current.find((m) => m.id === activeTargetIdRef.current) || null;
      if (!target) {
        const candidates = meteorsRef.current
          .filter((m) => m.word[0] === ch)
          .sort((a, b) => a.y - b.y); // closest to planet shield (lowest Y)
        if (candidates.length > 0) {
          target = candidates[0];
          activeTargetIdRef.current = target.id;
        }
      }

      if (target && target.word[target.typed] === ch) {
        target.typed += 1;
        correctCharsRef.current += 1;
        turretRecoilRef.current = 1;
        soundEngine.playLaser();

        if (scene) {
          // Spawn 3D plasma bolt from orbital turret (0, -4.6, 2) to meteor
          const start = new THREE.Vector3(0, -4.4, 1.8);
          const end = new THREE.Vector3(target.x, target.y, target.z);
          _beamDir.subVectors(end, start);
          const len = _beamDir.length();
          _beamMid.addVectors(start, end).multiplyScalar(0.5);

          const laser = new THREE.Mesh(beamGeo, beamMat.clone());
          laser.position.copy(_beamMid);
          laser.scale.set(1, len, 1);
          laser.quaternion.setFromUnitVectors(_upAxis, _beamDir.normalize());
          scene.add(laser);
          lasersRef.current.push({ mesh: laser, life: 1 });

          // Impact spark burst
          for (let i = 0; i < 4; i++) {
            const dm = new THREE.Mesh(debGeo, debMats[i % debMats.length]);
            dm.position.set(target.x, target.y, target.z);
            dm.scale.setScalar(0.6);
            scene.add(dm);
            debrisRef.current.push({
              mesh: dm,
              vx: (Math.random() - 0.5) * 9,
              vy: (Math.random() - 0.5) * 9,
              vz: (Math.random() - 0.5) * 6,
              life: 0.45,
            });
          }
        }

        if (target.typed >= target.word.length) {
          if (scene) {
            // 3D Shockwave torus + debris explosion
            const sw = new THREE.Mesh(swGeo, swMat.clone());
            sw.position.set(target.x, target.y, target.z);
            sw.scale.setScalar(0.4);
            scene.add(sw);
            shockwavesRef.current.push({ mesh: sw, maxScale: target.radius * 3.4, life: 1 });

            for (let i = 0; i < 16; i++) {
              const dm = new THREE.Mesh(debGeo, debMats[i % debMats.length]);
              dm.position.set(target.x, target.y, target.z);
              scene.add(dm);
              debrisRef.current.push({
                mesh: dm,
                vx: (Math.random() - 0.5) * 14,
                vy: (Math.random() - 0.5) * 14,
                vz: (Math.random() - 0.5) * 10,
                life: 0.75 + Math.random() * 0.35,
              });
            }

            scene.remove(target.group);
          }

          meteorsRef.current = meteorsRef.current.filter((m) => m.id !== target!.id);
          activeTargetIdRef.current = null;
          comboRef.current += 1;
          destroyedRef.current += 1;
          const mult = Math.min(5, 1 + Math.floor(comboRef.current / 5));
          scoreRef.current += target.word.length * 25 * mult;
          waveRef.current = Math.min(5, 1 + Math.floor(destroyedRef.current / 8));

          setScore(scoreRef.current);
          setCombo(comboRef.current);
          setDestroyed(destroyedRef.current);
          setWave(waveRef.current);
          soundEngine.playWordBoost();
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
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      beamGeo.dispose();
      beamMat.dispose();
      swGeo.dispose();
      swMat.dispose();
      debGeo.dispose();
      debMats.forEach((m) => m.dispose());
    };
  }, [syncLabels]);

  // 3D Deep-Space Orbital Defense Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const studio = createStudioContext(container, {
      backgroundColor: 0x060913,
      fogColor: 0x060913,
      fogDensity: 0.012,
      exposure: 1.2,
    });
    const { renderer, scene } = studio;
    sceneRef.current = scene;

    const initW = Math.max(320, container.clientWidth);
    const initH = Math.max(340, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(48, initW / initH, 0.5, 180);
    camera.position.set(0, 1.4, 21.5);
    camera.lookAt(0, 0.6, 0);

    // Warm key + cool rim deep-space lighting
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.75);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff1db, 2.1);
    keyLight.position.set(16, 20, 18);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xe11d48, 0.9);
    rimLight.position.set(-18, 6, -12);
    scene.add(rimLight);

    // 3D Starfield (Points)
    const starCount = 420;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 90;
      starPos[i * 3 + 1] = -8 + Math.random() * 44;
      starPos[i * 3 + 2] = -45 - Math.random() * 45;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.24, transparent: true, opacity: 0.85 })
    );
    scene.add(stars);

    // Rotating 3D Ringed Planet in Upper-Right Deep Space
    const planetGroup = new THREE.Group();
    planetGroup.position.set(13, 8.2, -24);
    const planetBody = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 24, 20),
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.78,
        metalness: 0.15,
      })
    );
    planetGroup.add(planetBody);
    const planetRing = new THREE.Mesh(
      new THREE.TorusGeometry(5.2, 0.32, 4, 42),
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.6,
        metalness: 0.3,
        transparent: true,
        opacity: 0.45,
      })
    );
    planetRing.rotation.x = Math.PI * 0.42;
    planetRing.rotation.y = -0.25;
    planetGroup.add(planetRing);
    scene.add(planetGroup);

    // Curved 3D Planetary Surface & Glowing Orbital Energy Shield Dome
    const planetCurve = new THREE.Mesh(
      new THREE.SphereGeometry(28, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.32),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.85,
        metalness: 0.2,
      })
    );
    planetCurve.position.set(0, -33.2, 0);
    scene.add(planetCurve);

    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
    });
    const shieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(28.55, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.32),
      shieldMat
    );
    shieldDome.position.set(0, -33.2, 0);
    scene.add(shieldDome);

    // Armored 9-part 3D Twin-Barrel Orbital Defense Turret
    const turret = buildDefenseTurret3D(0x38bdf8);
    turret.group.position.set(0, -6.2, 1.8);
    turret.group.scale.setScalar(0.95);
    scene.add(turret.group);

    const shieldShockGeo = new THREE.TorusGeometry(1, 0.12, 8, 28);
    const shieldShockMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const drawNextWordForWave = (currentWave: number): string => {
      const pool = METEOR_WORDS[currentWave] || METEOR_WORDS[5];
      if (!wordDecksRef.current[currentWave] || wordDecksRef.current[currentWave].length === 0) {
        wordDecksRef.current[currentWave] = createFreshWordQueue(
          pool,
          pool.length,
          lastSpawnedWordRef.current
        );
      }
      const deck = wordDecksRef.current[currentWave];
      const existingStarts = new Set(meteorsRef.current.map((m) => m.word[0]));
      const idx = deck.findIndex((w) => !existingStarts.has(w[0]));
      const chosen = idx >= 0 ? deck.splice(idx, 1)[0] : deck.pop()!;
      lastSpawnedWordRef.current = chosen;
      return chosen;
    };

    const spawnMeteor = () => {
      const currentWave = waveRef.current;
      const word = drawNextWordForWave(currentWave);
      const radius = 0.72 + Math.min(0.45, word.length * 0.055);
      const built = buildMeteor3D(radius);
      const x = (Math.random() - 0.5) * 19;
      const y = 10.5;
      const z = (Math.random() - 0.5) * 3.5 - 1.5;
      built.group.position.set(x, y, z);
      scene.add(built.group);

      meteorsRef.current.push({
        id: nextIdRef.current++,
        word,
        typed: 0,
        x,
        y,
        z,
        speed: 1.55 + currentWave * 0.45 + Math.random() * 0.5,
        radius,
        rotSpeedX: (Math.random() - 0.5) * 2.2,
        rotSpeedY: (Math.random() - 0.5) * 2.2,
        group: built.group,
        rock: built.rock,
        ring: built.ring,
        coreMat: built.coreMat,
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
      turretRecoilRef.current = Math.max(0, turretRecoilRef.current - dt * 7);
      shieldHitFlashRef.current = Math.max(0, shieldHitFlashRef.current - dt * 2.5);
      shakeRef.current = Math.max(0, shakeRef.current - dt * 16);

      // Gentle space drift
      stars.rotation.z = elapsed * 0.008;
      planetGroup.rotation.y = elapsed * 0.06;
      shieldDome.rotation.y = elapsed * 0.04;

      // Shield health / impact lighting
      const healthy = shieldRef.current > 35;
      if (shieldHitFlashRef.current > 0.1) {
        shieldMat.color.setHex(0xf43f5e);
        shieldMat.emissive.setHex(0xe11d48);
        shieldMat.opacity = 0.35 + shieldHitFlashRef.current * 0.4;
      } else {
        shieldMat.color.setHex(healthy ? 0x38bdf8 : 0xf43f5e);
        shieldMat.emissive.setHex(healthy ? 0x0284c7 : 0xe11d48);
        shieldMat.opacity = 0.24 + Math.sin(elapsed * 2.5) * 0.04;
      }
      turret.coreMat.color.setHex(healthy ? 0x38bdf8 : 0xfb7185);
      turret.coreMat.emissive.setHex(healthy ? 0x38bdf8 : 0xfb7185);

      // Gameplay update
      if (phaseRef.current === 'PLAYING') {
        spawnCooldownRef.current -= dt;
        const maxActive = Math.min(7, 3 + waveRef.current);
        if (spawnCooldownRef.current <= 0 && meteorsRef.current.length < maxActive) {
          spawnMeteor();
          spawnCooldownRef.current = Math.max(0.75, 1.95 - waveRef.current * 0.22);
        }

        let changed = false;
        const remaining: MeteorEntity[] = [];
        for (const m of meteorsRef.current) {
          m.y -= m.speed * dt;
          m.group.position.set(m.x, m.y, m.z);
          m.rock.rotation.x += m.rotSpeedX * dt;
          m.rock.rotation.y += m.rotSpeedY * dt;

          const isLocked = m.id === activeTargetIdRef.current;
          m.ring.visible = isLocked;
          if (isLocked) {
            m.ring.rotation.z = elapsed * 2.8;
            m.ring.scale.setScalar(1 + Math.sin(elapsed * 10) * 0.08);
            m.coreMat.emissiveIntensity = 2.6;
          } else {
            m.coreMat.emissiveIntensity = 1.4;
          }

          if (m.y - m.radius <= -4.9) {
            if (activeTargetIdRef.current === m.id) activeTargetIdRef.current = null;
            scene.remove(m.group);
            changed = true;
            shieldRef.current = Math.max(0, shieldRef.current - 20);
            shieldHitFlashRef.current = 1;
            shakeRef.current = 0.6;
            comboRef.current = 0;

            const sw = new THREE.Mesh(shieldShockGeo, shieldShockMat.clone());
            sw.position.set(m.x, -4.7, m.z);
            sw.rotation.x = Math.PI / 2;
            scene.add(sw);
            shockwavesRef.current.push({ mesh: sw, maxScale: 4.5, life: 1 });

            setShield(shieldRef.current);
            setCombo(0);
            soundEngine.playError();
            if (shieldRef.current <= 0) {
              finishGame();
            }
          } else {
            remaining.push(m);
          }
        }
        meteorsRef.current = remaining;
        if (changed) syncLabels();
      }

      // Smooth 3D turret aiming toward locked meteor
      const locked = meteorsRef.current.find((m) => m.id === activeTargetIdRef.current);
      if (locked) {
        _aimVec.set(locked.x, locked.y, locked.z);
      } else {
        _aimVec.set(Math.sin(elapsed * 0.7) * 4, 6, -1.5);
      }
      turret.head.lookAt(_aimVec);
      turret.head.rotateY(Math.PI); // barrel points along local -Z
      turret.barrels.position.z = turretRecoilRef.current * 0.45;
      turret.muzzleLight.intensity = turretRecoilRef.current * 5.5;

      // Update 3D laser beams
      for (let i = lasersRef.current.length - 1; i >= 0; i--) {
        const l = lasersRef.current[i];
        l.life -= dt * 7;
        const mat = l.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, l.life);
        l.mesh.scale.x = Math.max(0.05, l.life);
        l.mesh.scale.z = Math.max(0.05, l.life);
        if (l.life <= 0) {
          scene.remove(l.mesh);
          mat.dispose();
          lasersRef.current.splice(i, 1);
        }
      }

      // Update 3D shockwave rings
      for (let i = shockwavesRef.current.length - 1; i >= 0; i--) {
        const sw = shockwavesRef.current[i];
        sw.life -= dt * 2.8;
        const mat = sw.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, sw.life * 0.85);
        sw.mesh.scale.setScalar(0.5 + (1 - sw.life) * sw.maxScale);
        if (sw.life <= 0) {
          scene.remove(sw.mesh);
          mat.dispose();
          shockwavesRef.current.splice(i, 1);
        }
      }

      // Update 3D explosion debris
      for (let i = debrisRef.current.length - 1; i >= 0; i--) {
        const d = debrisRef.current[i];
        d.life -= dt * 1.9;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y += d.vy * dt;
        d.mesh.position.z += d.vz * dt;
        d.mesh.rotation.x += 5 * dt;
        d.mesh.rotation.y += 4 * dt;
        d.mesh.scale.setScalar(Math.max(0.01, d.life));
        if (d.life <= 0) {
          scene.remove(d.mesh);
          debrisRef.current.splice(i, 1);
        }
      }

      // Camera shake on shield impact
      camera.position.x = shakeRef.current > 0.02 ? (Math.random() - 0.5) * shakeRef.current : 0;
      camera.position.y = 1.4 + (shakeRef.current > 0.02 ? (Math.random() - 0.5) * shakeRef.current : 0);

      renderer.render(scene, camera);

      // Project crisp DOM word plates beneath each 3D meteor
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      for (const m of meteorsRef.current) {
        const el = labelElsRef.current[m.id];
        if (!el) continue;
        _tmpPos.set(m.x, m.y - m.radius - 0.65, m.z);
        const proj = projectWorldToScreen(_tmpPos, camera, w, h);
        if (proj.visible) {
          const clampedX = Math.max(46, Math.min(w - 46, proj.x));
          const clampedY = Math.max(18, Math.min(h - 24, proj.y));
          el.style.opacity = '1';
          el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, 0)`;
        } else {
          el.style.opacity = '0';
        }
      }
    });

    return () => {
      resizeObs.disconnect();
      shieldShockGeo.dispose();
      shieldShockMat.dispose();
      sceneRef.current = null;
      studio.dispose();
    };
  }, [finishGame, syncLabels]);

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
            <strong className="text-amber-400 text-lg">{wave}/5</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">SHIELD</span>
            <strong className={`text-lg ${shield > 40 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {shield}%
            </strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">COMBO</span>
            <strong className="text-white text-lg">{combo}x</strong>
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
            title="Shortcut: Tab + Enter"
            className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
              tabArmed
                ? 'text-amber-300 bg-amber-500/15 border border-amber-400 animate-tab-armed'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {tabArmed ? 'Press Enter' : 'Restart'}
          </button>
        )}
      </div>

      <div className="relative h-[400px] rounded-xl overflow-hidden border border-slate-800/90 bg-[#060913] shadow-[0_14px_40px_rgba(0,0,0,0.5)]">
        {/* Isolated WebGL mount container */}
        <div ref={mountRef} className="w-full h-full" aria-label="3D Meteor Defense orbital arena" />

        {/* Projected Crisp DOM Word Plates */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
          {labels.map((m) => (
            <div
              key={m.id}
              ref={(el) => {
                labelElsRef.current[m.id] = el;
              }}
              style={{ opacity: 0 }}
              className={`absolute top-0 left-0 px-2.5 py-0.5 rounded font-mono text-sm font-semibold whitespace-nowrap border ${
                m.isLocked
                  ? 'bg-[#0B0F17]/95 border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.35)]'
                  : 'bg-[#0B0F17]/88 border-slate-700'
              }`}
            >
              <span className="text-emerald-400">{m.word.slice(0, m.typed)}</span>
              <span className={m.isLocked ? 'text-white' : 'text-slate-200'}>
                {m.word.slice(m.typed)}
              </span>
            </div>
          ))}
        </div>

        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 z-20 bg-[#060913]/80 flex flex-col items-center justify-center p-6 text-center space-y-4 animate-pop-in">
            <Crosshair className="w-7 h-7 text-amber-400" />
            <h3 className="font-display text-3xl font-bold text-white">Meteor Defense 3D</h3>
            <button
              type="button"
              onClick={startGame}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] active:scale-[0.98] rounded-lg transition-all whitespace-nowrap cursor-pointer"
            >
              Start
            </button>
          </div>
        )}

        {phase === 'GAME_OVER' && (
          <div className="absolute inset-0 z-20 bg-[#060913]/88 flex flex-col items-center justify-center p-6 text-center space-y-4 animate-pop-in">
            <Shield className="w-7 h-7 text-rose-400" />
            <h3 className="font-display text-3xl font-bold text-white">Game Over</h3>
            <div className="flex flex-wrap items-center justify-center gap-5 font-mono-tabular text-sm text-slate-200">
              <span>Score <strong>{score}</strong></span>
              <span>Cleared <strong>{destroyed}</strong></span>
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
