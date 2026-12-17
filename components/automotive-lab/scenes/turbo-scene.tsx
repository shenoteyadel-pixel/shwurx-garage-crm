"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { FlowParticles, Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"

const BLADES = 11
const MAX_BOOST = 1.2

function Wheel({ color, twist }: { color: string; twist: number }) {
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <coneGeometry args={[0.32, 0.5, 28]} />
        <Mat color={color} metal={0.9} rough={0.2} />
      </mesh>
      {Array.from({ length: BLADES }, (_, i) => (
        <group key={i} rotation={[(i / BLADES) * Math.PI * 2, 0, 0]}>
          <mesh position={[0, 0.36, 0]} rotation={[0, twist, 0]}>
            <boxGeometry args={[0.42, 0.44, 0.025]} />
            <Mat color={color} metal={0.9} rough={0.22} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function Volute({ x, color, flip }: { x: number; color: string; flip?: boolean }) {
  return (
    <group position={[x, 0, 0]} rotation={[0, flip ? Math.PI : 0, 0]}>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.85, 0.3, 18, 48]} />
        <Mat color={color} housing metal={0.6} rough={0.45} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.6, 0.6, 0.55, 40, 1, true]} />
        <Mat color={color} housing metal={0.6} rough={0.45} />
      </mesh>
    </group>
  )
}

