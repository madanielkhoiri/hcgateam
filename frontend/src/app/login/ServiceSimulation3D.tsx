'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, RoundedBox, useAnimations, useFBX, useGLTF } from '@react-three/drei';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const skin = '#e7a77d';
const dark = '#17304f';

function AnimatedCharacter({
  url,
  animation,
  position,
  rotation = [0, 0, 0],
  scale = .005,
  movingRef,
  role,
  loopOnce = false,
  pose,
  heldTool = false,
}: {
  url: string;
  animation: string;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  movingRef?: React.RefObject<THREE.Group | null>;
  role: 'hc' | 'employee' | 'technician';
  loopOnce?: boolean;
  pose?: 'seated';
  heldTool?: boolean;
}) {
  const source = useFBX(url);
  const character = useMemo(() => clone(source), [source]);
  const ownRef = useRef<THREE.Group>(null);
  const targetRef = movingRef ?? ownRef;
  const { actions } = useAnimations(source.animations, character);

  useEffect(() => {
    const palettes = {
      hc: { shirt: '#1769d2', pants: '#17304f', accent: '#f5f9ff', headwear: '#1769d2' },
      employee: { shirt: '#f4f7fb', pants: '#263d5c', accent: '#55708d', headwear: '#263d5c' },
      technician: { shirt: '#13845d', pants: '#173f35', accent: '#f2b43f', headwear: '#f2b43f' },
    }[role];
    character.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        const recolor = (sourceMaterial: THREE.Material) => {
          const material = sourceMaterial.clone() as THREE.MeshStandardMaterial;
          const name = material.name.toLowerCase();
          if (name.includes('skin') || name.includes('face')) material.color.set('#e8a77d');
          else if (name.includes('hair')) material.color.set('#332017');
          else if (name.includes('pants') || name.includes('belt') || name.includes('black')) material.color.set(palettes.pants);
          else if (name.includes('hat')) material.color.set(palettes.headwear);
          else if (name.includes('shirt') || name.includes('vest')) material.color.set(palettes.shirt);
          else material.color.set(palettes.accent);
          material.roughness = .72;
          material.metalness = 0;
          material.needsUpdate = true;
          return material;
        };
        child.material = Array.isArray(child.material)
          ? child.material.map(recolor)
          : recolor(child.material);
      }
    });
    if (pose === 'seated') {
      const upperLegL = character.getObjectByName('UpperLegL');
      const upperLegR = character.getObjectByName('UpperLegR');
      const lowerLegL = character.getObjectByName('LowerLegL');
      const lowerLegR = character.getObjectByName('LowerLegR');
      const upperArmL = character.getObjectByName('UpperArmL');
      const upperArmR = character.getObjectByName('UpperArmR');
      if (upperLegL) upperLegL.rotation.x = -1.42;
      if (upperLegR) upperLegR.rotation.x = -1.42;
      if (lowerLegL) lowerLegL.rotation.x = 1.42;
      if (lowerLegR) lowerLegR.rotation.x = 1.42;
      if (upperArmL) upperArmL.rotation.z = -.22;
      if (upperArmR) upperArmR.rotation.z = .22;
    }
    if (heldTool && !character.getObjectByName('service-tool')) {
      const fist = character.getObjectByName('FistR');
      if (fist) {
        const serviceTool = new THREE.Group();
        serviceTool.name = 'service-tool';
        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(2.2, 2.2, 34, 10),
          new THREE.MeshStandardMaterial({ color: '#667788', metalness: .65, roughness: .28 }),
        );
        const handle = new THREE.Mesh(
          new THREE.BoxGeometry(11, 5, 5),
          new THREE.MeshStandardMaterial({ color: '#f0a11d' }),
        );
        handle.position.y = 16;
        serviceTool.add(shaft, handle);
        serviceTool.position.set(0, -13, 3);
        serviceTool.rotation.z = -.55;
        serviceTool.scale.setScalar(.018);
        fist.add(serviceTool);
      }
    }
    const selected = pose ? undefined : Object.entries(actions).find(([name]) => name.includes(animation))?.[1];
    if (selected && loopOnce) {
      selected.setLoop(THREE.LoopOnce, 1);
      selected.clampWhenFinished = true;
    }
    selected?.reset().fadeIn(.2).play();
    return () => { selected?.fadeOut(.15); };
  }, [actions, animation, character, heldTool, loopOnce, pose]);

  return <group ref={targetRef} position={position} rotation={rotation} scale={scale}><primitive object={character} /></group>;
}

