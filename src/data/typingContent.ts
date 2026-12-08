import type { Difficulty, TestContentOptions } from '../types/game';

export const RACE_PASSAGES: Record<Difficulty, string[]> = {
  beginner: [
    'the road is open and clear ahead keep your eyes on the next word and let your fingers move in steady rhythm every clean word gives your race car fresh power down the track',
    'green lights flash above the track and the engines roar to life type each short word with calm focus and watch your car pull smoothly past every rival toward the finish flag',
    'smooth typing beats rushed mistakes on every lap hold your hands steady over the home row keep a light touch and accelerate cleanly down the main straightaway to win the race',
    'cool night air sweeps across the bright racing strip stay calm on the opening stretch hit every key cleanly and let pure speed carry your car far ahead of the chasing pack',
    'wide turns open into a long flat straight ahead keep breathing slow look one word forward and feel the turbo kick in with every clean streak you build on the keyboard',
    'bright floodlights shine over the painted red and white curbs focus on smooth strokes rather than frantic tapping and glide past the final marker in first place today',
    'early pace sets the tone for the whole sprint stay relaxed through the middle section keep your fingers close to the keys and finish strong across the checkered line',
    'clean hands make fast cars on every single lap read each simple word before you press the spacebar and watch your meter climb higher with every steady burst of speed',
    'fresh tires grip the dark asphalt as the countdown hits zero hold your lane keep a calm beat and push your car ahead of every rival before the final curve appears',
    'short words flow like water when your mind stays quiet do not rush the first line build a steady groove and let smooth accuracy drive your engine all the way home',
    'the stadium crowd cheers as four cars launch from the starting grid keep your gaze on the upcoming word stay light on the keys and take the lead before halfway',
    'every clean word adds fresh boost to your tailpipe stay patient when a tricky letter shows up tap it cleanly and surge back toward the front of the midnight circuit',
    'clear focus wins far more races than wild speed keep your wrists level tap each letter in even time and watch the distance marker fly past your front wheels',
    'the final straight stretches under bright white lamps hold your rhythm without looking down at your hands and cross the finish gantry with your fastest run yet',
    'steady fingers turn simple practice into effortless speed stay loose on the opening turn build a clean streak of ten words and pull clear of the pack with ease',
    'rain clears off the mountain circuit leaving crisp cool air keep your eyes locked on the active line press every key with purpose and cruise smoothly to victory',
    'sharp starts give you early momentum on the open track keep each stroke clean avoid hurried slips and let your car streak smoothly past the checkered banner',
    'fast driving starts with calm hands and clear sight follow the track line from start to finish keep your pace even and enjoy the rush of a flawless lap',
  ],
  intermediate: [
    'As the starting gantry lights go out, four race cars surge off the asphalt grid into Turn One. Typing each word cleanly builds turbo boost pressure while careless mistakes trigger a brief engine stall.',
    'Endurance champions stay calm when the pace climbs past ninety words per minute. Read slightly ahead of the cursor, keep your shoulders relaxed, and carry clean momentum through the final chicane.',
    'Sunlight glints off the red and white curbs as you enter the final sector. Consistent rhythm turns every accurate phrase into raw horsepower, launching your car cleanly across the checkered line.',
    'Floodlights cast crisp reflections along the midnight circuit as rival engines scream down the pit straight. Holding steady accuracy keeps your drivetrain locked in overdrive through every sweeping bend.',
    'Brake late into the hairpin, clip the painted apex, and unwind the wheel onto the long coastal straightaway. Smooth finger transitions deliver effortless velocity without draining your precision.',
    'Telemetry boards flash green across the pit wall as your sector split drops by two full seconds. Trust your muscle memory, maintain even keystroke spacing, and pull clear before the final marker.',
    'Carbon bodywork slices through warm stadium air while tires hum over freshly laid tarmac. Every accurate sentence feeds clean boost directly into the exhaust, keeping rivals locked in your mirrors.',
    'Chasing a personal track record requires patience in the opening sector and nerve on the closing straight. Keep your gaze two words forward so tricky combinations never interrupt your stride.',
    'High-speed drafting pulls your nose right behind the lead chassis as the finish gantry looms closer. Nail the final ten words without a single slip to steal victory right at the stripe.',
    'Golden twilight settles behind the grandstands while engines idle at the starting lights. Launch cleanly on green, settle into a crisp typing cadence, and turn steady focus into pure speed.',
    'Precision shifting through rapid chicanes rewards drivers who refuse to panic under pressure. Even a brief pause to hit the right key outperforms reckless speed that forces repeated backspaces.',
    'Sparks dance off titanium skid blocks as the pack dives down the main hill at full throttle. Keep your posture upright, breathe steadily, and let crisp punctuation carry you across the finish.',
    'Night racing sharpens every sense as glowing brake markers rush past the cockpit glass. Lock onto each upcoming word with quiet confidence and surge past every rival before the final corner.',
    'Balanced cornering speed depends on smooth inputs rather than jerky bursts at the keyboard. Build an unbroken streak of clean words and watch your speedometer climb steadily toward top gear.',
    'Cool coastal wind sweeps across the circuit while four liveries battle side by side for track position. Consistent accuracy keeps your turbo lit and turns a tight contest into a commanding win.',
    'Every lap teaches your fingers to anticipate common letter pairs without hesitation. Stay centered on the home row, flow past punctuation naturally, and claim the fastest split of the session.',
    'From the first green flash to the waving checkered flag, rhythm decides who stands on the top step. Keep your typing crisp, protect your streak, and accelerate smoothly into the finish zone.',
    'Tarmac grip peaks in the closing stretch when tires reach optimal heat and your rhythm locks in. Drive cleanly through the last line of text and leave the chasing field far behind.',
  ],
  pro: [
    'Telemetry from Sector 2 registers 268 km/h at the apex; maintaining 98.5% keystroke precision across compound words, punctuation, and numeric callouts keeps turbo boost locked at maximum output.',
    'Precision under pressure separates podium finishers from reckless sprinters: deliberate capitalization, crisp punctuation, and zero unforced typos deliver unstoppable acceleration down the 1.4 km back straight.',
    'High-velocity circuit mastery demands synchronized visual look-ahead and tactile discipline; execute every character cleanly to break the 01:18.4 track record and claim pole position on the grid.',
    'Carbon-ceramic rotors glow crimson under 4.2G braking into Turn 7, yet calm cadence across complex syllables preserves kinetic momentum and launches the chassis out of the exit curb at 294 km/h.',
    'Aerodynamic downforce stabilizes the rear diffuser through sweeping 240 km/h esses; likewise, ergonomic hand alignment stabilizes finger velocity across dense clauses, hyphens, and uppercase transitions.',
    'Sequential paddle shifts snap through Gears 3, 4, and 5 in 45 milliseconds—mirror that mechanical crisping on the keyboard by eliminating hesitation between punctuation marks and multi-syllable words.',
    'Championship pace is forged at 105+ WPM with sub-2% error rates: erratic bursts spike raw throughput momentarily, whereas disciplined consistency sustains peak velocity across the entire 300-meter sprint.',
    'Differential torque vectoring balances inner-wheel traction across damp curbing at 198 km/h; keep both hands balanced across opposite-hand Shift chords so capitals never break your forward momentum.',
    'Pit-wall engineers track microsecond splits across Sectors 1, 2, and 3—your fingers operate on the exact same principle, converting clean visual look-ahead into seamless, zero-stall mechanical execution.',
    'Under stadium floodlights at 21:30 local time, slipstream turbulence buffets the front wing above 310 km/h; stay locked on every semicolon, numeral, and consonant cluster to outbrake the leader.',
    'Turbocharger boost pressure peaks at 2.6 bar only when exhaust flow stays uninterrupted—every accurate word sustains overdrive thrust, while a single mistyped character dumps pressure mid-straight.',
    'Intercooler efficiency drops rapidly if the drivetrain overheats under sloppy inputs; prioritize 99% tactile precision through dense technical prose to unlock effortless, repeatable championship speed.',
    'Track temperature reads 34.8 degrees Celsius as slick compounds bite cleanly into the racing groove; synchronize your breathing with your keystrokes and surge across the 100% gantry without lifting.',
    'Modern telemetry overlays reveal that top 1% typists spend less time correcting errors than accelerating—treat every comma, colon, and numeral with deliberate respect to maximize net throughput.',
    'Entering the final chicane at 185 km/h leaves zero margin for oversteer: read two words past the cursor, strike each symbol decisively, and sprint past the checkered line in record-breaking form.',
    'Hybrid energy recovery deploys an extra 160 horsepower down the main straightaway; channel that same controlled surge by stringing together twenty consecutive error-free words at peak cadence.',
    'Suspension geometry absorbs high-frequency kerb vibration without unsettling the chassis—maintain light, relaxed finger travel so rapid sequences like "synchronization" and "trajectory" feel effortless.',
    'With 250 meters remaining and rivals closing in the slipstream, composure becomes the ultimate weapon: hold crisp accuracy through the closing clause and seal a dominant victory under the lights.',
  ],
};

