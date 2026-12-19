import type { Difficulty, TestContentOptions } from '../types/game';
import { ENGLISH_PASSAGES } from './englishPassages';
import { drawFromPersistentDeck, shuffleItems } from '../lib/shuffleDeck';

/**
 * 100 unique English passages per difficulty level (300 total).
 */
export const RACE_PASSAGES: Record<Difficulty, string[]> = ENGLISH_PASSAGES;

const RACE_DECK_KEY = 'typekaro_race_deck_v1';
const TEST_PASSAGE_DECK_KEY = 'typekaro_test_passage_deck_v1';
const TEST_WORD_DECK_KEY = 'typekaro_test_word_deck_v1';

/**
 * Non-repeating persistent shuffle bag per difficulty for Racing & Friend Arena passages.
 * Circulates through all 100 unique passages before reshuffling.
 */
export function pickFreshRacePassage(difficulty: Difficulty, previousPassage?: string): string {
  return drawFromPersistentDeck(RACE_DECK_KEY, difficulty, RACE_PASSAGES[difficulty], previousPassage);
}

/**
 * Unique English word pools (120+ words each) for Typing Test drills & Arcade Games.
 */
export const TEST_WORDS: Record<Difficulty, string[]> = {
  beginner: [
    'the', 'and', 'fast', 'road', 'car', 'time', 'play', 'hand', 'word', 'line',
    'speed', 'track', 'light', 'start', 'clean', 'focus', 'skill', 'learn', 'calm', 'move',
    'race', 'win', 'turn', 'open', 'clear', 'step', 'goal', 'pace', 'home', 'key',
    'type', 'flow', 'grip', 'gear', 'flag', 'best', 'high', 'jump', 'keep', 'look',
    'make', 'next', 'path', 'plan', 'push', 'rest', 'safe', 'show', 'team', 'work',
    'zoom', 'blue', 'gold', 'star', 'wave', 'wind', 'peak', 'fuel', 'lane', 'dash',
    'near', 'far', 'long', 'wide', 'dark', 'cool', 'warm', 'true', 'real', 'easy',
    'hard', 'good', 'fine', 'nice', 'bold', 'pure', 'free', 'full', 'deep', 'glow',
    'ring', 'song', 'note', 'page', 'book', 'desk', 'lamp', 'door', 'room', 'city',
    'town', 'hill', 'lake', 'tree', 'leaf', 'rain', 'snow', 'moon', 'dawn', 'dusk',
    'fire', 'spark', 'flash', 'glide', 'drive', 'ride', 'spin', 'roll', 'drop', 'lift',
    'hold', 'pull', 'send', 'take', 'give', 'find', 'know', 'feel', 'stay', 'grow',
  ],
  intermediate: [
    'circuit', 'velocity', 'throttle', 'precision', 'momentum', 'accuracy', 'rhythm', 'horizon',
    'turbo', 'chassis', 'telemetry', 'endurance', 'strategy', 'practice', 'challenge', 'reflexes',
    'accelerate', 'marathon', 'keyboard', 'podium', 'champion', 'discipline', 'traction', 'apex',
    'straightaway', 'consistent', 'cadence', 'victory', 'overtake', 'dynamics', 'sprint',
    'control', 'measure', 'balance', 'progress', 'milestone', 'focused', 'reliable', 'smoothly',
    'ignition', 'gearbox', 'headwind', 'slipstream', 'baseline', 'stamina', 'elevation',
    'asphalt', 'pitstop', 'marshal', 'chicane', 'hairpin', 'sector', 'gantry', 'stadium',
    'midnight', 'spotlight', 'gradient', 'spectrum', 'catalyst', 'kinetic', 'orbital', 'vector',
    'beacon', 'compass', 'voyager', 'summit', 'cascade', 'meridian', 'caliber', 'clarity',
    'dynamic', 'resolve', 'insight', 'harmony', 'venture', 'pioneer', 'quantum', 'digital',
    'network', 'protocol', 'command', 'terminal', 'archive', 'journal', 'chapter', 'outline',
    'pattern', 'structure', 'element', 'process', 'quality', 'feature', 'monitor', 'display',
    'surface', 'texture', 'current', 'voltage', 'impulse', 'turbine', 'exhaust', 'steering',
    'braking', 'corner', 'pavement', 'highway', 'express', 'freight', 'transit', 'navigator',
    'sequence', 'interval', 'boundary', 'horizon', 'signal', 'module', 'engine', 'booster',
    'anchor', 'harbor', 'lantern', 'bridge', 'canyon', 'meadow', 'forest', 'glacier',
  ],
  pro: [
    'aerodynamic', 'synchronization', 'championship', 'acceleration', 'equilibrium',
    'microsecond', 'differential', 'carburetor', 'overclocked', 'calibration', 'trajectory',
    'cornering', 'benchmarking', 'downforce', 'intercooler', 'configuration', 'optimization',
    'persistence', 'horsepower', 'turbocharged', 'sequential', 'unstoppable', 'consistency',
    'methodology', 'architecture', 'performance', 'ergonomics', 'kinesthetics', 'countersteer',
    'checkered', 'transmission', 'telemetry', 'endurance', 'precision', 'suspension', 'aerofoil',
    'photovoltaic', 'cryptography', 'infrastructure', 'electromagnetic', 'thermodynamics',
    'gyroscopic', 'autonomous', 'algorithmic', 'computational', 'accelerometer', 'barometric',
    'centrifugal', 'hydrodynamic', 'interstellar', 'magnetosphere', 'oscillation', 'perpendicular',
    'quadrilateral', 'reconnaissance', 'spectrometer', 'triangulation', 'unprecedented',
    'verification', 'wavelength', 'asynchronous', 'biometric', 'choreography', 'deceleration',
    'extrapolate', 'fluorescent', 'gravitational', 'hemisphere', 'illumination', 'juxtaposition',
    'kaleidoscope', 'longitudinal', 'metronomic', 'nanosecond', 'orchestrate', 'paradoxical',
    'quintessential', 'reverberate', 'stratosphere', 'transcendent', 'ubiquitous', 'vulnerability',
    'acclimatized', 'amplification', 'approximating', 'bioengineering', 'circumference',
    'deterministic', 'electrochemical', 'extraordinary', 'fragmentation', 'heterogeneous',
    'idempotency', 'incompatibility', 'jurisdiction', 'linearization', 'macroeconomic',
    'multithreaded', 'normalization', 'observability', 'parallelism', 'quantization',
    'recalibration', 'reproducibility', 'semiconductor', 'serialization', 'spectroscopy',
    'superconductor', 'telecommunications', 'transmutation', 'unequivocally', 'visualization',
    'waterproofing', 'xenobiotic', 'zero-allocation', 'microarchitecture', 'crystallographic',
    'interferometer', 'photosynthesis', 'electrodynamic', 'thermoelectric', 'piezoelectric',
  ],
};

