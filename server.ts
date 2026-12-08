import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type Difficulty = 'beginner' | 'intermediate' | 'pro';
type CarColor = 'crimson' | 'amber' | 'cobalt' | 'emerald' | 'ivory';
type RoomStatus = 'LOBBY' | 'COUNTDOWN' | 'RACING' | 'FINISHED';
type FriendGameMode = 'race' | 'tug' | 'bomb';

interface PlayerState {
  id: string;
  name: string;
  carColor: CarColor;
  ready: boolean;
  progress: number; // 0..100
  wpm: number;
  accuracy: number;
  finishedAt: number | null;
  finishRank: number | null;
  connected: boolean;
  // Multiplayer arcade states
  team: 'left' | 'right';
  pulls: number;
  hearts: number;
  eliminated: boolean;
  defuses: number;
}

interface RaceRoom {
  code: string;
  hostId: string;
  gameMode: FriendGameMode;
  difficulty: Difficulty;
  status: RoomStatus;
  passage: string;
  usedPassages: string[];
  countdown: number;
  startedAt: number | null;
  players: Map<string, PlayerState>;
  sockets: Map<string, WebSocket>;
  timer: ReturnType<typeof setInterval> | null;
  gameTimer: ReturnType<typeof setInterval> | null;
  createdAt: number;
  // Tug-of-War authoritative state
  ropePos: number;
  tugTimeLeft: number;
  tugWords: string[];
  tugWinner: 'left' | 'right' | 'draw' | null;
  // Bomb Pass authoritative state
  bombHolderId: string | null;
  bombWord: string;
  bombTyped: string;
  bombTimeLeftMs: number;
  bombMaxTimeMs: number;
  bombRound: number;
  bombWordDeck: string[];
  bombLastBoomName: string | null;
  bombWinnerId: string | null;
}