export default function TurboScene({ sim, telemetry }: SceneProps) {
  const boost = useRef(0)
  const spin = useRef(0)
  const tick = useRef(0)
  const shaft = useRef<THREE.Group>(null)
  const flap = useRef<THREE.Group>(null)
  const bearingMat = useRef<THREE.MeshStandardMaterial>(null)

  const exhaustSpeed = useRef(0.3)
  const airSpeed = useRef(0.3)
  const oilSpeed = useRef(0.3)
  const airColor = useRef(new THREE.Color("#7cc4ff"))
  const flowOn = useRef(true)
  const oilOn = useRef(true)
  const leakOn = useRef(false)
  const bypassOn = useRef(false)
  const smokeOn = useRef(false)

  const exhaustIn = useMemo(() => curveOf([[1.25, -2.4, 0.9], [1.25, -1.3, 0.9], [1.25, -0.2, 0.95], [1.25, 0.75, 0.3], [1.25, 0.2, -0.75], [1.6, 0, 0], [2.6, 0, 0], [3.6, 0, 0]]), [])
  const bypass = useMemo(() => curveOf([[1.25, -1.3, 0.9], [1.7, -1.1, 0.7], [2.3, -0.6, 0.35], [3.6, -0.2, 0.1]]), [])
  const airIn = useMemo(() => curveOf([[-3.6, 0, 0], [-2.4, 0, 0], [-1.6, 0, 0], [-1.25, 0.3, 0.75], [-1.25, 0.9, 0.2], [-1.25, 0.5, -0.8], [-1.25, -0.6, -0.95], [-1.25, -1.6, -0.95], [-1.25, -2.6, -0.95]]), [])
  const leak = useMemo(() => curveOf([[-1.25, -1.9, -0.95], [-1.0, -2.0, -1.4], [-0.6, -2.2, -2.0]]), [])
  const oilFeed = useMemo(() => curveOf([[0, 2.2, 0], [0, 1.2, 0], [0, 0.45, 0], [0, 0, 0.3], [0, -0.45, 0], [0, -1.4, 0], [0, -2.3, 0.2]]), [])
  const smoke = useMemo(() => curveOf([[3.0, 0, 0], [3.6, 0.2, 0.1], [4.3, 0.6, 0.2]]), [])
  const feedTube = useMemo(() => curveOf([[0, 2.2, 0], [0, 1.2, 0], [0, 0.42, 0]]), [])
  const returnTube = useMemo(() => curveOf([[0, -0.42, 0], [0, -1.4, 0], [0, -2.3, 0.2]]), [])
  const chargePipe = useMemo(() => curveOf([[-1.25, -0.95, -0.95], [-1.25, -1.9, -0.95], [-1.25, -2.6, -0.95]]), [])
  const exhaustPipe = useMemo(() => curveOf([[1.25, -2.4, 0.9], [1.25, -1.6, 0.9], [1.25, -0.9, 0.9]]), [])

  const fault = sim.fault

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.05)
    const load = Math.min(Math.max((sim.rpm - 1500) / 2500, 0), 1)
    let target = load * MAX_BOOST
    let tau = 0.7
    if (fault === "turbo-lag") tau = 3.2
    if (fault === "boost-leak") target *= 0.55
    if (fault === "wastegate-failure") target = load * 1.95
    if (fault === "bearing-wear") target *= 0.85
    if (fault === "oil-starvation") target *= 0.9
    if (sim.playing) boost.current += (target - boost.current) * (1 - Math.exp(-step / tau))
    const b = boost.current
    const norm = b / MAX_BOOST

    const speed = sim.playing ? (2 + 40 * norm) * sim.speed : 0
    spin.current += speed * step
    const s = shaft.current
    if (s) {
      s.rotation.x = spin.current
      const wobble = fault === "bearing-wear" ? 0.035 : 0
      s.position.y = Math.sin(state.clock.elapsedTime * 37) * wobble
      s.position.z = Math.cos(state.clock.elapsedTime * 37) * wobble
    }
    const gateOpen = fault === "wastegate-failure" ? 0 : Math.min(Math.max((b - MAX_BOOST * 0.92) / 0.1, 0), 1)
    if (flap.current) flap.current.rotation.z = -gateOpen * 0.9

    const flow = sim.flow && !sim.exploded && sim.playing
    flowOn.current = flow
    exhaustSpeed.current = 0.08 + 0.35 * (sim.rpm / 7000) * (0.4 + sim.speed)
    airSpeed.current = 0.06 + 0.35 * norm * (0.4 + sim.speed)
    airColor.current.set(norm > 0.5 ? "#a8d8ff" : "#7cc4ff").lerp(new THREE.Color("#ffd27a"), Math.min(norm, 1) * 0.35)
    oilOn.current = flow && fault !== "oil-starvation"
    oilSpeed.current = 0.25 * (0.4 + sim.speed)
    leakOn.current = flow && fault === "boost-leak" && norm > 0.1
    bypassOn.current = flow && gateOpen > 0.1
    smokeOn.current = flow && fault === "bearing-wear"

    if (bearingMat.current) {
      const hot = fault === "oil-starvation" ? 0.5 + Math.sin(state.clock.elapsedTime * 6) * 0.3 : 0
      bearingMat.current.emissiveIntensity = hot
    }

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      writeTelemetry(telemetry, {
        boost: Number(b.toFixed(2)),
        overboost: b > 1.45,
        shaftK: Math.round(norm * 180),
        wastegate: gateOpen > 0.1,
      })
    }
  })

  return (
    <group>
      <Part id="compressor-housing" explode={[-1.1, 0, 0]} labelAt={[-1.25, 1.3, 0]}>
        <Volute x={-1.25} color="#b9bec3" />
        <mesh position={[-2.2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.45, 0.6, 1.3, 32, 1, true]} />
          <Mat color="#b9bec3" housing metal={0.6} rough={0.45} />
        </mesh>
        <Tube curve={chargePipe} radius={0.28} color="#2c3035" housing />
      </Part>

      <Part id="turbine-housing" explode={[1.1, 0, 0]} labelAt={[1.25, 1.3, 0]}>
        <Volute x={1.25} color="#6e4e3a" flip />
        <mesh position={[2.3, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.5, 0.45, 1.5, 32, 1, true]} />
          <Mat color="#6e4e3a" housing metal={0.6} rough={0.5} />
        </mesh>
        <Tube curve={exhaustPipe} radius={0.3} color="#6e4e3a" housing />
      </Part>

      <Part id="wastegate" explode={[1.2, -0.8, 0.8]} labelAt={[1.9, -1.0, 0.9]}>
        <group position={[1.7, -1.05, 0.75]}>
          <mesh>
            <cylinderGeometry args={[0.16, 0.16, 0.08, 20]} />
            <Mat color="#4f5357" metal={0.7} rough={0.4} />
          </mesh>
          <group ref={flap}>
            <mesh position={[0.18, 0.06, 0]}>
              <boxGeometry args={[0.36, 0.03, 0.26]} />
              <Mat color="#a7adb3" metal={0.8} rough={0.3} />
            </mesh>
          </group>
          <mesh position={[0.4, 0.55, 0]}>
            <cylinderGeometry args={[0.18, 0.18, 0.28, 20]} />
            <Mat color="#c9a23f" metal={0.5} rough={0.4} />
          </mesh>
        </group>
      </Part>

      <Part id="bearings" explode={[0, 1.0, 0]} labelAt={[0, 0.75, 0.4]}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.42, 0.42, 1.1, 32]} />
          <Mat color="#8b9197" housing metal={0.6} rough={0.45} />
        </mesh>
        {[-0.32, 0.32].map((x) => (
          <mesh key={x} position={[x, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.13, 0.04, 10, 28]} />
            <meshStandardMaterial ref={x < 0 ? bearingMat : undefined} color="#c08a3e" metalness={0.8} roughness={0.3} emissive="#ff3b1f" emissiveIntensity={0} />
          </mesh>
        ))}
      </Part>

      <group ref={shaft}>
        <Part id="shaft" explode={[0, -1.1, 0]} labelAt={[0.5, -0.35, 0.3]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.07, 0.07, 2.6, 16]} />
            <Mat color="#d0d4d8" metal={0.95} rough={0.15} />
          </mesh>
        </Part>
        <Part id="compressor-wheel" explode={[-0.6, 0, 0]} labelAt={[-1.25, -0.9, 0.5]}>
          <group position={[-1.25, 0, 0]} rotation={[0, 0, Math.PI]}>
            <Wheel color="#d7dbdf" twist={0.5} />
          </group>
        </Part>
        <Part id="turbine-wheel" explode={[0.6, 0, 0]} labelAt={[1.25, -0.9, 0.5]}>
          <group position={[1.25, 0, 0]}>
            <Wheel color="#8a8f95" twist={-0.5} />
          </group>
        </Part>
      </group>

      <Part id="oil-lines" explode={[0, 0, 1.4]} labelAt={[0.25, 1.8, 0]}>
        <Tube curve={feedTube} radius={0.06} color="#b88a2c" />
        <Tube curve={returnTube} radius={0.09} color="#3a3d40" />
      </Part>

      <FlowParticles curve={exhaustIn} count={90} speed={exhaustSpeed} color="#ff8a3d" active={flowOn} size={0.09} jitter={0.12} />
      <FlowParticles curve={bypass} count={30} speed={exhaustSpeed} color="#ffb070" active={bypassOn} size={0.08} jitter={0.08} />
      <FlowParticles curve={airIn} count={90} speed={airSpeed} color={airColor} active={flowOn} size={0.08} jitter={0.12} />
      <FlowParticles curve={leak} count={30} speed={0.6} color="#e6f4ff" active={leakOn} size={0.07} jitter={0.15} />
      <FlowParticles curve={oilFeed} count={30} speed={oilSpeed} color="#f0b23a" active={oilOn} size={0.06} jitter={0.02} />
      <FlowParticles curve={smoke} count={40} speed={0.25} color="#9fb3d1" active={smokeOn} size={0.14} jitter={0.25} />
    </group>
  )
}
