import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  buildBomb3D,
  buildSportsCar3D,
  createContactShadowTexture,
  createStudioContext,
  createTacticalGroundTexture,
  projectWorldToScreen,
} from '../lib/threeEngine';
import { CAR_PALETTES, type RoomPlayer } from '../types/game';

interface SparkBurst {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

// ---------- 1. FRIEND 3D TUG-OF-WAR ARENA ----------

interface TugOfWar3DStageProps {
  ropePos: number; // -100 (left crimson wins) .. +100 (right cobalt wins)
  isActive: boolean;
}

export const TugOfWar3DStage: React.FC<TugOfWar3DStageProps> = ({
  ropePos,
  isActive,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ ropePos, isActive });

  useEffect(() => {
    stateRef.current = { ropePos, isActive };
  }, [ropePos, isActive]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const studio = createStudioContext(container, {
      backgroundColor: 0x070b15,
      fogColor: 0x090f1f,
      fogDensity: 0.014,
      exposure: 1.18,
    });
    const { renderer, scene } = studio;

    let viewW = Math.max(300, container.clientWidth);
    let viewH = Math.max(200, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(46, viewW / viewH, 0.5, 140);
    camera.position.set(0, 6.6, 13.8);
    camera.lookAt(0, 1.0, 0);

    // Dual-team dramatic stadium lighting
    scene.add(new THREE.HemisphereLight(0x94a3b8, 0x0f172a, 0.9));

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 1.5);
    keyLight.position.set(0, 18, 12);
    if (!studio.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -16;
      keyLight.shadow.camera.right = 16;
      keyLight.shadow.camera.top = 10;
      keyLight.shadow.camera.bottom = -10;
    }
    scene.add(keyLight);

    const crimsonSpot = new THREE.PointLight(0xe11d48, 4.2, 24);
    crimsonSpot.position.set(-10, 4.5, 3);
    scene.add(crimsonSpot);

    const cobaltSpot = new THREE.PointLight(0x0284c7, 4.2, 24);
    cobaltSpot.position.set(10, 4.5, 3);
    scene.add(cobaltSpot);

    const knotLight = new THREE.PointLight(0xf59e0b, 3.2, 12);
    knotLight.position.set(0, 1.8, 0);
    scene.add(knotLight);

    // Metallic tactical arena floor
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const floorTex = createTacticalGroundTexture('#F59E0B', maxAniso);
    floorTex.repeat.set(10, 5);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 16),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.45,
        metalness: 0.42,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Left Crimson & Right Cobalt Victory End-Zones + Center Line
    const leftZone = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 12),
      new THREE.MeshBasicMaterial({ color: 0xe11d48, transparent: true, opacity: 0.22 })
    );
    leftZone.rotation.x = -Math.PI / 2;
    leftZone.position.set(-10.5, 0.02, 0);
    scene.add(leftZone);

    const rightZone = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 12),
      new THREE.MeshBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.22 })
    );
    rightZone.rotation.x = -Math.PI / 2;
    rightZone.position.set(10.5, 0.02, 0);
    scene.add(rightZone);

    const centerLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.04, 12),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.6,
      })
    );
    centerLine.position.set(0, 0.03, 0);
    scene.add(centerLine);

    // Arena back wall pylons
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.65,
      roughness: 0.4,
    });
    for (let px = -12; px <= 12; px += 4) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.2, 0.6), pylonMat);
      pylon.position.set(px, 2.1, -6.2);
      scene.add(pylon);
    }

    // Team Crimson Supercar (pulling LEFT -> facing -X) & Team Cobalt Supercar (pulling RIGHT -> facing +X)
    const shadowTex = createContactShadowTexture();
    const leftCar = buildSportsCar3D('#E11D48', '#FDA4AF', shadowTex);
    leftCar.group.rotation.y = Math.PI / 2; // nose points -X, exhaust points +X (toward center!)
    leftCar.group.position.set(-5.8, 0, 0);
    scene.add(leftCar.group);

    const rightCar = buildSportsCar3D('#0284C7', '#7DD3FC', shadowTex);
    rightCar.group.rotation.y = -Math.PI / 2; // nose points +X, exhaust points -X
    rightCar.group.position.set(5.8, 0, 0);
    scene.add(rightCar.group);

    // Taut Glowing 3D Energy Cable connecting the rear hitches of both cars
    const cableMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 7.6, 10), cableMat);
    cable.rotation.z = Math.PI / 2;
    cable.position.set(0, 0.52, 0);
    scene.add(cable);

    // Spinning 3D Golden Energy Knot
    const knotGroup = new THREE.Group();
    knotGroup.position.set(0, 0.65, 0);
    const knotCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      })
    );
    const knotRingA = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.06, 8, 22),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    const knotRingB = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.05, 8, 22),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    knotRingB.rotation.x = Math.PI / 2;
    knotGroup.add(knotCore, knotRingA, knotRingB);
    scene.add(knotGroup);

    let smoothPos = 0;
    let prevTarget = 0;
    let pullEnergyLeft = 0;
    let pullEnergyRight = 0;
    let sparks: SparkBurst[] = [];

    const emitSparks = (xPos: number, hex: number) => {
      const geo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
      for (let i = 0; i < 8; i++) {
        const mesh = new THREE.Mesh(
          geo.clone(),
          new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 1 })
        );
        mesh.position.set(xPos, 0.65, (Math.random() - 0.5) * 0.4);
        scene.add(mesh);
        sparks.push({
          mesh,
          vx: (Math.random() - 0.5) * 8,
          vy: 2.5 + Math.random() * 5,
          vz: (Math.random() - 0.5) * 6,
          life: 0.65 + Math.random() * 0.25,
        });
      }
      geo.dispose();
    };

    const handleResize = () => {
      const dims = studio.resize();
      viewW = dims.width;
      viewH = dims.height;
      camera.aspect = viewW / viewH;
      camera.updateProjectionMatrix();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    studio.startLoop((dt, elapsed) => {
      const { ropePos: targetRope, isActive: active } = stateRef.current;

      // Detect fresh pull surge from either team
      const delta = targetRope - prevTarget;
      if (Math.abs(delta) > 0.2) {
        if (delta < 0) {
          pullEnergyLeft = 1;
          emitSparks((smoothPos / 100) * 5.2, 0xfb7185);
        } else {
          pullEnergyRight = 1;
          emitSparks((smoothPos / 100) * 5.2, 0x38bdf8);
        }
        prevTarget = targetRope;
      }

      pullEnergyLeft = Math.max(0, pullEnergyLeft - dt * 2.6);
      pullEnergyRight = Math.max(0, pullEnergyRight - dt * 2.6);

      smoothPos += (targetRope - smoothPos) * Math.min(1, dt * 8);
      const offsetX = (smoothPos / 100) * 5.2;

      // Move knot, cable & both pulling supercars together
      knotGroup.position.x = offsetX;
      knotLight.position.x = offsetX;
      cable.position.x = offsetX;
      leftCar.group.position.x = offsetX - 5.6;
      rightCar.group.position.x = offsetX + 5.6;

      // Chassis strain & vibration during active tug-of-war
      const strain = active ? 0.05 : 0.01;
      leftCar.group.position.y = Math.abs(Math.sin(elapsed * 28)) * strain;
      rightCar.group.position.y = Math.abs(Math.cos(elapsed * 28)) * strain;

      // Spin wheels furiously in opposite pulling directions
      const baseWheelSpin = active ? 10 : 1.5;
      leftCar.wheels.forEach((w) => {
        w.rotation.x -= (baseWheelSpin + pullEnergyLeft * 20) * dt;
      });
      rightCar.wheels.forEach((w) => {
        w.rotation.x -= (baseWheelSpin + pullEnergyRight * 20) * dt;
      });

      // Nitro exhaust flames flare on team pulls
      const leftFlame = active ? 0.45 + pullEnergyLeft * 1.45 + Math.sin(elapsed * 42) * 0.14 : 0.15;
      const rightFlame = active ? 0.45 + pullEnergyRight * 1.45 + Math.cos(elapsed * 42) * 0.14 : 0.15;
      leftCar.flames.forEach((fl) => fl.scale.set(0.85, 0.85, Math.max(0.01, leftFlame)));
      rightCar.flames.forEach((fl) => fl.scale.set(0.85, 0.85, Math.max(0.01, rightFlame)));

      // Spin glowing energy knot
      knotCore.rotation.y += dt * (2.5 + (active ? 3 : 0));
      knotRingA.rotation.x += dt * 3.2;
      knotRingB.rotation.z -= dt * 2.8;

      // Camera subtly tracks the sliding battle center
      camera.position.x += (offsetX * 0.35 - camera.position.x) * Math.min(1, dt * 4);
      camera.lookAt(offsetX * 0.55, 0.9, 0);

      // Update spark bursts
      sparks = sparks.filter((sp) => {
        sp.life -= dt * 2.2;
        if (sp.life <= 0) {
          scene.remove(sp.mesh);
          sp.mesh.geometry.dispose();
          (sp.mesh.material as THREE.Material).dispose();
          return false;
        }
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.position.z += sp.vz * dt;
        sp.vy -= 14 * dt;
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, sp.life);
        return true;
      });

      renderer.render(scene, camera);
    });

    return () => {
      resizeObs.disconnect();
      sparks.forEach((sp) => {
        scene.remove(sp.mesh);
        sp.mesh.geometry.dispose();
        (sp.mesh.material as THREE.Material).dispose();
      });
      shadowTex.dispose();
      studio.dispose();
    };
  }, []);

  return (
    <div className="relative rounded-xl overflow-hidden border border-slate-800/80 bg-[#070B15]">
      <div ref={mountRef} className="w-full h-[220px] block" />
    </div>
  );
};

