export type HighwayGunId = 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'minigun';
export type HighwayBiome = 'highway' | 'forest' | 'desert' | 'ice';
export type HighwayModeId = 'low' | 'medium' | 'moderate' | 'hard' | 'impossible';
export type ZombieSizeClass = 'small' | 'normal' | 'big';

export interface HighwayGun {
  id: HighwayGunId;
  name: string;
  cost: number;
  image: string;
  damageMult: number;
  tracersPerShot: number;
  knockback: number;
  coinBonusPct: number;
  tracerColor: number;
  muzzleColor: number;
}

export interface HighwayMode {
  id: HighwayModeId;
  label: string;
  requiredWpm: number;
  requiredAccuracy: number;
  zombieSpeedBase: number;
  spawnIntervalSec: number;
  maxActiveZombies: number;
  smallChance: number;
  bigChance: number;
  rewardCoins: number;
  accentHex: string;
  badgeClass: string;
}

export interface HighwayMapZone {
  id: HighwayBiome;
  name: string;
  skyTopHex: number;
  fogHex: number;
  groundHex: number;
  roadTintHex: number;
  accentHex: string;
  /** Pin coordinates aligned directly onto dead_highway_world_map_1797753849732.jpg */
  mapX: number;
  mapY: number;
}

export interface DeadHighwaySave {
  coins: number;
  ownedGuns: HighwayGunId[];
  equippedGun: HighwayGunId;
  bombs: number;
  medkits: number;
}

export const DEAD_HIGHWAY_SAVE_KEY = 'typekaro_dead_highway_save_v2';

export const BOMB_PRICE = 60;
export const BOMB_IMAGE = '/src/assets/images/item_frag_bomb_1797754396008.jpg';
export const MEDKIT_PRICE = 50;
export const MEDKIT_HEAL_AMOUNT = 40;

export const TIME_PRESET_MINUTES = [1, 3, 5, 10, 15];

export const ZOMBIE_SIZE_CONFIG: Record<
  ZombieSizeClass,
  { scale: number; speedMult: number; coins: number; damage: number; mass: number }
> = {
  small: { scale: 0.78, speedMult: 1.24, coins: 10, damage: 6, mass: 0.72 },
  normal: { scale: 1.0, speedMult: 1.0, coins: 16, damage: 9, mass: 1.0 },
  big: { scale: 1.48, speedMult: 0.74, coins: 48, damage: 18, mass: 1.65 },
};

export const DEFAULT_HIGHWAY_SAVE: DeadHighwaySave = {
  coins: 0,
  ownedGuns: ['pistol'],
  equippedGun: 'pistol',
  bombs: 2,
  medkits: 2,
};

export const HIGHWAY_GUNS: HighwayGun[] = [
  {
    id: 'pistol',
    name: 'M9 Tactical',
    cost: 0,
    image: '/src/assets/images/gun_m9_tactical_1797754382583.jpg',
    damageMult: 1,
    tracersPerShot: 1,
    knockback: 2.2,
    coinBonusPct: 0,
    tracerColor: 0xfde047,
    muzzleColor: 0xf59e0b,
  },
  {
    id: 'smg',
    name: 'MP5 Viper',
    cost: 180,
    image: '/src/assets/images/gun_mp5_viper_1797754384502.jpg',
    damageMult: 1.2,
    tracersPerShot: 2,
    knockback: 2.8,
    coinBonusPct: 15,
    tracerColor: 0xfbbf24,
    muzzleColor: 0xfb923c,
  },
  {
    id: 'shotgun',
    name: 'Breacher 12G',
    cost: 380,
    image: '/src/assets/images/gun_breacher_12g_1797754388305.jpg',
    damageMult: 1.45,
    tracersPerShot: 4,
    knockback: 5.2,
    coinBonusPct: 25,
    tracerColor: 0xfb7185,
    muzzleColor: 0xf97316,
  },
  {
    id: 'rifle',
    name: 'M4A1 Recon',
    cost: 650,
    image: '/src/assets/images/gun_m4a1_recon_1797754387063.jpg',
    damageMult: 1.7,
    tracersPerShot: 2,
    knockback: 3.9,
    coinBonusPct: 40,
    tracerColor: 0x38bdf8,
    muzzleColor: 0xfef08a,
  },
  {
    id: 'minigun',
    name: 'Gatling Ripper',
    cost: 1100,
    image: '/src/assets/images/gun_gatling_ripper_1797754385775.jpg',
    damageMult: 2.1,
    tracersPerShot: 4,
    knockback: 6.0,
    coinBonusPct: 60,
    tracerColor: 0xfde047,
    muzzleColor: 0xf97316,
  },
];