function Person({
  position,
  shirt,
  scale = 1,
  typing = false,
  repairing = false,
  seated = false,
  rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  shirt: string;
  scale?: number;
  typing?: boolean;
  repairing?: boolean;
  seated?: boolean;
  rotation?: [number, number, number];
}) {
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (typing) {
      if (leftArm.current) leftArm.current.rotation.x = -1.02 + Math.sin(t * 10) * .12;
      if (rightArm.current) rightArm.current.rotation.x = -1.02 + Math.sin(t * 10 + 2) * .12;
    }
    if (repairing) {
      if (rightArm.current) rightArm.current.rotation.z = -.42 + Math.sin(t * 5.5) * .48;
      if (leftArm.current) leftArm.current.rotation.x = -.55 + Math.sin(t * 3) * .12;
      if (body.current) body.current.rotation.z = -.08 + Math.sin(t * 2) * .025;
    }
  });

  return (
    <group ref={body} position={position} scale={scale} rotation={rotation}>
      <mesh position={[0, 1.35, 0]} castShadow><sphereGeometry args={[.28, 20, 20]} /><meshStandardMaterial color={skin} /></mesh>
      <mesh position={[0, 1.55, -.02]} castShadow><sphereGeometry args={[.29, 20, 20, 0, Math.PI * 2, 0, 1.5]} /><meshStandardMaterial color={dark} /></mesh>
      <RoundedBox position={[0, .75, 0]} args={[.62, .9, .36]} radius={.12} castShadow><meshStandardMaterial color={shirt} /></RoundedBox>
      <group ref={leftArm} position={[-.38, 1.03, 0]} rotation={[typing ? -1 : -.15, 0, .15]}>
        <mesh position={[0, -.35, 0]} castShadow><cylinderGeometry args={[.1, .1, .62, 14]} /><meshStandardMaterial color={shirt} /></mesh>
        <mesh position={[0, -.7, 0]} castShadow><sphereGeometry args={[.11, 14, 14]} /><meshStandardMaterial color={skin} /></mesh>
      </group>
      <group ref={rightArm} position={[.38, 1.03, 0]} rotation={[typing ? -1 : -.15, 0, repairing ? -.4 : -.15]}>
        <mesh position={[0, -.35, 0]} castShadow><cylinderGeometry args={[.1, .1, .62, 14]} /><meshStandardMaterial color={shirt} /></mesh>
        <mesh position={[0, -.7, 0]} castShadow><sphereGeometry args={[.11, 14, 14]} /><meshStandardMaterial color={skin} /></mesh>
        {repairing && <mesh position={[.03, -.86, 0]} rotation={[0, 0, .65]}><boxGeometry args={[.08, .5, .08]} /><meshStandardMaterial color="#cbd4df" metalness={.65} /></mesh>}
      </group>
      {seated ? <>
        <group position={[-.2,.34,0]} rotation={[Math.PI / 2,0,0]}><mesh position={[0,-.25,0]} castShadow><cylinderGeometry args={[.12,.12,.5,14]} /><meshStandardMaterial color={dark} /></mesh></group>
        <group position={[-.2,.08,.25]} rotation={[0,0,0]}><mesh position={[0,-.25,0]} castShadow><cylinderGeometry args={[.12,.12,.5,14]} /><meshStandardMaterial color={dark} /></mesh></group>
        <group position={ [.2,.34,0]} rotation={[Math.PI / 2,0,0]}><mesh position={[0,-.25,0]} castShadow><cylinderGeometry args={[.12,.12,.5,14]} /><meshStandardMaterial color={dark} /></mesh></group>
        <group position={ [.2,.08,.25]} rotation={[0,0,0]}><mesh position={[0,-.25,0]} castShadow><cylinderGeometry args={[.12,.12,.5,14]} /><meshStandardMaterial color={dark} /></mesh></group>
      </> : <>
        <mesh position={[-.2, .02, 0]} castShadow><cylinderGeometry args={[.12, .12, .78, 14]} /><meshStandardMaterial color={dark} /></mesh>
        <mesh position={[.2, .02, 0]} castShadow><cylinderGeometry args={[.12, .12, .78, 14]} /><meshStandardMaterial color={dark} /></mesh>
      </>}
    </group>
  );
}

