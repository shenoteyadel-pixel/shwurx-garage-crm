"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"
import { Wheel, clamp } from "./parts"

const WHEEL_X = 1.7
const WHEEL_Y = -1.0
const BUMP_SPACING = 3.2

function helix(turns: number, r: number, h: number) {
  const pts: [number, number, number][] = []
  const n = turns * 16
  for (let i = 0; i <= n; i++) {
    const a = (i / 16) * Math.PI * 2
    pts.push([Math.cos(a) * r, (i / n) * h - h / 2, Math.sin(a) * r])
  }
  return curveOf(pts)
}

export default function SuspensionScene({ sim, telemetry }: SceneProps) {
  const roadPos = useRef(0)
  const body = useRef({ y: 0, v: 0 })
  const wheelY = useRef(0)
  const steer = useRef(0)
  const wheelAngle = useRef(0)
  const peak = useRef(0)
  const tick = useRef(0)
  const bodyG = useRef<THREE.Group>(null)
  const corner = useRef<THREE.Group>(null)
  const wheel = useRef<THREE.Group>(null)
  const spring = useRef<THREE.Group>(null)
  const rod = useRef<THREE.Mesh>(null)
  const arm = useRef<THREE.Group>(null)
  const rack = useRef<THREE.Group>(null)
  const tieRod = useRef<THREE.Group>(null)
  const bumps = useRef<(THREE.Mesh | null)[]>([])

  const coil = useMemo(() => helix(7, 0.26, 1.2), [])

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.033)
    const scenario = sim.scenario ?? "bumpy"
    const kmh = sim.rpm
    const ms = kmh / 3.6
    if (sim.playing) roadPos.current += ms * step * sim.speed * 0.25

    const local = ((roadPos.current % BUMP_SPACING) + BUMP_SPACING) % BUMP_SPACING
    const bumpH = scenario === "bumpy" ? 0.16 : scenario === "smooth" ? 0.03 : 0.05
    const d = local - BUMP_SPACING / 2
    const road = Math.abs(d) < 0.4 ? bumpH * Math.cos((d / 0.4) * (Math.PI / 2)) ** 2 : 0
    wheelY.current = road

    const brokenSpring = sim.fault === "broken-spring"
    const k = brokenSpring ? 35 : 60
    const c = (sim.fault === "worn-damper" ? 0.06 : 0.45) * 2 * Math.sqrt(k)
    const sag = brokenSpring ? -0.16 : 0
    if (sim.playing) {
      const b = body.current
      const sub = 4
      for (let i = 0; i < sub; i++) {
        const h = (step * (0.3 + sim.speed)) / sub
        const acc = -k * (b.y - wheelY.current - sag) - c * b.v
        b.v += acc * h
        b.y += b.v * h
      }
    }
    peak.current = Math.max(peak.current * 0.985, Math.abs(body.current.y - sag))

    const steerTarget = scenario === "corner" ? Math.sin(state.clock.elapsedTime * 0.7) * 0.42 : 0
    const play = sim.fault === "worn-tie-rod" ? Math.sin(state.clock.elapsedTime * 23) * 0.05 * clamp(kmh / 60) : 0
    steer.current = steerTarget + play
    wheelAngle.current += sim.playing ? (ms / 0.35) * step * sim.speed * 0.25 : 0

    const travel = wheelY.current - body.current.y
    if (bodyG.current) bodyG.current.position.y = body.current.y
    if (corner.current) {
      corner.current.position.y = wheelY.current
      corner.current.rotation.y = steer.current
    }
    if (wheel.current) wheel.current.rotation.x = wheelAngle.current
    const len = 1.2 - travel
    if (spring.current) {
      spring.current.position.y = (WHEEL_Y + 0.4 + wheelY.current + 1.0 + body.current.y) / 2 + 0.1
      spring.current.scale.y = clamp(len / 1.2, 0.5, 1.4)
    }
    if (rod.current) rod.current.position.y = 0.55 + body.current.y
    if (arm.current) arm.current.rotation.z = Math.atan2(wheelY.current - body.current.y, 1.4)
    if (rack.current) rack.current.position.x = -steerTarget * 0.35
    if (tieRod.current) tieRod.current.position.set(-steerTarget * 0.35, wheelY.current * 0.6, 0)
    bumps.current.forEach((m, i) => {
      if (!m) return
      const z = ((i * BUMP_SPACING - roadPos.current) % (BUMP_SPACING * 3) + BUMP_SPACING * 3) % (BUMP_SPACING * 3) - BUMP_SPACING * 1.5
      m.position.z = z
      m.scale.y = bumpH / 0.16 + 0.01
    })

    tick.current += dt
    if (tick.current > 0.15) {
      tick.current = 0
      writeTelemetry(telemetry, {
        travel: Math.round(travel * 400),
        steer: Math.round((steer.current * 180) / Math.PI),
        motion: Math.round(peak.current * 400),
        bouncy: peak.current > 0.09,
        height: brokenSpring ? -64 : 0,
        low: brokenSpring,
      })
    }
  })

  return (
    <group>
      <mesh position={[WHEEL_X, WHEEL_Y - 0.72, 0]}>
        <boxGeometry args={[1.6, 0.04, 9.6]} />
        <meshStandardMaterial color="#3a3d40" roughness={0.95} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => { bumps.current[i] = m }} position={[WHEEL_X, WHEEL_Y - 0.7, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.16, 0.16, 1.5, 20, 1, false, 0, Math.PI]} />
          <meshStandardMaterial color="#5c6166" roughness={0.9} />
        </mesh>
      ))}

      <group ref={bodyG}>
        <mesh position={[0, 1.25, 0]}>
          <boxGeometry args={[3.0, 0.3, 1.6]} />
          <Mat color="#4f5357" metal={0.4} rough={0.55} housing />
        </mesh>
        <Part id="damper" explode={[0.4, 0.8, 0.6]} labelAt={[WHEEL_X - 0.45, 0.55, 0.3]}>
          <mesh position={[WHEEL_X - 0.4, 0.55, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 0.9, 18]} />
            <Mat color="#c9a23f" metal={0.7} rough={0.35} />
          </mesh>
        </Part>
      </group>

      <Part id="coil-spring" explode={[0.6, 0.6, 0]} labelAt={[WHEEL_X - 0.05, 0.3, 0.35]}>
        <group ref={spring} position={[WHEEL_X - 0.4, 0.2, 0]}>
          <Tube curve={coil} radius={0.035} color="#1f5f9e" />
        </group>
      </Part>
      <mesh ref={rod} position={[WHEEL_X - 0.4, 0.55, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 2.0, 12]} />
        <meshStandardMaterial color="#d0d4d8" metalness={0.95} roughness={0.15} />
      </mesh>

      <Part id="control-arm" explode={[0, -0.6, 0.8]} labelAt={[0.6, WHEEL_Y - 0.15, 0.3]}>
        <group ref={arm} position={[-0.1, WHEEL_Y - 0.25, 0]}>
          <mesh position={[0.7, 0, 0]}>
            <boxGeometry args={[1.4, 0.1, 0.55]} />
            <Mat color="#6b7075" metal={0.7} rough={0.4} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 0.6, 14]} />
            <Mat color="#26292c" metal={0.1} rough={0.9} />
          </mesh>
        </group>
      </Part>

      <group ref={corner} position={[0, 0, 0]}>
        <group position={[WHEEL_X, WHEEL_Y, 0]}>
          <group ref={wheel}>
            <Wheel r={0.7} width={0.45} />
          </group>
          <mesh position={[-0.35, 0.1, 0]}>
            <boxGeometry args={[0.18, 0.8, 0.3]} />
            <meshStandardMaterial color="#8b9197" metalness={0.7} roughness={0.4} />
          </mesh>
        </group>
      </group>

      <Part id="steering-rack" explode={[-0.6, 0, 0.8]} labelAt={[-0.6, WHEEL_Y + 0.35, 0.8]}>
        <mesh position={[-0.6, WHEEL_Y + 0.15, 0.7]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.12, 0.12, 2.2, 18]} />
          <Mat color="#8b9197" housing metal={0.6} rough={0.45} />
        </mesh>
        <group ref={rack}>
          <mesh position={[-0.6, WHEEL_Y + 0.15, 0.7]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.05, 0.05, 2.7, 12]} />
            <Mat color="#d0d4d8" metal={0.95} rough={0.15} />
          </mesh>
        </group>
      </Part>

      <Part id="tie-rod" explode={[0.3, 0.3, 1.0]} labelAt={[0.9, WHEEL_Y + 0.4, 0.7]}>
        <group ref={tieRod}>
          <mesh position={[0.95, WHEEL_Y + 0.15, 0.6]} rotation={[0, 0.15, Math.PI / 2]}>
            <cylinderGeometry args={[0.04, 0.04, 1.0, 12]} />
            <Mat color="#a7adb3" metal={0.85} rough={0.25} />
          </mesh>
          <mesh position={[1.45, WHEEL_Y + 0.15, 0.5]}>
            <sphereGeometry args={[0.08, 14, 14]} />
            <Mat color="#4f5357" metal={0.7} rough={0.4} />
          </mesh>
        </group>
      </Part>

      <Part id="eps-motor" explode={[-0.6, 0.6, 0.6]} labelAt={[-1.2, WHEEL_Y + 0.6, 1.0]}>
        <mesh position={[-1.2, WHEEL_Y + 0.35, 0.95]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.2, 0.2, 0.45, 24]} />
          <Mat color="#26292c" metal={0.5} rough={0.5} />
        </mesh>
      </Part>
    </group>
  )
}
