import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Flame, RotateCcw, Timer } from 'lucide-react';
import { createFreshWordQueue, SPRINT_WORDS } from '../data/typingContent';
import { soundEngine } from '../lib/sound';
import {
  buildSportsCar3D,
  createAsphaltTrackTexture,
  createContactShadowTexture,
  createStudioContext,
} from '../lib/threeEngine';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import type { Difficulty } from '../types/game';

interface NitroSprintGameProps {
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

type SprintPhase = 'TITLE_MENU' | 'PLAYING' | 'FINISHED';

interface TunnelShockwave {
  mesh: THREE.Mesh;
  life: number;
}

export const NitroSprintGame: React.FC<NitroSprintGameProps> = ({
  onGameComplete,
}) => {
  const [phase, setPhase] = useState<SprintPhase>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('intermediate');
  const [timeLeft, setTimeLeft] = useState(45);
  const [queue, setQueue] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [wordsCleared, setWordsCleared] = useState(0);
  const [errors, setErrors] = useState(0);
  const [totalChars, setTotalChars] = useState(0);
  const [bonusToast, setBonusToast] = useState<string | null>(null);
  const [pulseBoost, setPulseBoost] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const finishedRef = useRef(false);
  const lastFirstWordRef = useRef<string>('');
  const statsRef = useRef({ score: 0, wordsCleared: 0, errors: 0, totalChars: 0 });
  const boostTriggerRef = useRef(0);
  const telemetryRef = useRef({ phase: 'TITLE_MENU' as SprintPhase, gear: 1, wpm: 0 });

  useEffect(() => {
    statsRef.current = { score, wordsCleared, errors, totalChars };
  }, [score, wordsCleared, errors, totalChars]);

  const buildQueue = useCallback((diff: Difficulty, count = 60, avoidFirst?: string) => {
    const fresh = createFreshWordQueue(SPRINT_WORDS[diff], count, avoidFirst);
    if (fresh.length > 0) lastFirstWordRef.current = fresh[0];
    return fresh;
  }, []);

  const startSprint = useCallback(
    (diff: Difficulty = difficulty) => {
      finishedRef.current = false;
      setQueue(buildQueue(diff, 70, lastFirstWordRef.current));
      setInput('');
      setTimeLeft(45);
      setScore(0);
      setStreak(0);
      setWordsCleared(0);
      setErrors(0);
      setTotalChars(0);
      setBonusToast(null);
      setPulseBoost(false);
      startedAtRef.current = Date.now();
      setPhase('PLAYING');
      soundEngine.playCountdown(true);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    },
    [buildQueue, difficulty]
  );

  const { tabArmed } = useTabEnterRestart(
    () => startSprint(difficulty),
    phase !== 'TITLE_MENU'
  );

  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          if (!finishedRef.current) {
            finishedRef.current = true;
            setPhase('FINISHED');
            soundEngine.playVictory();
            const elapsedSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
            const s = statsRef.current;
            const correctChars = Math.max(0, s.totalChars - s.errors);
            const finalWpm = Math.max(1, Math.round(correctChars / 5 / (elapsedSec / 60)));
            const rawWpm = Math.max(finalWpm, Math.round(s.totalChars / 5 / (elapsedSec / 60)));
            const acc = s.totalChars > 0 ? Math.round((correctChars / s.totalChars) * 100) : 100;
            if (s.score > 0) {
              onGameComplete({
                wpm: finalWpm,
                rawWpm,
                accuracy: acc,
                score: s.score,
                difficulty,
                durationSec: elapsedSec,
                errors: s.errors,
                consistency: acc,
              }).catch(() => {});
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, difficulty, onGameComplete]);

  const activeWord = queue[0] || '';
  const gear = Math.min(6, 1 + Math.floor(streak / 4));
  const multiplier = Math.min(5, 1 + Math.floor(streak / 5));

  const elapsedMin = Math.max((Date.now() - startedAtRef.current) / 60000, 1 / 60);
  const liveWpm =
    phase === 'TITLE_MENU' ? 0 : Math.max(0, Math.round(Math.max(0, totalChars - errors) / 5 / elapsedMin));
  const liveAcc =
    totalChars > 0 ? Math.max(0, Math.round(((totalChars - errors) / totalChars) * 100)) : 100;

  useEffect(() => {
    telemetryRef.current = { phase, gear, wpm: liveWpm };
  }, [phase, gear, liveWpm]);

  // 3D Nitro Hyper-Tunnel Stage
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const studio = createStudioContext(container, {
      backgroundColor: 0x050811,
      fogColor: 0x070c18,
      fogDensity: 0.017,
      exposure: 1.2,
    });
    const { renderer, scene } = studio;

    let viewW = Math.max(300, container.clientWidth);
    let viewH = Math.max(210, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(56, viewW / viewH, 0.3, 180);
    camera.position.set(0, 2.35, 6.4);
    camera.lookAt(0, 1.0, -24);

    // Neon tunnel lighting
    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 0.9));
    const keyLight = new THREE.DirectionalLight(0xfef3c7, 1.7);
    keyLight.position.set(4, 14, 10);
    scene.add(keyLight);