const PASSAGES: Record<Difficulty, string[]> = {
  beginner: [
    'the sun is up and the road ahead is clear and wide as we start the race down the smooth city track keep your hands calm and type each word with steady pace',
    'fast cars glide past the tall trees and bright lights along the open coast road stay sharp with every letter and watch your speed climb smoothly to the finish line',
    'focus on clean strokes and even rhythm rather than rushing through the early turns when every key hits the mark your engine pulls ahead of the pack with ease',
    'cool night air sweeps across the bright racing strip stay calm on the opening stretch hit every key cleanly and let pure speed carry your car far ahead of your friends',
    'green lights flash above the starting grid and engines roar across the track type each short word with quiet focus and glide smoothly past the checkered flag',
    'wide turns open into a long flat straight ahead keep breathing slow look one word forward and feel the turbo kick in with every clean streak you build on the keyboard',
    'bright stadium lamps light the painted red and white curbs keep your wrists level tap each letter in even time and cross the finish line ahead of every rival',
    'fresh tires grip the dark asphalt as the countdown hits zero hold your lane keep a calm beat and push your car ahead before the final curve appears',
    'short words flow like water when your mind stays quiet do not rush the first line build a steady groove and let smooth accuracy drive your engine all the way home',
    'clean hands make fast cars on every single lap read each simple word before you press space and watch your live speed climb higher with every burst',
    'rain clears off the mountain circuit leaving crisp cool air keep your eyes locked on the active line press every key with purpose and cruise smoothly to victory',
    'sharp starts give you early momentum on the open track keep each stroke clean avoid hurried slips and let your car streak smoothly past the checkered banner',
  ],
  intermediate: [
    'As the red lights vanish above the starting grid, four engines surge across the painted asphalt toward Turn One. Maintaining steady typing cadence builds boost pressure without sacrificing precision.',
    'Precision under pressure separates great racers from reckless sprinters. Shift cleanly through each paragraph, read two words ahead, and let smooth muscle memory carry your car through the final chicane.',
    'Crossing the crest of the hill at full throttle demands total composure. Every accurate word feeds clean momentum into your drivetrain while careless typos drain precious speed along the straightaway.',
    'Floodlights cast crisp reflections along the midnight circuit as rival engines scream down the pit straight. Holding steady accuracy keeps your drivetrain locked in overdrive through every sweeping bend.',
    'Brake late into the hairpin, clip the painted apex, and unwind the wheel onto the long coastal straightaway. Smooth finger transitions deliver effortless velocity without draining your precision.',
    'Telemetry boards flash green across the pit wall as your sector split drops by two full seconds. Trust your muscle memory, maintain even keystroke spacing, and pull clear before the final marker.',
    'Carbon bodywork slices through warm stadium air while tires hum over freshly laid tarmac. Every accurate sentence feeds clean boost directly into the exhaust, keeping friends locked in your mirrors.',
    'High-speed drafting pulls your nose right behind the lead chassis as the finish gantry looms closer. Nail the final ten words without a single slip to steal victory right at the stripe.',
    'Golden twilight settles behind the grandstands while engines idle at the starting lights. Launch cleanly on green, settle into a crisp typing cadence, and turn steady focus into pure speed.',
    'Sparks dance off titanium skid blocks as the pack dives down the main hill at full throttle. Keep your posture upright, breathe steadily, and let crisp punctuation carry you across the finish.',
    'Night racing sharpens every sense as glowing brake markers rush past the cockpit glass. Lock onto each upcoming word with quiet confidence and surge past every rival before the final corner.',
    'Cool coastal wind sweeps across the circuit while four liveries battle side by side for track position. Consistent accuracy keeps your turbo lit and turns a tight contest into a commanding win.',
  ],
  pro: [
    'Telemetry from Sector 2 confirms optimal grip at 248 km/h; however, turbulent crosswinds near the apex require razor-sharp cadence, disciplined punctuation, and zero unforced keystroke errors across 40 words.',
    'High-velocity endurance racing balances raw throughput with ruthless accuracy: a 98.5% precision run consistently outperforms erratic bursts that trigger mechanical stalls on technical hairpins and chicanes.',
    'Synchronized gear ratios, carbon-ceramic braking zones, and split-second visual tracking converge on the final lap; keep your eyes locked ahead of the cursor and drive cleanly past the checkered flag.',
    'Carbon-ceramic rotors glow crimson under 4.2G braking into Turn 7, yet calm cadence across complex syllables preserves kinetic momentum and launches the chassis out of the exit curb at 294 km/h.',
    'Aerodynamic downforce stabilizes the rear diffuser through sweeping 240 km/h esses; likewise, ergonomic hand alignment stabilizes finger velocity across dense clauses, hyphens, and uppercase transitions.',
    'Sequential paddle shifts snap through Gears 3, 4, and 5 in 45 milliseconds—mirror that mechanical precision on the keyboard by eliminating hesitation between punctuation marks and multi-syllable words.',
    'Championship pace is forged at 105+ WPM with sub-2% error rates: erratic bursts spike raw throughput momentarily, whereas disciplined consistency sustains peak velocity across the entire 300-meter sprint.',
    'Differential torque vectoring balances inner-wheel traction across damp curbing at 198 km/h; keep both hands balanced across opposite-hand Shift chords so capitals never break your forward momentum.',
    'Pit-wall engineers track microsecond splits across Sectors 1, 2, and 3—your fingers operate on the exact same principle, converting clean visual look-ahead into seamless, zero-stall execution.',
    'Under stadium floodlights at 21:30 local time, slipstream turbulence buffets the front wing above 310 km/h; stay locked on every semicolon, numeral, and consonant cluster to outbrake the leader.',
    'Turbocharger boost pressure peaks at 2.6 bar only when exhaust flow stays uninterrupted—every accurate word sustains overdrive thrust, while a single mistyped character dumps pressure mid-straight.',
    'With 250 meters remaining and rivals closing in the slipstream, composure becomes the ultimate weapon: hold crisp accuracy through the closing clause and seal a dominant victory under the lights.',
  ],
};

