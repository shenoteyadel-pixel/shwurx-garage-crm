"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { FlowParticles, Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"
import { Gear, approach, clamp } from "./parts"

const RATIOS = [4.2, 2.5, 1.65, 1.25, 1.0, 0.8]
const FINAL = 3.2
const WHEEL_CIRC = 2.0

function BladedDisc({ color }: { color: string }) {
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.75, 0.75, 0.05, 36]} />
        <Mat color={color} metal={0.8} rough={0.3} />
      </mesh>
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={i} rotation={[(i / 14) * Math.PI * 2, 0, 0]} position={[0, 0, 0]}>
          <boxGeometry args={[0.18, 0.02, 1.3]} />
          <Mat color={color} metal={0.8} rough={0.3} />
        </mesh>
      ))}
    </group>
  )
}

export default function TransmissionScene({ sim, telemetry }: SceneProps) {
  const gear = useRef(1)
  const shiftTimer = useRef(0)
  const engine = useRef(800)
  const angles = useRef({ imp: 0, tur: 0, carrier: 0, sun: 0, out: 0 })
  const tick = useRef(0)
  const impeller = useRef<THREE.Group>(null)
  const turbine = useRef<THREE.Group>(null)
  const sun = useRef<THREE.Group>(null)
  const carrier = useRef<THREE.Group>(null)
  const planets = useRef<(THREE.Group | null)[]>([])
  const output = useRef<THREE.Group>(null)
  const plates = useRef<(THREE.Mesh | null)[]>([])
  const clutchMat = useRef<THREE.MeshStandardMaterial>(null)
  const fluidOn = useRef(true)
  const fluidSpeed = useRef(0.3)

  const fluid = useMemo(() => curveOf([[0, -1.55, 0], [-1.2, -1.4, 0.5], [-2.2, -0.9, 0.6], [-2.2, 0.9, 0.6], [-1.0, 1.15, 0.5], [0.9, 1.0, 0.5], [0.9, -0.8, 0.5], [0, -1.55, 0]], true), [])
  const pipes = useMemo(() => curveOf([[-0.6, -1.25, 0.3], [-0.6, -0.95, 0.3], [0.9, -0.8, 0.3]]), [])

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.05)
    const kmh = sim.rpm
    const wheelRpm = (kmh / 3.6 / WHEEL_CIRC) * 60
    const outRpm = wheelRpm * FINAL
    const lowFluid = sim.fault === "low-trans-fluid"

    shiftTimer.current -= step
    if (shiftTimer.current <= 0) {
      let want = 1
      for (let g = 1; g <= RATIOS.length; g++) if (outRpm * RATIOS[g - 1] >= 1350) want = g
      if (want !== gear.current) {
        gear.current += Math.sign(want - gear.current)
        shiftTimer.current = lowFluid ? 1.6 : 0.6
      }
    }
    const g = gear.current
    const lockup = g >= 3 && kmh > 45
    let slip = kmh < 8 ? 1 : lockup ? 0.01 : 0.1
    if (sim.fault === "clutch-slip" && g >= 3) slip = 0.22
    if (sim.fault === "converter-shudder" && lockup) slip = 0.04 + 0.04 * Math.sin(state.clock.elapsedTime * 18)
    if (lowFluid && kmh > 20) slip = Math.max(slip, 0.14)
    const turbineRpm = outRpm * RATIOS[g - 1]
    const targetEngine = Math.max(800, slip >= 1 ? 800 : turbineRpm / (1 - slip))
    if (sim.playing) engine.current = approach(engine.current, targetEngine, step, 0.25)

    const k = sim.playing ? Math.PI * 2 * sim.speed * 0.012 * step : 0
    const a = angles.current
    a.imp += engine.current * k
    a.tur += turbineRpm * k
    a.sun += turbineRpm * k
    a.carrier += outRpm * k
    a.out += outRpm * k
    const shake = sim.fault === "converter-shudder" && lockup ? Math.sin(state.clock.elapsedTime * 18) * 0.03 : 0
    if (impeller.current) impeller.current.rotation.x = a.imp
    if (turbine.current) {
      turbine.current.rotation.x = a.tur
      turbine.current.position.y = shake
    }
    if (sun.current) sun.current.rotation.z = a.sun
    if (carrier.current) carrier.current.rotation.z = a.carrier
    planets.current.forEach((p) => p && (p.rotation.z = -(a.sun - a.carrier) * 1.2))
    if (output.current) output.current.rotation.x = a.out

    const applied = g >= 3
    plates.current.forEach((p, i) => p && (p.position.x = 0.9 + i * (applied ? 0.07 : 0.1)))
    if (clutchMat.current) clutchMat.current.emissiveIntensity = sim.fault === "clutch-slip" && applied ? 0.4 + 0.3 * Math.sin(state.clock.elapsedTime * 6) : 0

    fluidOn.current = sim.flow && !sim.exploded && sim.playing
    fluidSpeed.current = (0.05 + 0.25 * clamp(engine.current / 6000)) * (0.4 + sim.speed)

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      const temp = lowFluid ? 128 : sim.fault === "clutch-slip" ? 112 : 86
      writeTelemetry(telemetry, {
        gear: kmh < 1 ? "D" : String(g),
        engine: Math.round(engine.current / 10) * 10,
        slip: Math.round(Math.min(slip, 1) * 100),
        slipping: slip > 0.12 && kmh > 20,
        temp,
        hot: temp > 110,
      })
    }
  })

  return (
    <group>
      <Part id="torque-converter" explode={[-1.2, 0, 0]} labelAt={[-2.2, 1.25, 0]}>
        <mesh position={[-2.2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.95, 0.95, 0.9, 40, 1, true]} />
          <Mat color="#8b9197" housing metal={0.6} rough={0.45} />
        </mesh>
        <group ref={impeller} position={[-2.45, 0, 0]}>
          <BladedDisc color="#c9a23f" />
        </group>
        <group ref={turbine} position={[-1.95, 0, 0]}>
          <BladedDisc color="#a7adb3" />
        </group>
      </Part>

      <Part id="planetary-set" explode={[0, 1.4, 0]} labelAt={[-0.3, 1.15, 0]}>
        <group position={[-0.3, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <mesh>
            <torusGeometry args={[0.92, 0.1, 14, 56]} />
            <Mat color="#6b7075" metal={0.8} rough={0.35} />
          </mesh>
          <group ref={sun}>
            <Gear r={0.26} teeth={12} w={0.22} color="#c9a23f" />
          </group>
          <group ref={carrier}>
            {[0, 1, 2].map((i) => {
              const a = (i / 3) * Math.PI * 2
              return (
                <group key={i} position={[Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0]} ref={(g) => { planets.current[i] = g }}>
                  <Gear r={0.2} teeth={10} w={0.22} color="#d7dbdf" />
                </group>
              )
            })}
            <mesh position={[0, 0, -0.16]}>
              <cylinderGeometry args={[0.7, 0.7, 0.04, 3]} />
              <Mat color="#4f5357" metal={0.7} rough={0.4} />
            </mesh>
          </group>
        </group>
      </Part>

      <Part id="clutch-packs" explode={[0.4, 1.2, 0.6]} labelAt={[1.1, 0.95, 0.3]}>
        {Array.from({ length: 7 }, (_, i) => (
          <mesh key={i} ref={(m) => { plates.current[i] = m }} position={[0.9 + i * 0.1, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.72, 0.72, 0.035, 36]} />
            {i % 2 === 0 ? (
              <meshStandardMaterial ref={i === 0 ? clutchMat : undefined} color="#8a5a2b" roughness={0.8} emissive="#ff3b1f" emissiveIntensity={0} />
            ) : (
              <Mat color="#c3c8cd" metal={0.9} rough={0.25} />
            )}
          </mesh>
        ))}
      </Part>

      <Part id="valve-body" explode={[0, -1.0, 0.6]} labelAt={[-0.6, -1.25, 0.7]}>
        <mesh position={[-0.6, -1.35, 0]}>
          <boxGeometry args={[2.0, 0.35, 1.1]} />
          <Mat color="#9aa0a6" metal={0.6} rough={0.45} />
        </mesh>
        {[-1.2, -0.8, -0.4, 0].map((x) => (
          <mesh key={x} position={[x, -1.35, 0.6]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.07, 0.07, 0.2, 12]} />
            <Mat color="#26292c" metal={0.3} rough={0.6} />
          </mesh>
        ))}
        <Tube curve={pipes} radius={0.05} color="#6b7075" />
      </Part>

      <Part id="output-shaft" explode={[1.1, 0, 0]} labelAt={[2.6, 0.45, 0]}>
        <group ref={output} position={[2.4, 0, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.12, 0.12, 2.2, 16]} />
            <Mat color="#d0d4d8" metal={0.95} rough={0.15} />
          </mesh>
          <mesh position={[1.1, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.35, 0.35, 0.08, 6]} />
            <Mat color="#6b7075" metal={0.8} rough={0.3} />
          </mesh>
        </group>
      </Part>

      <mesh position={[0.2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.07, 0.07, 4.6, 12]} />
        <meshStandardMaterial color="#b9bec3" metalness={0.9} roughness={0.2} />
      </mesh>

      <FlowParticles curve={fluid} count={80} speed={fluidSpeed} color="#e0464b" active={fluidOn} size={0.06} jitter={0.05} />
    </group>
  )
}