const NUMBER_TOKENS = [
  '10', '24', '38', '45', '60', '75', '88', '96', '104', '240', '315', '2026',
  '50', '12', '7', '99', '185', '420', '64', '308', '19', '82', '512', '144',
];
const SYMBOL_TOKENS = [
  '@apex', '#1', '100%', '$50', '(pro)', '[ok]', 'a+b', 'x*2', 'v=9', 'key_1',
  'fast/pro', 'go&win', '98.5%', 'sec-2', 'net=75', '#24', '@track', '$120',
];
const PUNCTUATION_MARKS = [',', '.', ';', ':', '!', '?'];

export const METEOR_WORDS: Record<number, string[]> = {
  1: [
    'orb', 'sky', 'ray', 'ion', 'jet', 'arc', 'sun', 'aim', 'hit', 'zap',
    'box', 'gem', 'red', 'dot', 'run', 'air', 'gas', 'hex', 'lux', 'map',
    'pod', 'rig', 'set', 'tag', 'top', 'van', 'wax', 'zen', 'zip', 'ace',
  ],
  2: [
    'bolt', 'nova', 'star', 'beam', 'core', 'flux', 'grid', 'lock', 'mars', 'void',
    'echo', 'rift', 'pulse', 'spark', 'drift', 'apex', 'atom', 'burn', 'dark', 'edge',
    'fuel', 'glow', 'halo', 'hull', 'iron', 'jump', 'lens', 'mass', 'moon', 'wave',
  ],
  3: [
    'comet', 'laser', 'orbit', 'radar', 'flare', 'solar', 'shield', 'vector', 'meteor', 'beacon',
    'cosmos', 'nebula', 'quasar', 'thrust', 'apollo', 'binary', 'crater', 'dynamo', 'energy', 'fusion',
    'galaxy', 'helium', 'impact', 'launch', 'magnet', 'photon', 'planet', 'plasma', 'rocket', 'signal',
  ],
  4: [
    'gravity', 'eclipse', 'reactor', 'deflect', 'horizon', 'kinetic', 'orbital', 'thermal', 'capsule', 'shuttle',
    'zenith', 'velocity', 'booster', 'chamber', 'cluster', 'command', 'defense', 'emitter', 'ionizer', 'mission',
    'neutron', 'payload', 'quantum', 'scanner', 'station', 'turbine', 'vanguard', 'voyager',
  ],
  5: [
    'asteroid', 'interdict', 'hyperdrive', 'trajectory', 'supernova', 'starlight', 'ionosphere', 'telemetry', 'antimatter', 'shockwave',
    'afterburn', 'blackhole', 'chronicle', 'constellate', 'cyberspace', 'exoplanet', 'graviton', 'hypersonic', 'magnetron', 'observatory',
    'perimeter', 'propulsion', 'singularity', 'spacecraft', 'stratosphere', 'transponder',
  ],
};