function HCScene() {
  return (
    <group position={[1.15, 2.12, 0]} scale={1.02}>
      <RoundedBox args={[4.4, .08, 1.55]} position={[.25, -.94, -.16]} radius={.08} receiveShadow><meshStandardMaterial color="#eaf3ff" /></RoundedBox>
      <mesh position={[-1.62, .15, -.52]}><boxGeometry args={[.65, 1.72, .08]} /><meshStandardMaterial color="#d7e9ff" /></mesh>
      <mesh position={[-1.62, .18, -.46]}><planeGeometry args={[.42, .5]} /><meshStandardMaterial color="#1b73df" /></mesh>
      <RoundedBox args={[1.55, .12, .84]} position={[.05, -.25, .12]} radius={.08} castShadow><meshStandardMaterial color="#edf3fb" /></RoundedBox>
      {[-.57,.57].map((x) => <mesh key={x} position={[x,-.63,.12]} castShadow><boxGeometry args={[.1,.72,.1]} /><meshStandardMaterial color="#7890aa" /></mesh>)}
      <RoundedBox args={[.54,.1,.54]} position={[-.9,-.73,.2]} radius={.05} castShadow><meshStandardMaterial color="#1f72d6" /></RoundedBox>
      <RoundedBox args={[.54,.1,.54]} position={[1.02,-.73,.2]} radius={.05} castShadow><meshStandardMaterial color="#8ea3ba" /></RoundedBox>
      <RoundedBox args={[.54,.62,.1]} position={[-.9,-.45,-.02]} radius={.05} castShadow><meshStandardMaterial color="#1f72d6" /></RoundedBox>
      <RoundedBox args={[.54,.62,.1]} position={[1.02,-.45,-.02]} radius={.05} castShadow><meshStandardMaterial color="#8ea3ba" /></RoundedBox>
      <RoundedBox args={[.62, .45, .05]} position={[-.12, .12, .02]} radius={.05}><meshStandardMaterial color="#4b6079" /></RoundedBox>
      <Person seated typing shirt="#1769d2" position={[-.9,-.82,.18]} rotation={[0,.72,0]} scale={.72} />
      <Person seated shirt="#f4f7fb" position={[1.02,-.82,.18]} rotation={[0,-.72,0]} scale={.72} />
    </group>
  );
}

function GAScene() {
  const fan = useRef<THREE.Mesh>(null);
  const spark = useRef<THREE.PointLight>(null);
  useFrame(({ clock }, delta) => {
    if (fan.current) fan.current.rotation.z -= delta * 5;
    if (spark.current) spark.current.intensity = Math.sin(clock.elapsedTime * 8) > .72 ? 4 : 0;
  });
  return (
    <group position={[1.25, -.02, 0]} scale={.96}>
      <RoundedBox args={[4.4, .08, 1.55]} position={[.05, -.95, -.18]} radius={.08} receiveShadow><meshStandardMaterial color="#e8f7ef" /></RoundedBox>
      <RoundedBox args={[2.35, 1.9, .22]} position={[.35, .12, -.36]} radius={.13} castShadow><meshStandardMaterial color="#e2e8e5" /></RoundedBox>
      <RoundedBox args={[1.5, .48, .4]} position={[.36, .72, .02]} radius={.12} castShadow><meshStandardMaterial color="#f8fbfa" /></RoundedBox>
      {[-.38,-.18,.02,.22,.42].map((x) => <mesh key={x} position={[x + .34,.64,.23]} rotation={[.16,0,0]}><boxGeometry args={[.13,.025,.32]} /><meshStandardMaterial color="#9caaa3" /></mesh>)}
      <mesh position={[1.08, -.12, .03]} castShadow><boxGeometry args={[.82, .82, .32]} /><meshStandardMaterial color="#f7faf8" /></mesh>
      <mesh ref={fan} position={[1.08, -.12, .22]} rotation={[Math.PI/2,0,0]}><cylinderGeometry args={[.29, .29, .05, 7]} /><meshStandardMaterial color="#4f675b" /></mesh>
      <mesh position={[-.17,.3,.22]} rotation={[0,0,Math.PI/2]}><cylinderGeometry args={[.035,.035,.52,10]} /><meshStandardMaterial color="#d07d35" metalness={.45} /></mesh>
      <mesh position={[-.42,.02,.22]}><cylinderGeometry args={[.035,.035,.6,10]} /><meshStandardMaterial color="#d07d35" metalness={.45} /></mesh>
      <RoundedBox args={[.48,.62,.08]} position={[-.15,.04,.27]} radius={.035}><meshStandardMaterial color="#344d45" /></RoundedBox>
      <mesh position={[-.25,.12,.32]} rotation={[0,0,-.25]}><cylinderGeometry args={[.018,.018,.42,8]} /><meshStandardMaterial color="#e45745" /></mesh>
      <mesh position={[-.05,.11,.33]} rotation={[0,0,.28]}><cylinderGeometry args={[.018,.018,.42,8]} /><meshStandardMaterial color="#2878df" /></mesh>
      <mesh position={[-.15,-.12,.34]}><boxGeometry args={[.22,.08,.04]} /><meshStandardMaterial color="#f0b429" emissive="#d98700" emissiveIntensity={.6} /></mesh>
      <Person repairing shirt="#13845d" position={[-.72,-.82,.48]} rotation={[0,-1.38,0]} scale={.72} />
      <pointLight ref={spark} position={[-.22,.08,.7]} color="#ffb329" intensity={0} distance={1.1} />
      <pointLight position={[-.12, .56, .8]} color="#ffd463" intensity={1.5} distance={2.2} />
    </group>
  );
}