const BATTLE_WORDS: Record<Difficulty, string[]> = {
  beginner: [
    'fast', 'road', 'gear', 'zoom', 'bolt', 'star', 'fire', 'dash', 'grip', 'peak',
    'wind', 'wave', 'gold', 'glow', 'jump', 'pull', 'push', 'team', 'race', 'flag',
    'fuel', 'lane', 'turn', 'calm', 'move', 'play', 'time', 'step', 'goal', 'pace',
    'spark', 'flash', 'glide', 'drive', 'power', 'shift', 'boost', 'track', 'light', 'clean',
    'focus', 'skill', 'quick', 'sharp', 'solid', 'smart', 'brave', 'storm', 'drift', 'turbo',
  ],
  intermediate: [
    'velocity', 'throttle', 'precision', 'momentum', 'accuracy', 'horizon', 'chassis', 'telemetry',
    'endurance', 'strategy', 'reflexes', 'accelerate', 'champion', 'discipline', 'traction', 'overtake',
    'dynamics', 'ignition', 'gearbox', 'headwind', 'slipstream', 'baseline', 'stamina', 'elevation',
    'asphalt', 'chicane', 'hairpin', 'gantry', 'stadium', 'midnight', 'spotlight', 'gradient',
    'catalyst', 'kinetic', 'orbital', 'vector', 'beacon', 'compass', 'voyager', 'summit',
    'cascade', 'meridian', 'resolve', 'clarity', 'quantum', 'protocol', 'terminal', 'turbine',
    'exhaust', 'steering', 'braking', 'highway', 'express', 'deflect', 'reactor', 'eclipse',
  ],
  pro: [
    'aerodynamic', 'synchronization', 'championship', 'acceleration', 'equilibrium', 'microsecond',
    'differential', 'overclocked', 'calibration', 'trajectory', 'benchmarking', 'downforce',
    'intercooler', 'configuration', 'optimization', 'persistence', 'horsepower', 'turbocharged',
    'sequential', 'unstoppable', 'consistency', 'methodology', 'architecture', 'performance',
    'countersteer', 'transmission', 'suspension', 'photovoltaic', 'cryptography', 'infrastructure',
    'electromagnetic', 'thermodynamics', 'gyroscopic', 'autonomous', 'algorithmic', 'computational',
    'accelerometer', 'centrifugal', 'hydrodynamic', 'interstellar', 'magnetosphere', 'oscillation',
    'reconnaissance', 'spectrometer', 'triangulation', 'verification', 'asynchronous', 'metronomic',
  ],
};

