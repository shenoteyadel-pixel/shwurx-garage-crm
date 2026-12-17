"use client"

import { useEffect, useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { FlowParticles, Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"

const COLD = new THREE.Color("#3b82f6")
const WARM = new THREE.Color("#22c55e")
const HOT = new THREE.Color("#f59e0b")
const DANGER = new THREE.Color("#ef4444")

function tempColor(t: number, out: THREE.Color) {
  if (t < 70) return out.copy(COLD).lerp(WARM, Math.max(t - 20, 0) / 50)
  if (t < 100) return out.copy(WARM).lerp(HOT, (t - 70) / 30)
  return out.copy(HOT).lerp(DANGER, Math.min((t - 100) / 15, 1))
}

const SCENARIO = {
  cold: { start: 22, ambient: 24, ram: 0.6 },
  normal: { start: 90, ambient: 30, ram: 1 },
  hot: { start: 96, ambient: 47, ram: 0.08 },
} as const

export default function CoolingScene({ sim, telemetry }: SceneProps) {
  const scenario = SCENARIO[(sim.scenario as keyof typeof SCENARIO) ?? "normal"] ?? SCENARIO.normal
  const temp = useRef<number>(scenario.start)
  const level = useRef(1)
  const fanOn = useRef(false)
  const tick = useRef(0)

  useEffect(() => {
    temp.current = scenario.start
    level.current = 1
  }, [scenario])
  useEffect(() => {
    level.current = 1
  }, [sim.fault])

  const impeller = useRef<THREE.Group>(null)
  const fan = useRef<THREE.Group>(null)
  const valve = useRef<THREE.Mesh>(null)
  const tankFluid = useRef<THREE.Mesh>(null)

  const hotColor = useRef(new THREE.Color())
  const coolColor = useRef(new THREE.Color())
  const engineColor = useRef(new THREE.Color())
  const mainSpeed = useRef(0.2)
  const bypassSpeed = useRef(0.2)
  const mainOn = useRef(false)
  const bypassOn = useRef(true)
  const flowOn = useRef(true)
  const dripOn = useRef(false)
  const airOn = useRef(false)

  const upperHose = useMemo(() => curveOf([[-1.0, 1.15, 0], [-1.6, 1.55, 0], [-2.6, 1.3, 0], [-3.2, 0.85, 0]]), [])
  const radiatorCore = useMemo(() => curveOf([[-3.2, 0.85, 0], [-3.2, 0.3, 0.6], [-3.2, -0.3, -0.6], [-3.2, -0.85, 0]]), [])
  const lowerHose = useMemo(() => curveOf([[-3.2, -0.85, 0], [-2.6, -1.3, 0.1], [-1.7, -1.1, 0.1], [-1.25, -0.4, 0]]), [])
  const enginePath = useMemo(() => curveOf([[-1.25, -0.4, 0], [-0.4, -0.55, 0.45], [0.8, -0.2, 0.5], [0.9, 0.5, -0.4], [-0.2, 0.75, -0.45], [-1.0, 1.0, 0]]), [])
  const bypassPath = useMemo(() => curveOf([[-1.0, 1.0, 0], [-1.35, 0.5, 0.35], [-1.3, 0, 0.3], [-1.25, -0.4, 0]]), [])
  const tankHose = useMemo(() => curveOf([[-1.8, 1.25, 0.9], [-2.4, 1.2, 0.6], [-3.2, 1.0, 0.2]]), [])
  const drip = useMemo(() => curveOf([[-2.4, -1.25, 0.1], [-2.4, -1.7, 0.1], [-2.4, -2.2, 0.1]]), [])
  const airPath = useMemo(() => curveOf([[-4.5, 0, 0], [-3.6, 0, 0], [-2.6, 0, 0], [-1.6, 0.2, 0]]), [])

  const fault = sim.fault
  const finRows = useMemo(() => Array.from({ length: 14 }, (_, i) => -0.85 + (i * 1.7) / 13), [])

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.05)
    const simDt = sim.playing ? step * sim.speed * 6 : 0
    const T = temp.current
    const rpmN = sim.rpm / 6000

    if (fault === "coolant-leak") level.current = Math.max(0.15, level.current - simDt * 0.012)
    const lvl = level.current
    const airlock = lvl < 0.45 ? (lvl - 0.15) / 0.3 : 1

    const thermo = fault === "stuck-thermostat" ? 0 : Math.min(Math.max((T - 88) / 12, 0), 1)
    const pump = (fault === "pump-failure" ? 0.05 : 0.35 + rpmN * 0.9) * Math.max(airlock, 0.05)
    fanOn.current = fault !== "fan-failure" && (T > 98 || (fanOn.current && T > 94))
    const air = Math.min(scenario.ram + (fanOn.current ? 0.8 : 0), 1.4)
    const k = fault === "radiator-blockage" ? 0.3 : 1

    const heatIn = 0.35 + rpmN * 1.6
    const reject = pump * thermo * k * air * Math.max(T - scenario.ambient, 0) * 0.06
    const passive = Math.max(T - scenario.ambient, 0) * 0.004
    temp.current = Math.min(T + (heatIn - reject - passive) * simDt, 130)

    const t = temp.current
    tempColor(t, hotColor.current)
    tempColor(t - (pump * thermo * k * air > 0.05 ? 14 * k * Math.min(air, 1) : 2), coolColor.current)
    tempColor(t - 4, engineColor.current)

    const flow = sim.flow && !sim.exploded && sim.playing
    flowOn.current = flow
    mainOn.current = flow && thermo > 0.05 && pump > 0.06
    bypassOn.current = flow && thermo < 0.95 && pump > 0.06
    mainSpeed.current = 0.05 + pump * 0.35 * thermo
    bypassSpeed.current = 0.05 + pump * 0.3
    dripOn.current = sim.playing && sim.flow && fault === "coolant-leak"
    airOn.current = flow && air > 0.2

    if (impeller.current && sim.playing) impeller.current.rotation.x += pump * 12 * step * sim.speed
    if (fan.current && sim.playing && fanOn.current) fan.current.rotation.x += 14 * step
    if (valve.current) valve.current.position.y = 1.02 + thermo * 0.14
    if (tankFluid.current) {
      tankFluid.current.scale.y = lvl
      tankFluid.current.position.y = 1.15 + (lvl * 0.5) / 2
    }

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      writeTelemetry(telemetry, {
        temp: Math.round(t),
        overheating: t > 108,
        thermostat: Math.round(thermo * 100),
        pump: Math.round(Math.min(pump / 1.25, 1) * 100),
        fan: fanOn.current,
        level: Math.round(lvl * 100),
      })
    }
    void state
  })

  return (
    <group position={[1.2, 0, 0]}>
      <Part id="coolant-passages" labelAt={[0.9, 0.95, 0.75]}>
        <mesh>
          <boxGeometry args={[2.2, 1.9, 1.3]} />
          <Mat color="#7d8489" housing metal={0.55} rough={0.5} />
        </mesh>
        <Tube curve={enginePath} radius={0.1} color="#5b6168" opacity={0.35} />
      </Part>

      <Part id="water-pump" explode={[-0.8, -0.6, 0.6]} labelAt={[-1.3, -0.85, 0.5]}>
        <group position={[-1.25, -0.4, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.32, 0.32, 0.3, 28]} />
            <Mat color="#9aa1a6" housing metal={0.6} rough={0.45} />
          </mesh>
          <group ref={impeller}>
            {Array.from({ length: 6 }, (_, i) => (
              <mesh key={i} rotation={[(i / 6) * Math.PI * 2, 0, 0]} position={[0, 0, 0]}>
                <boxGeometry args={[0.2, 0.42, 0.04]} />
                <Mat color="#c08a3e" metal={0.8} rough={0.3} />
              </mesh>
            ))}
          </group>
          <mesh position={[-0.3, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.22, 0.22, 0.08, 24]} />
            <Mat color="#4a4f55" metal={0.8} rough={0.3} />
          </mesh>
        </group>
      </Part>

      <Part id="thermostat" explode={[0, 0.9, 0]} labelAt={[-1.0, 1.55, 0.3]}>
        <group position={[-1.0, 0, 0]}>
          <mesh position={[0, 1.08, 0]}>
            <cylinderGeometry args={[0.2, 0.2, 0.35, 24, 1, true]} />
            <Mat color="#9aa1a6" housing metal={0.6} rough={0.45} />
          </mesh>
          <mesh ref={valve} position={[0, 1.02, 0]}>
            <cylinderGeometry args={[0.16, 0.16, 0.03, 24]} />
            <Mat color="#c9a23f" metal={0.7} rough={0.35} />
          </mesh>
        </group>
      </Part>

      <Part id="radiator" explode={[-1.0, 0, 0]} labelAt={[-3.2, 1.3, 0.9]}>
        <group position={[-3.2, 0, 0]}>
          <mesh>
            <boxGeometry args={[0.22, 1.8, 2.2]} />
            <Mat color="#4b5258" housing metal={0.5} rough={0.6} />
          </mesh>
          {finRows.map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <boxGeometry args={[0.24, 0.025, 2.1]} />
              <Mat color={fault === "radiator-blockage" && y < 0.2 ? "#5b4a3a" : "#a9b0b6"} metal={0.7} rough={0.4} />
            </mesh>
          ))}
          <mesh position={[0, 0.98, 0]}>
            <boxGeometry args={[0.3, 0.16, 2.3]} />
            <Mat color="#2d3135" metal={0.2} rough={0.6} />
          </mesh>
          <mesh position={[0, -0.98, 0]}>
            <boxGeometry args={[0.3, 0.16, 2.3]} />
            <Mat color="#2d3135" metal={0.2} rough={0.6} />
          </mesh>
        </group>
      </Part>

      <Part id="cooling-fans" explode={[0.6, 0, 0]} labelAt={[-2.75, -0.95, 0.9]}>
        <group position={[-2.85, 0, 0]}>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.72, 0.05, 10, 40]} />
            <Mat color="#26292c" metal={0.2} rough={0.6} />
          </mesh>
          <group ref={fan}>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.12, 0.12, 0.14, 20]} />
              <Mat color="#26292c" metal={0.2} rough={0.6} />
            </mesh>
            {Array.from({ length: 7 }, (_, i) => (
              <group key={i} rotation={[(i / 7) * Math.PI * 2, 0, 0]}>
                <mesh position={[0, 0.4, 0]} rotation={[0, 0.5, 0]}>
                  <boxGeometry args={[0.04, 0.55, 0.2]} />
                  <Mat color={fault === "fan-failure" ? "#5a2f2f" : "#33373b"} metal={0.2} rough={0.6} />
                </mesh>
              </group>
            ))}
          </group>
        </group>
      </Part>

      <Part id="expansion-tank" explode={[0, 0.9, 0.6]} labelAt={[-1.8, 1.9, 0.9]}>
        <group position={[-1.8, 0, 0.9]}>
          <mesh position={[0, 1.4, 0]}>
            <boxGeometry args={[0.5, 0.55, 0.4]} />
            <meshStandardMaterial color="#e8f0f2" transparent opacity={0.28} roughness={0.2} depthWrite={false} />
          </mesh>
          <mesh ref={tankFluid} position={[0, 1.4, 0]}>
            <boxGeometry args={[0.46, 0.5, 0.36]} />
            <meshStandardMaterial color="#3fbf6a" transparent opacity={0.75} roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.72, 0]}>
            <cylinderGeometry args={[0.09, 0.09, 0.08, 16]} />
            <Mat color="#1f2225" metal={0.2} rough={0.6} />
          </mesh>
        </group>
      </Part>

      <Part id="coolant-hoses" explode={[-0.4, 0, 0.8]} labelAt={[-2.2, 1.65, 0]}>
        <Tube curve={upperHose} radius={0.09} color="#202326" opacity={0.55} />
        <Tube curve={lowerHose} radius={0.09} color="#202326" opacity={0.55} />
        <Tube curve={bypassPath} radius={0.05} color="#202326" opacity={0.55} />
        <Tube curve={tankHose} radius={0.035} color="#202326" />
      </Part>

      <FlowParticles curve={upperHose} count={36} speed={mainSpeed} color={hotColor} active={mainOn} size={0.1} jitter={0.03} />
      <FlowParticles curve={radiatorCore} count={40} speed={mainSpeed} color={coolColor} active={mainOn} size={0.09} jitter={0.25} />
      <FlowParticles curve={lowerHose} count={36} speed={mainSpeed} color={coolColor} active={mainOn} size={0.1} jitter={0.03} />
      <FlowParticles curve={enginePath} count={50} speed={bypassSpeed} color={engineColor} active={flowOn} size={0.1} jitter={0.05} />
      <FlowParticles curve={bypassPath} count={20} speed={bypassSpeed} color={engineColor} active={bypassOn} size={0.08} jitter={0.02} />
      <FlowParticles curve={drip} count={10} speed={0.6} color="#3fbf6a" active={dripOn} size={0.08} jitter={0.02} />
      <FlowParticles curve={airPath} count={60} speed={0.5} color="#cfe3ff" active={airOn} size={0.05} jitter={0.6} />
    </group>
  )
}
