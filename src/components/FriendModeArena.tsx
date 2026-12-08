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
import { soundEngine } from '../lib/sound';
import { useTabEnterRestart } from '../lib/useTabEnterRestart';
import {
  CAR_PALETTES,
  type CarColor,
  type Difficulty,
  type FriendGameMode,
  type RaceRoomState,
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
  const [room, setRoom] = useState<RaceRoomState | null>(null);
  const [playerId, setPlayerId] = useState<string>(() => {
    try {
      const saved = sessionStorage.getItem('apextype_player_id');
      if (saved) return saved;
      const fresh = `racer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      sessionStorage.setItem('apextype_player_id', fresh);
      return fresh;
    } catch {
      return `racer_${Date.now()}`;
    }
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedState, setCopiedState] = useState<'code' | 'link' | null>(null);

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

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const prevBombWordRef = useRef<string>('');
  const activeRoomCodeRef = useRef<string | null>(null);

  useEffect(() => {
    setRacerName((prev) => (prev === 'Racer' || !prev.trim() ? defaultName : prev));
  }, [defaultName]);

  useEffect(() => {
    activeRoomCodeRef.current = room?.code || null;
  }, [room?.code]);

  const sendPacket = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  // Connect WebSocket with auto-reconnect
  useEffect(() => {
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      setConnectionState('connecting');
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        setConnectionState('connected');
        setErrorMsg(null);
        if (activeRoomCodeRef.current) {
          ws.send(
            JSON.stringify({
              type: 'room:join',
              code: activeRoomCodeRef.current,
              playerId,
              name: racerName,
              carColor,
            })
          );
        }
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'room:joined') {
            setPlayerId(msg.playerId);
            setRoom(msg.room);
            setErrorMsg(null);
          } else if (msg.type === 'room:state') {
            setRoom(msg.room);
          } else if (msg.type === 'race:countdown') {
            soundEngine.playCountdown(false);
            setRoom((prev) => (prev ? { ...prev, status: 'COUNTDOWN', countdown: msg.countdown } : prev));
          } else if (msg.type === 'race:started') {
            soundEngine.playCountdown(true);
            setRoom(msg.room);
            window.setTimeout(() => inputRef.current?.focus(), 40);
          } else if (msg.type === 'bomb:passed') {
            soundEngine.playWordBoost();
          } else if (msg.type === 'bomb:boom') {
            soundEngine.playError();
            setBoomFlash(true);
            window.setTimeout(() => setBoomFlash(false), 550);
          } else if (msg.type === 'room:error') {
            setErrorMsg(msg.message || 'Unable to join room.');
          }
        } catch {
          // Ignore invalid JSON
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setConnectionState('disconnected');
        reconnectTimerRef.current = window.setTimeout(connect, 2200);
      };

      ws.onerror = () => {};
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [carColor, playerId, racerName]);

  // Reset local typing state whenever a new match starts or bomb passes
  useEffect(() => {
    if (!room) return;
    if (room.status === 'COUNTDOWN' && prevStatusRef.current !== 'COUNTDOWN') {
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
    if (room.status === 'RACING' && prevStatusRef.current !== 'RACING') {
      window.setTimeout(() => inputRef.current?.focus(), 50);
    }
    if (room.status === 'FINISHED' && prevStatusRef.current !== 'FINISHED') {
      soundEngine.playVictory();
    }
    prevStatusRef.current = room.status;
  }, [room]);

  // Clear bomb input & refocus when the bomb arrives at you with a new word
  useEffect(() => {
    if (!room || room.gameMode !== 'bomb') return;
    if (room.bombWord !== prevBombWordRef.current) {
      prevBombWordRef.current = room.bombWord || '';
      setBombInput('');
      setHasError(false);
    }
    if (room.status === 'RACING' && room.bombHolderId === playerId) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [room, playerId]);

  const handleCreateRoom = () => {
    setErrorMsg(null);
    const ok = sendPacket({
      type: 'room:create',
      playerId,
      name: racerName.trim() || 'Racer',
      difficulty: selectedDiff,
      gameMode: selectedMode,
      carColor,
    });
    if (!ok) setErrorMsg('Connecting to server... try again.');
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length < 4) {
      setErrorMsg('Enter a valid 6-character room code.');
      return;
    }
    setErrorMsg(null);
    const ok = sendPacket({
      type: 'room:join',
      code: cleaned,
      playerId,
      name: racerName.trim() || 'Challenger',
      carColor,
    });
    if (!ok) setErrorMsg('Connecting to server... try again.');
  };

  const handleLeaveRoom = () => {
    sendPacket({ type: 'room:leave' });
    setRoom(null);
    setTypedIndex(0);
    setCurrentInput('');
    setBombInput('');
  };

  const copyToClipboard = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedState(kind);
      window.setTimeout(() => setCopiedState(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const words = useMemo(() => (room?.passage ? room.passage.split(' ') : []), [room?.passage]);
  const tugWords = useMemo(() => room?.tugWords || [], [room?.tugWords]);
  const me = useMemo(() => room?.players.find((p) => p.id === playerId) || null, [room?.players, playerId]);
  const isHost = room?.hostId === playerId;

  const { tabArmed } = useTabEnterRestart(
    () => {
      sendPacket({ type: 'race:start' });
    },
    Boolean(room && isHost && (room.status === 'LOBBY' || room.status === 'FINISHED'))
  );

  // Handler 1: Turbo Race typing
  const handleRaceTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!room || room.status !== 'RACING' || room.gameMode !== 'race') return;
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

      const progress = Math.min(100, (nextIndex / Math.max(1, words.length)) * 100);
      const elapsedMin = Math.max((Date.now() - (room.startedAt || Date.now())) / 60000, 1 / 60);
      const typedChars = words.slice(0, nextIndex).join(' ').length;
      const wpm = Math.max(0, Math.round(typedChars / 5 / elapsedMin));
      const accuracy =
        nextTotal > 0 ? Math.max(0, Math.round(((nextTotal - nextErrors) / nextTotal) * 100)) : 100;

      sendPacket({ type: 'race:progress', progress, wpm, accuracy });
      if (progress >= 100) soundEngine.playVictory();
      return;
    }

    setCurrentInput(val);
  };

  // Handler 2: Tug-of-War rapid word pulling
  const handleTugTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!room || room.status !== 'RACING' || room.gameMode !== 'tug') return;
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

      const elapsedMin = Math.max((Date.now() - (room.startedAt || Date.now())) / 60000, 1 / 60);
      const correctChars = Math.max(0, nextTotal - nextErrors);
      const wpm = Math.max(0, Math.round(correctChars / 5 / elapsedMin));
      const accuracy =
        nextTotal > 0 ? Math.max(0, Math.round((correctChars / nextTotal) * 100)) : 100;

      sendPacket({
        type: 'tug:pull',
        wordLen: activeWord.length,
        streak: nextStreak,
        wpm,
        accuracy,
      });
      return;
    }

    setCurrentInput(val);
  };

  // Handler 3: Bomb Pass defuse typing
  const handleBombTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!room || room.status !== 'RACING' || room.gameMode !== 'bomb') return;
    if (room.bombHolderId !== playerId) return;

    const val = e.target.value.replace(/\s+/g, '');
    const target = room.bombWord || '';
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

    sendPacket({ type: 'bomb:typing', typed: val });

    if (val.toLowerCase() === target.toLowerCase() && target.length > 0) {
      const elapsedSec = Math.max(0.5, ((room.bombMaxTimeMs || 7000) - (room.bombTimeLeftMs || 0)) / 1000);
      const estWpm = Math.round((target.length / 5) / (elapsedSec / 60));
      setBombInput('');
      setHasError(false);
      sendPacket({ type: 'bomb:defuse', word: target, wpm: estWpm });
    }
  };

  const trackRacers: TrackRacer[] = useMemo(() => {
    if (!room) return [];
    return room.players.map((p) => ({
      id: p.id,
      name: p.name,
      carColor: p.carColor,
      progress: p.progress,
      wpm: p.wpm,
      isPlayer: p.id === playerId,
      boosting: p.id === playerId ? boostActive : p.wpm >= 55 && p.progress < 100,
      finishRank: p.finishRank,
    }));
  }, [room, playerId, boostActive]);

  const inviteUrl = room ? `${window.location.origin}/?room=${room.code}` : '';
  const ropePos = room?.ropePos ?? 0;
  const activeTugWord = tugWords[tugWordIdx % Math.max(1, tugWords.length)] || '';
  const isMyBomb = room?.gameMode === 'bomb' && room.bombHolderId === playerId;
  const bombFusePct = room?.bombMaxTimeMs
    ? Math.max(0, Math.min(100, ((room.bombTimeLeftMs || 0) / room.bombMaxTimeMs) * 100))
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
              : 'Reconnecting...'}
        </span>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Room Create / Join Landing */}
      {!room && (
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
              disabled={connectionState !== 'connected'}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              Create Room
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
              disabled={connectionState !== 'connected'}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              Join Room
            </button>
          </form>
        </div>
      )}

      {/* Active Room */}
      {room && (
        <div className="space-y-4">
          {/* Top Room Code & Game Mode Header */}
          <div className="bg-[#121826] border border-slate-800/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="font-mono-tabular text-2xl font-bold tracking-[0.18em] text-white">
                {room.code}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyToClipboard(room.code, 'code')}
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
              {isHost && (room.status === 'LOBBY' || room.status === 'FINISHED') ? (
                <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                  {FRIEND_GAME_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => sendPacket({ type: 'room:mode', gameMode: m.id })}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                        room.gameMode === m.id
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
                  {FRIEND_GAME_MODES.find((m) => m.id === room.gameMode)?.label}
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

          {/* GAME STAGE 1: TURBO RACE VISUAL */}
          {room.gameMode === 'race' && (
            <div className="relative">
              <RaceTrackCanvas
                racers={trackRacers}
                isRacing={room.status === 'RACING'}
                speedKmh={(me?.wpm || 0) * 3.1}
              />
              {room.status === 'COUNTDOWN' && (
                <div className="absolute inset-0 bg-[#0B0F17]/70 rounded-xl flex items-center justify-center">
                  <div
                    key={room.countdown}
                    className="font-display text-7xl font-bold text-amber-400 font-mono-tabular animate-countdown drop-shadow-[0_0_24px_rgba(245,158,11,0.45)]"
                  >
                    {room.countdown}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* GAME STAGE 2: TUG-OF-WAR ARENA */}
          {room.gameMode === 'tug' && (
            <div className="relative bg-[#121826] border border-slate-800/80 rounded-xl p-6 space-y-5 overflow-hidden">
              <div className="flex items-center justify-between text-xs font-mono-tabular">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#FB7185]">TEAM CRIMSON</span>
                  <span className="text-slate-500">
                    ({room.players.filter((p) => p.team === 'left').map((p) => p.name).join(', ') || 'Waiting'})
                  </span>
                </div>
                <strong className="text-lg text-amber-400">{room.tugTimeLeft ?? 45}s</strong>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">
                    ({room.players.filter((p) => p.team === 'right').map((p) => p.name).join(', ') || 'Waiting'})
                  </span>
                  <span className="font-semibold text-sky-400">TEAM COBALT</span>
                </div>
              </div>

              {/* 3D Supercar Tug-of-War Arena */}
              <TugOfWar3DStage ropePos={ropePos} isActive={room.status === 'RACING'} />

              {me && (
                <div className="text-center text-xs font-mono-tabular text-slate-400">
                  Your Side:{' '}
                  <strong className={me.team === 'left' ? 'text-[#FB7185]' : 'text-sky-400'}>
                    {me.team === 'left' ? '← Team Crimson (Left)' : 'Team Cobalt (Right) →'}
                  </strong>
                  {' · '}Pulls: <strong className="text-white">{me.pulls || 0}</strong>
                </div>
              )}

              {room.status === 'COUNTDOWN' && (
                <div className="absolute inset-0 bg-[#0B0F17]/75 flex items-center justify-center">
                  <div
                    key={room.countdown}
                    className="font-display text-7xl font-bold text-amber-400 font-mono-tabular animate-countdown drop-shadow-[0_0_24px_rgba(245,158,11,0.45)]"
                  >
                    {room.countdown}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* GAME STAGE 3: BOMB PASS ARENA */}
          {room.gameMode === 'bomb' && (
            <div
              className={`relative bg-[#121826] border rounded-xl p-6 space-y-5 transition-colors ${
                boomFlash ? 'border-rose-500 bg-rose-950/30' : 'border-slate-800/80'
              }`}
            >
              {/* 3D Colosseum Bomb Pass Arena */}
              <BombPass3DStage
                players={room.players}
                myId={playerId}
                bombHolderId={room.bombHolderId}
                bombFusePct={bombFusePct}
                isActive={room.status === 'RACING'}
                boomFlash={boomFlash}
              />

              {/* Player Pods with Hearts & Active Bomb Highlight */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {room.players.map((p) => {
                  const hasBomb = room.status === 'RACING' && room.bombHolderId === p.id;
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
              {room.status === 'RACING' && room.bombWord && (
                <div className="bg-[#0B0F17] border border-slate-800/80 rounded-xl p-5 space-y-4 text-center">
                  <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-400">
                    <span>
                      Holder:{' '}
                      <strong className="text-white">
                        {room.players.find((p) => p.id === room.bombHolderId)?.name || '—'}
                      </strong>
                    </span>
                    <span className={bombFusePct < 35 ? 'text-rose-400 font-bold' : 'text-amber-400'}>
                      {((room.bombTimeLeftMs || 0) / 1000).toFixed(1)}s
                    </span>
                  </div>

                  {/* Sparking Fuse Bar */}
                  <div className="h-2 bg-slate-900 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-100 ${
                        bombFusePct < 35 ? 'bg-rose-500' : 'bg-amber-400'
                      }`}
                      style={{ width: `${bombFusePct}%` }}
                    />
                  </div>

                  {/* Live Word Everyone Sees */}
                  <div className="font-mono text-3xl sm:text-4xl font-bold tracking-wider py-2">
                    {room.bombWord.split('').map((ch, idx) => {
                      const typed = isMyBomb ? bombInput[idx] : room.bombTyped?.[idx];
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

                  {room.bombLastBoomName && (
                    <div className="text-xs font-mono-tabular text-rose-400">
                      Boom! {room.bombLastBoomName} lost 1 heart
                    </div>
                  )}
                </div>
              )}

              {room.status === 'COUNTDOWN' && (
                <div className="absolute inset-0 bg-[#0B0F17]/75 rounded-xl flex items-center justify-center">
                  <div
                    key={room.countdown}
                    className="font-display text-7xl font-bold text-amber-400 font-mono-tabular animate-countdown drop-shadow-[0_0_24px_rgba(245,158,11,0.45)]"
                  >
                    {room.countdown}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* LOBBY PANEL */}
          {room.status === 'LOBBY' && (
            <div className="bg-[#121826] border border-slate-800/80 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-sm text-white font-semibold">
                  <Users className="w-4 h-4 text-slate-400" />
                  <span>Players ({room.players.length}/4)</span>
                </div>

                {isHost && (
                  <div className="flex items-center gap-1 p-1 bg-[#0B0F17] border border-slate-800 rounded-lg">
                    {(['beginner', 'intermediate', 'pro'] as Difficulty[]).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => sendPacket({ type: 'room:difficulty', difficulty: level })}
                        className={`px-3 py-1 text-xs font-medium rounded capitalize cursor-pointer ${
                          room.difficulty === level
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
                {room.players.map((p) => (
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
                      {p.id === room.hostId && <span className="text-xs text-amber-400">Host</span>}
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
                    onClick={() => sendPacket({ type: 'player:ready', ready: !me.ready })}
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
                    onClick={() => sendPacket({ type: 'race:start' })}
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
          {(room.status === 'RACING' || room.status === 'COUNTDOWN') && room.gameMode === 'race' && (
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
                disabled={room.status !== 'RACING' || Boolean(me?.finishedAt)}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={
                  me?.finishedAt
                    ? 'Finished!'
                    : room.status === 'COUNTDOWN'
                      ? 'Get ready...'
                      : 'Type here...'
                }
                className={`w-full px-4 py-3 rounded-lg bg-[#0B0F17] border font-mono text-base text-white placeholder:text-slate-600 focus:outline-none ${
                  hasError ? 'border-rose-500 animate-shake' : 'border-slate-800 focus:border-[#E11D48]'
                }`}
              />
            </div>
          )}

          {(room.status === 'RACING' || room.status === 'COUNTDOWN') && room.gameMode === 'tug' && (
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
                disabled={room.status !== 'RACING'}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder={room.status === 'COUNTDOWN' ? 'Get ready to pull...' : 'Type fast to pull the rope...'}
                className={`w-full px-4 py-3 rounded-lg bg-[#0B0F17] border font-mono text-base text-white placeholder:text-slate-600 focus:outline-none ${
                  hasError ? 'border-rose-500 animate-shake' : 'border-slate-800 focus:border-[#E11D48]'
                }`}
              />
            </div>
          )}

          {room.status === 'RACING' && room.gameMode === 'bomb' && (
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
                    ? `TYPE "${room.bombWord}" TO PASS THE BOMB!`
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
          {room.status === 'FINISHED' && (
            <div className="surface-card border border-slate-800/80 rounded-xl p-6 space-y-4 animate-pop-in">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-amber-400">
                  <Trophy className="w-5 h-5" />
                  <h2 className="font-display text-2xl font-bold text-white">
                    {room.gameMode === 'tug'
                      ? room.tugWinner === 'left'
                        ? 'Team Crimson Wins'
                        : room.tugWinner === 'right'
                          ? 'Team Cobalt Wins'
                          : 'Draw Match'
                      : room.gameMode === 'bomb'
                        ? `${room.players.find((p) => p.id === room.bombWinnerId)?.name || 'Survivor'} Wins`
                        : 'Race Results'}
                  </h2>
                </div>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => sendPacket({ type: 'race:start' })}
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

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-800/80 text-xs text-slate-500">
                      <th className="py-2 pr-4 font-medium">Player</th>
                      <th className="py-2 pr-4 font-medium text-right">
                        {room.gameMode === 'tug'
                          ? 'Pulls'
                          : room.gameMode === 'bomb'
                            ? 'Passes'
                            : 'Pos'}
                      </th>
                      <th className="py-2 pr-4 font-medium text-right">WPM</th>
                      <th className="py-2 font-medium text-right">
                        {room.gameMode === 'bomb' ? 'Hearts' : 'Accuracy'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {[...room.players]
                      .sort((a, b) => {
                        if (room.gameMode === 'tug') return (b.pulls || 0) - (a.pulls || 0);
                        if (room.gameMode === 'bomb') return (b.hearts || 0) - (a.hearts || 0) || (b.defuses || 0) - (a.defuses || 0);
                        return (a.finishRank || 99) - (b.finishRank || 99) || b.progress - a.progress;
                      })
                      .map((p, idx) => (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-4 font-medium text-white">
                            {p.name}
                            {p.id === playerId && ' (You)'}
                            {room.gameMode === 'tug' && (
                              <span
                                className={`ml-2 text-xs ${
                                  p.team === 'left' ? 'text-[#FB7185]' : 'text-sky-400'
                                }`}
                              >
                                {p.team === 'left' ? 'Crimson' : 'Cobalt'}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-right font-bold text-amber-400">
                            {room.gameMode === 'tug'
                              ? p.pulls || 0
                              : room.gameMode === 'bomb'
                                ? p.defuses || 0
                                : `#${p.finishRank || idx + 1}`}
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-right text-white">
                            {p.wpm}
                          </td>
                          <td className="py-2.5 font-mono-tabular text-right text-emerald-400">
                            {room.gameMode === 'bomb' ? `${p.hearts ?? 0}/3` : `${p.accuracy}%`}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