const CAR_COLORS: CarColor[] = ['crimson', 'amber', 'cobalt', 'emerald', 'ivory'];
const rooms = new Map<string, RaceRoom>();

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function pickPassage(difficulty: Difficulty, used: string[] = [], previous?: string): string {
  const pool = PASSAGES[difficulty] || PASSAGES.intermediate;
  let candidates = pool.filter((p) => !used.includes(p));
  if (candidates.length === 0) {
    candidates = pool.filter((p) => p !== previous);
    if (candidates.length === 0) candidates = pool;
  }
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function buildShuffledWords(difficulty: Difficulty, count: number): string[] {
  const pool = BATTLE_WORDS[difficulty] || BATTLE_WORDS.intermediate;
  const out: string[] = [];
  while (out.length < count) {
    out.push(...shuffle(pool));
  }
  return out.slice(0, count);
}

function assignBalancedTeams(room: RaceRoom) {
  const players = Array.from(room.players.values());
  players.forEach((p, idx) => {
    p.team = idx % 2 === 0 ? 'left' : 'right';
  });
}

function stopRoomTimers(room: RaceRoom) {
  if (room.timer) {
    clearInterval(room.timer);
    room.timer = null;
  }
  if (room.gameTimer) {
    clearInterval(room.gameTimer);
    room.gameTimer = null;
  }
}

function serializeRoom(room: RaceRoom) {
  return {
    code: room.code,
    hostId: room.hostId,
    gameMode: room.gameMode,
    difficulty: room.difficulty,
    status: room.status,
    passage: room.passage,
    countdown: room.countdown,
    startedAt: room.startedAt,
    players: Array.from(room.players.values()),
    ropePos: room.ropePos,
    tugTimeLeft: room.tugTimeLeft,
    tugWords: room.tugWords,
    tugWinner: room.tugWinner,
    bombHolderId: room.bombHolderId,
    bombWord: room.bombWord,
    bombTyped: room.bombTyped,
    bombTimeLeftMs: room.bombTimeLeftMs,
    bombMaxTimeMs: room.bombMaxTimeMs,
    bombRound: room.bombRound,
    bombLastBoomName: room.bombLastBoomName,
    bombWinnerId: room.bombWinnerId,
  };
}

function broadcast(room: RaceRoom, payload: Record<string, unknown>) {
  const msg = JSON.stringify(payload);
  for (const ws of room.sockets.values()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }
}

function cleanupEmptyRoom(code: string) {
  const room = rooms.get(code);
  if (!room) return;
  const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
  if (!anyConnected) {
    stopRoomTimers(room);
    rooms.delete(code);
  }
}

function drawBombWord(room: RaceRoom): string {
  if (room.bombWordDeck.length === 0) {
    room.bombWordDeck = buildShuffledWords(room.difficulty, 50);
  }
  let word = room.bombWordDeck.pop()!;
  if (word === room.bombWord && room.bombWordDeck.length > 0) {
    const alt = room.bombWordDeck.pop()!;
    room.bombWordDeck.unshift(word);
    word = alt;
  }
  return word;
}

function getAlivePlayers(room: RaceRoom): PlayerState[] {
  return Array.from(room.players.values()).filter((p) => p.connected && !p.eliminated && p.hearts > 0);
}

function passBombToNext(room: RaceRoom, currentHolderId: string | null) {
  const alive = getAlivePlayers(room);
  if (alive.length === 0) {
    room.status = 'FINISHED';
    stopRoomTimers(room);
    return;
  }
  if (alive.length === 1 && room.players.size > 1) {
    room.bombWinnerId = alive[0].id;
    room.bombHolderId = null;
    room.status = 'FINISHED';
    stopRoomTimers(room);
    return;
  }

  let nextIdx = 0;
  if (currentHolderId) {
    const curIdx = alive.findIndex((p) => p.id === currentHolderId);
    if (curIdx >= 0) {
      nextIdx = (curIdx + 1) % alive.length;
    }
  }

  room.bombHolderId = alive[nextIdx].id;
  room.bombWord = drawBombWord(room);
  room.bombTyped = '';
  const baseMs = room.difficulty === 'pro' ? 6800 : room.difficulty === 'intermediate' ? 7800 : 9000;
  const minMs = room.difficulty === 'pro' ? 3200 : 3800;
  room.bombMaxTimeMs = Math.max(minMs, baseMs - room.bombRound * 260);
  room.bombTimeLeftMs = room.bombMaxTimeMs;
}

function launchActiveGame(room: RaceRoom) {
  room.status = 'RACING';
  room.startedAt = Date.now();

  if (room.gameMode === 'tug') {
    room.ropePos = 0;
    room.tugTimeLeft = 45;
    room.tugWinner = null;
    room.tugWords = buildShuffledWords(room.difficulty, 120);
    assignBalancedTeams(room);

    room.gameTimer = setInterval(() => {
      if (room.status !== 'RACING') {
        stopRoomTimers(room);
        return;
      }
      room.tugTimeLeft = Math.max(0, room.tugTimeLeft - 1);
      if (room.tugTimeLeft <= 0) {
        room.status = 'FINISHED';
        room.tugWinner = room.ropePos < 0 ? 'left' : room.ropePos > 0 ? 'right' : 'draw';
        stopRoomTimers(room);
      }
      broadcast(room, { type: 'room:state', room: serializeRoom(room) });
    }, 1000);
  } else if (room.gameMode === 'bomb') {
    room.bombRound = 0;
    room.bombLastBoomName = null;
    room.bombWinnerId = null;
    room.bombWordDeck = buildShuffledWords(room.difficulty, 60);
    passBombToNext(room, null);

    room.gameTimer = setInterval(() => {
      if (room.status !== 'RACING') {
        stopRoomTimers(room);
        return;
      }
      room.bombTimeLeftMs = Math.max(0, room.bombTimeLeftMs - 100);
      if (room.bombTimeLeftMs <= 0) {
        // BOOM! Current holder loses 1 heart
        const holder = room.bombHolderId ? room.players.get(room.bombHolderId) : null;
        if (holder) {
          holder.hearts = Math.max(0, holder.hearts - 1);
          room.bombLastBoomName = holder.name;
          if (holder.hearts <= 0) {
            holder.eliminated = true;
          }
        }
        broadcast(room, { type: 'bomb:boom', victimId: holder?.id || null, victimName: holder?.name || '' });

        const alive = getAlivePlayers(room);
        if ((room.players.size > 1 && alive.length <= 1) || alive.length === 0) {
          room.bombWinnerId = alive[0]?.id || null;
          room.bombHolderId = null;
          room.status = 'FINISHED';
          stopRoomTimers(room);
        } else {
          room.bombRound += 1;
          passBombToNext(room, holder?.id || null);
        }
      }
      broadcast(room, { type: 'room:state', room: serializeRoom(room) });
    }, 100);
  }

  broadcast(room, {
    type: 'race:started',
    startedAt: room.startedAt,
    room: serializeRoom(room),
  });
}

function startCountdown(room: RaceRoom) {
  stopRoomTimers(room);
  room.status = 'COUNTDOWN';
  room.countdown = 3;
  room.startedAt = null;
  room.tugWinner = null;
  room.ropePos = 0;
  room.tugTimeLeft = 45;
  room.bombHolderId = null;
  room.bombWord = '';
  room.bombTyped = '';
  room.bombLastBoomName = null;
  room.bombWinnerId = null;

  const nextPassage = pickPassage(room.difficulty, room.usedPassages, room.passage);
  room.passage = nextPassage;
  if (!room.usedPassages.includes(nextPassage)) {
    room.usedPassages.push(nextPassage);
  } else {
    room.usedPassages = [nextPassage];
  }

  assignBalancedTeams(room);
  for (const player of room.players.values()) {
    player.progress = 0;
    player.wpm = 0;
    player.accuracy = 100;
    player.finishedAt = null;
    player.finishRank = null;
    player.pulls = 0;
    player.hearts = 3;
    player.eliminated = false;
    player.defuses = 0;
  }

  broadcast(room, { type: 'room:state', room: serializeRoom(room) });

  room.timer = setInterval(() => {
    room.countdown -= 1;
    if (room.countdown > 0) {
      broadcast(room, { type: 'race:countdown', countdown: room.countdown });
    } else {
      if (room.timer) clearInterval(room.timer);
      room.timer = null;
      launchActiveGame(room);
    }
  }, 1000);
}

async function startServer() {
  const app = express();
  app.use(express.json());

  const leaderboardDir = path.resolve(__dirname, 'data');
  const leaderboardFile = path.join(leaderboardDir, 'leaderboard.json');

  interface StoredLeaderboardEntry {
    id: string;
    uid: string;
    displayName: string;
    wpm: number;
    rawWpm: number;
    accuracy: number;
    score: number;
    mode: string;
    difficulty: Difficulty;
    carColor: CarColor;
    isPublic: true;
    createdAtMs: number;
  }

  function readLeaderboard(): StoredLeaderboardEntry[] {
    try {
      if (!fs.existsSync(leaderboardFile)) return [];
      const raw = fs.readFileSync(leaderboardFile, 'utf-8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeLeaderboard(entries: StoredLeaderboardEntry[]) {
    try {
      if (!fs.existsSync(leaderboardDir)) {
        fs.mkdirSync(leaderboardDir, { recursive: true });
      }
      fs.writeFileSync(leaderboardFile, JSON.stringify(entries.slice(0, 200), null, 2), 'utf-8');
    } catch {
      // Ignore write failures safely
    }
  }

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', activeRooms: rooms.size });
  });

  app.get('/api/leaderboard', (_req, res) => {
    const entries = readLeaderboard().sort(
      (a, b) => b.wpm - a.wpm || b.accuracy - a.accuracy || b.score - a.score
    );
    res.json({ entries: entries.slice(0, 100) });
  });

  app.post('/api/leaderboard', (req, res) => {
    const body = req.body || {};
    const displayName = String(body.displayName || 'Racer').trim().replace(/\s+/g, ' ').slice(0, 32) || 'Racer';
    const uid = String(body.uid || 'local').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'local';
    const wpm = Math.max(1, Math.min(300, Math.round(Number(body.wpm) || 0)));
    const rawWpm = Math.max(wpm, Math.min(350, Math.round(Number(body.rawWpm) || wpm)));
    const accuracy = Math.max(0, Math.min(100, Math.round(Number(body.accuracy) || 0)));
    const score = Math.max(0, Math.min(1000000, Math.round(Number(body.score) || 0)));
    const mode = ['racing', 'meteor', 'sprint', 'runner', 'siege', 'test'].includes(body.mode) ? body.mode : 'racing';
    const difficulty: Difficulty = ['beginner', 'intermediate', 'pro'].includes(body.difficulty)
      ? body.difficulty
      : 'intermediate';
    const carColor: CarColor = CAR_COLORS.includes(body.carColor) ? body.carColor : 'crimson';

    const entry: StoredLeaderboardEntry = {
      id: `lb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      uid,
      displayName,
      wpm,
      rawWpm,
      accuracy,
      score,
      mode,
      difficulty,
      carColor,
      isPublic: true,
      createdAtMs: Date.now(),
    };

    const current = readLeaderboard();
    current.push(entry);
    current.sort((a, b) => b.wpm - a.wpm || b.accuracy - a.accuracy || b.score - a.score);
    writeLeaderboard(current);
    res.status(201).json({ entry });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    res.json({
      exists: true,
      code: room.code,
      gameMode: room.gameMode,
      status: room.status,
      difficulty: room.difficulty,
      playerCount: room.players.size,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let currentRoomCode: string | null = null;
    let currentPlayerId: string | null = null;

    ws.on('message', (raw) => {
      try {
        const data = JSON.parse(String(raw));
        const type = data?.type;

        if (type === 'room:create') {
          const playerId = String(data.playerId || `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`).slice(0, 64);
          const name = String(data.name || 'Racer').trim().slice(0, 24) || 'Racer';
          const difficulty: Difficulty = ['beginner', 'intermediate', 'pro'].includes(data.difficulty)
            ? data.difficulty
            : 'intermediate';
          const gameMode: FriendGameMode = ['race', 'tug', 'bomb'].includes(data.gameMode)
            ? data.gameMode
            : 'race';
          const carColor: CarColor = CAR_COLORS.includes(data.carColor) ? data.carColor : 'crimson';

          const code = generateRoomCode();
          const player: PlayerState = {
            id: playerId,
            name,
            carColor,
            ready: true,
            progress: 0,
            wpm: 0,
            accuracy: 100,
            finishedAt: null,
            finishRank: null,
            connected: true,
            team: 'left',
            pulls: 0,
            hearts: 3,
            eliminated: false,
            defuses: 0,
          };

          const initialPassage = pickPassage(difficulty);
          const room: RaceRoom = {
            code,
            hostId: playerId,
            gameMode,
            difficulty,
            status: 'LOBBY',
            passage: initialPassage,
            usedPassages: [],
            countdown: 3,
            startedAt: null,
            players: new Map([[playerId, player]]),
            sockets: new Map([[playerId, ws]]),
            timer: null,
            gameTimer: null,
            createdAt: Date.now(),
            ropePos: 0,
            tugTimeLeft: 45,
            tugWords: [],
            tugWinner: null,
            bombHolderId: null,
            bombWord: '',
            bombTyped: '',
            bombTimeLeftMs: 8000,
            bombMaxTimeMs: 8000,
            bombRound: 0,
            bombWordDeck: [],
            bombLastBoomName: null,
            bombWinnerId: null,
          };

          rooms.set(code, room);
          currentRoomCode = code;
          currentPlayerId = playerId;

          ws.send(JSON.stringify({ type: 'room:joined', playerId, room: serializeRoom(room) }));
          return;
        }

        if (type === 'room:join') {
          const code = String(data.code || '').toUpperCase().trim().slice(0, 8);
          const room = rooms.get(code);
          if (!room) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'Room not found. Check the 6-character code.' }));
            return;
          }
          const playerId = String(data.playerId || `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`).slice(0, 64);
          const name = String(data.name || 'Challenger').trim().slice(0, 24) || 'Challenger';

          const existingPlayer = room.players.get(playerId);
          if (!existingPlayer && room.players.size >= 4) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'Room is full (max 4 players).' }));
            return;
          }

          if (existingPlayer) {
            existingPlayer.connected = true;
            existingPlayer.name = name;
          } else {
            const usedColors = new Set(Array.from(room.players.values()).map((p) => p.carColor));
            const fallbackColor = CAR_COLORS.find((c) => !usedColors.has(c)) || 'cobalt';
            const chosenColor: CarColor = CAR_COLORS.includes(data.carColor) && !usedColors.has(data.carColor)
              ? data.carColor
              : fallbackColor;

            const leftCount = Array.from(room.players.values()).filter((p) => p.team === 'left').length;
            const rightCount = Array.from(room.players.values()).filter((p) => p.team === 'right').length;

            room.players.set(playerId, {
              id: playerId,
              name,
              carColor: chosenColor,
              ready: false,
              progress: 0,
              wpm: 0,
              accuracy: 100,
              finishedAt: null,
              finishRank: null,
              connected: true,
              team: leftCount <= rightCount ? 'left' : 'right',
              pulls: 0,
              hearts: 3,
              eliminated: false,
              defuses: 0,
            });
          }

          room.sockets.set(playerId, ws);
          currentRoomCode = code;
          currentPlayerId = playerId;

          ws.send(JSON.stringify({ type: 'room:joined', playerId, room: serializeRoom(room) }));
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          return;
        }

        if (!currentRoomCode || !currentPlayerId) return;
        const room = rooms.get(currentRoomCode);
        if (!room) return;
        const player = room.players.get(currentPlayerId);
        if (!player) return;

        if (type === 'player:ready') {
          if (room.status !== 'LOBBY') return;
          player.ready = Boolean(data.ready);
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          return;
        }

        if (type === 'room:difficulty') {
          if (room.hostId !== currentPlayerId || (room.status !== 'LOBBY' && room.status !== 'FINISHED')) return;
          if (['beginner', 'intermediate', 'pro'].includes(data.difficulty)) {
            room.difficulty = data.difficulty;
            room.usedPassages = [];
            room.passage = pickPassage(room.difficulty);
            broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          }
          return;
        }

        if (type === 'room:mode') {
          if (room.hostId !== currentPlayerId || (room.status !== 'LOBBY' && room.status !== 'FINISHED')) return;
          if (['race', 'tug', 'bomb'].includes(data.gameMode)) {
            room.gameMode = data.gameMode;
            room.status = 'LOBBY';
            stopRoomTimers(room);
            broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          }
          return;
        }

        if (type === 'race:start') {
          if (room.hostId !== currentPlayerId) return;
          if (room.status !== 'LOBBY' && room.status !== 'FINISHED') return;
          startCountdown(room);
          return;
        }

        // Mode 1: Turbo Race Progress
        if (type === 'race:progress') {
          if (room.status !== 'RACING' || room.gameMode !== 'race') return;
          const progress = Math.max(0, Math.min(100, Number(data.progress) || 0));
          const wpm = Math.max(0, Math.min(300, Math.round(Number(data.wpm) || 0)));
          const accuracy = Math.max(0, Math.min(100, Math.round(Number(data.accuracy) || 100)));

          player.progress = progress;
          player.wpm = wpm;
          player.accuracy = accuracy;

          if (progress >= 100 && player.finishedAt === null) {
            player.finishedAt = Date.now();
            const finishedCount = Array.from(room.players.values()).filter((p) => p.finishedAt !== null).length;
            player.finishRank = finishedCount;

            const activePlayers = Array.from(room.players.values()).filter((p) => p.connected);
            const allFinished = activePlayers.every((p) => p.finishedAt !== null);
            if (allFinished) {
              room.status = 'FINISHED';
            }
          }

          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          return;
        }

        // Mode 2: Word Tug-of-War Pull
        if (type === 'tug:pull') {
          if (room.status !== 'RACING' || room.gameMode !== 'tug') return;
          const wordLen = Math.max(2, Math.min(20, Math.round(Number(data.wordLen) || 4)));
          const streak = Math.max(1, Math.min(20, Math.round(Number(data.streak) || 1)));
          const wpm = Math.max(0, Math.min(300, Math.round(Number(data.wpm) || 0)));
          const accuracy = Math.max(0, Math.min(100, Math.round(Number(data.accuracy) || 100)));

          const pullPower = Math.min(18, Math.round(wordLen * 1.4 + Math.min(6, streak * 0.8)));
          const direction = player.team === 'left' ? -1 : 1;
          room.ropePos = Math.max(-100, Math.min(100, room.ropePos + direction * pullPower));
          player.pulls += 1;
          player.wpm = wpm;
          player.accuracy = accuracy;

          if (room.ropePos <= -100 || room.ropePos >= 100) {
            room.status = 'FINISHED';
            room.tugWinner = room.ropePos <= -100 ? 'left' : 'right';
            stopRoomTimers(room);
          }

          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          return;
        }

        // Mode 3: Bomb Pass Live Typing & Defuse
        if (type === 'bomb:typing') {
          if (room.status !== 'RACING' || room.gameMode !== 'bomb') return;
          if (room.bombHolderId !== currentPlayerId) return;
          room.bombTyped = String(data.typed || '').slice(0, 32);
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          return;
        }

        if (type === 'bomb:defuse') {
          if (room.status !== 'RACING' || room.gameMode !== 'bomb') return;
          if (room.bombHolderId !== currentPlayerId) return;
          const submitted = String(data.word || '').trim().toLowerCase();
          if (submitted !== room.bombWord.toLowerCase()) return;

          player.defuses += 1;
          player.wpm = Math.max(0, Math.min(300, Math.round(Number(data.wpm) || player.wpm)));
          room.bombRound += 1;
          room.bombLastBoomName = null;
          passBombToNext(room, currentPlayerId);
          broadcast(room, { type: 'bomb:passed', byName: player.name });
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          return;
        }

        if (type === 'room:leave') {
          room.players.delete(currentPlayerId);
          room.sockets.delete(currentPlayerId);
          if (room.hostId === currentPlayerId) {
            const nextHost = Array.from(room.players.values()).find((p) => p.connected);
            if (nextHost) room.hostId = nextHost.id;
          }
          if (room.gameMode === 'bomb' && room.bombHolderId === currentPlayerId && room.status === 'RACING') {
            passBombToNext(room, null);
          }
          broadcast(room, { type: 'room:state', room: serializeRoom(room) });
          cleanupEmptyRoom(currentRoomCode);
          currentRoomCode = null;
          currentPlayerId = null;
        }
      } catch {
        // Ignore malformed packets safely
      }
    });

    ws.on('close', () => {
      if (!currentRoomCode || !currentPlayerId) return;
      const room = rooms.get(currentRoomCode);
      if (!room) return;
      const player = room.players.get(currentPlayerId);
      if (player) {
        player.connected = false;
      }
      room.sockets.delete(currentPlayerId);
      if (room.hostId === currentPlayerId) {
        const nextHost = Array.from(room.players.values()).find((p) => p.connected);
        if (nextHost) room.hostId = nextHost.id;
      }
      if (room.gameMode === 'bomb' && room.bombHolderId === currentPlayerId && room.status === 'RACING') {
        passBombToNext(room, null);
      }
      broadcast(room, { type: 'room:state', room: serializeRoom(room) });
      setTimeout(() => cleanupEmptyRoom(currentRoomCode!), 30000);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ApexType server running on http://localhost:${PORT}`);
  });
}

startServer();