/**
 * 5 Open Difficulty Modes with clear WPM Speed & Accuracy requirements.
 */
export const HIGHWAY_MODES: HighwayMode[] = [
  {
    id: 'low',
    label: 'Low',
    requiredWpm: 15,
    requiredAccuracy: 80,
    zombieSpeedBase: 2.1,
    spawnIntervalSec: 2.9,
    maxActiveZombies: 5,
    smallChance: 0.3,
    bigChance: 0.14,
    rewardCoins: 100,
    accentHex: '#34D399',
    badgeClass: 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300',
  },
  {
    id: 'medium',
    label: 'Medium',
    requiredWpm: 25,
    requiredAccuracy: 85,
    zombieSpeedBase: 2.55,
    spawnIntervalSec: 2.45,
    maxActiveZombies: 6,
    smallChance: 0.28,
    bigChance: 0.2,
    rewardCoins: 170,
    accentHex: '#38BDF8',
    badgeClass: 'border-sky-500/60 bg-sky-500/15 text-sky-300',
  },
  {
    id: 'moderate',
    label: 'Moderate',
    requiredWpm: 35,
    requiredAccuracy: 90,
    zombieSpeedBase: 3.0,
    spawnIntervalSec: 2.05,
    maxActiveZombies: 7,
    smallChance: 0.26,
    bigChance: 0.25,
    rewardCoins: 260,
    accentHex: '#FBBF24',
    badgeClass: 'border-amber-500/60 bg-amber-500/15 text-amber-300',
  },
  {
    id: 'hard',
    label: 'Hard',
    requiredWpm: 48,
    requiredAccuracy: 93,
    zombieSpeedBase: 3.55,
    spawnIntervalSec: 1.72,
    maxActiveZombies: 8,
    smallChance: 0.28,
    bigChance: 0.3,
    rewardCoins: 400,
    accentHex: '#FB923C',
    badgeClass: 'border-orange-500/60 bg-orange-500/15 text-orange-300',
  },
  {
    id: 'impossible',
    label: 'Impossible',
    requiredWpm: 65,
    requiredAccuracy: 96,
    zombieSpeedBase: 4.25,
    spawnIntervalSec: 1.38,
    maxActiveZombies: 10,
    smallChance: 0.32,
    bigChance: 0.35,
    rewardCoins: 650,
    accentHex: '#F43F5E',
    badgeClass: 'border-rose-500/70 bg-rose-500/20 text-rose-300',
  },
];

/**
 * 4 Fully Unlocked Biome Maps — anyone can jump straight into any map!
 */
export const DEAD_HIGHWAY_MAPS: HighwayMapZone[] = [
  {
    id: 'highway',
    name: 'Highway',
    skyTopHex: 0x261d2e,
    fogHex: 0x5c362c,
    groundHex: 0x2c241d,
    roadTintHex: 0x202735,
    accentHex: '#F59E0B',
    mapX: 14,
    mapY: 56,
  },
  {
    id: 'forest',
    name: 'Forest',
    skyTopHex: 0x10211c,
    fogHex: 0x243b31,
    groundHex: 0x1b2b1e,
    roadTintHex: 0x2b2820,
    accentHex: '#34D399',
    mapX: 39,
    mapY: 54,
  },
  {
    id: 'desert',
    name: 'Desert',
    skyTopHex: 0x3b2416,
    fogHex: 0x87512b,
    groundHex: 0x7c502c,
    roadTintHex: 0x3d3328,
    accentHex: '#FB923C',
    mapX: 64,
    mapY: 56,
  },
  {
    id: 'ice',
    name: 'Ice',
    skyTopHex: 0x0d2138,
    fogHex: 0x6ba3c4,
    groundHex: 0xc2dced,
    roadTintHex: 0x3e5266,
    accentHex: '#38BDF8',
    mapX: 87,
    mapY: 54,
  },
];

