"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { FlowParticles, Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"
import { approach, clamp } from "./parts"

const SLICES = 6

function Rotor({ twist, color }: { twist: number; color: string }) {
  return (
    <group>
      {Array.from({ length: SLICES }, (_, s) => (
        <group key={s} position={[-1.2 + (s + 0.5) * (2.4 / SLICES), 0, 0]} rotation={[s * twist, 0, 0]}>
          {[0, 1, 2].map((i) => (
            <mesh key={i} rotation={[(i / 3) * Math.PI * 2, 0, 0]} position={[0, 0, 0]}>
              <boxGeometry args={[2.4 / SLICES - 0.02, 0.62, 0.16]} />
              <Mat color={color} metal={0.85} rough={0.25} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.06, 0.06, 2.9, 12]} />
        <Mat color="#d0d4d8" metal={0.95} rough={0.15} />
      </mesh>
    </group>
  )
}

function Impeller() {
  return (
    <group rotation={[0, 0, -Math.PI / 2]}>
      <mesh>
        <coneGeometry args={[0.38, 0.5, 28]} />
        <Mat color="#d7dbdf" metal={0.9} rough={0.2} />
      </mesh>
      {Array.from({ length: 10 }, (_, i) => (
        <group key={i} rotation={[0, (i / 10) * Math.PI * 2, 0]}>
          <mesh position={[0.26, -0.05, 0]} rotation={[0, 0, 0.4]}>
            <boxGeometry args={[0.3, 0.4, 0.025]} />
            <Mat color="#d7dbdf" metal={0.9} rough={0.2} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export default function SuperchargerScene({ sim, telemetry }: SceneProps) {
  const boost = useRef(0)
  const angle = useRef(0)
  const tick = useRef(0)
  const rotorA = useRef<THREE.Group>(null)
  const rotorB = useRef<THREE.Group>(null)
  const impeller = useRef<THREE.Group>(null)
  const pulleys = useRef<THREE.Group[]>([])
  const flap = useRef<THREE.Group>(null)
  const flowOn = useRef(true)
  const bypassOn = useRef(false)
  const airSpeed = useRef(0.3)
  const airColor = useRef(new THREE.Color("#7cc4ff"))

  const type = sim.scenario ?? "roots"
  const centrifugal = type === "centrifugal"
  const twist = type === "twin-screw" ? 0.32 : 0

  const airPath = useMemo(() => curveOf([[3.8, 0.75, 0], [2.6, 0.75, 0], [1.4, 0.95, 0], [0, 0.95, 0], [-1.0, 0.75, 0], [-0.4, 0.05, 0], [0.6, -0.15, 0], [1.4, -0.75, 0], [1.4, -1.6, 0]]), [])
  const bypassPath = useMemo(() => curveOf([[-0.6, 1.4, 0], [0.4, 1.7, 0], [1.6, 1.7, 0], [2.4, 1.2, 0]]), [])
  const belt = useMemo(() => curveOf([[-2.4, 1.15, 0], [-2.4, 0.75, 0.42], [-2.4, -1.6, 0.58], [-2.4, -2.18, 0], [-2.4, -1.6, -0.58], [-2.4, 0.75, -0.42]], true), [])

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05)
    const rpm = sim.rpm
    let ratio = centrifugal ? 3.6 : 2.2
    let target =
      type === "centrifugal" ? 0.95 * (rpm / 6500) ** 2 : type === "twin-screw" ? 0.85 * (1 - Math.exp(-rpm / 1100)) : 0.72 * (1 - Math.exp(-rpm / 1300))
    const bypassOpen = sim.fault === "bypass-stuck-open" || rpm < 1500
    if (sim.fault === "belt-slip" && rpm > 3200) {
      const slip = clamp((rpm - 3200) / 3000) * 0.45
      ratio *= 1 - slip
      target *= 1 - slip * 1.2
    }
    if (bypassOpen) target *= sim.fault === "bypass-stuck-open" ? 0.18 : 0.1
    if (sim.playing) boost.current = approach(boost.current, target, step, 0.25)

    const rotorRpm = rpm * ratio
    const w = sim.playing ? (rotorRpm / 60) * Math.PI * 2 * sim.speed * 0.04 : 0
    angle.current += w * step
    const rattle = sim.fault === "coupler-wear" && rpm < 2000 ? Math.sin(angle.current * 9) * 0.06 : 0
    if (rotorA.current) rotorA.current.rotation.x = angle.current + rattle
    if (rotorB.current) rotorB.current.rotation.x = -angle.current + Math.PI / 3 - rattle
    if (impeller.current) impeller.current.rotation.x = angle.current * 2
    pulleys.current.forEach((p, i) => p && (p.rotation.x = angle.current / (i === 0 ? 1 : ratio)))
    if (flap.current) flap.current.rotation.z = bypassOpen ? -1.1 : 0

    const flow = sim.flow && !sim.exploded && sim.playing
    flowOn.current = flow
    bypassOn.current = flow && bypassOpen
    const norm = clamp(boost.current / 0.95)
    airSpeed.current = (0.08 + 0.4 * (rpm / 6500)) * (0.4 + sim.speed)
    airColor.current.set("#7cc4ff").lerp(new THREE.Color("#ffd27a"), norm * 0.45)

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      writeTelemetry(telemetry, { boost: Number(boost.current.toFixed(2)), rotorK: Number((rotorRpm / 1000).toFixed(1)), bypass: bypassOpen, slipping: sim.fault === "belt-slip" && rpm > 3200 })
    }
  })

  return (
    <group>
      <Part id="sc-case" explode={[0, 1.1, 0]} labelAt={[0, 1.55, 0.4]}>
        {centrifugal ? (
          <group position={[-1.0, 0.85, 0]}>
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.7, 0.26, 18, 48]} />
              <Mat color="#b9bec3" housing metal={0.6} rough={0.45} />
            </mesh>
            <mesh position={[1.4, -0.1, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.32, 0.32, 2.2, 28, 1, true]} />
              <Mat color="#b9bec3" housing metal={0.6} rough={0.45} />
            </mesh>
          </group>
        ) : (
          <mesh position={[0, 0.85, 0]}>
            <boxGeometry args={[2.8, 0.95, 1.6]} />
            <Mat color="#b9bec3" housing metal={0.6} rough={0.45} />
          </mesh>
        )}
        <mesh position={[0, -1.15, 0]}>
          <boxGeometry args={[3.0, 0.7, 1.7]} />
          <Mat color="#3a3e43" housing metal={0.4} rough={0.6} />
        </mesh>
      </Part>

      <Part id="rotors" explode={[0, 0.4, 1.4]} labelAt={[0.3, 0.85, 0.7]}>
        {centrifugal ? (
          <group ref={impeller} position={[-1.0, 0.85, 0]}>
            <Impeller />
          </group>
        ) : (
          <group position={[0, 0.85, 0]}>
            <group ref={rotorA} position={[0, 0, 0.36]}>
              <Rotor twist={twist} color="#d7dbdf" />
            </group>
            <group ref={rotorB} position={[0, 0, -0.36]}>
              <Rotor twist={-twist} color="#a7adb3" />
            </group>
          </group>
        )}
      </Part>

      <Part id="drive-belt" explode={[-1.0, 0, 0]} labelAt={[-2.4, -0.6, 0.7]}>
        {[
          [0.75, 0.38],
          [-1.6, 0.55],
        ].map(([y, r], i) => (
          <group key={i} position={[-2.4, y, 0]} ref={(g) => { if (g) pulleys.current[i] = g }}>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[r, r, 0.22, 32]} />
              <Mat color="#4f5357" metal={0.8} rough={0.3} />
            </mesh>
            <mesh position={[-0.12, r * 0.6, 0]}>
              <boxGeometry args={[0.02, 0.08, 0.08]} />
              <Mat color="#c9a23f" metal={0.4} rough={0.5} />
            </mesh>
          </group>
        ))}
        <Tube curve={belt} radius={0.05} color="#202326" />
      </Part>

      <Part id="bypass-valve" explode={[0, 1.0, 0.6]} labelAt={[-0.6, 1.75, 0.3]}>
        <group position={[-0.6, 1.45, 0]}>
          <mesh>
            <cylinderGeometry args={[0.16, 0.16, 0.25, 20]} />
            <Mat color="#4f5357" metal={0.7} rough={0.4} />
          </mesh>
          <group ref={flap} position={[0, 0.14, 0]}>
            <mesh position={[0.12, 0, 0]}>
              <boxGeometry args={[0.26, 0.03, 0.22]} />
              <Mat color="#c9a23f" metal={0.6} rough={0.35} />
            </mesh>
          </group>
        </group>
      </Part>

      <Part id="sc-intercooler" explode={[0, -0.4, 1.3]} labelAt={[1.1, -0.15, 0.9]}>
        <mesh position={[0, -0.15, 0]}>
          <boxGeometry args={[2.6, 0.32, 1.4]} />
          <Mat color="#2f6f8f" metal={0.5} rough={0.4} />
        </mesh>
        {Array.from({ length: 12 }, (_, i) => (
          <mesh key={i} position={[-1.2 + i * 0.22, -0.15, 0.71]}>
            <boxGeometry args={[0.03, 0.3, 0.02]} />
            <Mat color="#9bb7c6" metal={0.7} rough={0.3} />
          </mesh>
        ))}
      </Part>

      <FlowParticles curve={airPath} count={110} speed={airSpeed} color={airColor} active={flowOn} size={0.08} jitter={0.14} />
      <FlowParticles curve={bypassPath} count={30} speed={airSpeed} color="#cfe7ff" active={bypassOn} size={0.07} jitter={0.08} />
    </group>
  )
}
