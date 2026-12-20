import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bomb,
  Coins,
  Crosshair,
  Heart,
  Map as MapIcon,
  Play,
  RotateCcw,
  ShoppingBag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import * as THREE from 'three';
import {
  BOMB_IMAGE,
  BOMB_PRICE,
  DEAD_HIGHWAY_MAPS,
  HIGHWAY_GUNS,
  HIGHWAY_MODES,
  loadHighwaySave,
  MEDKIT_HEAL_AMOUNT,
  MEDKIT_PRICE,
  persistHighwaySave,
  TIME_PRESET_MINUTES,
  ZOMBIE_SIZE_CONFIG,
  ZOMBIE_WORDS_EASY,
  ZOMBIE_WORDS_HARD,
  ZOMBIE_WORDS_MED,
  type DeadHighwaySave,
  type HighwayBiome,
  type HighwayGun,
  type HighwayMapZone,
  type HighwayMode,
  type HighwayModeId,
  type ZombieSizeClass,
} from '../data/deadHighwayData';
import { deadHighwayAudio } from '../lib/deadHighwayAudio';
import {
  buildBiomePropsGroup,
  buildConvoyTruckBed3D,
  buildHighwayGun3D,
  buildRealisticZombie3D,
  createBiomeRoadTexture,
  createHighwaySkyTexture,
  type HighwayGunRig,
  type RealisticZombieRig,
} from '../lib/deadHighwayModels';
import {
  createContactShadowTexture,
  createStudioContext,
  projectWorldToScreen,
} from '../lib/threeEngine';
import type { Difficulty } from '../types/game';

interface DeadHighwayGameProps {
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

type HighwayView = 'GAME' | 'MAP' | 'SHOP';
type HighwayPhase = 'TITLE' | 'PLAYING' | 'VICTORY' | 'DEFEAT';

interface HighwayZombieEntity {
  id: number;
  word: string;
  typed: number;
  x: number;
  z: number;
  speed: number;
  knockbackVel: number;
  torsoRecoil: number;
  stridePhase: number;
  sizeClass: ZombieSizeClass;
  hitFlash: number;
  rig: RealisticZombieRig;
}

interface RagdollEntity {
  rig: RealisticZombieRig;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVz: number;
  life: number;
  bounced: boolean;
}

interface BloodPoolDecal {
  mesh: THREE.Mesh;
  life: number;
}

interface BulletTracer {
  mesh: THREE.Mesh;
  life: number;
}

interface BloodParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  life: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  life: number;
  maxScale: number;
}

interface ProjectedZombieLabel {
  id: number;
  word: string;
  typed: number;
  x: number;
  y: number;
  scale: number;
  active: boolean;
  sizeClass: ZombieSizeClass;
  danger: boolean;
}

interface FloatingCoinPopup {
  id: number;
  text: string;
  color: string;
  x: number;
  y: number;
  z: number;
  life: number;
}

interface ProjectedPopup {
  id: number;
  text: string;
  color: string;
  x: number;
  y: number;
  opacity: number;
}

const TRUCK_HIT_Z = 3.25;
const SPAWN_Z = 38;
const WORLD_MAP_IMG = '/src/assets/images/dead_highway_world_map_1797753849732.jpg';

const _upAxis = new THREE.Vector3(0, 1, 0);
const _beamDir = new THREE.Vector3();
const _beamMid = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
const _projPoint = new THREE.Vector3();

function pickWordForMode(modeId: HighwayModeId, used: Set<string>): string {
  const pool =
    modeId === 'low'
      ? ZOMBIE_WORDS_EASY
      : modeId === 'medium'
        ? [...ZOMBIE_WORDS_EASY.slice(16), ...ZOMBIE_WORDS_MED.slice(0, 32)]
        : modeId === 'moderate'
          ? ZOMBIE_WORDS_MED
          : modeId === 'hard'
            ? [...ZOMBIE_WORDS_MED.slice(18), ...ZOMBIE_WORDS_HARD.slice(0, 38)]
            : ZOMBIE_WORDS_HARD;
  const candidates = pool.filter((w) => !used.has(w[0]));
  const finalPool = candidates.length > 0 ? candidates : pool;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}

