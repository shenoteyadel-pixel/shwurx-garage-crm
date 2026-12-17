"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { FlowParticles, Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"
import { Gear, approach, clamp } from "./parts"

const JOURNALS = [-1.4, -0.7, 0, 0.7, 1.4]
const OIL = "#f0b23a"

export default function LubricationScene({ sim, telemetry }: SceneProps) {
  const pressure = useRef(0)
  const angle = useRef(0)
  const tick = useRef(0)
  const crank = useRef<THREE.Group>(null)
  const gearA = useRef<THREE.Group>(null)
  const gearB = useRef<THREE.Group>(null)
  const plunger = useRef<THREE.Mesh>(null)
  const level = useRef<THREE.Mesh>(null)
  const bearingMats = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const flowOn = useRef(true)
  const filterFlow = useRef(true)
  const bypassFlow = useRef(false)
  const reliefFlow = useRef(false)
  const speed = useRef(0.3)
  const oilColor = useRef(new THREE.Color(OIL))

  const main = useMemo(() => curveOf([[0.6, -1.45, 0], [0.2, -1.0, 0], [-1.1, -0.55, 0], [-1.7, -0.55, 0], [-2.35, -0.3, 0], [-2.35, 0.55, 0], [-2.0, 1.15, 0], [-0.7, 1.15, 0], [1.7, 1.15, 0]]), [])
  const filterBypass = useMemo(() => curveOf([[-2.35, -0.3, 0], [-2.0, 0.1, 0.35], [-2.0, 1.15, 0]]), [])
  const relief = useMemo(() => curveOf([[-1.15, -0.55, 0.3], [-0.9, -0.95, 0.3], [-0.6, -1.35, 0.2]]), [])
  const drops = useMemo(() => JOURNALS.map((x) => curveOf([[x, 1.15, 0], [x, 0.55, 0], [x, 0.15, 0.15], [x, -0.4, 0], [x, -1.3, 0]])), [])
  const pickup = useMemo(() => curveOf([[0.6, -1.5, 0], [0.2, -1.0, 0], [-1.1, -0.55, 0]]), [])
  const gallery = useMemo(() => curveOf([[-2.35, 0.6, 0], [-2.0, 1.15, 0], [0, 1.15, 0], [1.8, 1.15, 0]]), [])

  const scenario = sim.scenario ?? "normal"
  const fault = sim.fault

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.05)
    const visc = scenario === "cold" ? 1.6 : scenario === "hot" ? 0.72 : 1
    let target = (1.0 + 3.6 * clamp(sim.rpm / 3000) ** 0.6) * visc
    if (fault === "low-oil") target *= 0.45 + 0.25 * Math.sin(state.clock.elapsedTime * 3) ** 2
    if (fault === "clogged-filter") target *= 0.88
    if (fault === "worn-main-bearings") target *= 0.55
    const reliefOpen = target > 5
    target = Math.min(target, 5.2)
    if (sim.playing) pressure.current = approach(pressure.current, target, step, 0.3)

    angle.current += sim.playing ? (sim.rpm / 60) * Math.PI * 2 * sim.speed * 0.05 * step : 0
    if (crank.current) crank.current.rotation.x = angle.current
    if (gearA.current) gearA.current.rotation.z = angle.current
    if (gearB.current) gearB.current.rotation.z = -angle.current
    if (plunger.current) plunger.current.position.y = reliefOpen ? -0.12 : 0
    if (level.current) level.current.scale.y = fault === "low-oil" ? 0.25 : 1

    const glow = fault === "worn-main-bearings" ? 0.4 + Math.sin(state.clock.elapsedTime * 5) * 0.25 : 0
    bearingMats.current.forEach((m) => m && (m.emissiveIntensity = glow))

    const flow = sim.flow && !sim.exploded && sim.playing
    flowOn.current = flow
    filterFlow.current = flow && fault !== "clogged-filter"
    bypassFlow.current = flow && fault === "clogged-filter"
    reliefFlow.current = flow && reliefOpen
    speed.current = (0.08 + 0.25 * (pressure.current / 5)) * (0.4 + sim.speed)
    oilColor.current.set(fault === "clogged-filter" ? "#6b4a1e" : OIL)

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      const p = pressure.current
      writeTelemetry(telemetry, {
        pressure: Number(p.toFixed(1)),
        lowPressure: p < 1.2,
        oilTemp: scenario === "cold" ? 25 : scenario === "hot" ? 128 : 102,
        hot: scenario === "hot",
        level: fault === "low-oil" ? 30 : 100,
        lowLevel: fault === "low-oil",
        filterBypass: fault === "clogged-filter",
        relief: reliefOpen,
      })
    }
  })

  return (
    <group>
      <Part id="galleries" explode={[0, 1.2, 0]} labelAt={[0.4, 1.4, 0]}>
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[3.6, 1.8, 1.4]} />
          <Mat color="#8b9197" housing metal={0.5} rough={0.5} opacity={sim.transparent ? 0.1 : 0.22} />
        </mesh>
        <Tube curve={gallery} radius={0.07} color="#c08a3e" />
        {JOURNALS.map((x) => (
          <mesh key={x} position={[x, 0.65, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 1.0, 10]} />
            <Mat color="#c08a3e" metal={0.6} rough={0.4} />
          </mesh>
        ))}
      </Part>

      <Part id="crank-bearings" explode={[0, 0, 1.3]} labelAt={[0.7, 0.15, 0.45]}>
        {JOURNALS.map((x, i) => (
          <mesh key={x} position={[x, 0.15, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.2, 0.06, 12, 28]} />
            <meshStandardMaterial ref={(m) => { bearingMats.current[i] = m }} color="#c08a3e" metalness={0.8} roughness={0.3} emissive="#ff3b1f" emissiveIntensity={0} />
          </mesh>
        ))}
        <group ref={crank} position={[0, 0.15, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.12, 0.12, 3.4, 16]} />
            <Mat color="#d0d4d8" metal={0.95} rough={0.15} />
          </mesh>
          {[-1.05, -0.35, 0.35, 1.05].map((x, i) => (
            <mesh key={x} position={[x, i === 0 || i === 3 ? 0.22 : -0.22, 0]}>
              <boxGeometry args={[0.35, 0.5, 0.28]} />
              <Mat color="#9aa0a6" metal={0.85} rough={0.3} />
            </mesh>
          ))}
        </group>
      </Part>

      <Part id="oil-sump" explode={[0, -1.0, 0]} labelAt={[1.2, -1.3, 0.8]}>
        <mesh position={[0, -1.25, 0]}>
          <boxGeometry args={[3.2, 0.7, 1.4]} />
          <Mat color="#3a3d40" housing metal={0.4} rough={0.6} opacity={sim.transparent ? 0.16 : 0.45} />
        </mesh>
        <mesh ref={level} position={[0, -1.52, 0]}>
          <boxGeometry args={[3.05, 0.3, 1.3]} />
          <meshStandardMaterial color="#a8701f" transparent opacity={0.75} roughness={0.2} />
        </mesh>
        <Tube curve={pickup} radius={0.06} color="#6b7075" />
      </Part>

      <Part id="oil-pump" explode={[-0.6, -0.8, 0.8]} labelAt={[-1.4, -0.2, 0.4]}>
        <group position={[-1.4, -0.55, 0.15]}>
          <group ref={gearA} position={[-0.17, 0, 0]}>
            <Gear r={0.14} teeth={8} w={0.12} color="#c9a23f" />
          </group>
          <group ref={gearB} position={[0.17, 0, 0]}>
            <Gear r={0.14} teeth={8} w={0.12} color="#a7adb3" />
          </group>
        </group>
      </Part>

      <Part id="relief-valve" explode={[0.6, -0.6, 0.8]} labelAt={[-1.0, -0.85, 0.5]}>
        <group position={[-1.0, -0.6, 0.3]}>
          <mesh>
            <cylinderGeometry args={[0.08, 0.08, 0.4, 14, 1, true]} />
            <Mat color="#6b7075" housing metal={0.6} rough={0.4} />
          </mesh>
          <mesh ref={plunger}>
            <cylinderGeometry args={[0.06, 0.06, 0.12, 14]} />
            <Mat color="#c9a23f" metal={0.7} rough={0.3} />
          </mesh>
        </group>
      </Part>

      <Part id="oil-filter" explode={[-1.0, 0, 0]} labelAt={[-2.35, 0.75, 0.4]}>
        <mesh position={[-2.35, 0.15, 0]}>
          <cylinderGeometry args={[0.3, 0.3, 0.75, 28]} />
          <Mat color="#1f5f9e" metal={0.4} rough={0.5} />
        </mesh>
      </Part>

      <FlowParticles curve={main} count={110} speed={speed} color={oilColor} active={filterFlow} size={0.07} jitter={0.04} />
      <FlowParticles curve={filterBypass} count={30} speed={speed} color="#6b4a1e" active={bypassFlow} size={0.07} jitter={0.03} />
      <FlowParticles curve={relief} count={18} speed={0.5} color={OIL} active={reliefFlow} size={0.06} jitter={0.03} />
      {drops.map((c, i) => (
        <FlowParticles key={i} curve={c} count={14} speed={speed} color={oilColor} active={flowOn} size={0.06} jitter={0.03} />
      ))}
    </group>
  )
}
