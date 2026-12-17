"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { FlowParticles, Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"
import { Gear, Wheel, approach, clamp } from "./parts"

const COLS = 8
const ROWS = 4
const COOL = new THREE.Color("#3fa7ff")
const HOT = new THREE.Color("#ff4a2b")

export default function HybridEvScene({ sim, telemetry }: SceneProps) {
  const power = useRef(0)
  const soc = useRef(72)
  const temp = useRef(32)
  const motorRpm = useRef(0)
  const angle = useRef(0)
  const tick = useRef(0)
  const rotor = useRef<THREE.Group>(null)
  const small = useRef<THREE.Group>(null)
  const big = useRef<THREE.Group>(null)
  const wheel = useRef<THREE.Group>(null)
  const cells = useRef<(THREE.MeshStandardMaterial | null)[]>([])
  const invMat = useRef<THREE.MeshStandardMaterial>(null)
  const driveOn = useRef(true)
  const chargeOn = useRef(false)
  const flowSpeed = useRef(0.3)
  const color = useRef(new THREE.Color("#5fe35a"))

  const hvPath = useMemo(() => curveOf([[-0.4, -1.05, 0.5], [-1.0, -0.6, 0.6], [-1.6, -0.2, 0.6], [-1.6, 0.4, 0.6], [-0.9, 0.55, 0.5], [0.0, 0.4, 0.5]]), [])
  const chargePath = useMemo(() => curveOf([[-3.2, 0.7, 0], [-2.8, 0.2, 0.3], [-2.2, -0.7, 0.5], [-1.3, -1.05, 0.5]]), [])
  const cablePos = useMemo(() => curveOf([[-0.4, -1.05, 0.55], [-1.0, -0.6, 0.65], [-1.6, -0.2, 0.65], [-1.6, 0.0, 0.55]]), [])
  const phaseCables = useMemo(() => [-0.12, 0, 0.12].map((dz) => curveOf([[-1.2, 0.35, 0.3 + dz], [-0.7, 0.55, 0.3 + dz], [-0.1, 0.45, 0.3 + dz]])), [])
  const chargeCable = useMemo(() => curveOf([[-3.2, 0.7, 0], [-3.8, 1.2, 0.2], [-4.2, 0.2, 0.4], [-4.0, -1.0, 0.4]]), [])

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.05)
    const scenario = sim.scenario ?? "accelerate"
    const pedal = sim.rpm / 100
    let target = 0
    if (scenario === "accelerate") target = 15 + pedal * 165
    if (scenario === "cruise") target = 8 + pedal * 22
    if (scenario === "regen") target = -(10 + pedal * 60)
    if (scenario === "charging") target = -11
    let limit = 1
    if (sim.fault === "battery-overheat") limit = 0.4
    if (sim.fault === "cell-imbalance") limit = 0.7
    if (sim.fault === "inverter-fault" && scenario !== "charging") target = 0
    target *= limit
    if (sim.playing) power.current = approach(power.current, target, step, 0.35)

    const charging = scenario === "charging"
    const rpmTarget = charging || sim.fault === "inverter-fault" ? 0 : scenario === "accelerate" ? 3000 + pedal * 9000 : scenario === "cruise" ? 7000 : Math.max(500, 7000 - pedal * 4000)
    if (sim.playing) motorRpm.current = approach(motorRpm.current, rpmTarget, step, scenario === "accelerate" ? 1.2 : 0.8)
    if (sim.playing) soc.current = clamp(soc.current - power.current * step * 0.004 * (0.3 + sim.speed), 5, sim.fault === "cell-imbalance" ? 82 : 98)
    const tTarget = sim.fault === "battery-overheat" ? 58 : 28 + Math.abs(power.current) * 0.07
    if (sim.playing) temp.current = approach(temp.current, tTarget, step, 2)

    angle.current += sim.playing ? (motorRpm.current / 60) * Math.PI * 2 * sim.speed * 0.01 * step : 0
    if (rotor.current) rotor.current.rotation.x = angle.current
    if (small.current) small.current.rotation.z = angle.current
    if (big.current) big.current.rotation.z = -angle.current / 3
    if (wheel.current) wheel.current.rotation.x = angle.current / 9

    const heat = clamp((temp.current - 25) / 35)
    cells.current.forEach((m, i) => {
      if (!m) return
      m.color.copy(COOL).lerp(HOT, heat)
      if (sim.fault === "cell-imbalance" && (i === 13 || i === 14)) m.color.set("#ffcc33")
    })
    if (invMat.current) invMat.current.emissiveIntensity = sim.fault === "inverter-fault" ? 0.4 + 0.4 * Math.sin(state.clock.elapsedTime * 6) : 0

    const flow = sim.flow && !sim.exploded && sim.playing
    driveOn.current = flow && Math.abs(power.current) > 1 && !charging
    chargeOn.current = flow && charging
    flowSpeed.current = Math.sign(power.current || 1) * (0.1 + 0.6 * clamp(Math.abs(power.current) / 150)) * (0.4 + sim.speed)
    color.current.set(power.current < 0 ? "#5fe35a" : "#ffb020")

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      writeTelemetry(telemetry, {
        power: Math.round(power.current),
        soc: Math.round(soc.current),
        temp: Math.round(temp.current),
        hot: temp.current > 50,
        motorK: Number((motorRpm.current / 1000).toFixed(1)),
        limited: limit < 1 || sim.fault === "inverter-fault",
      })
    }
  })

  return (
    <group>
      <Part id="hv-battery" explode={[0, -1.0, 0]} labelAt={[0.8, -0.8, 0.9]}>
        <mesh position={[-0.4, -1.3, 0]}>
          <boxGeometry args={[3.4, 0.45, 2.0]} />
          <Mat color="#2b2f33" housing metal={0.4} rough={0.55} opacity={sim.transparent ? 0.12 : 0.5} />
        </mesh>
        {Array.from({ length: COLS * ROWS }, (_, i) => {
          const c = i % COLS
          const r = Math.floor(i / COLS)
          return (
            <mesh key={i} position={[-1.85 + c * 0.41, -1.3, -0.72 + r * 0.48]}>
              <boxGeometry args={[0.34, 0.3, 0.4]} />
              <meshStandardMaterial ref={(m) => { cells.current[i] = m }} color="#3fa7ff" metalness={0.3} roughness={0.5} />
            </mesh>
          )
        })}
        <Tube curve={cablePos} radius={0.05} color="#ff7a1a" />
      </Part>

      <Part id="inverter" explode={[-0.8, 0.8, 0]} labelAt={[-1.6, 0.85, 0.3]}>
        <mesh position={[-1.6, 0.3, 0]}>
          <boxGeometry args={[0.9, 0.55, 0.9]} />
          <meshStandardMaterial ref={invMat} color="#9aa0a6" metalness={0.6} roughness={0.4} emissive="#ff3b1f" emissiveIntensity={0} />
        </mesh>
        {Array.from({ length: 6 }, (_, i) => (
          <mesh key={i} position={[-1.95 + i * 0.14, 0.62, 0]}>
            <boxGeometry args={[0.04, 0.1, 0.85]} />
            <Mat color="#6b7075" metal={0.7} rough={0.4} />
          </mesh>
        ))}
        {phaseCables.map((c, i) => (
          <Tube key={i} curve={c} radius={0.035} color="#ff7a1a" />
        ))}
      </Part>

      <Part id="e-motor" explode={[0, 1.0, 0]} labelAt={[0.6, 0.95, 0.3]}>
        <mesh position={[0.6, 0.3, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.6, 0.6, 1.2, 36, 1, true]} />
          <Mat color="#4f5357" housing metal={0.6} rough={0.45} />
        </mesh>
        <group ref={rotor} position={[0.6, 0.3, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.4, 0.4, 1.0, 24]} />
            <Mat color="#b88a2c" metal={0.8} rough={0.3} />
          </mesh>
          {Array.from({ length: 8 }, (_, i) => (
            <mesh key={i} rotation={[(i / 8) * Math.PI * 2, 0, 0]} position={[0, 0, 0]}>
              <boxGeometry args={[1.02, 0.06, 0.84]} />
              <Mat color="#6b7075" metal={0.8} rough={0.3} />
            </mesh>
          ))}
        </group>
      </Part>

      <Part id="reduction-gear" explode={[1.0, 0, 0]} labelAt={[1.55, 0.95, 0.3]}>
        <group ref={small} position={[1.45, 0.3, 0]} rotation={[0, Math.PI / 2, 0]}>
          <Gear r={0.2} teeth={10} w={0.16} color="#d7dbdf" />
        </group>
        <group ref={big} position={[1.45, -0.42, 0]} rotation={[0, Math.PI / 2, 0]}>
          <Gear r={0.48} teeth={26} w={0.16} color="#c9a23f" />
        </group>
      </Part>

      <group position={[1.45, -0.42, 0]}>
        <mesh position={[0.8, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.06, 0.06, 1.6, 12]} />
          <meshStandardMaterial color="#d0d4d8" metalness={0.95} roughness={0.15} />
        </mesh>
        <group ref={wheel} position={[1.7, 0, 0]}>
          <Wheel r={0.65} width={0.4} />
        </group>
      </group>

      <Part id="charge-port" explode={[-0.6, 0.4, 0]} labelAt={[-3.2, 1.05, 0]}>
        <mesh position={[-3.2, 0.7, 0]}>
          <boxGeometry args={[0.3, 0.4, 0.4]} />
          <Mat color="#26292c" metal={0.3} rough={0.6} />
        </mesh>
        {sim.scenario === "charging" && <Tube curve={chargeCable} radius={0.05} color="#26292c" />}
      </Part>

      <FlowParticles curve={hvPath} count={70} speed={flowSpeed} color={color} active={driveOn} size={0.08} jitter={0.05} />
      <FlowParticles curve={chargePath} count={40} speed={0.35} color="#5fe35a" active={chargeOn} size={0.08} jitter={0.04} />
    </group>
  )
}
