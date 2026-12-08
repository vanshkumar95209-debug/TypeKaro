import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bomb,
  Check,
  Copy,
  Flag,
  Heart,
  Link2,
  LogOut,
  Play,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { BombPass3DStage, TugOfWar3DStage } from './FriendArena3D';
import { RaceTrackCanvas, type TrackRacer } from './RaceTrackCanvas';
import {
  activateRoomRacing,
  checkCloudOnline,
  createFriendRoom,
  defuseAndPassBomb,
  finishTugByTimeout,
  joinFriendRoom,
  leaveFriendRoom,
  pullTugRope,
  startFriendMatch,
  subscribeToFriendRoom,
  togglePlayerReady,
  triggerBombExplosion,
  updateBombTypedText,
  updateRacePlayerProgress,
  updateRoomConfig,
  type CloudFriendRoom,
} from '../lib/friendRooms';
import { soundEngine } from '../lib/sound';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import {
  CAR_PALETTES,
  type CarColor,
  type Difficulty,
  type FriendGameMode,
  type RoomPlayer,
} from '../types/game';

interface FriendModeArenaProps {
  defaultName: string;
  carColor: CarColor;
  initialRoomCode?: string | null;
}

const FRIEND_GAME_MODES: { id: FriendGameMode; label: string; icon: React.ReactNode }[] = [
  { id: 'race', label: 'Turbo Race', icon: <Flag className="w-3.5 h-3.5" /> },
  { id: 'tug', label: 'Tug-of-War', icon: <Swords className="w-3.5 h-3.5" /> },
  { id: 'bomb', label: 'Bomb Pass', icon: <Bomb className="w-3.5 h-3.5" /> },
];