function Excavator() {
  const model = useGLTF('/models/login/excavator.glb');
  const excavator = useMemo(() => clone(model.scene), [model.scene]);
  const boom = useMemo(() => excavator.getObjectByName('boom'), [excavator]);
  const bucket = useMemo(() => excavator.getObjectByName('bucket'), [excavator]);
  useEffect(() => {
    excavator.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        const tint = (sourceMaterial: THREE.Material) => {
          const material = sourceMaterial.clone() as THREE.MeshStandardMaterial;
          const name = material.name.toLowerCase();
          if (name.includes('yellow') || name.includes('paint')) material.color.set('#f2a000');
          if (name.includes('orange')) material.color.set('#f06f00');
          if (name.includes('charcoal')) material.color.set('#27313b');
          if (name.includes('steel')) material.color.set('#687684');
          material.roughness = .62;
          material.needsUpdate = true;
          return material;
        };
        child.material = Array.isArray(child.material) ? child.material.map(tint) : tint(child.material);
      }
    });
  }, [excavator]);
  useFrame(({ clock }) => {
    const cycle = (clock.elapsedTime % 6) / 6;
    const dig = (1 - Math.cos(cycle * Math.PI * 2)) / 2;
    if (boom) boom.rotation.x = -.56 * dig;
    if (bucket) bucket.rotation.x = .95 * (1 - dig);
  });
  return <primitive object={excavator} position={[1.42, -1.15, .22]} rotation={[0, -Math.PI / 2, 0]} scale={.43} />;
}

function SandTransferCycle() {
  const sourceSand = useRef<THREE.Mesh>(null);
  const truckSand = useRef<THREE.Mesh>(null);
  const carriedSand = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const phase = (clock.elapsedTime % 8) / 8;
    // Timbunan turun ketika digali, muatan dump truck naik setelah bucket menumpahkan pasir.
    const removed = THREE.MathUtils.smoothstep(phase, .08, .48);
    const loaded = THREE.MathUtils.smoothstep(phase, .48, .68);
    if (sourceSand.current) {
      sourceSand.current.scale.set(1 - removed * .32, 1 - removed * .62, 1 - removed * .25);
    }
    if (truckSand.current) {
      truckSand.current.scale.set(1, .12 + loaded * .88, 1);
      truckSand.current.position.y = -.91 + loaded * .12;
    }
    if (carriedSand.current) {
      const visible = phase > .28 && phase < .62;
      carriedSand.current.visible = visible;
      const travel = THREE.MathUtils.smoothstep(phase, .28, .62);
      carriedSand.current.position.set(.42 - travel * 2.02, -.42 + Math.sin(travel * Math.PI) * .72, .48);
    }
  });
  return <>
    <mesh ref={sourceSand} position={[.42,-.93,.24]} rotation={[0,0,-.08]} castShadow>
      <cylinderGeometry args={[0,.56,.4,9]} /><meshStandardMaterial color="#b7793d" roughness={1} />
    </mesh>
    <mesh ref={carriedSand} visible={false} castShadow>
      <sphereGeometry args={[.16,10,8]} /><meshStandardMaterial color="#b7793d" roughness={1} />
    </mesh>
    <mesh ref={truckSand} position={[-1.58,-.91,.3]} castShadow>
      <boxGeometry args={[.78,.22,.58]} /><meshStandardMaterial color="#c98a49" roughness={1} />
    </mesh>
  </>;
}

