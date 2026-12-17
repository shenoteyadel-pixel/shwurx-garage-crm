"use client"

import { useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { Mat, Part, writeTelemetry, type SceneProps } from "./shared"
import { Gear, Wheel, approach } from "./parts"

const WHEEL_CIRC = 2.0
const FINAL = 3.5

export default function DifferentialScene({ sim, telemetry }: SceneProps) {
  const ang = useRef({ L: 0, R: 0, carrier: 0, pinion: 0, prop: 0 })
  const rear = useRef(0)
  const temp = useRef(60)
  const tick = useRef(0)
  const ring = useRef<THREE.Group>(null)
  const spiders = useRef<THREE.Group>(null)
  const spiderA = useRef<THREE.Group>(null)
  const spiderB = useRef<THREE.Group>(null)
  const left = useRef<THREE.Group>(null)
  const right = useRef<THREE.Group>(null)
  const pinion = useRef<THREE.Group>(null)
  const prop = useRef<THREE.Group>(null)
  const discs = useRef<(THREE.Mesh | null)[]>([])
  const housingMat = useRef<THREE.MeshStandardMaterial>(null)

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.05)
    const kmh = sim.rpm
    const avg = (kmh / 3.6 / WHEEL_CIRC) * 60
    const scenario = sim.scenario ?? "straight"
    let L = avg
    let R = avg
    let rearTarget = 5
    if (scenario === "corner") {
      L = avg * 1.14
      R = avg * 0.86
      rearTarget = 15
    }
    if (scenario === "slip") {
      const coupled = sim.fault !== "coupling-failure"
      L = coupled ? avg * 0.4 : 0
      R = coupled ? avg * 1.6 : avg * 2
      rearTarget = coupled ? 50 : 0
    }
    if (sim.playing) rear.current = approach(rear.current, rearTarget, step, 0.4)
    const tTarget = sim.fault === "low-diff-oil" ? 130 : sim.fault === "pinion-bearing-wear" ? 95 : 70 + kmh * 0.08
    if (sim.playing) temp.current = approach(temp.current, tTarget, step, 1.5)

    const k = sim.playing ? Math.PI * 2 * sim.speed * 0.05 * step : 0
    const a = ang.current
    const carrierRpm = (L + R) / 2
    a.L += L * k
    a.R += R * k
    a.carrier += carrierRpm * k
    a.pinion += carrierRpm * FINAL * k
    if (ring.current) ring.current.rotation.z = a.carrier
    if (spiders.current) spiders.current.rotation.x = a.carrier
    const spin = (a.L - a.R) * 1.5
    if (spiderA.current) spiderA.current.rotation.y = spin
    if (spiderB.current) spiderB.current.rotation.y = -spin
    if (left.current) left.current.rotation.x = a.L
    if (right.current) right.current.rotation.x = a.R
    const wobble = sim.fault === "pinion-bearing-wear" ? Math.sin(state.clock.elapsedTime * 40) * 0.03 : 0
    if (pinion.current) {
      pinion.current.rotation.z = a.pinion
      pinion.current.position.x = wobble
    }
    if (prop.current) prop.current.rotation.z = a.pinion
    const clamped = rear.current / 50
    discs.current.forEach((d, i) => d && (d.position.z = 2.6 + i * (0.1 - 0.035 * clamped)))
    if (housingMat.current) housingMat.current.emissiveIntensity = sim.fault === "low-diff-oil" ? 0.25 + 0.15 * Math.sin(state.clock.elapsedTime * 4) : 0

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      writeTelemetry(telemetry, {
        left: Math.round(L),
        right: Math.round(R),
        rear: Math.round(rear.current),
        temp: Math.round(temp.current),
        hot: temp.current > 110,
        noAwd: scenario === "slip" && sim.fault === "coupling-failure",
      })
    }
  })

  return (
    <group>
      <Part id="diff-housing" explode={[0, 1.4, 0]} labelAt={[0, 1.1, 0.5]}>
        <mesh>
          <sphereGeometry args={[1.0, 32, 24]} />
          <meshStandardMaterial
            ref={housingMat}
            color="#6b7075"
            metalness={0.6}
            roughness={0.5}
            transparent
            opacity={sim.transparent ? 0.12 : sim.cutaway ? 0.2 : 0.35}
            depthWrite={false}
            emissive="#ff3b1f"
            emissiveIntensity={0}
          />
        </mesh>
      </Part>

      <Part id="ring-gear" explode={[0.9, 0, 0]} labelAt={[0.45, 0.95, 0]}>
        <group ref={ring} position={[0.4, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <Gear r={0.75} teeth={30} w={0.14} color="#c9a23f" />
        </group>
      </Part>

      <Part id="spider-gears" explode={[0, -1.3, 0]} labelAt={[0, -0.55, 0.3]}>
        <group ref={spiders}>
          {[
            [0.38, spiderA],
            [-0.38, spiderB],
          ].map(([y, ref], i) => (
            <group key={i} position={[0, y as number, 0]} ref={ref as React.RefObject<THREE.Group>}>
              <mesh rotation={[0, 0, (y as number) > 0 ? Math.PI : 0]}>
                <coneGeometry args={[0.18, 0.24, 14]} />
                <Mat color="#d7dbdf" metal={0.85} rough={0.25} />
              </mesh>
            </group>
          ))}
          <mesh>
            <cylinderGeometry args={[0.04, 0.04, 0.9, 10]} />
            <Mat color="#9aa0a6" metal={0.9} rough={0.2} />
          </mesh>
        </group>
      </Part>

      <Part id="axle-shafts" explode={[0, 0, 1.2]} labelAt={[-1.8, 0.25, 0]}>
        <group ref={left} position={[-0.25, 0, 0]}>
          <mesh position={[-1.35, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.07, 0.07, 2.7, 14]} />
            <Mat color="#d0d4d8" metal={0.95} rough={0.15} />
          </mesh>
          <mesh rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.24, 0.2, 16]} />
            <Mat color="#a7adb3" metal={0.85} rough={0.25} />
          </mesh>
          <group position={[-2.9, 0, 0]}>
            <Wheel />
          </group>
        </group>
        <group ref={right} position={[0.25, 0, 0]}>
          <mesh position={[1.35, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.07, 0.07, 2.7, 14]} />
            <Mat color="#d0d4d8" metal={0.95} rough={0.15} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <coneGeometry args={[0.24, 0.2, 16]} />
            <Mat color="#a7adb3" metal={0.85} rough={0.25} />
          </mesh>
          <group position={[2.9, 0, 0]}>
            <Wheel />
          </group>
        </group>
      </Part>

      <Part id="pinion" explode={[0, 0, 1.0]} labelAt={[0.3, 0.3, 1.2]}>
        <group ref={pinion} position={[0, 0, 0.95]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.24, 0.3, 14]} />
            <Mat color="#d7dbdf" metal={0.85} rough={0.25} />
          </mesh>
          <mesh position={[0, 0, 0.6]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.08, 0.08, 1.0, 14]} />
            <Mat color="#d0d4d8" metal={0.95} rough={0.15} />
          </mesh>
        </group>
      </Part>

      <Part id="center-coupling" explode={[0, 0.8, 1.0]} labelAt={[0.6, 0.5, 2.9]}>
        <mesh position={[0, 0, 2.9]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.45, 0.45, 0.9, 28, 1, true]} />
          <Mat color="#4f5357" housing metal={0.6} rough={0.45} />
        </mesh>
        {Array.from({ length: 6 }, (_, i) => (
          <mesh key={i} ref={(m) => { discs.current[i] = m }} position={[0, 0, 2.6 + i * 0.1]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.38, 0.38, 0.03, 24]} />
            <meshStandardMaterial color={i % 2 ? "#c3c8cd" : "#8a5a2b"} metalness={i % 2 ? 0.9 : 0.1} roughness={0.4} />
          </mesh>
        ))}
        <group ref={prop} position={[0, 0, 3.8]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 1.0, 14]} />
            <Mat color="#d0d4d8" metal={0.95} rough={0.15} />
          </mesh>
        </group>
      </Part>
    </group>
  )
}
