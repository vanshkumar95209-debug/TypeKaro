import React, { useState } from 'react';
import { MeteorDefenseGame } from './MeteorDefenseGame';
import { NitroSprintGame } from './NitroSprintGame';
import { SkylineRunnerGame } from './SkylineRunnerGame';
import { ZombieSiegeGame } from './ZombieSiegeGame';
import type { Difficulty, GameMode } from '../types/game';

interface ArcadeHubProps {
  onArcadeComplete: (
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
  ) => Promise<void>;
}

type ArcadeSelection = 'meteor' | 'sprint' | 'runner' | 'siege';

const ARCADE_GAMES: { id: ArcadeSelection; title: string; image: string }[] = [
  {
    id: 'meteor',
    title: 'Meteor Defense',
    image: '/src/assets/images/arcade_meteor_defense_1796661341077.jpg',
  },
  {
    id: 'sprint',
    title: 'Nitro Sprint',
    image: '/src/assets/images/arcade_nitro_sprint_1796661341398.jpg',
  },
  {
    id: 'runner',
    title: 'Skyline Runner',
    image: '/src/assets/images/arcade_skyline_runner_1796704501217.jpg',
  },
  {
    id: 'siege',
    title: 'Zombie Siege',
    image: '/src/assets/images/arcade_zombie_siege_1796705718875.jpg',
  },
];

export const ArcadeHub: React.FC<ArcadeHubProps> = ({ onArcadeComplete }) => {
  const [selected, setSelected] = useState<ArcadeSelection>('meteor');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  return (
    <section className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {ARCADE_GAMES.map((game) => {
          const active = selected === game.id;
          return (
            <button
              key={game.id}
              type="button"
              onClick={() => setSelected(game.id)}
              className={`group text-left rounded-xl overflow-hidden border interactive-lift cursor-pointer bg-[#121826] ${
                active
                  ? 'border-[#E11D48] shadow-[0_8px_24px_rgba(225,29,72,0.18)]'
                  : 'border-slate-800/80 hover:border-slate-700'
              }`}
            >
              <div className="relative h-24 w-full overflow-hidden bg-slate-900">
                {!imgErrors[game.id] ? (
                  <img
                    src={game.image}
                    alt={game.title}
                    referrerPolicy="no-referrer"
                    onError={() => setImgErrors((prev) => ({ ...prev, [game.id]: true }))}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-slate-900 to-slate-800" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F17]/95 via-[#0B0F17]/35 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
                  <div className="font-display text-lg font-bold text-white truncate">
                    {game.title}
                  </div>
                  <span
                    className={`text-[11px] font-medium shrink-0 ${
                      active ? 'text-[#FB7185]' : 'text-slate-400'
                    }`}
                  >
                    {active ? 'Active' : 'Play'}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {selected === 'meteor' && (
        <MeteorDefenseGame onGameComplete={(res) => onArcadeComplete('meteor', res)} />
      )}
      {selected === 'sprint' && (
        <NitroSprintGame onGameComplete={(res) => onArcadeComplete('sprint', res)} />
      )}
      {selected === 'runner' && (
        <SkylineRunnerGame onGameComplete={(res) => onArcadeComplete('runner', res)} />
      )}
      {selected === 'siege' && (
        <ZombieSiegeGame onGameComplete={(res) => onArcadeComplete('siege', res)} />
      )}
    </section>
  );
};