// Fisher-Yates shuffle helper
function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Non-repeating shuffle bag per difficulty for Racing passages
const raceDeckState: Record<Difficulty, string[]> = {
  beginner: [],
  intermediate: [],
  pro: [],
};

export function pickFreshRacePassage(difficulty: Difficulty, previousPassage?: string): string {
  const pool = RACE_PASSAGES[difficulty];
  if (raceDeckState[difficulty].length === 0) {
    const fresh = shuffleArray(pool);
    // Avoid repeating the exact last passage immediately after a reshuffle
    if (previousPassage && fresh.length > 1 && fresh[fresh.length - 1] === previousPassage) {
      [fresh[0], fresh[fresh.length - 1]] = [fresh[fresh.length - 1], fresh[0]];
    }
    raceDeckState[difficulty] = fresh;
  }

  let picked = raceDeckState[difficulty].pop()!;
  if (previousPassage && picked === previousPassage && raceDeckState[difficulty].length > 0) {
    const swap = raceDeckState[difficulty].pop()!;
    raceDeckState[difficulty].unshift(picked);
    picked = swap;
  }
  return picked;
}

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
    'beacon', 'compass', 'voyager', 'summit', 'cascade', 'meridian', 'velocity', 'caliber',
    'dynamic', 'resolve', 'clarity', 'insight', 'harmony', 'venture', 'pioneer', 'quantum',
    'digital', 'network', 'protocol', 'command', 'terminal', 'archive', 'journal', 'chapter',
    'outline', 'pattern', 'structure', 'element', 'process', 'quality', 'feature', 'monitor',
    'display', 'surface', 'texture', 'current', 'voltage', 'impulse', 'turbine', 'exhaust',
    'steering', 'braking', 'corner', 'pavement', 'highway', 'express', 'freight', 'transit',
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