function formatClock(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const DeadHighwayGame: React.FC<DeadHighwayGameProps> = ({ onGameComplete }) => {
  const [save, setSave] = useState<DeadHighwaySave>(() => loadHighwaySave());
  const [view, setView] = useState<HighwayView>('GAME');
  const [selectedMapId, setSelectedMapId] = useState<HighwayBiome>('highway');
  const [selectedModeId, setSelectedModeId] = useState<HighwayModeId>('medium');
  const [durationMinutes, setDurationMinutes] = useState<number>(5);
  const [customMinInput, setCustomMinInput] = useState<string>('');
  const [isCustomTime, setIsCustomTime] = useState(false);

  const [phase, setPhase] = useState<HighwayPhase>('TITLE');
  const [sfxMuted, setSfxMuted] = useState(() => deadHighwayAudio.isMuted());
  const [shopNotice, setShopNotice] = useState<string | null>(null);

  // Live HUD state
  const [hp, setHp] = useState(100);
  const [kills, setKills] = useState(0);
  const [timeLeftSec, setTimeLeftSec] = useState(300);
  const [sessionCoins, setSessionCoins] = useState(0);
  const [wpm, setWpm] = useState(0);
  const [accuracy, setAccuracy] = useState(100);
  const [streak, setStreak] = useState(0);
  const [labels, setLabels] = useState<ProjectedZombieLabel[]>([]);
  const [popups, setPopups] = useState<ProjectedPopup[]>([]);
  const [healFlash, setHealFlash] = useState(false);
  const [bombFlash, setBombFlash] = useState(false);
  const [damageFlash, setDamageFlash] = useState(false);
  const [lastResult, setLastResult] = useState<{
    cleared: boolean;
    kills: number;
    wpm: number;
    accuracy: number;
    earnedCoins: number;
    modeBonus: number;
    reason: string;
  } | null>(null);

  const selectedMap: HighwayMapZone = useMemo(
    () => DEAD_HIGHWAY_MAPS.find((m) => m.id === selectedMapId) || DEAD_HIGHWAY_MAPS[0],
    [selectedMapId]
  );

  const selectedMode: HighwayMode = useMemo(
    () => HIGHWAY_MODES.find((m) => m.id === selectedModeId) || HIGHWAY_MODES[1],
    [selectedModeId]
  );

  const equippedGun: HighwayGun = useMemo(
    () => HIGHWAY_GUNS.find((g) => g.id === save.equippedGun) || HIGHWAY_GUNS[0],
    [save.equippedGun]
  );

  const activeDurationSec = Math.max(60, Math.round(durationMinutes * 60));

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const shadowTexRef = useRef<THREE.CanvasTexture | null>(null);
  const gunMountRef = useRef<THREE.Group | null>(null);
  const gunnerUpperRef = useRef<THREE.Group | null>(null);
  const gunRigRef = useRef<HighwayGunRig | null>(null);
  const wheelsRef = useRef<THREE.Object3D[]>([]);
  const skyMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const fogRef = useRef<THREE.Fog | null>(null);
  const roadMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const groundMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const roadTexRef = useRef<THREE.CanvasTexture | null>(null);
  const propsGroupRef = useRef<THREE.Group | null>(null);
  const scrollItemsRef = useRef<THREE.Object3D[]>([]);
  const snowPointsRef = useRef<THREE.Points | null>(null);
  const currentBiomeRef = useRef<HighwayBiome>(selectedMap.id);

  // Simulation refs
  const phaseRef = useRef<HighwayPhase>('TITLE');
  const mapRef = useRef<HighwayMapZone>(selectedMap);
  const modeRef = useRef<HighwayMode>(selectedMode);
  const durationSecRef = useRef<number>(activeDurationSec);
  const gunRef = useRef<HighwayGun>(equippedGun);
  const saveRef = useRef<DeadHighwaySave>(save);

  const zombiesRef = useRef<HighwayZombieEntity[]>([]);
  const ragdollsRef = useRef<RagdollEntity[]>([]);
  const bloodPoolsRef = useRef<BloodPoolDecal[]>([]);
  const tracersRef = useRef<BulletTracer[]>([]);
  const bloodParticlesRef = useRef<BloodParticle[]>([]);
  const wavesRef = useRef<ShockwaveRing[]>([]);
  const popupsRef = useRef<FloatingCoinPopup[]>([]);

  const nextIdRef = useRef(1);
  const activeZombieIdRef = useRef<number | null>(null);
  const spawnTimerRef = useRef(0.5);
  const timeLeftRef = useRef(300);
  const hpRef = useRef(100);
  const killsRef = useRef(0);
  const sessionCoinsRef = useRef(0);
  const correctCharsRef = useRef(0);
  const errorCharsRef = useRef(0);
  const streakRef = useRef(0);
  const startedAtRef = useRef(0);
  const recoilRef = useRef(0);
  const muzzleTimerRef = useRef(0);
  const barrelSpinVelRef = useRef(0);
  const shakeRef = useRef(0);
  const finishedRef = useRef(false);

  const applyBiomeScene = useCallback((mapZone: HighwayMapZone) => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    if (!scene) return;

    if (skyMatRef.current) {
      const oldMap = skyMatRef.current.map;
      skyMatRef.current.map = createHighwaySkyTexture(mapZone.skyTopHex, mapZone.fogHex);
      skyMatRef.current.needsUpdate = true;
      oldMap?.dispose();
    }
    if (fogRef.current) {
      fogRef.current.color.setHex(mapZone.fogHex);
    }
    if (groundMatRef.current) {
      groundMatRef.current.color.setHex(mapZone.groundHex);
    }
    if (roadMatRef.current && renderer) {
      const oldRoad = roadMatRef.current.map;
      const freshRoad = createBiomeRoadTexture(mapZone.id, renderer.capabilities.getMaxAnisotropy());
      freshRoad.repeat.set(1, 14);
      roadMatRef.current.map = freshRoad;
      roadMatRef.current.needsUpdate = true;
      roadTexRef.current = freshRoad;
      oldRoad?.dispose();
    }
    if (propsGroupRef.current) {
      scene.remove(propsGroupRef.current);
      propsGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
    }
    const built = buildBiomePropsGroup(mapZone.id);
    scene.add(built.group);
    propsGroupRef.current = built.group;
    scrollItemsRef.current = built.scrollItems;
    if (snowPointsRef.current) {
      snowPointsRef.current.visible = mapZone.id === 'ice';
    }
    currentBiomeRef.current = mapZone.id;
  }, []);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    mapRef.current = selectedMap;
    if (currentBiomeRef.current !== selectedMap.id) {
      applyBiomeScene(selectedMap);
    }
  }, [selectedMap, applyBiomeScene]);

  useEffect(() => {
    modeRef.current = selectedMode;
  }, [selectedMode]);

  useEffect(() => {
    durationSecRef.current = activeDurationSec;
    if (phaseRef.current === 'TITLE') {
      setTimeLeftSec(activeDurationSec);
    }
  }, [activeDurationSec]);

  useEffect(() => {
    gunRef.current = equippedGun;
    const mount = gunMountRef.current;
    if (!mount) return;
    if (gunRigRef.current) {
      mount.remove(gunRigRef.current.group);
      gunRigRef.current.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
    }
    const freshRig = buildHighwayGun3D(equippedGun.id, equippedGun.muzzleColor);
    mount.add(freshRig.group);
    gunRigRef.current = freshRig;
  }, [equippedGun]);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const updateSave = useCallback((updater: (prev: DeadHighwaySave) => DeadHighwaySave) => {
    setSave((prev) => {
      const next = updater(prev);
      persistHighwaySave(next);
      saveRef.current = next;
      return next;
    });
  }, []);

  const flashNotice = (msg: string) => {
    setShopNotice(msg);
    window.setTimeout(() => setShopNotice((cur) => (cur === msg ? null : cur)), 2000);
  };

  const toggleSfxMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    deadHighwayAudio.setMuted(next);
  };

  const clearEntities = useCallback(() => {
    const scene = sceneRef.current;
    if (scene) {
      zombiesRef.current.forEach((z) => scene.remove(z.rig.group));
      ragdollsRef.current.forEach((r) => scene.remove(r.rig.group));
      bloodPoolsRef.current.forEach((p) => {
        scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
      });
      tracersRef.current.forEach((t) => {
        scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
      });
      bloodParticlesRef.current.forEach((c) => scene.remove(c.mesh));
      wavesRef.current.forEach((w) => {
        scene.remove(w.mesh);
        w.mesh.geometry.dispose();
        (w.mesh.material as THREE.Material).dispose();
      });
    }
    zombiesRef.current = [];
    ragdollsRef.current = [];
    bloodPoolsRef.current = [];
    tracersRef.current = [];
    bloodParticlesRef.current = [];
    wavesRef.current = [];
    popupsRef.current = [];
    activeZombieIdRef.current = null;
    setLabels([]);
    setPopups([]);
  }, []);

  const syncLabels = useCallback(() => {
    const cam = cameraRef.current;
    const container = mountRef.current;
    if (!cam || !container) return;
    const w = Math.max(300, container.clientWidth);
    const h = Math.max(240, container.clientHeight);

    const nextLabels: ProjectedZombieLabel[] = zombiesRef.current.map((z) => {
      const headY = z.sizeClass === 'big' ? 3.15 : z.sizeClass === 'small' ? 1.85 : 2.3;
      _projPoint.set(z.x, headY, z.z);
      const p = projectWorldToScreen(_projPoint, cam, w, h);
      return {
        id: z.id,
        word: z.word,
        typed: z.typed,
        x: p.x,
        y: p.y,
        scale: Math.max(0.7, Math.min(1.14, 1.42 - (z.z / SPAWN_Z) * 0.56)),
        active: z.id === activeZombieIdRef.current,
        sizeClass: z.sizeClass,
        danger: z.z < 10.5,
      };
    });
    setLabels(nextLabels);
  }, []);

  const syncPopups = useCallback(() => {
    const cam = cameraRef.current;
    const container = mountRef.current;
    if (!cam || !container) return;
    const w = Math.max(300, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    setPopups(
      popupsRef.current.map((pp) => {
        _projPoint.set(pp.x, pp.y, pp.z);
        const proj = projectWorldToScreen(_projPoint, cam, w, h);
        return {
          id: pp.id,
          text: pp.text,
          color: pp.color,
          x: proj.x,
          y: proj.y,
          opacity: Math.max(0, pp.life),
        };
      })
    );
  }, []);

  const spawnBloodSpray = useCallback(
    (x: number, y: number, z: number, count: number, isHeavyKill = false) => {
      const scene = sceneRef.current;
      if (!scene) return;
      const geo = new THREE.SphereGeometry(isHeavyKill ? 0.095 : 0.072, 6, 5);
      const shades = [0x991b1b, 0x7f1d1d, 0xdc2626, 0x450a0a];
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(
          geo.clone(),
          new THREE.MeshBasicMaterial({ color: shades[i % shades.length] })
        );
        m.position.set(
          x + (Math.random() - 0.5) * 0.25,
          y + (Math.random() - 0.5) * 0.35,
          z
        );
        const speedMul = isHeavyKill ? 1.5 : 1.0;
        scene.add(m);
        bloodParticlesRef.current.push({
          mesh: m,
          vx: (Math.random() - 0.5) * 6.8 * speedMul,
          vy: (1.5 + Math.random() * 4.2) * speedMul,
          // Directional splatter flies backward (+Z) away from the gunshot barrel!
          vz: (2.8 + Math.random() * 6.5) * speedMul,
          gravity: 16.5,
          life: 0.45 + Math.random() * 0.42,
        });
      }
      geo.dispose();
    },
    []
  );

  const spawnRoadBloodPool = useCallback((x: number, z: number, radius = 0.72) => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (bloodPoolsRef.current.length > 26) {
      const oldest = bloodPoolsRef.current.shift();
      if (oldest) {
        scene.remove(oldest.mesh);
        oldest.mesh.geometry.dispose();
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(radius * (0.78 + Math.random() * 0.45), 14),
      new THREE.MeshBasicMaterial({
        color: 0x5c0f12,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(1.0, 1.35 + Math.random() * 0.4, 1);
    mesh.position.set(x + (Math.random() - 0.5) * 0.3, 0.024, z);
    scene.add(mesh);
    bloodPoolsRef.current.push({ mesh, life: 1 });
  }, []);

  const launchRagdoll = useCallback((z: HighwayZombieEntity, impulseScale = 1) => {
    const isBig = z.sizeClass === 'big';
    const invMass = 1 / ZOMBIE_SIZE_CONFIG[z.sizeClass].mass;
    ragdollsRef.current.push({
      rig: z.rig,
      vx: (Math.random() - 0.5) * 4.2 * invMass,
      vy: (isBig ? 3.2 : 4.4) * impulseScale,
      vz: (7.5 + Math.random() * 5.0) * impulseScale * invMass,
      rotVx: -(4.2 + Math.random() * 3.5) * invMass,
      rotVz: (Math.random() - 0.5) * 4.5 * invMass,
      life: 0.9,
      bounced: false,
    });
    z.rig.lockRing.visible = false;
  }, []);

  const spawnZombie = useCallback(() => {
    const scene = sceneRef.current;
    const shadowTex = shadowTexRef.current;
    if (!scene || !shadowTex) return;
    const mode = modeRef.current;
    const mapZone = mapRef.current;
    if (zombiesRef.current.length >= mode.maxActiveZombies) return;

    const used = new Set(zombiesRef.current.map((z) => z.word[0]));
    const word = pickWordForMode(mode.id, used);

    const roll = Math.random();
    const sizeClass: ZombieSizeClass =
      roll < mode.bigChance
        ? 'big'
        : roll < mode.bigChance + mode.smallChance
          ? 'small'
          : 'normal';

    const sizeCfg = ZOMBIE_SIZE_CONFIG[sizeClass];
    const lanes = [-2.6, -0.88, 0.88, 2.6];
    const laneX = lanes[Math.floor(Math.random() * lanes.length)] + (Math.random() - 0.5) * 0.32;

    const rig = buildRealisticZombie3D(sizeClass, mapZone.id, shadowTex);
    rig.group.rotation.y = Math.PI;
    rig.group.position.set(laneX, 0, SPAWN_Z + Math.random() * 4.5);
    scene.add(rig.group);

    if (Math.random() < (sizeClass === 'big' ? 0.72 : 0.38)) {
      deadHighwayAudio.playZombieGrowl(sizeClass === 'big', laneX / 3.2);
    }

    zombiesRef.current.push({
      id: nextIdRef.current++,
      word,
      typed: 0,
      x: laneX,
      z: rig.group.position.z,
      speed: mode.zombieSpeedBase * sizeCfg.speedMult * (0.94 + Math.random() * 0.16),
      knockbackVel: 0,
      torsoRecoil: 0,
      stridePhase: Math.random() * Math.PI * 2,
      sizeClass,
      hitFlash: 0,
      rig,
    });
  }, []);

  const finishRun = useCallback(
    (survived: boolean) => {
      if (finishedRef.current) return;
      finishedRef.current = true;

      const mode = modeRef.current;
      const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      const elapsedMin = elapsedSec / 60;
      const totalChars = correctCharsRef.current + errorCharsRef.current;
      const finalWpm = Math.max(0, Math.round(correctCharsRef.current / 5 / elapsedMin));
      const finalAcc = totalChars > 0 ? Math.round((correctCharsRef.current / totalChars) * 100) : 100;

      const metSpeed = finalWpm >= mode.requiredWpm;
      const metAcc = finalAcc >= mode.requiredAccuracy;
      const cleared = survived && metSpeed && metAcc;

      const modeBonus = cleared
        ? Math.round(mode.rewardCoins * Math.max(0.5, elapsedSec / 300))
        : 0;

      let reason = '';
      if (!survived) {
        reason = 'Truck overrun! Upgrade your weapon or use Bombs / Medkits.';
      } else if (cleared) {
        reason = `${mode.label} mode cleared! ${finalWpm} WPM · ${finalAcc}% Acc.`;
      } else if (!metSpeed && !metAcc) {
        reason = `Need ${mode.requiredWpm}+ WPM (${finalWpm}) & ${mode.requiredAccuracy}%+ Acc (${finalAcc}%).`;
      } else if (!metSpeed) {
        reason = `Need ${mode.requiredWpm}+ WPM (got ${finalWpm} WPM).`;
      } else {
        reason = `Need ${mode.requiredAccuracy}%+ Acc (got ${finalAcc}%).`;
      }

      if (modeBonus > 0) {
        updateSave((prev) => ({
          ...prev,
          coins: prev.coins + modeBonus,
        }));
      }

      setLastResult({
        cleared,
        kills: killsRef.current,
        wpm: finalWpm,
        accuracy: finalAcc,
        earnedCoins: sessionCoinsRef.current,
        modeBonus,
        reason,
      });
      phaseRef.current = cleared ? 'VICTORY' : 'DEFEAT';
      setPhase(cleared ? 'VICTORY' : 'DEFEAT');

      if (killsRef.current > 0) {
        const diff: Difficulty =
          mode.id === 'low' ? 'beginner' : mode.id === 'medium' || mode.id === 'moderate' ? 'intermediate' : 'pro';
        onGameComplete({
          wpm: finalWpm,
          rawWpm: Math.max(finalWpm, Math.round(totalChars / 5 / elapsedMin)),
          accuracy: finalAcc,
          score: sessionCoinsRef.current + modeBonus + killsRef.current * 40,
          difficulty: diff,
          durationSec: elapsedSec,
          errors: errorCharsRef.current,
          consistency: finalAcc,
        }).catch(() => {});
      }
    },
    [onGameComplete, updateSave]
  );

  const startRun = useCallback(
    (mapOverride?: HighwayMapZone) => {
      const targetMap = mapOverride || mapRef.current;
      if (mapOverride) {
        setSelectedMapId(targetMap.id);
        mapRef.current = targetMap;
      }
      applyBiomeScene(targetMap);

      setView('GAME');
      clearEntities();
      hpRef.current = 100;
      killsRef.current = 0;
      timeLeftRef.current = durationSecRef.current;
      sessionCoinsRef.current = 0;
      correctCharsRef.current = 0;
      errorCharsRef.current = 0;
      streakRef.current = 0;
      spawnTimerRef.current = 0.25;
      startedAtRef.current = Date.now();
      finishedRef.current = false;
      recoilRef.current = 0;
      shakeRef.current = 0;

      setHp(100);
      setKills(0);
      setTimeLeftSec(durationSecRef.current);
      setSessionCoins(0);
      setWpm(0);
      setAccuracy(100);
      setStreak(0);
      setLastResult(null);
      phaseRef.current = 'PLAYING';
      setPhase('PLAYING');

      window.setTimeout(() => {
        if (phaseRef.current === 'PLAYING') {
          spawnZombie();
          spawnZombie();
          syncLabels();
        }
      }, 60);
    },
    [applyBiomeScene, clearEntities, spawnZombie, syncLabels]
  );

  const awardCoins = useCallback(
    (amount: number, x: number, z: number, labelPrefix = '+', isBigBonus = false) => {
      sessionCoinsRef.current += amount;
      setSessionCoins(sessionCoinsRef.current);
      updateSave((prev) => ({ ...prev, coins: prev.coins + amount }));
      popupsRef.current.push({
        id: nextIdRef.current++,
        text: `${labelPrefix}${amount}¢`,
        color: isBigBonus ? '#FB923C' : '#FBBF24',
        x,
        y: isBigBonus ? 3.2 : 2.5,
        z,
        life: isBigBonus ? 1.35 : 1.0,
      });
      syncPopups();
    },
    [syncPopups, updateSave]
  );

  const useBomb = useCallback(() => {
    if (phaseRef.current !== 'PLAYING') return;
    if (saveRef.current.bombs <= 0) {
      flashNotice('No Bombs — buy in Shop');
      return;
    }
    const scene = sceneRef.current;
    updateSave((prev) => ({ ...prev, bombs: Math.max(0, prev.bombs - 1) }));
    deadHighwayAudio.playBombExplosion();
    setBombFlash(true);
    shakeRef.current = 1.25;
    window.setTimeout(() => setBombFlash(false), 380);

    if (scene) {
      const sw = new THREE.Mesh(
        new THREE.TorusGeometry(1.2, 0.24, 10, 32),
        new THREE.MeshBasicMaterial({
          color: 0xf97316,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sw.rotation.x = Math.PI / 2;
      sw.position.set(0, 0.35, 11);
      scene.add(sw);
      wavesRef.current.push({ mesh: sw, life: 1, maxScale: 14 });
    }

    const targets = zombiesRef.current.slice();
    if (targets.length > 0) {
      let totalReward = 0;
      for (const z of targets) {
        spawnBloodSpray(z.x, 1.3, z.z, z.sizeClass === 'big' ? 22 : 14, true);
        spawnRoadBloodPool(z.x, z.z, z.sizeClass === 'big' ? 1.15 : 0.72);
        launchRagdoll(z, 1.45);
        killsRef.current += 1;
        totalReward += ZOMBIE_SIZE_CONFIG[z.sizeClass].coins;
      }
      zombiesRef.current = [];
      activeZombieIdRef.current = null;
      setKills(killsRef.current);
      awardCoins(totalReward, 0, 11, 'BOOM +', true);
      syncLabels();
    }
  }, [awardCoins, launchRagdoll, spawnBloodSpray, spawnRoadBloodPool, syncLabels, updateSave]);

  const useMedkit = useCallback(() => {
    if (phaseRef.current !== 'PLAYING') return;
    if (saveRef.current.medkits <= 0) {
      flashNotice('No Medkits — buy in Shop');
      return;
    }
    if (hpRef.current >= 100) {
      flashNotice('HP already full');
      return;
    }
    updateSave((prev) => ({ ...prev, medkits: Math.max(0, prev.medkits - 1) }));
    deadHighwayAudio.playMedkitHeal();
    hpRef.current = Math.min(100, hpRef.current + MEDKIT_HEAL_AMOUNT);
    setHp(hpRef.current);
    setHealFlash(true);
    window.setTimeout(() => setHealFlash(false), 380);
  }, [updateSave]);

  // Keyboard shooting with spatial gun SFX, blood splatter, knockback physics & ragdoll kills
  useEffect(() => {
    const tracerGeo = new THREE.CylinderGeometry(0.048, 0.072, 1, 6);

    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'PLAYING') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        useBomb();
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        useMedkit();
        return;
      }
      if (e.key.length !== 1) return;
      const ch = e.key.toLowerCase();
      if (!/^[a-z]$/.test(ch)) return;

      e.preventDefault();
      const scene = sceneRef.current;
      const gun = gunRef.current;
      const gunRig = gunRigRef.current;

      let target = zombiesRef.current.find((z) => z.id === activeZombieIdRef.current) || null;
      if (!target) {
        const candidates = zombiesRef.current
          .filter((z) => z.word[0] === ch)
          .sort((a, b) => a.z - b.z);
        if (candidates.length > 0) {
          target = candidates[0];
          activeZombieIdRef.current = target.id;
        }
      }

      if (target && target.word[target.typed] === ch) {
        const isBig = target.sizeClass === 'big';
        const invMass = 1 / ZOMBIE_SIZE_CONFIG[target.sizeClass].mass;
        const pan = Math.max(-0.7, Math.min(0.7, -target.x / 3.4));

        target.typed += 1;
        target.hitFlash = 1;
        // Realistic velocity-based physical knockback + upper-body snap-back recoil!
        target.knockbackVel += gun.knockback * invMass;
        target.torsoRecoil = Math.min(0.75, target.torsoRecoil + 0.38 * invMass);

        correctCharsRef.current += 1;
        streakRef.current += 1;
        recoilRef.current = Math.min(1.5, gun.damageMult * 0.88);
        muzzleTimerRef.current = 0.08;
        barrelSpinVelRef.current = 28;
        shakeRef.current = Math.max(shakeRef.current, gun.id === 'shotgun' ? 0.34 : 0.16);

        deadHighwayAudio.playGunshot(gun.id, pan);
        deadHighwayAudio.playBulletImpact(isBig, pan);

        if (gunRig && scene) {
          const hitY = isBig ? 1.85 : target.sizeClass === 'small' ? 1.05 : 1.38;
          _lookTarget.set(target.x, hitY, target.z);
          gunRig.group.lookAt(_lookTarget);
          gunRig.muzzleTip.getWorldPosition(_muzzleWorld);

          const count = gun.tracersPerShot;
          for (let i = 0; i < count; i++) {
            const spreadX = count > 1 ? (Math.random() - 0.5) * (gun.id === 'shotgun' ? 0.95 : 0.24) : 0;
            const spreadY = count > 1 ? (Math.random() - 0.5) * 0.28 : 0;
            const end = new THREE.Vector3(target.x + spreadX, hitY + spreadY, target.z);
            _beamDir.subVectors(end, _muzzleWorld);
            const len = Math.max(0.2, _beamDir.length());
            _beamMid.addVectors(_muzzleWorld, end).multiplyScalar(0.5);

            const bolt = new THREE.Mesh(
              tracerGeo,
              new THREE.MeshBasicMaterial({
                color: gun.tracerColor,
                transparent: true,
                opacity: 0.96,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              })
            );
            bolt.position.copy(_beamMid);
            bolt.scale.set(1, len, 1);
            bolt.quaternion.setFromUnitVectors(_upAxis, _beamDir.normalize());
            scene.add(bolt);
            tracersRef.current.push({ mesh: bolt, life: 1 });
          }

          // Visible directional blood spray on EVERY bullet hit!
          spawnBloodSpray(target.x, hitY, target.z, isBig ? 10 : 7, false);
          if (Math.random() < 0.45) {
            spawnRoadBloodPool(target.x, target.z + 0.4, 0.36);
          }
        }

        if (target.typed >= target.word.length) {
          const hitY = isBig ? 1.85 : target.sizeClass === 'small' ? 1.05 : 1.38;
          spawnBloodSpray(target.x, hitY, target.z, isBig ? 26 : 16, true);
          spawnRoadBloodPool(target.x, target.z + 0.6, isBig ? 1.25 : 0.78);
          deadHighwayAudio.playZombieKill(isBig, pan);

          // Launch physical tumbling ragdoll instead of vanishing instantly!
          launchRagdoll(target, gun.id === 'shotgun' || gun.id === 'minigun' ? 1.35 : 1.0);

          const baseCoins = ZOMBIE_SIZE_CONFIG[target.sizeClass].coins;
          const earned = Math.round(baseCoins * (1 + gun.coinBonusPct / 100));
          zombiesRef.current = zombiesRef.current.filter((z) => z.id !== target!.id);
          activeZombieIdRef.current = null;
          killsRef.current += 1;
          setKills(killsRef.current);
          awardCoins(earned, target.x, target.z, isBig ? 'BIG +' : '+', isBig);
        }

        syncLabels();
      } else {
        errorCharsRef.current += 1;
        streakRef.current = 0;
      }

      const elapsedMin = Math.max((Date.now() - startedAtRef.current) / 60000, 1 / 60);
      const total = correctCharsRef.current + errorCharsRef.current;
      setWpm(Math.round(correctCharsRef.current / 5 / elapsedMin));
      setAccuracy(total > 0 ? Math.round((correctCharsRef.current / total) * 100) : 100);
      setStreak(streakRef.current);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      tracerGeo.dispose();
    };
  }, [awardCoins, launchRagdoll, spawnBloodSpray, spawnRoadBloodPool, syncLabels, useBomb, useMedkit]);

  // Main 3D Scene (Realistic Truck + Rolling Tires + Gunner + Biome World + Physics)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const studio = createStudioContext(container, {
      backgroundColor: mapRef.current.skyTopHex,
      fogColor: mapRef.current.fogHex,
      fogNear: 12,
      fogFar: 66,
      exposure: 1.28,
    });
    const { renderer, scene } = studio;
    rendererRef.current = renderer;
    sceneRef.current = scene;
    fogRef.current = scene.fog as THREE.Fog;

    const viewW = Math.max(300, container.clientWidth);
    const viewH = Math.max(240, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(60, viewW / viewH, 0.25, 160);
    camera.position.set(-0.42, 2.75, -1.5);
    camera.lookAt(0.08, 1.38, 16);
    cameraRef.current = camera;

    const skyTex = createHighwaySkyTexture(mapRef.current.skyTopHex, mapRef.current.fogHex);
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    skyMatRef.current = skyMat;
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(95, 18, 12), skyMat));

    scene.add(new THREE.HemisphereLight(0xfef3c7, 0x1e293b, 1.05));
    const sunKey = new THREE.DirectionalLight(0xfdba74, 2.1);
    sunKey.position.set(-14, 18, 34);
    if (!studio.isSoftwareGl) {
      sunKey.castShadow = true;
      sunKey.shadow.mapSize.set(1024, 1024);
      sunKey.shadow.camera.near = 2;
      sunKey.shadow.camera.far = 70;
      sunKey.shadow.camera.left = -16;
      sunKey.shadow.camera.right = 16;
      sunKey.shadow.camera.top = 16;
      sunKey.shadow.camera.bottom = -16;
    }
    scene.add(sunKey);

    const brakeGlow = new THREE.PointLight(0xff1e42, 3.6, 11);
    brakeGlow.position.set(0, 1.25, 3.0);
    scene.add(brakeGlow);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const roadTex = createBiomeRoadTexture(mapRef.current.id, maxAniso);
    roadTex.repeat.set(1, 14);
    roadTexRef.current = roadTex;
    const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.72, metalness: 0.14 });
    roadMatRef.current = roadMat;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 94), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, 32);
    road.receiveShadow = true;
    scene.add(road);

    const groundMat = new THREE.MeshStandardMaterial({
      color: mapRef.current.groundHex,
      roughness: 0.96,
      metalness: 0.04,
    });
    groundMatRef.current = groundMat;
    for (const side of [-1, 1]) {
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(58, 98), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(side * 34.8, -0.06, 32);
      scene.add(ground);
    }

    const initialProps = buildBiomePropsGroup(mapRef.current.id);
    scene.add(initialProps.group);
    propsGroupRef.current = initialProps.group;
    scrollItemsRef.current = initialProps.scrollItems;
    currentBiomeRef.current = mapRef.current.id;

    // Snowfall particles on Ice map
    const SNOW_COUNT = 260;
    const snowPos = new Float32Array(SNOW_COUNT * 3);
    for (let i = 0; i < SNOW_COUNT; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 32;
      snowPos[i * 3 + 1] = Math.random() * 14;
      snowPos[i * 3 + 2] = Math.random() * 44;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({ color: 0xe0f2fe, size: 0.16, transparent: true, opacity: 0.85 })
    );
    snowPoints.visible = mapRef.current.id === 'ice';
    scene.add(snowPoints);
    snowPointsRef.current = snowPoints;

    const shadowTex = createContactShadowTexture();
    shadowTexRef.current = shadowTex;

    const truck = buildConvoyTruckBed3D();
    scene.add(truck.group);
    gunMountRef.current = truck.gunMount;
    gunnerUpperRef.current = truck.gunnerUpper;
    wheelsRef.current = truck.wheels;

    const initialGunRig = buildHighwayGun3D(gunRef.current.id, gunRef.current.muzzleColor);
    truck.gunMount.add(initialGunRig.group);
    gunRigRef.current = initialGunRig;

    const handleResize = () => {
      const dims = studio.resize();
      camera.aspect = dims.width / dims.height;
      camera.updateProjectionMatrix();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    let labelTick = 0;

    studio.startLoop((dt, elapsed) => {
      const isPlaying = phaseRef.current === 'PLAYING';
      const roadSpeed = isPlaying ? 24 : 13;

      if (roadTexRef.current) {
        roadTexRef.current.offset.y += roadSpeed * dt * 0.14;
      }
      // Spin truck tires synchronized to road speed!
      for (const w of wheelsRef.current) {
        w.rotation.x -= roadSpeed * dt * 0.82;
      }
      for (const item of scrollItemsRef.current) {
        item.position.z += roadSpeed * dt;
        if (item.position.z > 76) item.position.z -= 88;
      }

      // Scroll road blood pools along with the moving truck!
      bloodPoolsRef.current = bloodPoolsRef.current.filter((p) => {
        p.mesh.position.z += roadSpeed * dt * 0.55;
        p.life -= dt * 0.22;
        if (p.life <= 0 || p.mesh.position.z > 52) {
          scene.remove(p.mesh);
          p.mesh.geometry.dispose();
          (p.mesh.material as THREE.Material).dispose();
          return false;
        }
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.life * 0.72;
        return true;
      });

      if (snowPointsRef.current?.visible) {
        const sArr = snowGeo.attributes.position.array as Float32Array;
        for (let i = 0; i < SNOW_COUNT; i++) {
          sArr[i * 3 + 1] -= dt * 3.8;
          sArr[i * 3 + 2] += dt * roadSpeed * 0.45;
          if (sArr[i * 3 + 1] < 0) sArr[i * 3 + 1] = 14;
          if (sArr[i * 3 + 2] > 44) sArr[i * 3 + 2] = 0;
        }
        snowGeo.attributes.position.needsUpdate = true;
      }

      const rumble = Math.sin(elapsed * 18) * 0.015 + Math.cos(elapsed * 11) * 0.01;
      truck.group.position.y = rumble;
      truck.exhaustFlames.forEach((f, idx) => {
        const s = 0.75 + Math.sin(elapsed * 42 + idx * 2) * 0.35;
        f.scale.set(0.9, s, 0.9);
      });

      const gunRig = gunRigRef.current;
      recoilRef.current = Math.max(0, recoilRef.current - dt * 9.5);
      if (gunnerUpperRef.current) {
        gunnerUpperRef.current.rotation.x = -recoilRef.current * 0.08 + Math.sin(elapsed * 2.5) * 0.02;
        gunnerUpperRef.current.rotation.z = Math.sin(elapsed * 7) * 0.018;
      }

      if (gunRig) {
        gunRig.group.position.z = -recoilRef.current * 0.22;
        if (muzzleTimerRef.current > 0) {
          muzzleTimerRef.current -= dt;
          gunRig.muzzleFlash.visible = true;
          gunRig.muzzleFlash.rotation.z = Math.random() * Math.PI;
          gunRig.muzzleFlash.scale.setScalar(0.88 + Math.random() * 0.58);
          gunRig.muzzleLight.intensity = 7.2;
        } else {
          gunRig.muzzleFlash.visible = false;
          gunRig.muzzleLight.intensity = 0;
        }

        if (gunRig.spinBarrels) {
          barrelSpinVelRef.current = Math.max(0, barrelSpinVelRef.current - dt * 18);
          gunRig.spinBarrels.rotation.z += barrelSpinVelRef.current * dt;
        }

        const locked = zombiesRef.current.find((z) => z.id === activeZombieIdRef.current);
        if (locked) {
          _lookTarget.set(locked.x, locked.sizeClass === 'big' ? 1.8 : 1.32, locked.z);
          gunRig.group.lookAt(_lookTarget);
          if (gunnerUpperRef.current) {
            gunnerUpperRef.current.rotation.y = THREE.MathUtils.clamp(-locked.x * 0.07, -0.3, 0.3);
          }
        }
      }

      shakeRef.current = Math.max(0, shakeRef.current - dt * 3.8);
      const sv = shakeRef.current * 0.22;
      camera.position.set(
        -0.42 + (Math.random() - 0.5) * sv,
        2.75 + rumble * 0.8 + (Math.random() - 0.5) * sv,
        -1.5
      );
      camera.lookAt(0.08, 1.38, 16);

      if (isPlaying) {
        const prevWholeSec = Math.ceil(timeLeftRef.current);
        timeLeftRef.current = Math.max(0, timeLeftRef.current - dt);
        const curWholeSec = Math.ceil(timeLeftRef.current);
        if (curWholeSec !== prevWholeSec) {
          setTimeLeftSec(curWholeSec);
        }

        if (timeLeftRef.current <= 0 && hpRef.current > 0) {
          finishRun(true);
        }

        spawnTimerRef.current -= dt;
        if (spawnTimerRef.current <= 0) {
          spawnZombie();
          spawnTimerRef.current = modeRef.current.spawnIntervalSec;
        }

        const remaining: HighwayZombieEntity[] = [];
        let dirty = false;
        for (const z of zombiesRef.current) {
          // Physical damped knockback velocity so bullets genuinely stagger zombies!
          z.z += (z.knockbackVel - z.speed) * dt;
          z.knockbackVel *= Math.exp(-dt * 8.5);
          z.torsoRecoil = Math.max(0, z.torsoRecoil - dt * 3.8);

          const isBig = z.sizeClass === 'big';
          z.stridePhase += dt * (isBig ? 5.8 : z.sizeClass === 'small' ? 12.2 : 9.4);
          z.rig.group.position.set(
            z.x,
            Math.abs(Math.sin(z.stridePhase)) * (isBig ? 0.16 : 0.12),
            z.z
          );
          z.rig.leftLeg.rotation.x = Math.sin(z.stridePhase) * 0.78;
          z.rig.rightLeg.rotation.x = -Math.sin(z.stridePhase) * 0.78;
          z.rig.leftArm.rotation.x = -0.18 + Math.sin(z.stridePhase) * 0.36;
          z.rig.rightArm.rotation.x = -0.18 - Math.sin(z.stridePhase) * 0.36;
          z.rig.torso.rotation.x = (isBig ? 0.2 : 0.28) - z.torsoRecoil + Math.sin(z.stridePhase * 2) * 0.05;
          z.rig.head.rotation.z = Math.sin(z.stridePhase) * 0.1;
          z.rig.lockRing.visible = z.id === activeZombieIdRef.current;

          if (z.hitFlash > 0) {
            z.hitFlash = Math.max(0, z.hitFlash - dt * 5.2);
            z.rig.skinMat.emissive.setHex(0xef4444);
            z.rig.skinMat.emissiveIntensity = z.hitFlash * 0.75;
            z.rig.clothMat.emissive.setHex(0xdc2626);
            z.rig.clothMat.emissiveIntensity = z.hitFlash * 0.55;
          } else {
            z.rig.skinMat.emissiveIntensity = 0;
            z.rig.clothMat.emissiveIntensity = 0;
          }

          if (z.z <= TRUCK_HIT_Z) {
            if (activeZombieIdRef.current === z.id) activeZombieIdRef.current = null;
            scene.remove(z.rig.group);
            dirty = true;
            const dmg = ZOMBIE_SIZE_CONFIG[z.sizeClass].damage;
            hpRef.current = Math.max(0, hpRef.current - dmg);
            setHp(hpRef.current);
            shakeRef.current = 0.95;
            deadHighwayAudio.playTruckHit();
            setDamageFlash(true);
            window.setTimeout(() => setDamageFlash(false), 260);
            if (hpRef.current <= 0) {
              finishRun(false);
            }
          } else {
            remaining.push(z);
          }
        }
        zombiesRef.current = remaining;

        labelTick += dt;
        if (dirty || labelTick >= 0.05) {
          labelTick = 0;
          syncLabels();
        }
      }

      // Tumbling ragdoll death physics with asphalt bounce!
      ragdollsRef.current = ragdollsRef.current.filter((r) => {
        r.life -= dt;
        if (r.life <= 0) {
          scene.remove(r.rig.group);
          return false;
        }
        r.vy -= 17 * dt;
        r.rig.group.position.x += r.vx * dt;
        r.rig.group.position.y += r.vy * dt;
        r.rig.group.position.z += r.vz * dt;
        r.rig.group.rotation.x += r.rotVx * dt;
        r.rig.group.rotation.z += r.rotVz * dt;
        if (r.rig.group.position.y <= 0.25) {
          r.rig.group.position.y = 0.25;
          if (!r.bounced) {
            r.vy = Math.abs(r.vy) * 0.34;
            r.vz *= 0.65;
            r.rotVx *= 0.4;
            r.bounced = true;
          } else {
            r.vy = 0;
            r.vz *= Math.exp(-dt * 4);
            r.rotVx *= Math.exp(-dt * 5);
          }
        }
        const scaleFade = Math.min(1, r.life * 2.2);
        r.rig.group.scale.setScalar(scaleFade);
        return true;
      });

      tracersRef.current = tracersRef.current.filter((t) => {
        t.life -= dt * 11;
        if (t.life <= 0) {
          scene.remove(t.mesh);
          (t.mesh.material as THREE.Material).dispose();
          return false;
        }
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = t.life;
        return true;
      });

      wavesRef.current = wavesRef.current.filter((w) => {
        w.life -= dt * 2.1;
        if (w.life <= 0) {
          scene.remove(w.mesh);
          w.mesh.geometry.dispose();
          (w.mesh.material as THREE.Material).dispose();
          return false;
        }
        w.mesh.scale.setScalar(1 + (1 - w.life) * w.maxScale);
        (w.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, w.life);
        return true;
      });

      // Directional crimson blood splatter droplets with gravity & road bounce
      bloodParticlesRef.current = bloodParticlesRef.current.filter((c) => {
        c.life -= dt;
        if (c.life <= 0) {
          scene.remove(c.mesh);
          c.mesh.geometry.dispose();
          (c.mesh.material as THREE.Material).dispose();
          return false;
        }
        c.vy -= c.gravity * dt;
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.y += c.vy * dt;
        c.mesh.position.z += c.vz * dt;
        if (c.mesh.position.y < 0.04) {
          c.mesh.position.y = 0.04;
          c.vy = Math.abs(c.vy) * 0.25;
          c.vx *= 0.6;
          c.vz *= 0.55;
        }
        return true;
      });

      if (popupsRef.current.length > 0) {
        popupsRef.current = popupsRef.current
          .map((pp) => ({ ...pp, y: pp.y + dt * 2.4, life: pp.life - dt * 1.1 }))
          .filter((pp) => pp.life > 0);
        syncPopups();
      }

      renderer.render(scene, camera);
    });

    return () => {
      resizeObs.disconnect();
      shadowTex.dispose();
      skyTex.dispose();
      studio.dispose();
    };
  }, [finishRun, spawnZombie, syncLabels, syncPopups]);

  const handleBuyGun = (gun: HighwayGun) => {
    if (save.ownedGuns.includes(gun.id)) {
      updateSave((prev) => ({ ...prev, equippedGun: gun.id }));
      deadHighwayAudio.playGunshot(gun.id, 0);
      flashNotice(`Equipped ${gun.name}`);
      return;
    }
    if (save.coins < gun.cost) {
      flashNotice(`Need ${gun.cost - save.coins} more coins`);
      return;
    }
    updateSave((prev) => ({
      ...prev,
      coins: prev.coins - gun.cost,
      ownedGuns: [...prev.ownedGuns, gun.id],
      equippedGun: gun.id,
    }));
    deadHighwayAudio.playGunshot(gun.id, 0);
    flashNotice(`Unlocked ${gun.name}`);
  };

  const handleBuyBomb = () => {
    if (save.coins < BOMB_PRICE) {
      flashNotice(`Need ${BOMB_PRICE - save.coins} more coins`);
      return;
    }
    updateSave((prev) => ({ ...prev, coins: prev.coins - BOMB_PRICE, bombs: prev.bombs + 1 }));
    deadHighwayAudio.playMedkitHeal();
    flashNotice('+1 Bomb');
  };

  const handleBuyMedkit = () => {
    if (save.coins < MEDKIT_PRICE) {
      flashNotice(`Need ${MEDKIT_PRICE - save.coins} more coins`);
      return;
    }
    updateSave((prev) => ({ ...prev, coins: prev.coins - MEDKIT_PRICE, medkits: prev.medkits + 1 }));
    deadHighwayAudio.playMedkitHeal();
    flashNotice('+1 Medkit');
  };

  const handleCustomTimeChange = (val: string) => {
    setCustomMinInput(val);
    setIsCustomTime(true);
    const num = parseFloat(val);
    if (!Number.isNaN(num) && num >= 1 && num <= 120) {
      setDurationMinutes(num);
    }
  };

  return (
    <section className="space-y-4">
      {/* Compact Game Toolbar */}
      <div className="surface-card border border-slate-800/80 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setView('GAME')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              view === 'GAME' ? 'bg-[#E11D48] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            Play
          </button>
          <button
            type="button"
            onClick={() => {
              phaseRef.current = 'TITLE';
              setPhase('TITLE');
              setView('MAP');
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              view === 'MAP' ? 'bg-[#E11D48] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            Map
          </button>
          <button
            type="button"
            onClick={() => {
              phaseRef.current = 'TITLE';
              setPhase('TITLE');
              setView('SHOP');
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
              view === 'SHOP' ? 'bg-[#E11D48] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Shop
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono-tabular">
          <span className="flex items-center gap-1.5 text-amber-300 font-semibold">
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            {save.coins}
          </span>
          <span className="flex items-center gap-1 text-orange-300">
            <Bomb className="w-3.5 h-3.5" />
            {save.bombs}
          </span>
          <span className="flex items-center gap-1 text-emerald-300">
            <Heart className="w-3.5 h-3.5" />
            {save.medkits}
          </span>
          <button
            type="button"
            onClick={toggleSfxMute}
            className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
              sfxMuted
                ? 'border-rose-500/40 text-rose-400 bg-rose-500/10'
                : 'border-slate-700 text-slate-300 bg-[#0B0F17] hover:text-white'
            }`}
            title={sfxMuted ? 'Unmute Game SFX' : 'Mute Game SFX'}
            aria-label={sfxMuted ? 'Unmute game sound effects' : 'Mute game sound effects'}
          >
            {sfxMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {shopNotice && (
        <div className="px-3.5 py-2 rounded-lg bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200 font-medium animate-pop-in">
          {shopNotice}
        </div>
      )}

      {/* 3D Rear-Truck Convoy Stage */}
      <div className={view === 'GAME' ? 'space-y-3' : 'hidden'}>
        <div
          className={`relative w-full h-[420px] sm:h-[490px] lg:h-[clamp(520px,70vh,760px)] rounded-xl overflow-hidden border bg-[#0b0e16] shadow-[0_18px_46px_rgba(0,0,0,0.58)] transition-all ${
            damageFlash
              ? 'border-rose-500 ring-2 ring-rose-500/50'
              : bombFlash
                ? 'border-orange-400 ring-2 ring-orange-400/50'
                : healFlash
                  ? 'border-emerald-400 ring-2 ring-emerald-400/50'
                  : 'border-slate-800/90'
          }`}
        >
          <div ref={mountRef} className="w-full h-full" aria-label="3D Dead Highway convoy shooter" />

          {/* Floating Zombie Word Tags */}
          {phase === 'PLAYING' && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {labels.map((lbl) => (
                <div
                  key={lbl.id}
                  style={{
                    left: `${lbl.x}px`,
                    top: `${lbl.y}px`,
                    transform: `translate(-50%, -100%) scale(${lbl.scale})`,
                  }}
                  className={`absolute px-2.5 py-1 rounded-md font-mono-tabular text-sm font-bold tracking-wide whitespace-nowrap border shadow-lg transition-colors ${
                    lbl.active
                      ? 'bg-[#0B0F17]/95 border-amber-400 text-white shadow-amber-500/30 z-20'
                      : lbl.danger
                        ? 'bg-rose-950/90 border-rose-500 text-rose-100 z-10'
                        : lbl.sizeClass === 'big'
                          ? 'bg-[#2a1207]/92 border-orange-500 text-orange-100'
                          : lbl.sizeClass === 'small'
                            ? 'bg-[#1a1826]/86 border-yellow-400/70 text-yellow-100'
                            : 'bg-[#0B0F17]/82 border-slate-600/80 text-slate-100'
                  }`}
                >
                  <span className="text-emerald-400">{lbl.word.slice(0, lbl.typed)}</span>
                  <span>{lbl.word.slice(lbl.typed)}</span>
                </div>
              ))}

              {popups.map((pp) => (
                <div
                  key={pp.id}
                  style={{
                    left: `${pp.x}px`,
                    top: `${pp.y}px`,
                    color: pp.color,
                    opacity: pp.opacity,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="absolute font-display text-xl font-bold drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]"
                >
                  {pp.text}
                </div>
              ))}
            </div>
          )}

          {/* Combat HUD */}
          {phase === 'PLAYING' && (
            <>
              <div className="absolute top-0 left-0 right-0 h-1 bg-slate-900/80 pointer-events-none">
                <div
                  className="h-full bg-gradient-to-r from-[#E11D48] via-amber-400 to-emerald-400 transition-all duration-500"
                  style={{
                    width: `${Math.min(100, Math.max(0, ((activeDurationSec - timeLeftSec) / activeDurationSec) * 100))}%`,
                  }}
                />
              </div>

              <div className="absolute top-3 left-3 right-3 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
                <div className="bg-[#0B0F17]/84 backdrop-blur-sm border border-slate-700/70 rounded-lg px-3 py-2 flex items-center gap-4 text-xs font-mono-tabular">
                  <div className="flex items-center gap-1.5">
                    <Heart className={`w-3.5 h-3.5 ${hp <= 30 ? 'text-rose-400' : 'text-emerald-400'}`} />
                    <div className="w-20 h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${hp <= 30 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                        style={{ width: `${hp}%` }}
                      />
                    </div>
                    <span className="text-white font-semibold">{hp}</span>
                  </div>
                  <span className="text-white font-bold">{formatClock(timeLeftSec)}</span>
                  <span className="text-slate-300">{kills} kills</span>
                  <span className="text-amber-300">+{sessionCoins}¢</span>
                </div>

                <div className="bg-[#0B0F17]/84 backdrop-blur-sm border border-slate-700/70 rounded-lg px-3 py-2 flex items-center gap-4 text-xs font-mono-tabular">
                  <span className={wpm >= selectedMode.requiredWpm ? 'text-emerald-400' : 'text-amber-300'}>
                    {wpm}/{selectedMode.requiredWpm} WPM
                  </span>
                  <span className={accuracy >= selectedMode.requiredAccuracy ? 'text-emerald-400' : 'text-amber-300'}>
                    {accuracy}/{selectedMode.requiredAccuracy}%
                  </span>
                  {streak >= 5 && <span className="text-sky-400 font-semibold">{streak}x</span>}
                </div>
              </div>

              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                <span className="text-[11px] bg-[#0B0F17]/78 border border-slate-700/70 rounded-md px-2.5 py-1 text-slate-300 pointer-events-none">
                  {selectedMap.name} · {selectedMode.label} · {equippedGun.name}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={useBomb}
                    disabled={save.bombs <= 0}
                    className="px-3 py-1.5 rounded-lg bg-orange-600/90 hover:bg-orange-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Bomb className="w-3.5 h-3.5" />
                    {save.bombs} · Enter
                  </button>
                  <button
                    type="button"
                    onClick={useMedkit}
                    disabled={save.medkits <= 0 || hp >= 100}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    {save.medkits} · Space
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Title / Setup Overlay with Time + 5 Modes (Speed & Accuracy) */}
          {phase === 'TITLE' && (
            <div className="absolute inset-0 bg-gradient-to-t from-[#090B12]/94 via-[#090B12]/52 to-transparent flex flex-col items-center justify-end p-4 sm:p-8 text-center space-y-4">
              <div className="space-y-0.5">
                <p className="text-[11px] font-mono-tabular uppercase tracking-widest text-amber-400">
                  {selectedMap.name} · {selectedMode.label} · {selectedMode.requiredWpm} WPM · {selectedMode.requiredAccuracy}% Acc · {formatClock(activeDurationSec)}
                </p>
                <h2 className="font-display text-4xl sm:text-5xl font-bold text-white tracking-tight">
                  Dead Highway
                </h2>
              </div>

              {/* 5 Difficulty Modes (showing Speed WPM & Accuracy on every button!) */}
              <div className="w-full max-w-3xl grid grid-cols-2 sm:grid-cols-5 gap-2">
                {HIGHWAY_MODES.map((m) => {
                  const active = m.id === selectedModeId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedModeId(m.id)}
                      className={`px-2.5 py-2 rounded-lg border text-center transition-all cursor-pointer ${
                        active
                          ? `${m.badgeClass} ring-1 ring-white/40 scale-[1.03]`
                          : 'bg-[#0B0F17]/82 border-slate-700/80 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="text-xs font-bold leading-tight">{m.label}</div>
                      <div className="text-[10px] font-mono-tabular opacity-90 mt-0.5">
                        {m.requiredWpm} WPM · {m.requiredAccuracy}%
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Time Selector (Presets + Free Custom Minutes) */}
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {TIME_PRESET_MINUTES.map((min) => {
                  const active = !isCustomTime && durationMinutes === min;
                  return (
                    <button
                      key={min}
                      type="button"
                      onClick={() => {
                        setIsCustomTime(false);
                        setCustomMinInput('');
                        setDurationMinutes(min);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono-tabular font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-slate-950 border-white'
                          : 'bg-[#0B0F17]/82 border-slate-700/80 text-slate-300 hover:text-white'
                      }`}
                    >
                      {min}m
                    </button>
                  );
                })}
                <input
                  type="number"
                  min={1}
                  max={120}
                  step="any"
                  value={customMinInput}
                  onChange={(e) => handleCustomTimeChange(e.target.value)}
                  placeholder="Custom (m)"
                  aria-label="Custom time in minutes"
                  className={`w-28 px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular bg-[#0B0F17]/90 border text-white placeholder-slate-500 focus:outline-none ${
                    isCustomTime ? 'border-amber-400' : 'border-slate-700/80 focus:border-slate-500'
                  }`}
                />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => startRun()}
                  className="px-7 py-2.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer shadow-[0_10px_28px_rgba(225,29,72,0.38)]"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start {selectedMap.name}
                </button>
                <button
                  type="button"
                  onClick={() => setView('MAP')}
                  className="px-4 py-2.5 rounded-lg bg-[#121826]/90 border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <MapIcon className="w-4 h-4" />
                  Maps
                </button>
                <button
                  type="button"
                  onClick={() => setView('SHOP')}
                  className="px-4 py-2.5 rounded-lg bg-[#121826]/90 border border-slate-700 hover:border-slate-500 text-slate-200 text-sm font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Shop
                </button>
              </div>
            </div>
          )}

          {/* Result Overlay */}
          {(phase === 'VICTORY' || phase === 'DEFEAT') && lastResult && (
            <div className="absolute inset-0 bg-[#090B12]/84 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-5 animate-pop-in">
              <div className="space-y-1">
                <h2
                  className={`font-display text-4xl font-bold ${
                    lastResult.cleared ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {lastResult.cleared ? `${selectedMode.label.toUpperCase()} CLEARED` : 'RUN ENDED'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                  {lastResult.reason}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center font-mono-tabular">
                <div className="bg-[#121826] border border-slate-800 rounded-lg px-4 py-3">
                  <div className="text-[10px] text-slate-500">SPEED</div>
                  <div className="text-xl font-bold text-white">{lastResult.wpm}</div>
                </div>
                <div className="bg-[#121826] border border-slate-800 rounded-lg px-4 py-3">
                  <div className="text-[10px] text-slate-500">ACC</div>
                  <div className="text-xl font-bold text-white">{lastResult.accuracy}%</div>
                </div>
                <div className="bg-[#121826] border border-slate-800 rounded-lg px-4 py-3">
                  <div className="text-[10px] text-slate-500">KILLS</div>
                  <div className="text-xl font-bold text-white">{lastResult.kills}</div>
                </div>
                <div className="bg-[#121826] border border-amber-500/30 rounded-lg px-4 py-3">
                  <div className="text-[10px] text-amber-400">COINS</div>
                  <div className="text-xl font-bold text-amber-300">
                    +{lastResult.earnedCoins + lastResult.modeBonus}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => startRun()}
                  className="px-5 py-2.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={() => {
                    phaseRef.current = 'TITLE';
                    setPhase('TITLE');
                  }}
                  className="px-4 py-2.5 rounded-lg bg-[#121826] border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-medium cursor-pointer"
                >
                  Mode / Time
                </button>
                <button
                  type="button"
                  onClick={() => setView('MAP')}
                  className="px-4 py-2.5 rounded-lg bg-[#121826] border border-slate-700 hover:border-slate-500 text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  Maps
                </button>
                <button
                  type="button"
                  onClick={() => setView('SHOP')}
                  className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Shop
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* CLEAN ILLUSTRATED WORLD MAP — ALL 4 BIOME MAPS OPEN & UNLOCKED */}
      {view === 'MAP' && (
        <div className="animate-view-enter">
          <div className="relative w-full h-[380px] sm:h-[460px] lg:h-[clamp(500px,68vh,740px)] rounded-xl overflow-hidden border border-slate-800/90 bg-[#0B0F17] shadow-[0_18px_46px_rgba(0,0,0,0.58)]">
            <img
              src={WORLD_MAP_IMG}
              alt="World map showing Highway, Forest, Desert, and Ice maps"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover select-none"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F17]/55 via-transparent to-[#0B0F17]/30 pointer-events-none" />

            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <path
                d={DEAD_HIGHWAY_MAPS.map((m, i) => `${i === 0 ? 'M' : 'L'} ${m.mapX} ${m.mapY}`).join(' ')}
                fill="none"
                stroke="#FDE68A"
                strokeWidth="0.45"
                strokeDasharray="1.4 1.6"
                strokeLinecap="round"
                opacity="0.85"
              />
            </svg>

            {DEAD_HIGHWAY_MAPS.map((m) => {
              const selected = m.id === selectedMapId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => startRun(m)}
                  style={{ left: `${m.mapX}%`, top: `${m.mapY}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-2 transition-transform cursor-pointer group ${
                    selected ? 'scale-105 z-20' : 'hover:scale-110 z-10'
                  }`}
                >
                  <div
                    className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 border-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.65)] transition-colors ${
                      selected
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-[#E11D48] text-white group-hover:bg-[#FB7185]'
                    }`}
                  >
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </div>

                  <div className="px-3.5 py-1.5 rounded-lg bg-[#0B0F17]/92 backdrop-blur-sm border border-white/25 text-center whitespace-nowrap shadow-xl">
                    <div className="font-display text-lg font-bold text-white leading-none">
                      {m.name}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* PHOTOREALISTIC AAA ARMORY SHOP */}
      {view === 'SHOP' && (
        <div className="space-y-4 animate-view-enter">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {HIGHWAY_GUNS.map((gun) => {
              const owned = save.ownedGuns.includes(gun.id);
              const equipped = save.equippedGun === gun.id;
              return (
                <div
                  key={gun.id}
                  className={`group rounded-xl border overflow-hidden flex flex-col justify-between transition-all ${
                    equipped
                      ? 'bg-[#0B0F17] border-amber-400 shadow-[0_0_24px_rgba(245,158,11,0.18)]'
                      : 'bg-[#0B0F17] border-slate-800/90 hover:border-slate-600'
                  }`}
                >
                  <div className="relative h-44 sm:h-48 w-full overflow-hidden bg-[#0B0F17]">
                    <img
                      src={gun.image}
                      alt={gun.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 select-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F17] via-transparent to-transparent opacity-60 pointer-events-none" />
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-2 bg-[#121826]/95 border-t border-slate-800/80">
                    <span className="font-display text-xl font-bold text-white truncate">
                      {gun.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleBuyGun(gun)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                        equipped
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                          : owned
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            : save.coins >= gun.cost
                              ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white'
                              : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      {equipped ? 'Equipped' : owned ? 'Equip' : `${gun.cost}¢`}
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="group bg-[#0B0F17] border border-slate-800/90 hover:border-orange-500/60 rounded-xl overflow-hidden flex flex-col justify-between transition-all">
              <div className="relative h-44 sm:h-48 w-full overflow-hidden bg-[#0B0F17]">
                <img
                  src={BOMB_IMAGE}
                  alt="Tactical Bomb"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 select-none"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F17] via-transparent to-transparent opacity-60 pointer-events-none" />
                <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[#0B0F17]/85 border border-orange-500/40 text-xs font-mono-tabular text-orange-300">
                  x{save.bombs}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-2 bg-[#121826]/95 border-t border-slate-800/80">
                <span className="font-display text-xl font-bold text-white">Bomb</span>
                <button
                  type="button"
                  onClick={handleBuyBomb}
                  className="px-3.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  {BOMB_PRICE}¢
                </button>
              </div>
            </div>

            <div className="group bg-[#0B0F17] border border-slate-800/90 hover:border-emerald-500/60 rounded-xl overflow-hidden flex flex-col justify-between transition-all">
              <div className="relative h-44 sm:h-48 w-full bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.22),#0B0F17_72%)] flex items-center justify-center">
                <Heart className="w-20 h-20 text-emerald-400 fill-emerald-500/25 drop-shadow-[0_0_28px_rgba(16,185,129,0.55)] transition-transform duration-300 group-hover:scale-110" />
                <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[#0B0F17]/85 border border-emerald-500/40 text-xs font-mono-tabular text-emerald-300">
                  x{save.medkits}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-2 bg-[#121826]/95 border-t border-slate-800/80">
                <span className="font-display text-xl font-bold text-white">Medkit</span>
                <button
                  type="button"
                  onClick={handleBuyMedkit}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  {MEDKIT_PRICE}¢
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