function DumpTruck() {
  return <group position={[-1.62,-.96,.2]} scale={.72}>
    <RoundedBox args={[1.2,.45,.68]} position={[0,.35,0]} radius={.08} castShadow><meshStandardMaterial color="#e6a21d" /></RoundedBox>
    <RoundedBox args={[.48,.62,.65]} position={[-.72,.42,0]} radius={.08} castShadow><meshStandardMaterial color="#f1b12d" /></RoundedBox>
    <mesh position={[-.73,.55,.34]}><planeGeometry args={[.28,.22]} /><meshStandardMaterial color="#51768e" /></mesh>
    {[-.72,-.15,.42].map((x) => <group key={x}>
      <mesh position={[x,.02,.35]} rotation={[Math.PI/2,0,0]} castShadow><cylinderGeometry args={[.2,.2,.13,16]} /><meshStandardMaterial color="#25313b" /></mesh>
      <mesh position={[x,.02,-.35]} rotation={[Math.PI/2,0,0]} castShadow><cylinderGeometry args={[.2,.2,.13,16]} /><meshStandardMaterial color="#25313b" /></mesh>
    </group>)}
  </group>;
}

function CivilScene() {
  return (
    <group position={[1.15, -2.12, 0]} scale={.77}>
      <RoundedBox args={[5.4, .09, 1.72]} position={[.05, -1.18, -.2]} radius={.08} receiveShadow><meshStandardMaterial color="#fff2df" /></RoundedBox>
      <RoundedBox args={[1.5,.12,.82]} position={[-.46,-1.11,.18]} radius={.04} receiveShadow><meshStandardMaterial color="#5a4438" /></RoundedBox>
      <mesh position={[-1.16,-.98,.25]} castShadow><boxGeometry args={[.1,.24,.78]} /><meshStandardMaterial color="#d4aa6a" /></mesh>
      <mesh position={[.24,-.98,.25]} castShadow><boxGeometry args={[.1,.24,.78]} /><meshStandardMaterial color="#d4aa6a" /></mesh>
      <mesh position={[-.46,-.98,-.1]} castShadow><boxGeometry args={[1.5,.24,.1]} /><meshStandardMaterial color="#d4aa6a" /></mesh>
      <mesh position={[-.46,-.98,.58]} castShadow><boxGeometry args={[1.5,.24,.1]} /><meshStandardMaterial color="#d4aa6a" /></mesh>
      <mesh position={[-.02,-1.01,.24]} rotation={[0,0,.12]} castShadow><cylinderGeometry args={[0,.34,.23,7]} /><meshStandardMaterial color="#c68b4d" roughness={1} /></mesh>
      <DumpTruck />
      <SandTransferCycle />
      <Excavator />
    </group>
  );
}

function SceneContent() {
  return <>
    <ambientLight intensity={1.6} />
    <directionalLight position={[4, 7, 8]} intensity={2.5} castShadow />
    <HCScene />
    <GAScene />
    <CivilScene />
    <ContactShadows position={[0, -3.3, 0]} opacity={.18} scale={9} blur={2.8} />
  </>;
}

function BlenderAuthoredScene() {
  const gltf = useGLTF('/models/login/service-scenes.glb?v=2');
  const scene = useMemo(() => clone(gltf.scene), [gltf.scene]);
  const { actions } = useAnimations(gltf.animations, scene);
  useEffect(() => {
    const running = Object.values(actions).filter(Boolean);
    running.forEach((action) => action?.reset().setLoop(THREE.LoopRepeat, Infinity).play());
    return () => running.forEach((action) => action?.stop());
  }, [actions]);
  useEffect(() => {
    scene.traverse((child) => {
      if (child instanceof THREE.Mesh) { child.castShadow = true; child.receiveShadow = true; }
    });
  }, [scene]);
  return <primitive object={scene} position={[.15, -.05, 0]} scale={1.02} />;
}

export default function ServiceSimulation3D() {
  return (
    <Canvas shadows orthographic camera={{ position: [0, 0, 10], zoom: 70 }} dpr={[1, 1.25]} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}>
      <SceneContent />
    </Canvas>
  );
}

useGLTF.preload('/models/login/excavator.glb');
useGLTF.preload('/models/login/service-scenes.glb?v=2');
