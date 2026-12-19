import React, { useCallback, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { TurboCircuitGame } from './components/TurboCircuitGame';
import { ArcadeHub } from './components/ArcadeHub';
import { FriendModeArena } from './components/FriendModeArena';
import { TypingTestLab } from './components/TypingTestLab';
import { HindiTypingTestLab } from './components/HindiTypingTestLab';
import { GovExamHub } from './components/GovExamHub';
import { soundEngine } from './lib/sound';
import type {
  CarColor,
  Difficulty,
  GameMode,
  GovExamAttempt,
  TestResultRecord,
} from './types/game';

type NavSection = 'games' | 'friends' | 'test' | 'hindi-test' | 'gov-exams';
type GameSubView = 'racing' | 'arcade';

const LOCAL_UID_KEY = 'apextype_local_uid_v1';
const LOCAL_NAME_KEY = 'apextype_player_name_v1';
const LOCAL_COLOR_KEY = 'apextype_car_color_v1';
const LOCAL_HISTORY_KEY = 'apextype_test_history_v1';
const LOCAL_BEST_WPM_KEY = 'apextype_best_wpm_v1';
const LOCAL_GOV_EXAMS_KEY = 'apextype_gov_exams_v1';

export default function App() {
  const [initialRoom] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('room');
    } catch {
      return null;
    }
  });

  const [activeNav, setActiveNav] = useState<NavSection>(() => (initialRoom ? 'friends' : 'games'));
  const [gameSubView, setGameSubView] = useState<GameSubView>('racing');

  const [localUid] = useState<string>(() => {
    try {
      const existing = localStorage.getItem(LOCAL_UID_KEY);
      if (existing) return existing;
      const fresh = `driver_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(LOCAL_UID_KEY, fresh);
      return fresh;
    } catch {
      return `driver_${Date.now()}`;
    }
  });

  const [playerName] = useState<string>(() => {
    try {
      return localStorage.getItem(LOCAL_NAME_KEY) || 'Racer';
    } catch {
      return 'Racer';
    }
  });

  const [bestWpm, setBestWpm] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(LOCAL_BEST_WPM_KEY)) || 0;
    } catch {
      return 0;
    }
  });

  const [carColor, setCarColor] = useState<CarColor>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_COLOR_KEY) as CarColor | null;
      if (saved && ['crimson', 'amber', 'cobalt', 'emerald', 'ivory'].includes(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'crimson';
  });

  const [history, setHistory] = useState<TestResultRecord[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const [govExamAttempts, setGovExamAttempts] = useState<Record<string, GovExamAttempt>>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_GOV_EXAMS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return {};
  });

  const [muted, setMuted] = useState(() => soundEngine.isMuted());

  const handleCarColorChange = (nextColor: CarColor) => {
    setCarColor(nextColor);
    try {
      localStorage.setItem(LOCAL_COLOR_KEY, nextColor);
    } catch {
      // Ignore storage errors
    }
  };

  const handleSaveGovExamAttempt = useCallback((attempt: GovExamAttempt) => {
    setGovExamAttempts((prev) => {
      const existing = prev[attempt.testId];
      let nextRecord = attempt;
      if (existing) {
        if (existing.passed && !attempt.passed) {
          nextRecord = existing;
        } else if (existing.passed === attempt.passed && existing.wpm > attempt.wpm) {
          nextRecord = existing;
        }
      }
      const next = { ...prev, [attempt.testId]: nextRecord };
      try {
        localStorage.setItem(LOCAL_GOV_EXAMS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const recordRun = useCallback(
    async (
      mode: GameMode,
      result: {
        wpm: number;
        rawWpm: number;
        accuracy: number;
        score: number;
        difficulty: Difficulty;
        durationSec: number;
        errors: number;
        consistency: number;
      }
    ) => {
      const newRecord: TestResultRecord = {
        id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        uid: localUid,
        mode,
        difficulty: result.difficulty,
        durationSec: result.durationSec,
        wpm: result.wpm,
        rawWpm: result.rawWpm,
        accuracy: result.accuracy,
        consistency: result.consistency,
        errors: result.errors,
        createdAtMs: Date.now(),
      };

      setHistory((prev) => {
        const next = [newRecord, ...prev].slice(0, 30);
        try {
          localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });

      const nextBest = Math.max(bestWpm, result.wpm);
      setBestWpm(nextBest);
      try {
        localStorage.setItem(LOCAL_BEST_WPM_KEY, String(nextBest));
      } catch {
        // Ignore storage errors
      }
    },
    [localUid, bestWpm]
  );

  const handleClearHistory = useCallback(() => {
    setHistory([]);
    try {
      localStorage.removeItem(LOCAL_HISTORY_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const navItems: { id: NavSection; label: string }[] = [
    { id: 'games', label: 'Games' },
    { id: 'friends', label: 'Friends' },
    { id: 'test', label: 'Typing Test' },
    { id: 'hindi-test', label: 'Hindi Test' },
    { id: 'gov-exams', label: 'Gov Exams' },
  ];

  return (
    <div className="min-h-screen bg-[#0B0F17] text-[#F1F5F9] flex flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0B0F17]/90 backdrop-blur-md border-b border-slate-800/60">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveNav('games')}
            className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            TypeKaro
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  activeNav === item.id
                    ? 'text-white border-[#E11D48]'
                    : 'text-slate-400 border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="shrink-0 flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleMute}
              className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                muted
                  ? 'bg-[#121826] border-rose-500/40 text-rose-400 hover:text-rose-300'
                  : 'bg-[#121826] border-slate-800/80 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
              aria-label={muted ? 'Unmute typing sound' : 'Mute typing sound'}
              aria-pressed={muted}
              title={muted ? 'Sound Muted — Click to Unmute' : 'Sound On — Click to Mute'}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{muted ? 'Muted' : 'Sound'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveNav('games');
                setGameSubView('racing');
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] active:scale-[0.98] rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-[0_6px_20px_rgba(225,29,72,0.25)]"
            >
              Race Now
            </button>
          </div>
        </div>

        <div className="md:hidden border-t border-slate-800/60 px-4 py-2 flex items-center gap-5 overflow-x-auto text-xs font-medium">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveNav(item.id)}
              className={`whitespace-nowrap shrink-0 cursor-pointer ${
                activeNav === item.id ? 'text-white font-semibold' : 'text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main
        key={`${activeNav}-${gameSubView}`}
        className="flex-1 max-w-[1160px] w-full mx-auto px-4 sm:px-6 py-7 space-y-5 animate-view-enter"
      >
        {activeNav === 'games' && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-[#121826] border border-slate-800/80 rounded-lg">
              <button
                type="button"
                onClick={() => setGameSubView('racing')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  gameSubView === 'racing'
                    ? 'bg-[#E11D48] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Turbo Circuit
              </button>
              <button
                type="button"
                onClick={() => setGameSubView('arcade')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  gameSubView === 'arcade'
                    ? 'bg-[#E11D48] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Arcade Games
              </button>
            </div>

            {bestWpm > 0 && (
              <div className="flex items-center gap-4 text-xs text-slate-400">
                <span className="font-mono-tabular">
                  Best <strong className="text-white">{bestWpm} WPM</strong>
                </span>
              </div>
            )}
          </div>
        )}

        {activeNav === 'games' && gameSubView === 'racing' && (
          <TurboCircuitGame
            playerName={playerName.trim() || 'Racer'}
            carColor={carColor}
            onCarColorChange={handleCarColorChange}
            onRaceComplete={(res) => recordRun('racing', res)}
          />
        )}

        {activeNav === 'games' && gameSubView === 'arcade' && (
          <ArcadeHub onArcadeComplete={(mode, res) => recordRun(mode, res)} />
        )}

        {activeNav === 'friends' && (
          <FriendModeArena
            defaultName={playerName.trim() || 'Racer'}
            carColor={carColor}
            initialRoomCode={initialRoom}
          />
        )}

        {activeNav === 'test' && (
          <TypingTestLab
            history={history}
            onClearHistory={handleClearHistory}
            onTestComplete={(res) => recordRun('test', res)}
          />
        )}

        {activeNav === 'hindi-test' && (
          <HindiTypingTestLab
            history={history}
            onClearHistory={handleClearHistory}
            onTestComplete={(res) => recordRun('hindi-test', res)}
          />
        )}

        {activeNav === 'gov-exams' && (
          <GovExamHub
            attempts={govExamAttempts}
            onSaveAttempt={handleSaveGovExamAttempt}
            onRecordRun={(res) => recordRun('test', res)}
          />
        )}
      </main>
    </div>
  );
}
