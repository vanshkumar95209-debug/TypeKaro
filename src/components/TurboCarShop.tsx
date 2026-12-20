import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Check, Coins, Lock, ShoppingBag, X } from 'lucide-react';
import { CAR_PALETTES, type CarColor } from '../types/game';
import { RACE_CARS, RACE_CAR_LOOKUP, type RaceCarId } from '../lib/raceCarCatalog';
import { buildRaceCar3D } from '../lib/raceCarModels';
import { createContactShadowTexture, createStudioContext } from '../lib/threeEngine';

interface TurboCarShopProps {
  coins: number;
  ownedCars: RaceCarId[];
  equippedCar: RaceCarId;
  carColor: CarColor;
  onCarColorChange: (color: CarColor) => void;
  onBuyCar: (carId: RaceCarId) => void;
  onEquipCar: (carId: RaceCarId) => void;
  onClose: () => void;
}

export const TurboCarShop: React.FC<TurboCarShopProps> = ({
  coins,
  ownedCars,
  equippedCar,
  carColor,
  onCarColorChange,
  onBuyCar,
  onEquipCar,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<RaceCarId>(equippedCar);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const colorRef = useRef<CarColor>(carColor);
  const dragAngleRef = useRef<number>(0.65);
  const draggingRef = useRef(false);
  const lastXRef = useRef(0);

  const selectedCar = RACE_CAR_LOOKUP[selectedId];
  const isOwned = ownedCars.includes(selectedId);
  const isEquipped = equippedCar === selectedId;
  const canAfford = coins >= selectedCar.price;

  useEffect(() => {
    colorRef.current = carColor;
  }, [carColor]);

  // Mount live 3D rotating showroom turntable for selected car model
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const spec = RACE_CAR_LOOKUP[selectedId];
    const studio = createStudioContext(container, {
      backgroundColor: 0x090f1d,
      fogColor: 0x090f1d,
      fogDensity: 0.025,
      exposure: 1.24,
    });
    const { renderer, scene, isSoftwareGl } = studio;

    const initW = Math.max(280, container.clientWidth);
    const initH = Math.max(220, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.2, 80);
    camera.position.set(0, 2.35, 6.2);
    camera.lookAt(0, 0.55, 0);

    // 3-point luxury showroom lighting
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0f172a, 1.0);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff7ed, 2.8);
    key.position.set(6, 10, 8);
    if (!isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -5;
      key.shadow.camera.right = 5;
      key.shadow.camera.top = 5;
      key.shadow.camera.bottom = -5;
      key.shadow.bias = -0.0005;
    }
    scene.add(key);

    const rim = new THREE.DirectionalLight(new THREE.Color(spec.accentHex), 1.65);
    rim.position.set(-7, 4, -6);
    scene.add(rim);

    // Showroom Floor & Glossy Circular Turntable Plinth
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(18, 48),
      new THREE.MeshStandardMaterial({ color: 0x0a101d, roughness: 0.85, metalness: 0.15 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.14;
    floor.receiveShadow = true;
    scene.add(floor);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(3.15, 3.35, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: 0x131c2e, roughness: 0.28, metalness: 0.72 })
    );
    plinth.position.y = -0.07;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.16, 0.04, 10, 64),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(spec.accentHex) })
    );
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.01;
    scene.add(glowRing);

    const shadowTex = createContactShadowTexture();
    const palette = CAR_PALETTES[colorRef.current] || CAR_PALETTES.crimson;
    const carRig = buildRaceCar3D(
      selectedId,
      isOwned ? palette.body : spec.defaultBody,
      isOwned ? palette.stripe : spec.defaultStripe,
      shadowTex
    );
    const turntable = new THREE.Group();
    turntable.add(carRig.group);
    scene.add(turntable);

    let lastPal = colorRef.current;

    const handleResize = () => {
      const { width, height } = studio.resize();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const obs = new ResizeObserver(handleResize);
    obs.observe(container);

    studio.startLoop((dt) => {
      if (!draggingRef.current) {
        dragAngleRef.current += dt * 0.42;
      }
      turntable.rotation.y = THREE.MathUtils.damp(
        turntable.rotation.y,
        dragAngleRef.current,
        8,
        dt
      );
      if (isOwned && lastPal !== colorRef.current) {
        lastPal = colorRef.current;
        const p = CAR_PALETTES[lastPal];
        carRig.setColor(p.body, p.stripe);
      }
      for (const w of carRig.wheels) {
        w.rotation.x -= dt * 0.4;
      }
      renderer.render(scene, camera);
    });

    return () => {
      obs.disconnect();
      shadowTex.dispose();
      studio.dispose();
    };
  }, [selectedId, isOwned]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    lastXRef.current = e.clientX;
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - lastXRef.current;
    lastXRef.current = e.clientX;
    dragAngleRef.current += dx * 0.012;
  };
  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#050811]/90 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-2xl bg-[#0B0F17] border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800/80 bg-[#0E1422]">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#FB7185]" />
            <div>
              <h2 className="font-display text-lg font-bold text-white leading-tight">
                Car Showroom
              </h2>
              <p className="text-[11px] text-slate-400">
                1st Place Only: Beginner 100 · Intermediate 300 · Pro 500 coins
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B0F17] border border-amber-500/40 font-mono-tabular text-sm font-bold text-amber-400">
              <Coins className="w-4 h-4" />
              <span>{coins.toLocaleString()}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close car shop"
              className="p-2 rounded-lg bg-[#121826] border border-slate-700/80 hover:border-slate-500 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live 3D Showroom Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 overflow-y-auto">
          <div className="lg:col-span-7 flex flex-col gap-3">
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="relative w-full h-[250px] sm:h-[300px] rounded-xl overflow-hidden border border-slate-800 bg-[#090F1D] cursor-grab active:cursor-grabbing select-none"
            >
              <div ref={mountRef} className="w-full h-full" />
              <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#0B0F17]/85 border border-slate-700/70 text-[11px] font-medium text-slate-200">
                {selectedCar.category} · {selectedCar.topSpeedLabel}
              </div>
              <div className="pointer-events-none absolute bottom-2.5 right-3 text-[11px] text-slate-500">
                Drag to rotate 3D
              </div>
            </div>

            {/* Selected Car Info + Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#121826] border border-slate-800/80">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: selectedCar.accentHex }}
                  />
                  <h3 className="font-display text-lg font-bold text-white">
                    {selectedCar.name}
                  </h3>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xs text-slate-400">Paint:</span>
                  {(Object.keys(CAR_PALETTES) as CarColor[]).map((colorKey) => (
                    <button
                      key={colorKey}
                      type="button"
                      title={CAR_PALETTES[colorKey].label}
                      onClick={() => onCarColorChange(colorKey)}
                      className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                        carColor === colorKey
                          ? 'ring-2 ring-white scale-110'
                          : 'opacity-65 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: CAR_PALETTES[colorKey].body }}
                    />
                  ))}
                </div>
              </div>

              {isEquipped ? (
                <div className="px-4 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 text-sm font-semibold flex items-center gap-1.5">
                  <Check className="w-4 h-4" />
                  <span>Equipped</span>
                </div>
              ) : isOwned ? (
                <button
                  type="button"
                  onClick={() => onEquipCar(selectedCar.id)}
                  className="px-5 py-2 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Equip Car
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onBuyCar(selectedCar.id)}
                  className={`px-5 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
                    canAfford
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                      : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                  }`}
                >
                  {canAfford ? <Coins className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>
                    {canAfford
                      ? `Buy · ${selectedCar.price.toLocaleString()}`
                      : `Need ${(selectedCar.price - coins).toLocaleString()} more`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* 10-Car Collection Grid */}
          <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 max-h-[388px] overflow-y-auto pr-1">
            {RACE_CARS.map((car) => {
              const owned = ownedCars.includes(car.id);
              const eq = equippedCar === car.id;
              const active = selectedId === car.id;
              return (
                <button
                  key={car.id}
                  type="button"
                  onClick={() => setSelectedId(car.id)}
                  className={`text-left p-3 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                    active
                      ? 'bg-[#162033] border-slate-400'
                      : 'bg-[#0E1422] border-slate-800/80 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="w-8 h-3 rounded-full shrink-0 mt-1"
                      style={{
                        background: `linear-gradient(90deg, ${car.defaultBody} 65%, ${car.defaultStripe} 65%)`,
                      }}
                    />
                    {eq ? (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400">
                        Active
                      </span>
                    ) : owned ? (
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-300">
                        Owned
                      </span>
                    ) : (
                      <span className="text-[11px] font-mono-tabular font-bold text-amber-400 flex items-center gap-1">
                        <Coins className="w-3 h-3" />
                        {car.price}
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white truncate">{car.name}</div>
                    <div className="text-[10px] text-slate-400">{car.category}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