export const FriendModeArena: React.FC<FriendModeArenaProps> = ({
  defaultName,
  carColor,
  initialRoomCode,
}) => {
  const [racerName, setRacerName] = useState(defaultName);
  const [joinCode, setJoinCode] = useState((initialRoomCode || '').toUpperCase());
  const [selectedDiff, setSelectedDiff] = useState<Difficulty>('intermediate');
  const [selectedMode, setSelectedMode] = useState<FriendGameMode>('race');
  const [connectionState, setConnectionState] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [busyAction, setBusyAction] = useState(false);

  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [cloudRoom, setCloudRoom] = useState<CloudFriendRoom | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);

  const [playerId] = useState<string>(() => {
    try {
      const saved = sessionStorage.getItem('typekaro_player_id') || sessionStorage.getItem('apextype_player_id');
      if (saved) return saved;
      const fresh = `racer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      sessionStorage.setItem('typekaro_player_id', fresh);
      return fresh;
    } catch {
      return `racer_${Date.now()}`;
    }
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedState, setCopiedState] = useState<'code' | 'link' | null>(null);

  // Live local clock tick (100ms) for silky countdown, Tug timer, and Bomb fuse
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Active typing states across Race / Tug-of-War / Bomb Pass
  const [typedIndex, setTypedIndex] = useState(0);
  const [currentInput, setCurrentInput] = useState('');
  const [hasError, setHasError] = useState(false);
  const [errorsCount, setErrorsCount] = useState(0);
  const [totalKeys, setTotalKeys] = useState(0);
  const [boostActive, setBoostActive] = useState(false);
  const [tugStreak, setTugStreak] = useState(0);
  const [tugWordIdx, setTugWordIdx] = useState(0);
  const [bombInput, setBombInput] = useState('');
  const [boomFlash, setBoomFlash] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const prevCountdownRef = useRef<number>(0);
  const prevBombRoundRef = useRef<number>(0);
  const prevBoomNameRef = useRef<string>('');
  const lastProgressSyncRef = useRef<number>(0);
  const lastBombTypedSyncRef = useRef<number>(0);
  const handledCountdownEndRef = useRef<number>(0);
  const handledTugEndRef = useRef<number>(0);
  const handledBombDeadlineRef = useRef<number>(0);

  useEffect(() => {
    setRacerName((prev) => (prev === 'Racer' || !prev.trim() ? defaultName : prev));
  }, [defaultName]);

  // Live Firebase cloud health monitor (works 100% online on Netlify & everywhere!)
  useEffect(() => {
    let active = true;
    const verify = async () => {
      const ok = await checkCloudOnline();
      if (active) setConnectionState(ok ? 'connected' : 'disconnected');
    };
    verify();

    const onOnline = () => {
      setConnectionState('connecting');
      verify();
    };
    const onOffline = () => setConnectionState('disconnected');

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      active = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Subscribe to Firestore room & players subcollection when inside a room
  useEffect(() => {
    if (!activeCode) {
      setCloudRoom(null);
      setPlayers([]);
      return;
    }

    const unsub = subscribeToFriendRoom(activeCode, {
      onRoom: (nextRoom) => {
        setCloudRoom(nextRoom);
        if (nextRoom) setConnectionState('connected');
      },
      onPlayers: (nextPlayers) => {
        setPlayers(nextPlayers);
      },
      onError: (msg) => {
        setErrorMsg(msg);
      },
    });

    return () => unsub();
  }, [activeCode]);

  // 100ms local timer ticker during COUNTDOWN / RACING
  useEffect(() => {
    if (!cloudRoom || (cloudRoom.status !== 'COUNTDOWN' && cloudRoom.status !== 'RACING')) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [cloudRoom?.status]);

  const me = useMemo(() => players.find((p) => p.id === playerId) || null, [players, playerId]);
  const isHost = cloudRoom?.hostId === playerId;

  const countdownNum = useMemo(() => {
    if (!cloudRoom || cloudRoom.status !== 'COUNTDOWN') return 0;
    return Math.max(0, Math.ceil((cloudRoom.countdownEndsAtMs - nowMs) / 1000));
  }, [cloudRoom, nowMs]);

  const tugTimeLeft = useMemo(() => {
    if (!cloudRoom) return 45;
    if (cloudRoom.status === 'LOBBY' || cloudRoom.status === 'COUNTDOWN') return 45;
    if (cloudRoom.status === 'FINISHED') return 0;
    return Math.max(0, Math.ceil((cloudRoom.tugEndsAtMs - nowMs) / 1000));
  }, [cloudRoom, nowMs]);

  const bombTimeLeftMs = useMemo(() => {
    if (!cloudRoom || cloudRoom.gameMode !== 'bomb') return 0;
    if (cloudRoom.status !== 'RACING') return cloudRoom.bombMaxTimeMs;
    return Math.max(0, cloudRoom.bombDeadlineMs - nowMs);
  }, [cloudRoom, nowMs]);

  // Audio & local reset effects on room state transitions
  useEffect(() => {
    if (!cloudRoom) return;

    if (cloudRoom.status === 'COUNTDOWN' && prevStatusRef.current !== 'COUNTDOWN') {
      setTypedIndex(0);
      setCurrentInput('');
      setHasError(false);
      setErrorsCount(0);
      setTotalKeys(0);
      setBoostActive(false);
      setTugStreak(0);
      setTugWordIdx(0);
      setBombInput('');
    }
    if (cloudRoom.status === 'RACING' && prevStatusRef.current !== 'RACING') {
      soundEngine.playCountdown(true);
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
    if (cloudRoom.status === 'FINISHED' && prevStatusRef.current !== 'FINISHED') {
      soundEngine.playVictory();
    }
    prevStatusRef.current = cloudRoom.status;
  }, [cloudRoom]);

  // Countdown tick sound
  useEffect(() => {
    if (cloudRoom?.status === 'COUNTDOWN' && countdownNum > 0 && countdownNum !== prevCountdownRef.current) {
      soundEngine.playCountdown(false);
    }
    prevCountdownRef.current = countdownNum;
  }, [cloudRoom?.status, countdownNum]);

  // Bomb pass / explosion feedback & refocus
  useEffect(() => {
    if (!cloudRoom || cloudRoom.gameMode !== 'bomb') return;

    if (cloudRoom.bombRound !== prevBombRoundRef.current) {
      if (prevBombRoundRef.current > 0 && cloudRoom.bombRound > prevBombRoundRef.current) {
        if (cloudRoom.bombLastBoomName && cloudRoom.bombLastBoomName !== prevBoomNameRef.current) {
          soundEngine.playError();
          setBoomFlash(true);
          window.setTimeout(() => setBoomFlash(false), 550);
        } else {
          soundEngine.playWordBoost();
        }
      }
      prevBombRoundRef.current = cloudRoom.bombRound;
      prevBoomNameRef.current = cloudRoom.bombLastBoomName;
      setBombInput('');
      setHasError(false);
    }

    if (cloudRoom.status === 'RACING' && cloudRoom.bombHolderId === playerId) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [cloudRoom, playerId]);

  // Drive authoritative state transitions on timers (Countdown -> Racing, Tug timeout, Bomb explosion)
  useEffect(() => {
    if (!cloudRoom || !activeCode) return;

    if (
      cloudRoom.status === 'COUNTDOWN' &&
      cloudRoom.countdownEndsAtMs > 0 &&
      nowMs >= cloudRoom.countdownEndsAtMs &&
      handledCountdownEndRef.current !== cloudRoom.countdownEndsAtMs
    ) {
      if (isHost || nowMs >= cloudRoom.countdownEndsAtMs + 600) {
        handledCountdownEndRef.current = cloudRoom.countdownEndsAtMs;
        activateRoomRacing(activeCode).catch(() => {});
      }
    }

    if (
      cloudRoom.status === 'RACING' &&
      cloudRoom.gameMode === 'tug' &&
      cloudRoom.tugEndsAtMs > 0 &&
      nowMs >= cloudRoom.tugEndsAtMs &&
      handledTugEndRef.current !== cloudRoom.tugEndsAtMs
    ) {
      if (isHost || nowMs >= cloudRoom.tugEndsAtMs + 600) {
        handledTugEndRef.current = cloudRoom.tugEndsAtMs;
        finishTugByTimeout(activeCode).catch(() => {});
      }
    }

    if (
      cloudRoom.status === 'RACING' &&
      cloudRoom.gameMode === 'bomb' &&
      cloudRoom.bombDeadlineMs > 0 &&
      nowMs >= cloudRoom.bombDeadlineMs &&
      handledBombDeadlineRef.current !== cloudRoom.bombDeadlineMs
    ) {
      if (isHost || cloudRoom.bombHolderId === playerId || nowMs >= cloudRoom.bombDeadlineMs + 500) {
        handledBombDeadlineRef.current = cloudRoom.bombDeadlineMs;
        triggerBombExplosion(activeCode, players, cloudRoom.bombDeadlineMs).catch(() => {});
      }
    }
  }, [cloudRoom, activeCode, nowMs, isHost, playerId, players]);

  const handleCreateRoom = async () => {
    setErrorMsg(null);
    setBusyAction(true);
    try {
      const code = await createFriendRoom({
        playerId,
        name: racerName.trim() || 'Racer',
        carColor,
        difficulty: selectedDiff,
        gameMode: selectedMode,
      });
      setActiveCode(code);
      setConnectionState('connected');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create room.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 6) {
      setErrorMsg('Enter a valid 6-character room code.');
      return;
    }
    setErrorMsg(null);
    setBusyAction(true);
    try {
      const code = await joinFriendRoom({
        code: cleaned,
        playerId,
        name: racerName.trim() || 'Challenger',
        carColor,
      });
      setActiveCode(code);
      setConnectionState('connected');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to join room.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (activeCode && cloudRoom) {
      await leaveFriendRoom(activeCode, playerId, players, cloudRoom.hostId);
    }
    setActiveCode(null);
    setCloudRoom(null);
    setPlayers([]);
    setTypedIndex(0);
    setCurrentInput('');
    setBombInput('');
  };

  const handleStartMatch = useCallback(() => {
    if (!activeCode || !cloudRoom) return;
    startFriendMatch(activeCode, cloudRoom, players).catch((err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Could not start match.');
    });
  }, [activeCode, cloudRoom, players]);

  const copyToClipboard = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedState(kind);
      window.setTimeout(() => setCopiedState(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const words = useMemo(() => (cloudRoom?.passage ? cloudRoom.passage.split(' ') : []), [cloudRoom?.passage]);
  const tugWords = useMemo(() => cloudRoom?.tugWords || [], [cloudRoom?.tugWords]);

  // Smooth local character-by-character progress so your 3D car runs continuously with every letter!
  const localRaceProgress = useMemo(() => {
    const passage = cloudRoom?.passage || '';
    if (!passage.length) return 0;
    const completedChars =
      typedIndex > 0 ? words.slice(0, typedIndex).join(' ').length + 1 : 0;
    const targetWord = words[typedIndex] ?? '';
    const isLastWord = typedIndex === words.length - 1;
    const expectedPrefix = isLastWord ? targetWord : `${targetWord} `;
    let matched = 0;
    for (let i = 0; i < currentInput.length && i < expectedPrefix.length; i++) {
      if (currentInput[i] === expectedPrefix[i]) matched += 1;
      else break;
    }
    return Math.min(100, ((completedChars + matched) / passage.length) * 100);
  }, [cloudRoom?.passage, typedIndex, words, currentInput]);

  const { tabArmed } = useTabEnterRestart(
    handleStartMatch,
    Boolean(cloudRoom && isHost && (cloudRoom.status === 'LOBBY' || cloudRoom.status === 'FINISHED'))
  );

  // Handler 1: Turbo Race typing (smooth local motion + throttled Firestore telemetry)
  const handleRaceTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!cloudRoom || !activeCode || cloudRoom.status !== 'RACING' || cloudRoom.gameMode !== 'race') return;
    if (me?.finishedAt) return;

    const val = e.target.value;
    const targetWord = words[typedIndex] ?? '';
    const isLastWord = typedIndex === words.length - 1;
    const expectedPrefix = isLastWord ? targetWord : `${targetWord} `;

    let nextTotal = totalKeys;
    let nextErrors = errorsCount;

    if (val.length > currentInput.length) {
      nextTotal += 1;
      setTotalKeys(nextTotal);
      if (!expectedPrefix.startsWith(val)) {
        nextErrors += 1;
        setErrorsCount(nextErrors);
        setHasError(true);
        soundEngine.playError();
        setCurrentInput(val);
        return;
      } else {
        setHasError(false);
        soundEngine.playKeyClick();
      }
    } else {
      setHasError(!expectedPrefix.startsWith(val));
    }

    const completedWord = isLastWord ? val === targetWord : val === `${targetWord} `;
    if (completedWord) {
      const nextIndex = typedIndex + 1;
      setTypedIndex(nextIndex);
      setCurrentInput('');
      setHasError(false);
      setBoostActive(true);
      window.setTimeout(() => setBoostActive(false), 380);
      soundEngine.playWordBoost();

      const completedChars = words.slice(0, nextIndex).join(' ').length;
      const progress = Math.min(100, (completedChars / Math.max(1, cloudRoom.passage.length)) * 100);
      const finished = nextIndex >= words.length;
      const elapsedMin = Math.max((Date.now() - (cloudRoom.startedAtMs || Date.now())) / 60000, 1 / 60);
      const wpm = Math.max(0, Math.round(completedChars / 5 / elapsedMin));
      const accuracy =
        nextTotal > 0 ? Math.max(0, Math.round(((nextTotal - nextErrors) / nextTotal) * 100)) : 100;

      lastProgressSyncRef.current = Date.now();
      updateRacePlayerProgress(activeCode, playerId, players, {
        progress: finished ? 100 : progress,
        wpm,
        accuracy,
        finished,
      }).catch(() => {});
      if (finished) soundEngine.playVictory();
      return;
    }

    setCurrentInput(val);

    // Gentle throttled cloud sync mid-word (at most every 550ms) for live rival updates
    const now = Date.now();
    if (now - lastProgressSyncRef.current > 550 && expectedPrefix.startsWith(val)) {
      lastProgressSyncRef.current = now;
      const completedChars =
        typedIndex > 0 ? words.slice(0, typedIndex).join(' ').length + 1 : 0;
      const typedTotal = completedChars + val.length;
      const progress = Math.min(99.5, (typedTotal / Math.max(1, cloudRoom.passage.length)) * 100);
      const elapsedMin = Math.max((now - (cloudRoom.startedAtMs || now)) / 60000, 1 / 60);
      const wpm = Math.max(0, Math.round(typedTotal / 5 / elapsedMin));
      const accuracy =
        nextTotal > 0 ? Math.max(0, Math.round(((nextTotal - nextErrors) / nextTotal) * 100)) : 100;

      updateRacePlayerProgress(activeCode, playerId, players, {
        progress,
        wpm,
        accuracy,
        finished: false,
      }).catch(() => {});
    }
  };

  // Handler 2: Tug-of-War rapid word pulling
  const handleTugTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!cloudRoom || !activeCode || cloudRoom.status !== 'RACING' || cloudRoom.gameMode !== 'tug') return;
    const val = e.target.value;
    const activeWord = tugWords[tugWordIdx % Math.max(1, tugWords.length)] || '';
    if (!activeWord) return;

    let nextTotal = totalKeys;
    let nextErrors = errorsCount;

    if (val.length > currentInput.length) {
      nextTotal += 1;
      setTotalKeys(nextTotal);
      const trimmed = val.trimEnd();
      if (!activeWord.startsWith(trimmed)) {
        nextErrors += 1;
        setErrorsCount(nextErrors);
        setHasError(true);
        setTugStreak(0);
        soundEngine.playError();
        setCurrentInput(val);
        return;
      } else {
        setHasError(false);
        soundEngine.playKeyClick(tugStreak);
      }
    } else {
      setHasError(!activeWord.startsWith(val.trimEnd()));
    }

    if (val === activeWord || val === `${activeWord} `) {
      const nextStreak = tugStreak + 1;
      setTugStreak(nextStreak);
      setTugWordIdx((idx) => idx + 1);
      setCurrentInput('');
      setHasError(false);
      soundEngine.playWordBoost();

      const elapsedMin = Math.max((Date.now() - (cloudRoom.startedAtMs || Date.now())) / 60000, 1 / 60);
      const correctChars = Math.max(0, nextTotal - nextErrors);
      const wpm = Math.max(0, Math.round(correctChars / 5 / elapsedMin));
      const accuracy =
        nextTotal > 0 ? Math.max(0, Math.round((correctChars / nextTotal) * 100)) : 100;

      pullTugRope({
        code: activeCode,
        playerId,
        team: me?.team || 'left',
        wordLen: activeWord.length,
        streak: nextStreak,
        wpm,
        accuracy,
        currentPulls: me?.pulls || 0,
      }).catch(() => {});
      return;
    }

    setCurrentInput(val);
  };

  // Handler 3: Bomb Pass defuse typing
  const handleBombTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!cloudRoom || !activeCode || cloudRoom.status !== 'RACING' || cloudRoom.gameMode !== 'bomb') return;
    if (cloudRoom.bombHolderId !== playerId) return;

    const val = e.target.value.replace(/\s+/g, '');
    const target = cloudRoom.bombWord || '';
    setBombInput(val);

    if (val.length > bombInput.length) {
      if (!target.toLowerCase().startsWith(val.toLowerCase())) {
        setHasError(true);
        soundEngine.playError();
      } else {
        setHasError(false);
        soundEngine.playKeyClick();
      }
    } else {
      setHasError(!target.toLowerCase().startsWith(val.toLowerCase()));
    }

    if (val.toLowerCase() === target.toLowerCase() && target.length > 0) {
      const elapsedSec = Math.max(0.5, (cloudRoom.bombMaxTimeMs - bombTimeLeftMs) / 1000);
      const estWpm = Math.round(target.length / 5 / (elapsedSec / 60));
      setBombInput('');
      setHasError(false);
      defuseAndPassBomb({
        code: activeCode,
        room: cloudRoom,
        players,
        holderId: playerId,
        wpm: estWpm,
        currentDefuses: me?.defuses || 0,
      }).catch(() => {});
      return;
    }

    // Throttled live typed preview for friends spectating
    const now = Date.now();
    if (now - lastBombTypedSyncRef.current > 240) {
      lastBombTypedSyncRef.current = now;
      updateBombTypedText(activeCode, val).catch(() => {});
    }
  };

  const trackRacers: TrackRacer[] = useMemo(() => {
    if (!cloudRoom) return [];
    return players.map((p) => {
      const isMe = p.id === playerId;
      const smoothProg =
        isMe && cloudRoom.status === 'RACING' && !p.finishedAt
          ? Math.max(p.progress, localRaceProgress)
          : p.progress;
      return {
        id: p.id,
        name: p.name,
        carColor: p.carColor,
        progress: smoothProg,
        wpm: p.wpm,
        isPlayer: isMe,
        boosting: isMe ? boostActive : p.wpm >= 55 && p.progress < 100,
        stalling: isMe ? hasError : false,
        finishRank: p.finishRank,
      };
    });
  }, [cloudRoom, players, playerId, localRaceProgress, boostActive, hasError]);

  const inviteUrl = cloudRoom ? `${window.location.origin}/?room=${cloudRoom.code}` : '';
  const ropePos = cloudRoom?.ropePos ?? 0;
  const activeTugWord = tugWords[tugWordIdx % Math.max(1, tugWords.length)] || '';
  const isMyBomb = cloudRoom?.gameMode === 'bomb' && cloudRoom.bombHolderId === playerId;
  const bombFusePct = cloudRoom?.bombMaxTimeMs
    ? Math.max(0, Math.min(100, (bombTimeLeftMs / cloudRoom.bombMaxTimeMs) * 100))
    : 100;

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold tracking-tight text-white">Friend Arena</h1>
        <span
          className={`text-xs font-mono-tabular ${
            connectionState === 'connected'
              ? 'text-emerald-400'
              : connectionState === 'connecting'
                ? 'text-amber-400'
                : 'text-rose-400'
          }`}
        >
          {connectionState === 'connected'
            ? 'Online'
            : connectionState === 'connecting'
              ? 'Connecting...'
              : 'Offline'}
        </span>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Room Create / Join Landing */}
      {!cloudRoom && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          <div className="surface-card border border-slate-800/80 rounded-xl p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-white">Create Room</h2>

              <div className="space-y-3">
                <div>
                  <label htmlFor="host-name" className="block text-xs text-slate-400 mb-1.5">
                    Name
                  </label>
                  <input
                    id="host-name"
                    type="text"
                    maxLength={24}
                    value={racerName}
                    onChange={(e) => setRacerName(e.target.value)}
                    placeholder="Racer"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm text-white focus:border-[#E11D48] focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs text-slate-400 mb-1.5">Game Mode</span>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                    {FRIEND_GAME_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMode(m.id)}
                        className={`py-2 px-2 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                          selectedMode === m.id
                            ? 'bg-[#E11D48] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {m.icon}
                        <span>{m.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs text-slate-400 mb-1.5">Level</span>
                  <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                    {(['beginner', 'intermediate', 'pro'] as Difficulty[]).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setSelectedDiff(level)}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer ${
                          selectedDiff === level
                            ? 'bg-slate-200 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCreateRoom}
              disabled={busyAction || connectionState === 'disconnected'}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {busyAction ? 'Creating...' : 'Create Room'}
            </button>
          </div>

          <form
            onSubmit={handleJoinRoom}
            className="surface-card border border-slate-800/80 rounded-xl p-6 flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-white">Join Room</h2>

              <div className="space-y-3">
                <div>
                  <label htmlFor="join-name" className="block text-xs text-slate-400 mb-1.5">
                    Name
                  </label>
                  <input
                    id="join-name"
                    type="text"
                    maxLength={24}
                    value={racerName}
                    onChange={(e) => setRacerName(e.target.value)}
                    placeholder="Racer"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 text-sm text-white focus:border-[#E11D48] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="room-code" className="block text-xs text-slate-400 mb-1.5">
                    Room Code
                  </label>
                  <input
                    id="room-code"
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    placeholder="6-CHAR CODE"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 font-mono text-sm tracking-[0.22em] uppercase text-white focus:border-[#E11D48] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={busyAction || connectionState === 'disconnected'}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {busyAction ? 'Joining...' : 'Join Room'}
            </button>
          </form>
        </div>
      )}

      {/* Active Room */}
      {cloudRoom && (
        <div className="space-y-4">
          {/* Top Room Code & Game Mode Header */}
          <div className="bg-[#121826] border border-slate-800/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="font-mono-tabular text-2xl font-bold tracking-[0.18em] text-white">
                {cloudRoom.code}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyToClipboard(cloudRoom.code, 'code')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0B0F17] border border-slate-800 hover:border-slate-600 rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedState === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedState === 'code' ? 'Copied' : 'Code'}
                </button>
                <button
                  type="button"
                  onClick={() => copyToClipboard(inviteUrl, 'link')}
                  className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0B0F17] border border-slate-800 hover:border-slate-600 rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedState === 'link' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5" />}
                  {copiedState === 'link' ? 'Copied' : 'Invite Link'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {isHost && (cloudRoom.status === 'LOBBY' || cloudRoom.status === 'FINISHED') ? (
                <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                  {FRIEND_GAME_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateRoomConfig(cloudRoom.code, { gameMode: m.id })}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                        cloudRoom.gameMode === m.id
                          ? 'bg-[#E11D48] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {m.icon}
                      <span className="hidden sm:inline">{m.label}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <span className="text-xs font-medium text-slate-400">
                  {FRIEND_GAME_MODES.find((m) => m.id === cloudRoom.gameMode)?.label}
                </span>
              )}

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-white bg-[#0B0F17] border border-slate-800 hover:border-slate-700 rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Leave
              </button>
            </div>
          </div>

          {/* GAME STAGE 1: TURBO RACE 3D */}
          {cloudRoom.gameMode === 'race' && (
            <div className="relative">
              <RaceTrackCanvas
                racers={trackRacers}
                isRacing={cloudRoom.status === 'RACING'}
                speedKmh={(me?.wpm || 0) * 3.1}
              />
              {cloudRoom.status === 'COUNTDOWN' && countdownNum > 0 && (
                <div className="absolute inset-0 bg-[#0B0F17]/70 rounded-xl flex items-center justify-center">
                  <div
                    key={countdownNum}
                    className="font-display text-7xl font-bold text-amber-400 font-mono-tabular animate-countdown drop-shadow-[0_0_24px_rgba(245,158,11,0.45)]"
                  >
                    {countdownNum}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* GAME STAGE 2: TUG-OF-WAR 3D ARENA */}
          {cloudRoom.gameMode === 'tug' && (
            <div className="relative bg-[#121826] border border-slate-800/80 rounded-xl p-6 space-y-5 overflow-hidden">
              <div className="flex items-center justify-between text-xs font-mono-tabular">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#FB7185]">TEAM CRIMSON</span>
                  <span className="text-slate-500">
                    ({players.filter((p) => p.team === 'left').map((p) => p.name).join(', ') || 'Waiting'})
                  </span>
                </div>
                <strong className="text-lg text-amber-400">{tugTimeLeft}s</strong>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">
                    ({players.filter((p) => p.team === 'right').map((p) => p.name).join(', ') || 'Waiting'})
                  </span>
                  <span className="font-semibold text-sky-400">TEAM COBALT</span>
                </div>
              </div>

              <TugOfWar3DStage ropePos={ropePos} isActive={cloudRoom.status === 'RACING'} />

              {me && (
                <div className="text-center text-xs font-mono-tabular text-slate-400">
                  Your Side:{' '}
                  <strong className={me.team === 'left' ? 'text-[#FB7185]' : 'text-sky-400'}>
                    {me.team === 'left' ? '← Team Crimson (Left)' : 'Team Cobalt (Right) →'}
                  </strong>
                  {' · '}Pulls: <strong className="text-white">{me.pulls || 0}</strong>
                </div>
              )}

              {cloudRoom.status === 'COUNTDOWN' && countdownNum > 0 && (
                <div className="absolute inset-0 bg-[#0B0F17]/75 flex items-center justify-center">
                  <div
                    key={countdownNum}
                    className="font-display text-7xl font-bold text-amber-400 font-mono-tabular animate-countdown drop-shadow-[0_0_24px_rgba(245,158,11,0.45)]"
                  >
                    {countdownNum}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* GAME STAGE 3: BOMB PASS 3D COLOSSEUM */}
          {cloudRoom.gameMode === 'bomb' && (
            <div
              className={`relative bg-[#121826] border rounded-xl p-6 space-y-5 transition-colors ${
                boomFlash ? 'border-rose-500 bg-rose-950/30' : 'border-slate-800/80'
              }`}
            >
              <BombPass3DStage
                players={players}
                myId={playerId}
                bombHolderId={cloudRoom.bombHolderId}
                bombFusePct={bombFusePct}
                isActive={cloudRoom.status === 'RACING'}
                boomFlash={boomFlash}
              />

              {/* Player Pods with Hearts & Active Bomb Highlight */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {players.map((p) => {
                  const hasBomb = cloudRoom.status === 'RACING' && cloudRoom.bombHolderId === p.id;
                  const hearts = p.hearts ?? 3;
                  return (
                    <div
                      key={p.id}
                      className={`p-4 rounded-xl border transition-colors ${
                        p.eliminated
                          ? 'bg-[#0B0F17]/40 border-slate-800/40 opacity-45'
                          : hasBomb
                            ? 'bg-rose-500/10 border-[#E11D48]'
                            : 'bg-[#0B0F17] border-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white truncate">
                          {p.name}
                          {p.id === playerId ? ' (You)' : ''}
                        </span>
                        {hasBomb && <Bomb className="w-4 h-4 text-amber-400 shrink-0" />}
                      </div>

                      <div className="flex items-center justify-between mt-3">
                        <div className="flex items-center gap-1">
                          {Array.from({ length: 3 }, (_, idx) => (
                            <Heart
                              key={idx}
                              className={`w-3.5 h-3.5 ${
                                idx < hearts
                                  ? 'text-[#E11D48] fill-[#E11D48]'
                                  : 'text-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] font-mono-tabular text-slate-400">
                          {p.eliminated ? 'OUT' : `${p.defuses || 0} pass`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Active Bomb Fuse & Live Word Display */}
              {cloudRoom.status === 'RACING' && cloudRoom.bombWord && (
                <div className="bg-[#0B0F17] border border-slate-800/80 rounded-xl p-5 space-y-4 text-center">
                  <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-400">
                    <span>
                      Holder:{' '}
                      <strong className="text-white">
                        {players.find((p) => p.id === cloudRoom.bombHolderId)?.name || '—'}
                      </strong>
                    </span>
                    <span className={bombFusePct < 35 ? 'text-rose-400 font-bold' : 'text-amber-400'}>
                      {(bombTimeLeftMs / 1000).toFixed(1)}s
                    </span>
                  </div>

                  <div className="h-2 bg-slate-900 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-100 ${
                        bombFusePct < 35 ? 'bg-rose-500' : 'bg-amber-400'
                      }`}
                      style={{ width: `${bombFusePct}%` }}
                    />
                  </div>

                  <div className="font-mono text-3xl sm:text-4xl font-bold tracking-wider py-2">
                    {cloudRoom.bombWord.split('').map((ch, idx) => {
                      const typed = isMyBomb ? bombInput[idx] : cloudRoom.bombTyped?.[idx];
                      const cls =
                        typed === undefined
                          ? 'text-white'
                          : typed.toLowerCase() === ch.toLowerCase()
                            ? 'text-emerald-400'
                            : 'text-rose-400';
                      return (
                        <span key={idx} className={cls}>
                          {ch}
                        </span>
                      );
                    })}
                  </div>

                  {cloudRoom.bombLastBoomName && (
                    <div className="text-xs font-mono-tabular text-rose-400">
                      Boom! {cloudRoom.bombLastBoomName} lost 1 heart
                    </div>
                  )}
                </div>
              )}

              {cloudRoom.status === 'COUNTDOWN' && countdownNum > 0 && (
                <div className="absolute inset-0 bg-[#0B0F17]/75 rounded-xl flex items-center justify-center">
                  <div
                    key={countdownNum}
                    className="font-display text-7xl font-bold text-amber-400 font-mono-tabular animate-countdown drop-shadow-[0_0_24px_rgba(245,158,11,0.45)]"
                  >
                    {countdownNum}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* LOBBY PANEL */}
          {cloudRoom.status === 'LOBBY' && (
            <div className="bg-[#121826] border border-slate-800/80 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-sm text-white font-semibold">
                  <Users className="w-4 h-4 text-slate-400" />
                  <span>Players ({players.length}/4)</span>
                </div>

                {isHost && (
                  <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                    {(['beginner', 'intermediate', 'pro'] as Difficulty[]).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() =>
                          updateRoomConfig(cloudRoom.code, {
                            difficulty: level,
                            prevPassage: cloudRoom.passage,
                          })
                        }
                        className={`px-3 py-1 text-xs font-medium rounded capitalize cursor-pointer ${
                          cloudRoom.difficulty === level
                            ? 'bg-slate-200 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="divide-y divide-slate-800/70 border-t border-b border-slate-800/70">
                {players.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: CAR_PALETTES[p.carColor]?.body || '#E11D48' }}
                      />
                      <span className="font-medium text-white">
                        {p.name}
                        {p.id === playerId && ' (You)'}
                      </span>
                      {p.id === cloudRoom.hostId && <span className="text-xs text-amber-400">Host</span>}
                    </div>
                    <div className="text-xs font-mono-tabular text-slate-400">
                      {!p.connected ? 'Offline' : p.ready ? 'Ready' : 'Waiting'}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-3">
                {!isHost && me && (
                  <button
                    type="button"
                    onClick={() => togglePlayerReady(cloudRoom.code, playerId, !me.ready)}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      me.ready
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                    }`}
                  >
                    {me.ready ? 'Ready' : 'Mark Ready'}
                  </button>
                )}

                {isHost && (
                  <button
                    type="button"
                    onClick={handleStartMatch}
                    title="Shortcut: Tab + Enter"
                    className={`px-5 py-2.5 text-sm font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                      tabArmed
                        ? 'bg-amber-500 text-slate-950 animate-tab-armed'
                        : 'text-white bg-[#E11D48] hover:bg-[#BE123C]'
                    }`}
                  >
                    <Play className="w-4 h-4" />
                    {tabArmed ? 'Press Enter' : 'Start Match'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ACTIVE TYPING CONTROLS PER MODE */}
          {(cloudRoom.status === 'RACING' || cloudRoom.status === 'COUNTDOWN') && cloudRoom.gameMode === 'race' && (
            <div className="bg-[#121826] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div
                onClick={() => inputRef.current?.focus()}
                className="font-mono text-lg sm:text-xl leading-relaxed select-none cursor-text"
              >
                {words.map((word, wIdx) => {
                  const isDone = wIdx < typedIndex;
                  const isCurrent = wIdx === typedIndex;
                  return (
                    <span key={`${word}-${wIdx}`} className="inline-block mr-2.5 mb-1">
                      {isDone ? (
                        <span className="text-emerald-400">{word}</span>
                      ) : isCurrent ? (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800">
                          {word.split('').map((ch, cIdx) => {
                            const typed = currentInput[cIdx];
                            const cls =
                              typed === undefined
                                ? cIdx === currentInput.length
                                  ? 'text-white underline decoration-[#E11D48] decoration-2 underline-offset-4'
                                  : 'text-slate-200'
                                : typed === ch
                                  ? 'text-emerald-400'
                                  : 'text-rose-400 bg-rose-500/20';
                            return (
                              <span key={cIdx} className={cls}>
                                {ch}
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

              <input
                ref={inputRef}
                type="text"
                value={currentInput}
                onChange={handleRaceTyping}
                disabled={cloudRoom.status !== 'RACING' || Boolean(me?.finishedAt)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={
                  me?.finishedAt
                    ? 'Finished!'
                    : cloudRoom.status === 'COUNTDOWN'
                      ? 'Get ready...'
                      : 'Type here...'
                }
                className={`w-full px-4 py-3 rounded-lg bg-[#0B0F17] border font-mono text-base text-white placeholder:text-slate-600 focus:outline-none ${
                  hasError ? 'border-rose-500 animate-shake' : 'border-slate-800 focus:border-[#E11D48]'
                }`}
              />
            </div>
          )}

          {(cloudRoom.status === 'RACING' || cloudRoom.status === 'COUNTDOWN') && cloudRoom.gameMode === 'tug' && (
            <div className="bg-[#121826] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-4 overflow-hidden">
                <div className="px-5 py-2.5 rounded-lg bg-[#0B0F17] border border-[#E11D48] font-mono text-2xl font-bold shrink-0">
                  {activeTugWord.split('').map((ch, idx) => {
                    const typed = currentInput[idx];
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
                {Array.from({ length: 5 }, (_, offset) => {
                  const nextW = tugWords[(tugWordIdx + offset + 1) % Math.max(1, tugWords.length)];
                  return nextW ? (
                    <span key={`${nextW}-${offset}`} className="font-mono text-lg text-slate-600 shrink-0">
                      {nextW}
                    </span>
                  ) : null;
                })}
              </div>

              <input
                ref={inputRef}
                type="text"
                value={currentInput}
                onChange={handleTugTyping}
                disabled={cloudRoom.status !== 'RACING'}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={cloudRoom.status === 'COUNTDOWN' ? 'Get ready to pull...' : 'Type fast to pull the rope...'}
                className={`w-full px-4 py-3 rounded-lg bg-[#0B0F17] border font-mono text-base text-white placeholder:text-slate-600 focus:outline-none ${
                  hasError ? 'border-rose-500 animate-shake' : 'border-slate-800 focus:border-[#E11D48]'
                }`}
              />
            </div>
          )}

          {cloudRoom.status === 'RACING' && cloudRoom.gameMode === 'bomb' && (
            <div className="bg-[#121826] border border-slate-800/80 rounded-xl p-5">
              <input
                ref={inputRef}
                type="text"
                value={bombInput}
                onChange={handleBombTyping}
                disabled={!isMyBomb}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={
                  isMyBomb
                    ? `TYPE "${cloudRoom.bombWord}" TO PASS THE BOMB!`
                    : me?.eliminated
                      ? 'Eliminated — spectating...'
                      : 'Safe for now — wait for your turn...'
                }
                className={`w-full px-4 py-3 rounded-lg bg-[#0B0F17] border font-mono text-base text-white placeholder:text-slate-500 focus:outline-none ${
                  hasError
                    ? 'border-rose-500 animate-shake'
                    : isMyBomb
                      ? 'border-amber-400'
                      : 'border-slate-800 opacity-60'
                }`}
              />
            </div>
          )}

          {/* MATCH RESULTS */}
          {cloudRoom.status === 'FINISHED' && (
            <div className="surface-card border border-slate-800/80 rounded-xl p-6 space-y-4 animate-pop-in">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-amber-400">
                  <Trophy className="w-5 h-5" />
                  <h2 className="font-display text-2xl font-bold text-white">
                    {cloudRoom.gameMode === 'tug'
                      ? cloudRoom.tugWinner === 'left'
                        ? 'Team Crimson Wins'
                        : cloudRoom.tugWinner === 'right'
                          ? 'Team Cobalt Wins'
                          : 'Draw Match'
                      : cloudRoom.gameMode === 'bomb'
                        ? `${players.find((p) => p.id === cloudRoom.bombWinnerId)?.name || 'Survivor'} Wins`
                        : 'Race Results'}
                  </h2>
                </div>
                {isHost && (
                  <button
                    type="button"
                    onClick={handleStartMatch}
                    title="Shortcut: Tab + Enter"
                    className={`px-5 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      tabArmed
                        ? 'bg-amber-500 text-slate-950 animate-tab-armed'
                        : 'text-white bg-[#E11D48] hover:bg-[#BE123C]'
                    }`}
                  >
                    {tabArmed ? 'Press Enter' : 'Rematch'}
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-800/70 border-t border-slate-800/70">
                {[...players]
                  .sort((a, b) => {
                    if (cloudRoom.gameMode === 'race') {
                      if (a.finishRank && b.finishRank) return a.finishRank - b.finishRank;
                      if (a.finishRank) return -1;
                      if (b.finishRank) return 1;
                      return b.progress - a.progress;
                    }
                    if (cloudRoom.gameMode === 'tug') {
                      return (b.pulls || 0) - (a.pulls || 0);
                    }
                    return (b.hearts || 0) - (a.hearts || 0) || (b.defuses || 0) - (a.defuses || 0);
                  })
                  .map((p, idx) => (
                    <div key={p.id} className="py-3 flex items-center justify-between text-sm">
                      <div className="flex items-center gap-3">
                        <span className="font-mono-tabular text-xs text-slate-500 w-5">
                          #{idx + 1}
                        </span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: CAR_PALETTES[p.carColor]?.body || '#E11D48' }}
                        />
                        <span className="font-semibold text-white">
                          {p.name}
                          {p.id === playerId && ' (You)'}
                        </span>
                      </div>
                      <div className="flex items-center gap-5 font-mono-tabular text-xs text-slate-300">
                        {cloudRoom.gameMode === 'race' && (
                          <>
                            <strong>{p.wpm} WPM</strong>
                            <span className="text-emerald-400">{p.accuracy}%</span>
                          </>
                        )}
                        {cloudRoom.gameMode === 'tug' && (
                          <>
                            <span className={p.team === 'left' ? 'text-[#FB7185]' : 'text-sky-400'}>
                              {p.team === 'left' ? 'Crimson' : 'Cobalt'}
                            </span>
                            <strong>{p.pulls || 0} pulls</strong>
                          </>
                        )}
                        {cloudRoom.gameMode === 'bomb' && (
                          <>
                            <span>{p.hearts || 0} HP</span>
                            <strong>{p.defuses || 0} passes</strong>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
