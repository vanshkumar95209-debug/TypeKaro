import type { Difficulty } from '../types/game';

export type RaceCarId =
  | 'apex_gt'
  | 'muscle_v8'
  | 'rally_rs'
  | 'drift_jdm'
  | 'truck_titan'
  | 'cyber_wedge'
  | 'lemans_lmp'
  | 'f1_aero'
  | 'hyper_jet'
  | 'solar_omega';

export interface RaceCarSpec {
  id: RaceCarId;
  name: string;
  category: string;
  price: number;
  defaultBody: string;
  defaultStripe: string;
  accentHex: string;
  underglowHex?: number;
  topSpeedLabel: string;
}

export const FIRST_PLACE_COINS: Record<Difficulty, number> = {
  beginner: 100,
  intermediate: 300,
  pro: 500,
};

export const RACE_CARS: RaceCarSpec[] = [
  {
    id: 'apex_gt',
    name: 'Apex GT-R',
    category: 'Street GT',
    price: 0,
    defaultBody: '#E11D48',
    defaultStripe: '#F8FAFC',
    accentHex: '#FB7185',
    topSpeedLabel: '305 km/h',
  },
  {
    id: 'muscle_v8',
    name: 'Viper Muscle V8',
    category: 'Muscle',
    price: 500,
    defaultBody: '#F59E0B',
    defaultStripe: '#0F172A',
    accentHex: '#FBBF24',
    topSpeedLabel: '312 km/h',
  },
  {
    id: 'rally_rs',
    name: 'Alpine Rally RS',
    category: 'Rally',
    price: 1000,
    defaultBody: '#2563EB',
    defaultStripe: '#FACC15',
    accentHex: '#60A5FA',
    topSpeedLabel: '318 km/h',
  },
  {
    id: 'drift_jdm',
    name: 'Kyoto Drift Spec',
    category: 'Drift',
    price: 1500,
    defaultBody: '#EC4899',
    defaultStripe: '#22D3EE',
    accentHex: '#F472B6',
    underglowHex: 0x22d3ee,
    topSpeedLabel: '324 km/h',
  },
  {
    id: 'truck_titan',
    name: 'Dakar Titan',
    category: 'Trophy Truck',
    price: 2000,
    defaultBody: '#EA580C',
    defaultStripe: '#F8FAFC',
    accentHex: '#FB923C',
    topSpeedLabel: '328 km/h',
  },
  {
    id: 'cyber_wedge',
    name: 'Neon Cyber Wedge',
    category: 'Concept',
    price: 2500,
    defaultBody: '#1E293B',
    defaultStripe: '#38BDF8',
    accentHex: '#38BDF8',
    underglowHex: 0x38bdf8,
    topSpeedLabel: '332 km/h',
  },
  {
    id: 'lemans_lmp',
    name: 'Valkyrie LMP1',
    category: 'Prototype',
    price: 3000,
    defaultBody: '#10B981',
    defaultStripe: '#F8FAFC',
    accentHex: '#34D399',
    underglowHex: 0x10b981,
    topSpeedLabel: '336 km/h',
  },
  {
    id: 'f1_aero',
    name: 'Formula X1',
    category: 'Open-Wheel',
    price: 3500,
    defaultBody: '#DC2626',
    defaultStripe: '#FDE047',
    accentHex: '#F87171',
    topSpeedLabel: '340 km/h',
  },
  {
    id: 'hyper_jet',
    name: 'Vortex Hyperion',
    category: 'Hypercar',
    price: 4000,
    defaultBody: '#7C3AED',
    defaultStripe: '#22D3EE',
    accentHex: '#A78BFA',
    underglowHex: 0xa855f7,
    topSpeedLabel: '345 km/h',
  },
  {
    id: 'solar_omega',
    name: 'Omega Phantom',
    category: 'Stealth Hyper',
    price: 4500,
    defaultBody: '#0F172A',
    defaultStripe: '#F59E0B',
    accentHex: '#FBBF24',
    underglowHex: 0xf59e0b,
    topSpeedLabel: '355 km/h',
  },
];

export const RACE_CAR_LOOKUP: Record<RaceCarId, RaceCarSpec> = RACE_CARS.reduce(
  (acc, c) => {
    acc[c.id] = c;
    return acc;
  },
  {} as Record<RaceCarId, RaceCarSpec>
);

export interface TurboGarageSave {
  coins: number;
  ownedCars: RaceCarId[];
  equippedCar: RaceCarId;
}

const STORAGE_KEY = 'typekaro_turbo_garage_v1';

const DEFAULT_SAVE: TurboGarageSave = {
  coins: 0,
  ownedCars: ['apex_gt'],
  equippedCar: 'apex_gt',
};

export function loadTurboGarage(): TurboGarageSave {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, ownedCars: ['apex_gt'] };
    const parsed = JSON.parse(raw) as Partial<TurboGarageSave>;
    const validIds = new Set<string>(RACE_CARS.map((c) => c.id));
    const owned: RaceCarId[] = Array.isArray(parsed.ownedCars)
      ? (parsed.ownedCars.filter((id): id is RaceCarId => typeof id === 'string' && validIds.has(id)))
      : ['apex_gt'];
    if (!owned.includes('apex_gt')) owned.unshift('apex_gt');
    const equipped: RaceCarId =
      parsed.equippedCar && owned.includes(parsed.equippedCar) ? parsed.equippedCar : 'apex_gt';
    return {
      coins: typeof parsed.coins === 'number' && Number.isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 0,
      ownedCars: Array.from(new Set(owned)),
      equippedCar: equipped,
    };
  } catch {
    return { ...DEFAULT_SAVE, ownedCars: ['apex_gt'] };
  }
}

export function saveTurboGarage(save: TurboGarageSave): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}