export const ZOMBIE_WORDS_EASY = [
  'run', 'car', 'gun', 'fire', 'road', 'fast', 'stop', 'dead', 'shot', 'aim',
  'hit', 'burn', 'dark', 'dash', 'fuel', 'gate', 'head', 'lock', 'mile', 'pack',
  'race', 'safe', 'time', 'turn', 'wall', 'zone', 'bolt', 'dust', 'edge', 'grip',
  'ammo', 'back', 'camp', 'drop', 'exit', 'fear', 'gear', 'help', 'hold', 'iron',
  'jump', 'kill', 'lane', 'last', 'lead', 'loud', 'mark', 'mask', 'move', 'next',
  'open', 'path', 'rain', 'ride', 'rust', 'sand', 'save', 'slow', 'snow', 'tank',
];

export const ZOMBIE_WORDS_MED = [
  'bullet', 'zombie', 'bridge', 'escape', 'shadow', 'signal', 'hunter', 'danger',
  'reload', 'target', 'convoy', 'armor', 'engine', 'desert', 'impact', 'barrel',
  'hazard', 'runner', 'strike', 'siren', 'tunnel', 'flare', 'boost', 'shield',
  'medkit', 'grenade', 'forest', 'tarmac', 'brutal', 'glacier', 'bunker', 'canyon',
  'combat', 'crouch', 'driver', 'ember', 'frozen', 'gravel', 'helmet', 'ignite',
  'jungle', 'locker', 'marker', 'muzzle', 'oxygen', 'patrol', 'pistol', 'powder',
  'rescue', 'rocket', 'rubble', 'scout', 'sector', 'shell', 'smoke', 'sniper',
  'spark', 'sprint', 'supply', 'switch', 'threat', 'timber', 'winter', 'trigger',
];

export const ZOMBIE_WORDS_HARD = [
  'deadlock', 'checkpoint', 'headshot', 'crossfire', 'overdrive', 'barricade',
  'quarantine', 'survivor', 'armored', 'ammunition', 'explosion', 'scavenger',
  'aftermath', 'detonator', 'perimeter', 'evacuate', 'shotgun', 'minigun',
  'outbreak', 'blizzard', 'highway', 'blackout', 'roadblock', 'nightfall',
  'artillery', 'avalanche', 'blacksmith', 'breach', 'camouflage', 'casualty',
  'commander', 'compound', 'countdown', 'crosshair', 'demolition', 'deployment',
  'emergency', 'evacuation', 'extraction', 'firestorm', 'flashlight', 'fortress',
  'frostbite', 'generator', 'guardrail', 'helicopter', 'infestation', 'landmine',
  'magazine', 'merciless', 'nightmare', 'onslaught', 'outpost', 'overpass',
  'reckoning', 'reinforce', 'ricochet', 'sanctuary', 'suppressor', 'wasteland',
];

export function loadHighwaySave(): DeadHighwaySave {
  try {
    // Migrate coins/guns from v1 if present
    const raw =
      localStorage.getItem(DEAD_HIGHWAY_SAVE_KEY) ||
      localStorage.getItem('typekaro_dead_highway_save_v1');
    if (!raw) return { ...DEFAULT_HIGHWAY_SAVE };
    const parsed = JSON.parse(raw) as Partial<DeadHighwaySave>;
    const owned: HighwayGunId[] =
      Array.isArray(parsed.ownedGuns) && parsed.ownedGuns.length > 0
        ? (parsed.ownedGuns.filter((g) => HIGHWAY_GUNS.some((hg) => hg.id === g)) as HighwayGunId[])
        : ['pistol'];
    if (!owned.includes('pistol')) owned.unshift('pistol');
    const equipped =
      parsed.equippedGun && owned.includes(parsed.equippedGun) ? parsed.equippedGun : 'pistol';
    return {
      coins: Math.max(0, Number(parsed.coins) || 0),
      ownedGuns: owned,
      equippedGun: equipped,
      bombs: Math.max(0, Number(parsed.bombs) || 0),
      medkits: Math.max(0, Number(parsed.medkits) || 0),
    };
  } catch {
    return { ...DEFAULT_HIGHWAY_SAVE };
  }
}

export function persistHighwaySave(save: DeadHighwaySave): void {
  try {
    localStorage.setItem(DEAD_HIGHWAY_SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}