// Create a fresh non-repeating shuffled word deck, ensuring the first few words differ from previous run
export function createFreshWordQueue(
  pool: string[],
  count: number,
  avoidFirstWord?: string
): string[] {
  const result: string[] = [];
  let deck = shuffleArray(pool);

  if (avoidFirstWord && deck.length > 1 && deck[deck.length - 1] === avoidFirstWord) {
    [deck[0], deck[deck.length - 1]] = [deck[deck.length - 1], deck[0]];
  }

  let prevWord = avoidFirstWord || '';
  while (result.length < count) {
    if (deck.length === 0) {
      deck = shuffleArray(pool);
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

// Persistent per-difficulty shuffle bag for Typing Test so restarting NEVER repeats recent openings
const testWordBags: Record<Difficulty, string[]> = {
  beginner: [],
  intermediate: [],
  pro: [],
};

function drawNextTestWord(difficulty: Difficulty, lastWord: string): string {
  if (testWordBags[difficulty].length === 0) {
    testWordBags[difficulty] = shuffleArray(TEST_WORDS[difficulty]);
  }
  let word = testWordBags[difficulty].pop()!;
  if (word === lastWord && testWordBags[difficulty].length > 0) {
    const alt = testWordBags[difficulty].pop()!;
    testWordBags[difficulty].unshift(word);
    word = alt;
  }
  return word;
}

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
  const prevFirstToken = previousText?.split(' ')[0]?.toLowerCase() || '';
  const result: string[] = [];
  let capitalizeNext = options.includeCapitals;
  let lastWord = prevFirstToken;

  const numDeck = shuffleArray(NUMBER_TOKENS);
  const symDeck = shuffleArray(SYMBOL_TOKENS);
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
      token = drawNextTestWord(difficulty, lastWord);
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
