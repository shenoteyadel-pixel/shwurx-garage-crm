"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { FlowParticles, Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"
import { Gear, approach, clamp } from "./parts"

const CYL_X = [-1.5, -0.5, 0.5, 1.5]
/** Firing order 1-3-4-2: crank angle at which each cylinder starts its intake stroke. */
const OFFSET = [0, 540, 180, 360]

export default function FuelIgnitionScene({ sim, telemetry }: SceneProps) {
  const crank = useRef(0)
  const rail = useRef(0)
  const tick = useRef(0)
  const misfire = useRef<number | null>(null)
  const pistons = useRef<(THREE.Mesh | null)[]>([])
  const sparks = useRef<(THREE.Mesh | null)[]>([])
  const trigger = useRef<THREE.Group>(null)
  const sprayOn = useRef(CYL_X.map(() => ({ current: false })))
  const feedOn = useRef(true)
  const feedSpeed = useRef(0.3)

  const feed = useMemo(() => curveOf([[-3.1, -1.6, 0.6], [-3.1, -0.6, 0.6], [-2.6, -0.3, 0.6], [-2.4, 0.4, 0.6], [-2.0, 0.95, 0.6], [2.0, 0.95, 0.6]]), [])
  const railTube = useMemo(() => curveOf([[-2.0, 0.95, 0.6], [2.0, 0.95, 0.6]]), [])
  const supply = useMemo(() => curveOf([[-3.1, -1.6, 0.6], [-3.1, -0.6, 0.6], [-2.6, -0.3, 0.6]]), [])
  const sprays = useMemo(() => CYL_X.map((x) => curveOf([[x, 0.6, 0.38], [x, 0.3, 0.2], [x, 0.0, 0.0]])), [])

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05)
    const load = sim.rpm / 7000
    let target = 50 + 150 * load
    if (sim.fault === "weak-fuel-pump") target *= 0.55 - 0.15 * load
    if (sim.playing) rail.current = approach(rail.current, target, step, 0.4)
    crank.current = (crank.current + (sim.playing ? sim.rpm * 6 * sim.speed * 0.02 * step : 0)) % 720

    let mis: number | null = null
    CYL_X.forEach((_, i) => {
      const local = (crank.current - OFFSET[i] + 720) % 720
      const stroke = Math.floor(local / 180)
      const p = pistons.current[i]
      if (p) p.position.y = -0.15 + 0.3 * Math.cos((local / 180) * Math.PI)
      const noFuel = sim.fault === "clogged-injector" && i === 1
      const noSpark = sim.fault === "failed-coil" && i === 2
      const lean = sim.fault === "weak-fuel-pump" && load > 0.6 && i === 3
      sprayOn.current[i].current = sim.flow && !sim.exploded && sim.playing && stroke === 0 && local > 30 && local < 150 && !noFuel
      const firing = stroke === 2 && local < 220
      const s = sparks.current[i]
      if (s) s.visible = firing && !noSpark
      if (noFuel || noSpark || lean) mis = i + 1
    })
    misfire.current = mis
    if (trigger.current) trigger.current.rotation.z = -(crank.current / 360) * Math.PI * 2

    feedOn.current = sim.flow && !sim.exploded && sim.playing
    feedSpeed.current = (0.06 + 0.3 * clamp(rail.current / 200)) * (0.4 + sim.speed)

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      writeTelemetry(telemetry, {
        rail: Math.round(rail.current),
        lowRail: rail.current < target * 0.9 || rail.current < 45,
        advance: Math.round(10 + 26 * clamp(load / 0.7)),
        misfire: misfire.current ? String(misfire.current) : null,
        misfiring: misfire.current !== null,
      })
    }
  })

  return (
    <group>
      {CYL_X.map((x, i) => (
        <group key={x}>
          <mesh position={[x, -0.1, 0]}>
            <cylinderGeometry args={[0.4, 0.4, 1.3, 28, 1, true]} />
            <Mat color="#8b9197" housing metal={0.5} rough={0.5} opacity={sim.transparent ? 0.12 : 0.3} />
          </mesh>
          <mesh ref={(m) => { pistons.current[i] = m }} position={[x, -0.15, 0]}>
            <cylinderGeometry args={[0.36, 0.36, 0.3, 24]} />
            <meshStandardMaterial color="#b9bec3" metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh ref={(m) => { sparks.current[i] = m }} position={[x, 0.35, 0]} visible={false}>
            <sphereGeometry args={[0.16, 16, 16]} />
            <meshBasicMaterial color="#ffd27a" transparent opacity={0.85} />
          </mesh>
          <FlowParticles curve={sprays[i]} count={20} speed={1.4} color="#9fe0ff" active={sprayOn.current[i]} size={0.05} jitter={0.07} />
        </group>
      ))}

      <Part id="injectors" explode={[0, 0.6, 0.9]} labelAt={[-0.5, 0.75, 0.75]}>
        {CYL_X.map((x) => (
          <mesh key={x} position={[x, 0.75, 0.48]} rotation={[0.5, 0, 0]}>
            <cylinderGeometry args={[0.06, 0.04, 0.45, 12]} />
            <Mat color="#4f5357" metal={0.7} rough={0.35} />
          </mesh>
        ))}
        <Tube curve={railTube} radius={0.09} color="#b9bec3" />
      </Part>

      <Part id="spark-plugs" explode={[0, 0.9, 0]} labelAt={[0.5, 0.75, 0]}>
        {CYL_X.map((x) => (
          <mesh key={x} position={[x, 0.75, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.5, 12]} />
            <Mat color="#e9ecef" metal={0.2} rough={0.5} />
          </mesh>
        ))}
      </Part>

      <Part id="ignition-coils" explode={[0, 1.6, 0]} labelAt={[1.5, 1.45, 0]}>
        {CYL_X.map((x) => (
          <mesh key={x} position={[x, 1.25, 0]}>
            <boxGeometry args={[0.32, 0.42, 0.32]} />
            <Mat color="#26292c" metal={0.2} rough={0.6} />
          </mesh>
        ))}
      </Part>

      <Part id="fuel-pump" explode={[-0.8, -0.6, 0]} labelAt={[-3.1, -1.2, 1.2]}>
        <mesh position={[-3.1, -1.75, 0.3]}>
          <boxGeometry args={[1.2, 0.55, 1.4]} />
          <Mat color="#3a3e43" housing metal={0.3} rough={0.6} opacity={sim.transparent ? 0.14 : 0.5} />
        </mesh>
        <mesh position={[-3.1, -1.7, 0.6]}>
          <cylinderGeometry args={[0.12, 0.12, 0.4, 16]} />
          <Mat color="#c9a23f" metal={0.6} rough={0.35} />
        </mesh>
        <Tube curve={supply} radius={0.04} color="#5c6166" />
      </Part>

      <Part id="hp-pump" explode={[-0.9, 0, 0.6]} labelAt={[-2.5, 0.1, 0.9]}>
        <mesh position={[-2.5, 0.0, 0.6]}>
          <cylinderGeometry args={[0.2, 0.2, 0.55, 20]} />
          <Mat color="#a7adb3" metal={0.85} rough={0.25} />
        </mesh>
      </Part>

      <Part id="crank-sensor" explode={[0.8, -0.6, 0]} labelAt={[2.6, -0.95, 0.3]}>
        <group ref={trigger} position={[2.6, -1.4, 0]}>
          <Gear r={0.42} teeth={30} w={0.06} color="#9aa0a6" />
        </group>
        <mesh position={[2.6, -0.85, 0.05]}>
          <cylinderGeometry args={[0.06, 0.06, 0.22, 12]} />
          <Mat color="#c9a23f" metal={0.5} rough={0.4} />
        </mesh>
      </Part>

      <FlowParticles curve={feed} count={70} speed={feedSpeed} color="#e6c64a" active={feedOn} size={0.06} jitter={0.03} />
    </group>
  )
}