// ---------- 2. FRIEND 3D BOMB PASS COLOSSEUM ----------

interface BombPass3DStageProps {
  players: RoomPlayer[];
  myId: string;
  bombHolderId?: string | null;
  bombFusePct: number;
  isActive: boolean;
  boomFlash: boolean;
}

interface PodRig {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  bustMat: THREE.MeshPhysicalMaterial;
  angle: number;
  worldPos: THREE.Vector3;
}

export const BombPass3DStage: React.FC<BombPass3DStageProps> = ({
  players,
  myId,
  bombHolderId,
  bombFusePct,
  isActive,
  boomFlash,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const stateRef = useRef({ players, myId, bombHolderId, bombFusePct, isActive, boomFlash });

  useEffect(() => {
    stateRef.current = { players, myId, bombHolderId, bombFusePct, isActive, boomFlash };
  }, [players, myId, bombHolderId, bombFusePct, isActive, boomFlash]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const studio = createStudioContext(container, {
      backgroundColor: 0x070a13,
      fogColor: 0x090e1d,
      fogDensity: 0.015,
      exposure: 1.2,
    });
    const { renderer, scene } = studio;

    let viewW = Math.max(300, container.clientWidth);
    let viewH = Math.max(220, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(46, viewW / viewH, 0.5, 120);
    camera.position.set(0, 8.6, 11.4);
    camera.lookAt(0, 0.8, 0.2);

    // Colosseum lighting
    scene.add(new THREE.HemisphereLight(0x93c5fd, 0x111827, 0.95));
    const keyLight = new THREE.DirectionalLight(0xfef3c7, 1.6);
    keyLight.position.set(6, 16, 10);
    if (!studio.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
    }
    scene.add(keyLight);

    const dangerLight = new THREE.PointLight(0xe11d48, 2.5, 16);
    dangerLight.position.set(0, 3.2, 0);
    scene.add(dangerLight);

    // Circular 3D Arena Platform
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const deckTex = createTacticalGroundTexture('#E11D48', maxAniso);
    deckTex.repeat.set(4, 4);

    const platform = new THREE.Mesh(
      new THREE.CylinderGeometry(6.4, 7.1, 0.7, 32),
      new THREE.MeshStandardMaterial({
        map: deckTex,
        roughness: 0.42,
        metalness: 0.48,
      })
    );
    platform.position.y = -0.35;
    platform.receiveShadow = true;
    scene.add(platform);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.45, 0.09, 8, 48),
      new THREE.MeshStandardMaterial({
        color: 0xe11d48,
        emissive: 0xe11d48,
        emissiveIntensity: 1.6,
      })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.04;
    scene.add(outerRing);

    const centerEmblem = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.35, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
      })
    );
    centerEmblem.rotation.x = -Math.PI / 2;
    centerEmblem.position.y = 0.02;
    scene.add(centerEmblem);

    // Pre-build 4 Player Pedestal Slots around the colosseum ring
    const podSlots: PodRig[] = [];
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.65,
      roughness: 0.35,
    });

    for (let i = 0; i < 4; i++) {
      const grp = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.25, 0.42, 16), baseMat);
      base.position.y = 0.21;
      base.castShadow = true;
      base.receiveShadow = true;
      grp.add(base);

      const bustMat = new THREE.MeshPhysicalMaterial({
        color: 0xe11d48,
        metalness: 0.55,
        roughness: 0.25,
        clearcoat: 0.8,
      });
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 0.95, 12), bustMat);
      torso.position.y = 0.9;
      torso.castShadow = true;
      grp.add(torso);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), bustMat);
      head.position.y = 1.62;
      head.castShadow = true;
      grp.add(head);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.22, 1.48, 24), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      grp.add(ring);

      grp.visible = false;
      scene.add(grp);
      podSlots.push({ group: grp, ringMat, bustMat, angle: 0, worldPos: new THREE.Vector3() });
    }

    // 3D Flying Time Bomb
    const bomb = buildBomb3D();
    bomb.group.position.set(0, 2.3, 0);
    scene.add(bomb.group);

    // Explosion Shockwave Sphere (hidden unless boomFlash triggers)
    const boomMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0,
      wireframe: false,
    });
    const boomSphere = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 14), boomMat);
    boomSphere.visible = false;
    scene.add(boomSphere);

    let prevHolderId: string | null | undefined = undefined;
    let bombFrom = new THREE.Vector3(0, 2.3, 0);
    let bombTo = new THREE.Vector3(0, 2.3, 0);
    let lobT = 1;
    let boomAnim = 0;
    let prevBoom = false;
    let shakeAmt = 0;

    const handleResize = () => {
      const dims = studio.resize();
      viewW = dims.width;
      viewH = dims.height;
      camera.aspect = viewW / viewH;
      camera.updateProjectionMatrix();
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    const projVec = new THREE.Vector3();

    studio.startLoop((dt, elapsed) => {
      const { players: list, bombHolderId: holderId, bombFusePct: fusePct, isActive: active, boomFlash: boom } =
        stateRef.current;

      // Arrange active player pedestals evenly around the ring
      const count = Math.min(4, list.length);
      let holderPos: THREE.Vector3 | null = null;

      for (let i = 0; i < 4; i++) {
        const slot = podSlots[i];
        if (i >= count) {
          slot.group.visible = false;
          continue;
        }
        const p = list[i];
        slot.group.visible = true;
        // Start from front-left / evenly spaced so pods look balanced in front of camera
        const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.PI * 0.25;
        const radius = count <= 2 ? 3.8 : 4.2;
        const px = Math.cos(ang) * radius;
        const pz = Math.sin(ang) * radius;
        slot.group.position.set(px, 0, pz);
        slot.worldPos.set(px, 2.75, pz);

        const hex = CAR_PALETTES[p.carColor]?.body || '#E11D48';
        const isHolder = active && p.id === holderId;

        if (p.eliminated) {
          slot.bustMat.color.setHex(0x334155);
          slot.bustMat.emissive.setHex(0x000000);
          slot.ringMat.color.setHex(0x334155);
          slot.ringMat.opacity = 0.25;
          slot.group.scale.y = 0.72;
        } else {
          slot.bustMat.color.set(hex);
          slot.bustMat.emissive.set(isHolder ? '#E11D48' : '#000000');
          slot.bustMat.emissiveIntensity = isHolder ? 0.55 + Math.sin(elapsed * 14) * 0.3 : 0;
          slot.ringMat.color.set(isHolder ? '#F59E0B' : hex);
          slot.ringMat.opacity = isHolder ? 0.95 : 0.65;
          slot.group.scale.y = 1;
        }

        if (isHolder) {
          holderPos = new THREE.Vector3(px, 2.85, pz);
        }
      }

      // Detect bomb pass -> launch smooth parabolic 3D lob!
      const nextTarget = holderPos || new THREE.Vector3(0, 2.2, 0);
      if (holderId !== prevHolderId) {
        bombFrom.copy(bomb.group.position);
        bombTo.copy(nextTarget);
        lobT = 0;
        prevHolderId = holderId;
      } else {
        bombTo.copy(nextTarget);
      }

      if (lobT < 1) {
        lobT = Math.min(1, lobT + dt * 3.4);
        const arc = Math.sin(lobT * Math.PI) * 2.9;
        bomb.group.position.lerpVectors(bombFrom, bombTo, lobT);
        bomb.group.position.y += arc;
      } else {
        bomb.group.position.copy(bombTo);
        bomb.group.position.y += Math.sin(elapsed * 4.5) * 0.16;
      }

      // Fuse pulse speed intensifies dramatically as fusePct approaches 0!
      const urgency = active ? 1 - Math.max(0, Math.min(1, fusePct / 100)) : 0.1;
      const pulseSpeed = 5 + urgency * 26;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * pulseSpeed);

      bomb.group.rotation.y += dt * (1.8 + urgency * 5);
      bomb.group.scale.setScalar(1 + pulse * (0.06 + urgency * 0.16));
      bomb.coreMat.emissiveIntensity = 1.4 + pulse * (2.0 + urgency * 3.0);
      bomb.sparkMesh.scale.setScalar(0.75 + pulse * 0.9);
      bomb.sparkLight.intensity = 2.0 + pulse * 5.0;
      dangerLight.position.set(bomb.group.position.x, bomb.group.position.y + 0.8, bomb.group.position.z);
      dangerLight.intensity = 2.0 + pulse * 3.5;

      // Trigger 3D explosion shockwave on boomFlash
      if (boom && !prevBoom) {
        boomAnim = 1;
        shakeAmt = 1.4;
        boomSphere.position.copy(bomb.group.position);
        boomSphere.visible = true;
      }
      prevBoom = boom;

      if (boomAnim > 0) {
        boomAnim = Math.max(0, boomAnim - dt * 2.2);
        const rad = 0.8 + (1 - boomAnim) * 5.5;
        boomSphere.scale.setScalar(rad);
        boomMat.opacity = boomAnim * 0.65;
        if (boomAnim <= 0.01) boomSphere.visible = false;
      }

      shakeAmt = Math.max(0, shakeAmt - dt * 4.5);
      const sx = shakeAmt > 0.05 ? (Math.random() - 0.5) * shakeAmt * 0.55 : 0;
      const sy = shakeAmt > 0.05 ? (Math.random() - 0.5) * shakeAmt * 0.45 : 0;
      camera.position.set(Math.sin(elapsed * 0.35) * 0.8 + sx, 8.6 + sy, 11.4);
      camera.lookAt(0, 0.8, 0.2);

      renderer.render(scene, camera);

      // Project crisp player labels above each 3D pedestal
      for (let i = 0; i < count; i++) {
        const p = list[i];
        const el = labelElsRef.current.get(p.id);
        if (!el) continue;
        projVec.copy(podSlots[i].worldPos);
        projVec.y = 2.45;
        const sc = projectWorldToScreen(projVec, camera, viewW, viewH);
        if (!sc.visible) {
          el.style.opacity = '0';
        } else {
          const cx = Math.max(52, Math.min(viewW - 52, sc.x));
          const cy = Math.max(18, Math.min(viewH - 18, sc.y));
          el.style.opacity = '1';
          el.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%, -50%)`;
        }
      }
    });

    return () => {
      resizeObs.disconnect();
      studio.dispose();
    };
  }, []);

  return (
    <div className="relative rounded-xl overflow-hidden border border-slate-800/80 bg-[#070A13]">
      <div ref={mountRef} className="w-full h-[230px] block" />

      {/* Projected 3D Player Pedestal Labels */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {players.slice(0, 4).map((p) => {
          const hasBomb = isActive && bombHolderId === p.id;
          return (
            <div
              key={p.id}
              ref={(el) => {
                if (el) labelElsRef.current.set(p.id, el);
                else labelElsRef.current.delete(p.id);
              }}
              style={{ opacity: 0, willChange: 'transform' }}
              className={`absolute top-0 left-0 px-2.5 py-0.5 rounded font-mono text-[11px] font-bold border whitespace-nowrap ${
                p.eliminated
                  ? 'bg-[#0B0F17]/75 border-slate-700 text-slate-500 line-through'
                  : hasBomb
                    ? 'bg-[#0B0F17]/95 border-amber-400 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.4)]'
                    : 'bg-[#0B0F17]/88 border-slate-700 text-slate-200'
              }`}
            >
              {p.name}
              {p.id === myId ? ' (You)' : ''}
            </div>
          );
        })}
      </div>
    </div>
  );
};