    const nitroLight = new THREE.PointLight(0xf59e0b, 2.2, 16);
    nitroLight.position.set(0, 1.4, 3.6);
    scene.add(nitroLight);

    // Wet-sheen 3-lane hyper-tunnel asphalt
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const roadTex = createAsphaltTrackTexture(3, maxAniso);
    roadTex.repeat.set(1, 22);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 160),
      new THREE.MeshStandardMaterial({
        map: roadTex,
        roughness: 0.32,
        metalness: 0.28,
      })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.z = -62;
    scene.add(road);

    // Side glowing tunnel guardrails
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      emissive: 0xe11d48,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    for (const side of [-5.85, 5.85]) {
      const barrier = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 0.85, 160),
        new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.6, metalness: 0.4 })
      );
      barrier.position.set(side, 0.425, -62);
      scene.add(barrier);

      const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 160), railMat);
      led.position.set(side * 0.96, 0.72, -62);
      scene.add(led);
    }

    // 14 Illuminated 3D Tunnel Arches scrolling toward the camera
    const ARCH_COUNT = 14;
    const ARCH_SPACING = 10.5;
    const archShellMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.65,
      roughness: 0.4,
    });
    const archGlowMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xe11d48,
      emissiveIntensity: 2.0,
      roughness: 0.2,
    });

    const arches: THREE.Group[] = [];
    const archOuterGeo = new THREE.TorusGeometry(6.3, 0.34, 8, 22, Math.PI);
    const archInnerGeo = new THREE.TorusGeometry(5.95, 0.1, 6, 22, Math.PI);

    for (let i = 0; i < ARCH_COUNT; i++) {
      const grp = new THREE.Group();
      const shell = new THREE.Mesh(archOuterGeo, archShellMat);
      const glow = new THREE.Mesh(archInnerGeo, archGlowMat);
      grp.add(shell, glow);
      grp.position.set(0, 0, -i * ARCH_SPACING + 8);
      scene.add(grp);
      arches.push(grp);
    }

    // Rushing warp-speed light streaks
    const STREAK_COUNT = studio.isSoftwareGl ? 70 : 160;
    const streakPos = new Float32Array(STREAK_COUNT * 3);
    for (let i = 0; i < STREAK_COUNT; i++) {
      const ang = Math.random() * Math.PI;
      const rad = 3.2 + Math.random() * 2.5;
      streakPos[i * 3] = Math.cos(ang) * rad;
      streakPos[i * 3 + 1] = Math.max(0.4, Math.sin(ang) * rad);
      streakPos[i * 3 + 2] = -Math.random() * 120 + 6;
    }
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
    const streaks = new THREE.Points(
      streakGeo,
      new THREE.PointsMaterial({
        color: 0xfef08a,
        size: 0.18,
        transparent: true,
        opacity: 0.85,
      })
    );
    scene.add(streaks);

    // 11-part Clearcoat Nitro Supercar
    const shadowTex = createContactShadowTexture();
    const car = buildSportsCar3D('#E11D48', '#F59E0B', shadowTex);
    car.group.position.set(0, 0, 0.8);
    scene.add(car.group);

    let shockwaves: TunnelShockwave[] = [];
    let smoothBoost = 0;

    const handleResize = () => {
      const dims = studio.resize();
      viewW = dims.width;
      viewH = dims.height;
      camera.aspect = viewW / viewH;
      camera.updateProjectionMatrix();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    studio.startLoop((dt, elapsed) => {
      const t = telemetryRef.current;
      const isPlaying = t.phase === 'PLAYING';

      // Trigger shockwave pulse on word completion
      if (boostTriggerRef.current > 0) {
        boostTriggerRef.current = 0;
        smoothBoost = 1;
        const sw = new THREE.Mesh(
          new THREE.TorusGeometry(1.4, 0.08, 8, 28),
          new THREE.MeshBasicMaterial({
            color: t.gear >= 4 ? 0x38bdf8 : 0xf59e0b,
            transparent: true,
            opacity: 0.95,
          })
        );
        sw.position.set(0, 1.0, 1.2);
        scene.add(sw);
        shockwaves.push({ mesh: sw, life: 1 });
      }
      smoothBoost = Math.max(0, smoothBoost - dt * 2.8);

      const speed = isPlaying
        ? 30 + t.gear * 10 + Math.min(35, t.wpm * 0.42) + smoothBoost * 24
        : 16;

      // Color-shift tunnel neon rails with gear overdrive
      const gearColor =
        t.gear >= 6 ? 0x38bdf8 : t.gear >= 4 ? 0xf59e0b : 0xe11d48;
      archGlowMat.emissive.setHex(gearColor);
      railMat.emissive.setHex(gearColor);
      nitroLight.color.setHex(gearColor);
      nitroLight.intensity = 2.2 + smoothBoost * 5.5 + t.gear * 0.5;

      // Scroll tarmac, tunnel arches & warp particles
      roadTex.offset.y -= speed * dt * 0.14;

      const totalLoop = ARCH_COUNT * ARCH_SPACING;
      for (const arch of arches) {
        arch.position.z += speed * dt;
        if (arch.position.z > 10) {
          arch.position.z -= totalLoop;
        }
      }

      const sArr = streakGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < STREAK_COUNT; i++) {
        sArr[i * 3 + 2] += speed * dt * 1.45;
        if (sArr[i * 3 + 2] > 8) sArr[i * 3 + 2] = -115;
      }
      streakGeo.attributes.position.needsUpdate = true;

      // Animate supercar wheels, flames & road micro-sway
      for (const w of car.wheels) {
        w.rotation.x -= speed * dt * 0.42;
      }
      const flameLen = isPlaying
        ? 0.45 + (t.gear / 6) * 1.15 + smoothBoost * 1.55 + Math.sin(elapsed * 50) * 0.18
        : 0.25;
      for (const fl of car.flames) {
        fl.scale.set(0.8 + smoothBoost * 0.6, 0.8 + smoothBoost * 0.6, Math.max(0.01, flameLen));
      }

      car.group.position.x = Math.sin(elapsed * (isPlaying ? 2.4 : 1.1)) * (isPlaying ? 0.42 : 0.22);
      car.group.rotation.z = -car.group.position.x * 0.08;
      car.group.position.z = 0.8 - smoothBoost * 0.55;

      // Speed-reactive FOV & subtle vibration
      const targetFov = isPlaying
        ? 55 + t.gear * 2.4 + smoothBoost * 6.5
        : 54;
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();

      const vib = isPlaying ? (t.gear * 0.008 + smoothBoost * 0.04) : 0;
      camera.position.set(
        car.group.position.x * 0.45 + (Math.random() - 0.5) * vib,
        2.28 + (Math.random() - 0.5) * vib,
        6.35
      );
      camera.lookAt(car.group.position.x * 0.2, 0.95, -24);

      // Animate tunnel shockwaves
      shockwaves = shockwaves.filter((sw) => {
        sw.life -= dt * 2.4;
        if (sw.life <= 0) {
          scene.remove(sw.mesh);
          sw.mesh.geometry.dispose();
          (sw.mesh.material as THREE.Material).dispose();
          return false;
        }
        sw.mesh.scale.setScalar(1 + (1 - sw.life) * 3.8);
        sw.mesh.position.z += dt * 16;
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, sw.life);
        return true;
      });

      renderer.render(scene, camera);
    });

    return () => {
      resizeObs.disconnect();
      shockwaves.forEach((sw) => {
        scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
      });
      shadowTex.dispose();
      studio.dispose();
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (phase !== 'PLAYING') return;
    const val = e.target.value;

    if (val.length > input.length) {
      setTotalChars((c) => c + 1);
      const trimmed = val.trimEnd();
      if (!activeWord.startsWith(trimmed)) {
        setErrors((er) => er + 1);
        setStreak(0);
        soundEngine.playError();
        setInput(val);
        return;
      }
      soundEngine.playKeyClick(streak);
    }

    if (val === activeWord || val === `${activeWord} `) {
      const nextStreak = streak + 1;
      const nextMult = Math.min(5, 1 + Math.floor(nextStreak / 5));
      setStreak(nextStreak);
      setWordsCleared((w) => w + 1);
      setScore((sc) => sc + activeWord.length * 20 * nextMult);
      setInput('');
      setPulseBoost(true);
      boostTriggerRef.current = 1;
      window.setTimeout(() => setPulseBoost(false), 200);
      soundEngine.playWordBoost();

      if (nextStreak > 0 && nextStreak % 8 === 0) {
        setTimeLeft((t) => Math.min(90, t + 3));
        setBonusToast('+3s');
        window.setTimeout(() => setBonusToast(null), 1400);
      }

      setQueue((prev) => {
        const rest = prev.slice(1);
        if (rest.length < 18) {
          return [...rest, ...buildQueue(difficulty, 35, rest[rest.length - 1])];
        }
        return rest;
      });
      return;
    }

    setInput(val);
  };

  // Tachometer sweep calculations (0..100%)
  const rpmRatio = Math.min(1, Math.max(0.08, (liveWpm / 110) * 0.65 + (gear / 6) * 0.35));
  const arcRadius = 52;
  const arcCirc = Math.PI * arcRadius;
  const arcOffset = arcCirc * (1 - rpmRatio);
  const activeShiftLeds = Math.min(10, Math.round(rpmRatio * 10));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-6 font-mono-tabular text-sm">
          <div>
            <span className="text-slate-500 mr-1.5">TIME</span>
            <strong className={`text-lg ${timeLeft <= 10 ? 'text-rose-400' : 'text-white'}`}>
              {timeLeft}s
            </strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">SCORE</span>
            <strong className="text-white text-lg">{score}</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">GEAR</span>
            <strong className="text-amber-400 text-lg">G{gear} · {multiplier}x</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">WPM</span>
            <strong className="text-slate-200 text-lg">{liveWpm}</strong>
          </div>
          {bonusToast && (
            <span className="text-xs font-semibold text-amber-400">{bonusToast}</span>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#121826] border border-slate-800/80 rounded-lg">
          {(['beginner', 'intermediate', 'pro'] as Difficulty[]).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => {
                setDifficulty(level);
                if (phase !== 'TITLE_MENU') startSprint(level);
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap cursor-pointer ${
                difficulty === level
                  ? 'bg-slate-200 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {level}
            </button>
          ))}
        </div>
      </div>

      {/* 3D Nitro Hyper-Tunnel Stage */}
      <div className="relative rounded-xl overflow-hidden border border-slate-800/90 shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
        <div ref={mountRef} className="w-full h-[230px] block bg-[#050811]" />

        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-[#070B16]/70 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <Flame className="w-7 h-7 text-[#E11D48]" />
            <h3 className="font-display text-3xl font-bold text-white">Nitro Sprint 3D</h3>
            <button
              type="button"
              onClick={() => startSprint(difficulty)}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] active:scale-[0.98] rounded-lg transition-all whitespace-nowrap cursor-pointer"
            >
              Start Sprint
            </button>
          </div>
        )}

        {phase === 'FINISHED' && (
          <div className="absolute inset-0 bg-[#070B16]/88 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <Timer className="w-7 h-7 text-amber-400" />
            <h3 className="font-display text-3xl font-bold text-white">Time Up</h3>
            <div className="flex flex-wrap justify-center gap-5 font-mono-tabular text-sm text-slate-200">
              <span>Score <strong>{score}</strong></span>
              <span>Words <strong>{wordsCleared}</strong></span>
              <span><strong>{liveWpm}</strong> WPM</span>
              <span><strong>{liveAcc}%</strong> Acc</span>
            </div>
            <button
              type="button"
              onClick={() => startSprint(difficulty)}
              title="Shortcut: Tab + Enter"
              className={`px-6 py-2.5 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                tabArmed
                  ? 'bg-amber-500 text-slate-950 animate-tab-armed'
                  : 'text-white bg-[#E11D48] hover:bg-[#BE123C]'
              }`}
            >
              {tabArmed ? 'Press Enter' : 'Play Again'}
            </button>
          </div>
        )}
      </div>

      {/* Live Cockpit Telemetry + Word Conveyor */}
      {phase === 'PLAYING' && (
        <div className="surface-card border border-slate-800/80 rounded-xl p-6 flex flex-col justify-between gap-5">
          {/* Top Dashboard Row: Sequential Shift LEDs + Analog/Digital RPM Tachometer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pb-4 border-b border-slate-800/70">
            <div className="flex items-center gap-4">
              <svg
                viewBox="0 0 130 74"
                className="w-32 h-18 shrink-0"
                role="img"
                aria-label="Live RPM tachometer"
              >
                <defs>
                  <linearGradient id="rpmArcGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#10B981" />
                    <stop offset="60%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#E11D48" />
                  </linearGradient>
                </defs>
                <path
                  d="M 13 64 A 52 52 0 0 1 117 64"
                  fill="none"
                  stroke="#1E293B"
                  strokeWidth="9"
                  strokeLinecap="round"
                />
                <path
                  d="M 13 64 A 52 52 0 0 1 117 64"
                  fill="none"
                  stroke="url(#rpmArcGrad)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={arcCirc}
                  strokeDashoffset={arcOffset}
                  style={{ transition: 'stroke-dashoffset 180ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                />
                <text
                  x="65"
                  y="50"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="20"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  G{gear}
                </text>
                <text
                  x="65"
                  y="66"
                  textAnchor="middle"
                  fill="#94A3B8"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {liveWpm} WPM
                </text>
              </svg>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: 10 }, (_, idx) => {
                    const lit = idx < activeShiftLeds;
                    const color =
                      idx < 5
                        ? 'bg-emerald-400'
                        : idx < 8
                          ? 'bg-amber-400'
                          : 'bg-[#E11D48]';
                    return (
                      <span
                        key={idx}
                        className={`h-2 w-4 rounded-sm transition-opacity duration-150 ${
                          lit ? color : 'bg-slate-800'
                        }`}
                      />
                    );
                  })}
                </div>
                <div className="font-mono-tabular text-xs text-slate-400">
                  Streak <strong className="text-white">{streak}</strong> · Next +3s in{' '}
                  <strong className="text-amber-400">{8 - (streak % 8)}</strong> words
                </div>
              </div>
            </div>

            <div className="w-full sm:w-44 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-500">
                <span>OVERDRIVE</span>
                <span className="text-amber-400">{multiplier}x</span>
              </div>
              <div className="h-2 bg-[#0B0F17] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 via-amber-400 to-[#E11D48] transition-all duration-150"
                  style={{ width: `${Math.min(100, ((streak % 8) / 8) * 100 + 10)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Active Word Conveyor */}
          <div className="flex items-center gap-4 overflow-hidden py-1">
            <div
              className={`px-5 py-3 rounded-lg bg-[#0B0F17] border font-mono text-2xl sm:text-3xl font-bold shrink-0 transition-transform duration-150 ${
                pulseBoost
                  ? 'border-amber-400 scale-[1.03]'
                  : 'border-[#E11D48]'
              }`}
            >
              {activeWord.split('').map((ch, idx) => {
                const typed = input[idx];
                const cls =
                  typed === undefined
                    ? 'text-white'
                    : typed === ch
                      ? 'text-emerald-400'
                      : 'text-rose-400';
                return (
                  <span key={idx} className={cls}>
                    {ch}
                  </span>
                );
              })}
            </div>
            {queue.slice(1, 6).map((w, i) => (
              <span
                key={`${w}-${i}`}
                className="font-mono text-lg text-slate-500 shrink-0"
                style={{ opacity: Math.max(0.25, 0.85 - i * 0.14) }}
              >
                {w}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={handleChange}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="Type here..."
              className="flex-1 px-4 py-3 rounded-lg bg-[#0B0F17] border border-slate-800 focus:border-[#E11D48] font-mono text-base text-white placeholder:text-slate-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => startSprint(difficulty)}
              title="Shortcut: Tab + Enter"
              className={`px-4 py-3 text-sm font-medium rounded-lg border transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                tabArmed
                  ? 'text-amber-300 bg-amber-500/15 border-amber-400 animate-tab-armed'
                  : 'text-slate-300 hover:text-white bg-[#0B0F17] border-slate-800 hover:border-slate-700'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
              {tabArmed ? 'Press Enter' : 'Restart'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
