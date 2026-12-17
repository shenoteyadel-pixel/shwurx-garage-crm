"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { FlowParticles, Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"
import { Gear, approach, clamp } from "./parts"

const CYCLE = 7
const START_KMH = 100
const DISC_X = 1.6

export default function BrakesScene({ sim, telemetry }: SceneProps) {
  const t = useRef(0)
  const v = useRef(START_KMH)
  const pressure = useRef(0)
  const slip = useRef(0)
  const absActive = useRef(false)
  const wheelAngle = useRef(0)
  const tick = useRef(0)
  const disc = useRef<THREE.Group>(null)
  const pedal = useRef<THREE.Group>(null)
  const pads = useRef<(THREE.Mesh | null)[]>([])
  const absMat = useRef<THREE.MeshStandardMaterial>(null)
  const discMat = useRef<THREE.MeshStandardMaterial>(null)
  const flowOn = useRef(false)
  const flowSpeed = useRef(0.3)

  const line = useMemo(() => curveOf([[-1.3, 0.55, 0], [-0.6, 0.55, 0], [-0.3, -0.2, 0.2], [-0.3, -0.75, 0.3], [0.4, -0.75, 0.3], [1.0, 0.4, 0.3], [DISC_X, 1.05, 0.25]]), [])

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.05)
    if (sim.playing) t.current = (t.current + step * (0.3 + sim.speed)) % CYCLE
    const phase = t.current
    const scenario = sim.scenario ?? "dry"
    const braking = phase > 1.2 && v.current > 0.5
    if (phase < 0.05) v.current = START_KMH

    const force = scenario === "emergency" ? 1 : sim.rpm / 100
    const airy = sim.fault === "air-in-lines"
    const effective = airy ? clamp(force - 0.3) * 0.75 : force
    const targetP = braking ? effective * 120 : 0
    if (sim.playing) pressure.current = approach(pressure.current, targetP, step, airy ? 0.35 : 0.12)

    const grip = scenario === "wet" ? 0.55 : 1
    const padFactor = sim.fault === "worn-pads" ? 0.6 : 1
    const demand = (pressure.current / 120) * padFactor
    const absWorks = sim.fault !== "wheel-sensor-fault"
    let decel = Math.min(demand, grip)
    let s = 0
    absActive.current = false
    if (braking && demand > grip * 0.92) {
      if (absWorks) {
        absActive.current = true
        s = 0.12 + 0.08 * Math.sin(state.clock.elapsedTime * 40)
        decel = grip * 0.95
      } else {
        s = 1
        decel = grip * 0.75
      }
    } else if (braking) s = demand * 0.08
    slip.current = s
    if (sim.playing && braking) v.current = Math.max(0, v.current - decel * 9.8 * 3.6 * step * (0.3 + sim.speed) * 0.35)

    const wheelSpeed = (v.current / 3.6) * (1 - s)
    wheelAngle.current += sim.playing ? wheelSpeed * step * sim.speed * 0.6 : 0
    if (disc.current) disc.current.rotation.z = -wheelAngle.current
    if (pedal.current) pedal.current.rotation.z = -(braking ? (airy ? 0.6 : 0.35) * force : 0)
    const gap = braking ? 0.06 : 0.1
    const thin = sim.fault === "worn-pads" ? 0.03 : 0.08
    pads.current.forEach((p, i) => {
      if (!p) return
      p.position.z = (i === 0 ? 1 : -1) * (gap + thin / 2)
      p.scale.z = thin / 0.08
    })
    if (absMat.current) absMat.current.emissiveIntensity = absActive.current ? 0.4 + 0.4 * Math.sin(state.clock.elapsedTime * 40) : sim.fault === "wheel-sensor-fault" ? 0.6 : 0
    if (absMat.current) absMat.current.emissive.set(sim.fault === "wheel-sensor-fault" ? "#ffb020" : "#5fe35a")
    if (discMat.current) discMat.current.emissiveIntensity = braking ? clamp(pressure.current / 120) * 0.5 : approach(discMat.current.emissiveIntensity, 0, step, 1.2)

    flowOn.current = sim.flow && !sim.exploded && sim.playing && braking
    flowSpeed.current = (0.2 + 0.5 * (pressure.current / 120)) * (0.4 + sim.speed)

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      writeTelemetry(telemetry, {
        speed: Math.round(v.current),
        pressure: Math.round(pressure.current),
        slip: Math.round(s * 100),
        locked: s >= 0.99 && v.current > 1,
        abs: absActive.current,
        absFault: sim.fault === "wheel-sensor-fault",
      })
    }
  })

  return (
    <group>
      <Part id="booster" explode={[-0.8, 0.8, 0]} labelAt={[-2.3, 1.15, 0]}>
        <mesh position={[-2.3, 0.55, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.55, 0.55, 0.55, 32]} />
          <Mat color="#26292c" metal={0.5} rough={0.5} />
        </mesh>
        <group ref={pedal} position={[-2.9, 0.55, 0]}>
          <mesh position={[-0.15, -0.6, 0]} rotation={[0, 0, 0.15]}>
            <boxGeometry args={[0.08, 1.3, 0.08]} />
            <Mat color="#6b7075" metal={0.7} rough={0.4} />
          </mesh>
          <mesh position={[-0.25, -1.25, 0]}>
            <boxGeometry args={[0.1, 0.25, 0.4]} />
            <Mat color="#3a3e43" metal={0.3} rough={0.7} />
          </mesh>
        </group>
      </Part>

      <Part id="master-cylinder" explode={[0, 1.0, 0]} labelAt={[-1.55, 1.05, 0]}>
        <mesh position={[-1.55, 0.55, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.16, 0.16, 0.9, 20]} />
          <Mat color="#a7adb3" metal={0.8} rough={0.3} />
        </mesh>
        <mesh position={[-1.55, 0.85, 0]}>
          <boxGeometry args={[0.6, 0.3, 0.35]} />
          <meshStandardMaterial color="#e8e0c4" transparent opacity={0.7} roughness={0.3} />
        </mesh>
      </Part>

      <Part id="abs-modulator" explode={[0, -0.9, 0.6]} labelAt={[-0.3, -0.35, 0.6]}>
        <mesh position={[-0.3, -0.75, 0]}>
          <boxGeometry args={[0.8, 0.5, 0.6]} />
          <meshStandardMaterial ref={absMat} color="#8b9197" metalness={0.6} roughness={0.4} emissive="#5fe35a" emissiveIntensity={0} />
        </mesh>
        {[-0.5, -0.3, -0.1].map((x) => (
          <mesh key={x} position={[x, -0.45, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.18, 12]} />
            <Mat color="#c9a23f" metal={0.6} rough={0.35} />
          </mesh>
        ))}
      </Part>

      <Part id="brake-lines" explode={[0, 0, 1.0]} labelAt={[0.5, -0.55, 0.4]}>
        <Tube curve={line} radius={0.035} color="#b88a2c" />
      </Part>

      <Part id="disc-rotor" explode={[0.6, 0, -0.8]} labelAt={[DISC_X + 0.5, -0.4, 0.15]}>
        <group ref={disc} position={[DISC_X, 0, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[1.0, 1.0, 0.12, 48]} />
            <meshStandardMaterial ref={discMat} color="#9aa0a6" metalness={0.85} roughness={0.35} emissive="#ff5a1f" emissiveIntensity={0} />
          </mesh>
          {Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2
            return (
              <mesh key={i} position={[Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.065]}>
                <circleGeometry args={[0.035, 10]} />
                <meshBasicMaterial color="#2a2d30" />
              </mesh>
            )
          })}
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.1]}>
            <cylinderGeometry args={[0.38, 0.38, 0.16, 6]} />
            <Mat color="#4f5357" metal={0.8} rough={0.3} />
          </mesh>
          <group position={[0, 0, -0.2]}>
            <Gear r={0.42} teeth={36} w={0.05} color="#6b7075" />
          </group>
        </group>
      </Part>

      <Part id="caliper" explode={[0, 1.0, 0]} labelAt={[DISC_X, 1.35, 0.3]}>
        <group position={[DISC_X, 0.88, 0]}>
          <mesh position={[0, 0.12, 0]}>
            <boxGeometry args={[0.7, 0.18, 0.5]} />
            <Mat color="#c0392b" metal={0.4} rough={0.45} />
          </mesh>
          {[0, 1].map((i) => (
            <mesh key={i} position={[0, -0.05, i === 0 ? 0.24 : -0.24]}>
              <boxGeometry args={[0.7, 0.3, 0.08]} />
              <Mat color="#c0392b" metal={0.4} rough={0.45} />
            </mesh>
          ))}
          {[0, 1].map((i) => (
            <mesh key={`pad-${i}`} ref={(m) => { pads.current[i] = m }} position={[0, -0.05, 0]}>
              <boxGeometry args={[0.6, 0.26, 0.08]} />
              <meshStandardMaterial color="#4a3a2a" roughness={0.9} />
            </mesh>
          ))}
        </group>
      </Part>

      <Part id="wheel-sensor" explode={[0.4, -0.7, 0.6]} labelAt={[DISC_X + 0.3, -0.75, -0.3]}>
        <mesh position={[DISC_X, -0.55, -0.32]} rotation={[0.4, 0, 0]}>
          <cylinderGeometry args={[0.05, 0.05, 0.25, 12]} />
          <Mat color="#c9a23f" metal={0.5} rough={0.4} />
        </mesh>
      </Part>

      <FlowParticles curve={line} count={50} speed={flowSpeed} color="#ffd27a" active={flowOn} size={0.06} jitter={0.02} />
    </group>
  )
}