export const SPRINT_WORDS: Record<Difficulty, string[]> = {
  beginner: TEST_WORDS.beginner,
  intermediate: TEST_WORDS.intermediate,
  pro: TEST_WORDS.pro,
};

// Create a fresh non-repeating shuffled word deck, ensuring the first word differs from previous run
export function createFreshWordQueue(
  pool: string[],
  count: number,
  avoidFirstWord?: string
): string[] {
  const result: string[] = [];
  let deck = shuffleItems(pool);

  if (avoidFirstWord && deck.length > 1 && deck[deck.length - 1] === avoidFirstWord) {
    [deck[0], deck[deck.length - 1]] = [deck[deck.length - 1], deck[0]];
  }

  let prevWord = avoidFirstWord || '';
  while (result.length < count) {
    if (deck.length === 0) {
      deck = shuffleItems(pool);
      if (deck.length > 1 && deck[deck.length - 1] === prevWord) {
        [deck[0], deck[deck.length - 1]] = [deck[deck.length - 1], deck[0]];
      }
    }
    const next = deck.pop()!;
    result.push(next);
    prevWord = next;
  }
  return result;
}

function adaptPassageToOptions(passage: string, options: TestContentOptions): string {
  let out = passage;
  if (!options.includePunctuation) {
    out = out.replace(/[,.;:!?—"'()]/g, '').replace(/\s+/g, ' ').trim();
  }
  if (!options.includeCapitals) {
    out = out.toLowerCase();
  }
  return out;
}

/**
 * Generates fresh, non-repeating English Typing Test text.
 * - Uses the persistent 100-passage rotating deck for natural reading tests (concatenating fresh passages for longer durations).
 * - Uses the persistent non-repeating shuffled word deck when Numbers or Symbols drills are enabled.
 */
export function generateTestText(
  difficulty: Difficulty,
  wordCount = 95,
  options: TestContentOptions = {
    includeCapitals: false,
    includeNumbers: false,
    includePunctuation: false,
    includeSymbols: false,
  },
  previousText?: string
): string {
  const prevOpening = previousText?.slice(0, 60) || '';

  if (!options.includeNumbers && !options.includeSymbols) {
    const chunks: string[] = [];
    let totalWords = 0;
    let lastRaw = '';
    const prevFirstPassage = previousText?.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');

    while (totalWords < wordCount) {
      const nextRaw = drawFromPersistentDeck(
        TEST_PASSAGE_DECK_KEY,
        difficulty,
        RACE_PASSAGES[difficulty],
        chunks.length === 0 ? prevFirstPassage : lastRaw
      );
      lastRaw = nextRaw;
      const adapted = adaptPassageToOptions(nextRaw, options);
      if (!adapted) break;
      // Avoid accidental identical opening after stripping caps/punctuation
      if (chunks.length === 0 && prevOpening && adapted.slice(0, 60) === prevOpening) {
        continue;
      }
      chunks.push(adapted);
      totalWords += adapted.split(/\s+/).length;
    }

    return chunks.join(' ');
  }

  const prevFirstToken = previousText?.split(' ')[0]?.toLowerCase() || '';
  const result: string[] = [];
  let capitalizeNext = options.includeCapitals;
  let lastWord = prevFirstToken;

  const numDeck = shuffleItems(NUMBER_TOKENS);
  const symDeck = shuffleItems(SYMBOL_TOKENS);
  let numIdx = 0;
  let symIdx = 0;

  for (let i = 0; i < wordCount; i++) {
    let token: string;

    if (options.includeNumbers && i > 0 && i % 6 === 0) {
      token = numDeck[numIdx % numDeck.length];
      numIdx += 1;
    } else if (options.includeSymbols && i > 1 && i % 7 === 0) {
      token = symDeck[symIdx % symDeck.length];
      symIdx += 1;
    } else {
      token = drawFromPersistentDeck(TEST_WORD_DECK_KEY, difficulty, TEST_WORDS[difficulty], lastWord);
      lastWord = token;
      if (options.includeCapitals && (capitalizeNext || i % 5 === 0)) {
        token = token.charAt(0).toUpperCase() + token.slice(1);
        capitalizeNext = false;
      }
    }

    if (options.includePunctuation && i > 1 && i % 5 === 0) {
      const mark = PUNCTUATION_MARKS[Math.floor(Math.random() * PUNCTUATION_MARKS.length)];
      token = `${token}${mark}`;
      if (mark === '.' || mark === '!' || mark === '?') {
        capitalizeNext = options.includeCapitals;
      }
    }

    result.push(token);
  }
  return result.join(' ');
}
