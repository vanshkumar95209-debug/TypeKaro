import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Coins,
  Flag,
  Moon,
  RotateCcw,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Sun,
  Trees,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { RaceTrackCanvas, type TrackRacer } from './RaceTrackCanvas';
import { TurboCarShop } from './TurboCarShop';
import { pickFreshRacePassage } from '../data/typingContent';
import {
  FIRST_PLACE_COINS,
  loadTurboGarage,
  RACE_CAR_LOOKUP,
  saveTurboGarage,
  type RaceCarId,
  type TurboGarageSave,
} from '../lib/raceCarCatalog';
import { RACE_MAPS, type RaceMapId } from '../lib/raceMaps';
import { racingAudio } from '../lib/racingAudio';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import { CAR_PALETTES, type CarColor, type Difficulty } from '../types/game';

const MAP_ICONS: Record<RaceMapId, React.ReactNode> = {
  city: <Building2 className="w-3.5 h-3.5" />,
  forest: <Trees className="w-3.5 h-3.5" />,
  ice: <Snowflake className="w-3.5 h-3.5" />,
  space: <Sparkles className="w-3.5 h-3.5" />,
  moon: <Moon className="w-3.5 h-3.5" />,
  sun: <Sun className="w-3.5 h-3.5" />,
};

interface TurboCircuitGameProps {
  playerName: string;
  carColor: CarColor;
  onCarColorChange: (color: CarColor) => void;
  onRaceComplete: (result: {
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

type RacePhase = 'TITLE_MENU' | 'COUNTDOWN' | 'PLAYING' | 'FINISHED';

interface AiBot {
  id: string;
  name: string;
  carColor: CarColor;
  carModelId: RaceCarId;
  targetWpm: number;
  progress: number;
  wpm: number;
  finishRank: number | null;
}

const DIFFICULTY_META: Record<
  Difficulty,
  { label: string; botRange: [number, number, number]; botCars: [RaceCarId, RaceCarId, RaceCarId] }
> = {
  beginner: {
    label: 'Beginner',
    botRange: [26, 34, 42],
    botCars: ['apex_gt', 'muscle_v8', 'rally_rs'],
  },
  intermediate: {
    label: 'Intermediate',
    botRange: [48, 60, 72],
    botCars: ['drift_jdm', 'truck_titan', 'cyber_wedge'],
  },
  pro: {
    label: 'Pro',
    botRange: [76, 92, 108],
    botCars: ['lemans_lmp', 'f1_aero', 'hyper_jet'],
  },
};

export const TurboCircuitGame: React.FC<TurboCircuitGameProps> = ({
  playerName,
  carColor,
  onCarColorChange,
  onRaceComplete,
}) => {
  const [phase, setPhase] = useState<RacePhase>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('intermediate');
  const [countdown, setCountdown] = useState(3);
  const [passage, setPassage] = useState(() => pickFreshRacePassage('intermediate'));
  const [typedIndex, setTypedIndex] = useState(0);
  const [currentInput, setCurrentInput] = useState('');
  const [hasError, setHasError] = useState(false);
  const [errorCount, setErrorCount] = useState(0);
  const [totalKeystrokes, setTotalKeystrokes] = useState(0);
  const [streakWords, setStreakWords] = useState(0);
  const [maxSpeedKmh, setMaxSpeedKmh] = useState(0);
  const [liveWpm, setLiveWpm] = useState(0);
  const [liveAccuracy, setLiveAccuracy] = useState(100);
  const [boostActive, setBoostActive] = useState(false);
  const [stallActive, setStallActive] = useState(false);
  const [playerRank, setPlayerRank] = useState<number | null>(null);
  const [bots, setBots] = useState<AiBot[]>([]);
  const [sfxMuted, setSfxMuted] = useState(() => racingAudio.isMuted());
  const [selectedMap, setSelectedMap] = useState<RaceMapId>('city');
  const [garage, setGarage] = useState<TurboGarageSave>(() => loadTurboGarage());
  const [shopOpen, setShopOpen] = useState(false);
  const [lastCoinsEarned, setLastCoinsEarned] = useState<number>(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const finishedCountRef = useRef(0);
  const boostTimeoutRef = useRef<number | null>(null);
  const stallTimeoutRef = useRef<number | null>(null);

  const words = useMemo(() => passage.split(' '), [passage]);
  const progressPct = useMemo(() => {
    if (!passage.length) return 0;
    const completedChars =
      typedIndex > 0 ? words.slice(0, typedIndex).join(' ').length + 1 : 0;
    const targetWord = words[typedIndex] ?? '';
    const isLastWord = typedIndex === words.length - 1;
    const expectedPrefix = isLastWord ? targetWord : `${targetWord} `;
    let matchedCurrent = 0;
    for (let i = 0; i < currentInput.length && i < expectedPrefix.length; i++) {
      if (currentInput[i] === expectedPrefix[i]) {
        matchedCurrent += 1;
      } else {
        break;
      }
    }
    const totalMatched = Math.min(passage.length, completedChars + matchedCurrent);
    return Math.min(100, (totalMatched / passage.length) * 100);
  }, [passage.length, typedIndex, words, currentInput]);

  const buildBots = useCallback((diff: Difficulty, chosenColor: CarColor): AiBot[] => {
    const availableColors = (['crimson', 'amber', 'cobalt', 'emerald', 'ivory'] as CarColor[]).filter(
      (c) => c !== chosenColor
    );
    const speeds = DIFFICULTY_META[diff].botRange;
    const botCars = DIFFICULTY_META[diff].botCars;
    const names = ['Aarav', 'Elena', 'Kenji'];
    return speeds.map((wpm, i) => ({
      id: `bot-${i}`,
      name: names[i],
      carColor: availableColors[i % availableColors.length],
      carModelId: botCars[i],
      targetWpm: wpm,
      progress: 0,
      wpm: 0,
      finishRank: null,
    }));
  }, []);

  const startRace = useCallback(
    (selectedDiff: Difficulty = difficulty) => {
      setPassage((prev) => pickFreshRacePassage(selectedDiff, prev));
      setTypedIndex(0);
      setCurrentInput('');
      setHasError(false);
      setErrorCount(0);
      setTotalKeystrokes(0);
      setStreakWords(0);
      setMaxSpeedKmh(0);
      setLiveWpm(0);
      setLiveAccuracy(100);
      setBoostActive(false);
      setStallActive(false);
      setPlayerRank(null);
      setLastCoinsEarned(0);
      finishedCountRef.current = 0;
      startTimeRef.current = null;
      setBots(buildBots(selectedDiff, carColor));
      racingAudio.stopEngine();
      setCountdown(3);
      setPhase('COUNTDOWN');
    },
    [buildBots, carColor, difficulty]
  );

  const { tabArmed } = useTabEnterRestart(
    () => startRace(difficulty),
    phase !== 'TITLE_MENU'
  );

  useEffect(() => {
    if (phase !== 'COUNTDOWN') return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          startTimeRef.current = Date.now();
          setPhase('PLAYING');
          window.setTimeout(() => inputRef.current?.focus(), 40);
          return 0;
        }
        return prev - 1;
      });
    }, 850);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const totalChars = passage.length;

    const interval = window.setInterval(() => {
      const started = startTimeRef.current;
      if (!started) return;
      const elapsedMin = Math.max((Date.now() - started) / 60000, 1 / 60);

      setBots((prevBots) =>
        prevBots.map((bot) => {
          if (bot.progress >= 100) return bot;
          const wobble = 0.88 + Math.sin(Date.now() / 700 + bot.targetWpm) * 0.14;
          const currentWpm = Math.round(bot.targetWpm * wobble);
          const charsPerSec = (currentWpm * 5) / 60;
          const deltaPct = ((charsPerSec * 0.12) / totalChars) * 100;
          const nextProg = Math.min(100, bot.progress + deltaPct);
          let finishRank = bot.finishRank;
          if (nextProg >= 100 && finishRank === null) {
            finishedCountRef.current += 1;
            finishRank = finishedCountRef.current;
          }
          return { ...bot, progress: nextProg, wpm: currentWpm, finishRank };
        })
      );

      const completedChars =
        typedIndex > 0 ? words.slice(0, typedIndex).join(' ').length + 1 : 0;
      const typedChars = completedChars + (hasError ? 0 : currentInput.length);
      const calcWpm = Math.max(0, Math.round(typedChars / 5 / elapsedMin));
      setLiveWpm(calcWpm);
      const kmh = Math.min(340, Math.round(calcWpm * 3.1 + (streakWords >= 4 ? 26 : 0)));
      setMaxSpeedKmh((prev) => Math.max(prev, kmh));
    }, 100);

    return () => window.clearInterval(interval);
  }, [phase, passage.length, typedIndex, currentInput.length, words, streakWords, hasError]);

  useEffect(() => {
    return () => {
      if (boostTimeoutRef.current) window.clearTimeout(boostTimeoutRef.current);
      if (stallTimeoutRef.current) window.clearTimeout(stallTimeoutRef.current);
      racingAudio.stopEngine();
    };
  }, []);

  const triggerBoost = () => {
    racingAudio.playBoost();
    setBoostActive(true);
    if (boostTimeoutRef.current) window.clearTimeout(boostTimeoutRef.current);
    boostTimeoutRef.current = window.setTimeout(() => setBoostActive(false), 420);
  };

  const triggerStall = () => {
    racingAudio.playErrorScreech();
    setStallActive(true);
    if (stallTimeoutRef.current) window.clearTimeout(stallTimeoutRef.current);
    stallTimeoutRef.current = window.setTimeout(() => setStallActive(false), 280);
  };

  const handleInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (phase !== 'PLAYING') return;
    const val = e.target.value;
    const targetWord = words[typedIndex] ?? '';
    const isLastWord = typedIndex === words.length - 1;

    if (val.length > currentInput.length) {
      const nextTotal = totalKeystrokes + 1;
      setTotalKeystrokes(nextTotal);
      const expectedPrefix = isLastWord ? targetWord : `${targetWord} `;

      if (!expectedPrefix.startsWith(val)) {
        const nextErrors = errorCount + 1;
        setErrorCount(nextErrors);
        setHasError(true);
        setStreakWords(0);
        setLiveAccuracy(Math.max(0, Math.round(((nextTotal - nextErrors) / nextTotal) * 100)));
        triggerStall();
        racingAudio.triggerTypingRev(Math.max(0, liveWpm * 3.1 - 35), false, true);
        setCurrentInput(val);
        return;
      } else {
        setHasError(false);
        setLiveAccuracy(Math.max(0, Math.round(((nextTotal - errorCount) / nextTotal) * 100)));
        racingAudio.triggerTypingRev(
          Math.min(340, Math.max(45, Math.round(liveWpm * 3.1 + (streakWords >= 3 ? 24 : 12)))),
          streakWords >= 3,
          false
        );
      }
    } else {
      const expectedPrefix = isLastWord ? targetWord : `${targetWord} `;
      setHasError(!expectedPrefix.startsWith(val));
    }

    const completedWord = isLastWord ? val === targetWord : val === `${targetWord} `;
    if (completedWord) {
      const nextIndex = typedIndex + 1;
      setTypedIndex(nextIndex);
      setCurrentInput('');
      setHasError(false);
      setStreakWords((s) => s + 1);
      triggerBoost();

      if (nextIndex >= words.length) {
        finishedCountRef.current += 1;
        const finalRank = finishedCountRef.current;
        racingAudio.stopEngine();
        racingAudio.playFinish(finalRank);
        setPlayerRank(finalRank);
        setPhase('FINISHED');

        // Coins awarded STRICTLY for finishing 1st place (Beginner 100 / Intermediate 300 / Pro 500)
        const reward = finalRank === 1 ? FIRST_PLACE_COINS[difficulty] : 0;
        setLastCoinsEarned(reward);
        if (reward > 0) {
          setGarage((prev) => {
            const next: TurboGarageSave = { ...prev, coins: prev.coins + reward };
            saveTurboGarage(next);
            return next;
          });
        }

        const elapsedSec = Math.max(
          1,
          Math.round((Date.now() - (startTimeRef.current || Date.now())) / 1000)
        );
        const elapsedMin = elapsedSec / 60;
        const netWpm = Math.max(1, Math.round(passage.length / 5 / elapsedMin));
        const rawWpm = Math.max(netWpm, Math.round((totalKeystrokes + 1) / 5 / elapsedMin));
        const finalAcc = Math.max(
          0,
          Math.min(100, Math.round(((totalKeystrokes + 1 - errorCount) / Math.max(1, totalKeystrokes + 1)) * 100))
        );
        const bonusMultiplier = finalRank === 1 ? 1.25 : finalRank === 2 ? 1.1 : 1;
        const score = Math.round(netWpm * (finalAcc / 100) * 15 * bonusMultiplier);

        setLiveWpm(netWpm);
        setLiveAccuracy(finalAcc);

        try {
          await onRaceComplete({
            wpm: netWpm,
            rawWpm,
            accuracy: finalAcc,
            score,
            difficulty,
            durationSec: elapsedSec,
            errors: errorCount,
            consistency: Math.max(60, Math.min(100, finalAcc - Math.min(15, errorCount))),
          });
        } catch {
          // Non-blocking save
        }
      }
      return;
    }

    setCurrentInput(val);
  };

  const racers: TrackRacer[] = useMemo(() => {
    const playerTrack: TrackRacer = {
      id: 'player',
      name: playerName,
      carColor,
      carModelId: garage.equippedCar,
      progress: progressPct,
      wpm: liveWpm,
      isPlayer: true,
      boosting: boostActive,
      stalling: stallActive,
      finishRank: playerRank,
    };
    return [
      playerTrack,
      ...bots.map((b) => ({
        id: b.id,
        name: b.name,
        carColor: b.carColor,
        carModelId: b.carModelId,
        progress: b.progress,
        wpm: b.wpm,
        finishRank: b.finishRank,
      })),
    ];
  }, [playerName, carColor, garage.equippedCar, progressPct, liveWpm, boostActive, stallActive, playerRank, bots]);

  const handleBuyCar = (carId: RaceCarId) => {
    const spec = RACE_CAR_LOOKUP[carId];
    if (!spec) return;
    setGarage((prev) => {
      if (prev.ownedCars.includes(carId) || prev.coins < spec.price) return prev;
      const next: TurboGarageSave = {
        coins: prev.coins - spec.price,
        ownedCars: [...prev.ownedCars, carId],
        equippedCar: carId,
      };
      saveTurboGarage(next);
      return next;
    });
  };

  const handleEquipCar = (carId: RaceCarId) => {
    setGarage((prev) => {
      if (!prev.ownedCars.includes(carId)) return prev;
      const next: TurboGarageSave = { ...prev, equippedCar: carId };
      saveTurboGarage(next);
      return next;
    });
  };

  const currentRank = useMemo(() => {
    if (playerRank) return playerRank;
    return bots.filter((b) => b.progress > progressPct).length + 1;
  }, [bots, progressPct, playerRank]);

  const speedKmh =
    phase === 'PLAYING'
      ? Math.min(340, Math.round(liveWpm * 3.1 + (boostActive ? 28 : 0) - (stallActive ? 45 : 0)))
      : 0;

  useEffect(() => {
    if (phase !== 'PLAYING') {
      racingAudio.stopEngine();
    }
  }, [phase, sfxMuted]);

  const toggleMute = () => {
    const next = !sfxMuted;
    setSfxMuted(next);
    racingAudio.setMuted(next);
  };

  return (
    <section className="space-y-4">
      {/* Compact Control Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-6 font-mono-tabular text-sm">
          <div>
            <span className="text-slate-500 mr-1.5">KM/H</span>
            <strong className="text-white text-lg">{Math.max(0, speedKmh)}</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">WPM</span>
            <strong className="text-white text-lg">{liveWpm}</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">ACC</span>
            <strong className="text-emerald-400 text-lg">{liveAccuracy}%</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">STREAK</span>
            <strong className="text-amber-400 text-lg">{streakWords}x</strong>
          </div>
          <div>
            <span className="text-slate-500 mr-1.5">POS</span>
            <strong className="text-[#FB7185] text-lg">
              {currentRank}/{racers.length}
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#121826] border border-slate-800/80 rounded-lg">
            {(['beginner', 'intermediate', 'pro'] as Difficulty[]).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => {
                  setDifficulty(level);
                  if (phase !== 'TITLE_MENU') {
                    startRace(level);
                  } else {
                    setPassage((prev) => pickFreshRacePassage(level, prev));
                    setBots(buildBots(level, carColor));
                  }
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  difficulty === level
                    ? 'bg-slate-200 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {DIFFICULTY_META[level].label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#121826] border border-slate-800/80 rounded-lg">
            {(Object.keys(CAR_PALETTES) as CarColor[]).map((colorKey) => (
              <button
                key={colorKey}
                type="button"
                title={CAR_PALETTES[colorKey].label}
                aria-label={`Select ${CAR_PALETTES[colorKey].label}`}
                onClick={() => onCarColorChange(colorKey)}
                className={`w-4 h-4 rounded-full transition-transform cursor-pointer ${
                  carColor === colorKey ? 'ring-2 ring-white scale-110' : 'opacity-65 hover:opacity-100'
                }`}
                style={{ backgroundColor: CAR_PALETTES[colorKey].body }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShopOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-[#121826] border border-amber-500/45 hover:border-amber-400 text-xs font-semibold text-amber-300 flex items-center gap-2 transition-colors cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-[#FB7185]" />
            <span>Shop</span>
            <span className="h-3.5 w-px bg-slate-700" />
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-mono-tabular text-amber-400">{garage.coins.toLocaleString()}</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
            title={sfxMuted ? 'Enable race sound effects' : 'Mute race sound effects'}
            aria-label={sfxMuted ? 'Enable race sound effects' : 'Mute race sound effects'}
            className="p-1.5 rounded-lg bg-[#121826] border border-slate-800/80 hover:border-slate-600 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {sfxMuted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4 text-[#FB7185]" />}
          </button>
        </div>
      </div>

      {/* Compact 6-Biome Map Selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        {RACE_MAPS.map((m) => {
          const active = selectedMap === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedMap(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#121826] text-white border-slate-500'
                  : 'bg-[#0B0F17] text-slate-400 border-slate-800/80 hover:text-white hover:border-slate-700'
              }`}
            >
              <span style={{ color: active ? m.accentHex : undefined }}>{MAP_ICONS[m.id]}</span>
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Track Canvas with Minimal Center Start Overlay */}
      <div className="relative">
        <RaceTrackCanvas
          mapId={selectedMap}
          racers={
            bots.length > 0
              ? racers
              : [
                  {
                    id: 'player',
                    name: playerName,
                    carColor,
                    carModelId: garage.equippedCar,
                    progress: 0,
                    wpm: 0,
                    isPlayer: true,
                  },
                  ...buildBots(difficulty, carColor).map((b) => ({
                    id: b.id,
                    name: b.name,
                    carColor: b.carColor,
                    carModelId: b.carModelId,
                    progress: 0,
                    wpm: 0,
                  })),
                ]
          }
          isRacing={phase === 'PLAYING'}
          speedKmh={Math.max(0, speedKmh)}
        />

        {phase === 'TITLE_MENU' && (
          <div className="absolute inset-0 bg-[#0B0F17]/65 rounded-xl flex items-center justify-center">
            <button
              type="button"
              onClick={() => startRace(difficulty)}
              className="px-7 py-3 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] rounded-lg transition-colors flex items-center gap-2 shadow-lg cursor-pointer"
            >
              <Flag className="w-4 h-4" />
              Start Race
            </button>
          </div>
        )}

        {phase === 'COUNTDOWN' && (
          <div className="absolute inset-0 bg-[#0B0F17]/72 rounded-xl flex items-center justify-center">
            <div
              key={countdown}
              className="font-display text-7xl font-bold text-[#F59E0B] font-mono-tabular animate-countdown drop-shadow-[0_0_24px_rgba(245,158,11,0.45)]"
            >
              {countdown}
            </div>
          </div>
        )}
      </div>

      {/* Active Typing Area */}
      {(phase === 'COUNTDOWN' || phase === 'PLAYING') && (
        <div className="surface-card border border-slate-800/80 rounded-xl p-6 space-y-5 animate-pop-in">
          <div
            onClick={() => inputRef.current?.focus()}
            className="font-mono text-lg sm:text-xl leading-relaxed tracking-wide select-none cursor-text"
          >
            {words.map((word, wIdx) => {
              const isCompleted = wIdx < typedIndex;
              const isCurrent = wIdx === typedIndex;
              return (
                <span key={`${word}-${wIdx}`} className="inline-block mr-2.5 mb-1.5">
                  {isCompleted ? (
                    <span className="text-emerald-400">{word}</span>
                  ) : isCurrent ? (
                    <span className="px-1.5 py-0.5 rounded bg-slate-800/90">
                      {word.split('').map((char, cIdx) => {
                        const typedChar = currentInput[cIdx];
                        let cls = 'text-slate-200';
                        if (typedChar !== undefined) {
                          cls = typedChar === char ? 'text-emerald-400' : 'text-rose-400 bg-rose-500/20';
                        } else if (cIdx === currentInput.length) {
                          cls = 'text-white underline decoration-[#E11D48] decoration-2 underline-offset-4';
                        }
                        return (
                          <span key={cIdx} className={cls}>
                            {char}
                          </span>
                        );
                      })}
                    </span>
                  ) : (
                    <span className="text-slate-500">{word}</span>
                  )}
                </span>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <input
              ref={inputRef}
              type="text"
              value={currentInput}
              onChange={handleInputChange}
              disabled={phase !== 'PLAYING'}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={phase === 'COUNTDOWN' ? 'Get ready...' : 'Type here...'}
              className={`flex-1 px-4 py-3 rounded-lg bg-[#0B0F17] border font-mono text-base text-white placeholder:text-slate-600 focus:outline-none transition-colors ${
                hasError
                  ? 'border-rose-500 animate-shake'
                  : boostActive
                  ? 'border-amber-400'
                  : 'border-slate-800 focus:border-[#E11D48]'
              }`}
            />
            <button
              type="button"
              onClick={() => startRace(difficulty)}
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
          <div className="flex justify-end text-[11px] font-mono-tabular text-slate-500">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-slate-400">Tab</kbd>
              {' + '}
              <kbd className="px-1.5 py-0.5 rounded bg-[#0B0F17] border border-slate-800 text-slate-400">Enter</kbd>
              {' to restart'}
            </span>
          </div>
        </div>
      )}

      {/* Clean Finish Summary */}
      {phase === 'FINISHED' && (
        <div className="surface-card border border-slate-800/80 rounded-xl p-6 space-y-5 animate-pop-in">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-5 h-5 text-amber-400" />
                <h2 className="font-display text-2xl font-bold text-white">
                  {playerRank === 1 ? '1st Place' : `Finished #${playerRank}`}
                </h2>
              </div>
              {lastCoinsEarned > 0 ? (
                <span className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 font-mono-tabular text-sm font-bold text-amber-400 flex items-center gap-1.5">
                  <Coins className="w-4 h-4" />
                  +{lastCoinsEarned} coins
                </span>
              ) : (
                <span className="text-xs text-slate-500">Finish 1st to earn coins</span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShopOpen(true)}
                className="px-4 py-2.5 text-sm font-medium text-amber-300 bg-[#121826] hover:bg-[#1a2234] border border-amber-500/40 rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                Car Shop
              </button>
              <button
                type="button"
                onClick={() => startRace(difficulty)}
                title="Shortcut: Tab + Enter"
                className={`px-5 py-2.5 text-sm font-semibold text-white rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  tabArmed
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 animate-tab-armed'
                    : 'bg-[#E11D48] hover:bg-[#BE123C]'
                }`}
              >
                <Zap className="w-4 h-4" />
                {tabArmed ? 'Press Enter' : 'Race Again'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Speed</div>
              <div className="font-mono-tabular text-2xl font-bold text-white mt-0.5">{liveWpm} WPM</div>
            </div>
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Accuracy</div>
              <div className="font-mono-tabular text-2xl font-bold text-emerald-400 mt-0.5">{liveAccuracy}%</div>
            </div>
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Top Speed</div>
              <div className="font-mono-tabular text-2xl font-bold text-amber-400 mt-0.5">{maxSpeedKmh} km/h</div>
            </div>
            <div className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80">
              <div className="text-xs text-slate-500">Errors</div>
              <div className="font-mono-tabular text-2xl font-bold text-slate-200 mt-0.5">{errorCount}</div>
            </div>
          </div>
        </div>
      )}

      {shopOpen && (
        <TurboCarShop
          coins={garage.coins}
          ownedCars={garage.ownedCars}
          equippedCar={garage.equippedCar}
          carColor={carColor}
          onCarColorChange={onCarColorChange}
          onBuyCar={handleBuyCar}
          onEquipCar={handleEquipCar}
          onClose={() => setShopOpen(false)}
        />
      )}
    </section>
  );
};
