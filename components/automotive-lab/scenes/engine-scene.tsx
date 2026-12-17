"use client"

import { useMemo, useRef } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import { FlowParticles, Mat, Part, Tube, curveOf, writeTelemetry, type SceneProps } from "./shared"

const XS = [-1.5, -0.5, 0.5, 1.5]
/** Firing order 1-3-4-2: cycle offset (crank degrees) for each cylinder. */
const OFFSET = [0, 540, 180, 360]
const PIN = [0, Math.PI, Math.PI, 0]
const R = 0.35
const ROD = 1.2
const DECK = 1.95
const CAM_Y = 2.75
const VZ = 0.24
const STROKES = ["intake", "compression", "power", "exhaust"] as const
const DEG = Math.PI / 180

function pistonPinY(phi: number) {
  return R * Math.cos(phi) + Math.sqrt(ROD * ROD - R * R * Math.sin(phi) ** 2)
}
function lift(c: number, start: number, dur: number) {
  const t = (((c - start) % 720) + 720) % 720
  return t < dur ? Math.sin((Math.PI * t) / dur) : 0
}
const INTAKE = { start: 710, dur: 230 }
const EXHAUST = { start: 500, dur: 230 }

export default function EngineScene({ sim, telemetry }: SceneProps) {
  const theta = useRef(0)
  const lastCycle = useRef<number[]>([-1, -1, -1, -1])
  const fires = useRef<boolean[]>([true, true, true, true])
  const tick = useRef(0)

  const root = useRef<THREE.Group>(null)
  const crank = useRef<THREE.Group>(null)
  const camI = useRef<THREE.Group>(null)
  const camE = useRef<THREE.Group>(null)
  const pistons = useRef<(THREE.Group | null)[]>([])
  const rods = useRef<(THREE.Mesh | null)[]>([])
  const vIn = useRef<(THREE.Group | null)[]>([])
  const vEx = useRef<(THREE.Group | null)[]>([])
  const flashes = useRef<(THREE.Mesh | null)[]>([])
  const burns = useRef<(THREE.Mesh | null)[]>([])
  const sprays = useRef<(THREE.Mesh | null)[]>([])
  const pulleys = useRef<(THREE.Group | null)[]>([])

  const exhaustOn = useMemo(() => XS.map(() => ({ current: false })), [])
  const intakeActive = useMemo(() => XS.map(() => ({ current: false })), [])
  const leakOn = useRef(false)
  const beltSpeed = useRef(0)
  const gasSpeed = useRef(0.8)

  const intakeCurves = useMemo(() => XS.map((x) => curveOf([[x, 2.25, -1.5], [x, 2.25, -0.75], [x, 2.1, -0.35], [x, 1.9, -0.15]])), [])
  const exhaustCurves = useMemo(() => XS.map((x) => curveOf([[x, 1.9, 0.15], [x, 2.15, 0.45], [x, 2.25, 0.95], [x * 0.6 + 0.9, 2.2, 1.4], [2.4, 1.9, 1.45], [2.6, 0.8, 1.45]])), [])
  const leakCurve = useMemo(() => curveOf([[XS[2] + 0.36, 1.5, 0.1], [XS[2] + 0.4, 1.0, 0.2], [XS[2] + 0.3, 0.4, 0.35]]), [])
  const beltCurve = useMemo(
    () =>
      curveOf(
        [
          [-2.3, -0.13, 0],
          [-2.3, 0, 0.13],
          [-2.3, CAM_Y - 0.05, VZ + 0.25],
          [-2.3, CAM_Y + 0.24, VZ],
          [-2.3, CAM_Y + 0.12, 0],
          [-2.3, CAM_Y + 0.24, -VZ],
          [-2.3, CAM_Y - 0.05, -VZ - 0.25],
          [-2.3, 0, -0.13],
        ],
        true,
      ),
    [],
  )
  const beltLength = useMemo(() => beltCurve.getLength(), [beltCurve])

  const fault = sim.fault

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.05)
    if (sim.playing) theta.current += sim.rpm * 6 * sim.speed * step
    const th = theta.current
    const shift = fault === "valve-timing" ? 30 : 0
    const exploded = sim.exploded

    if (crank.current) crank.current.rotation.x = th * DEG
    if (camI.current) camI.current.rotation.x = ((th - shift) / 2) * DEG
    if (camE.current) camE.current.rotation.x = ((th - shift) / 2) * DEG
    pulleys.current.forEach((p, i) => {
      if (p) p.rotation.x = (i === 0 ? th : (th - shift) / 2) * DEG
    })
    beltSpeed.current = sim.playing ? (sim.rpm * 6 * sim.speed * DEG * 0.12) / beltLength : 0
    gasSpeed.current = sim.playing ? 0.4 + sim.speed * 3 : 0

    let firing = 0
    let shake = 0
    XS.forEach((x, i) => {
      const c = (((th - OFFSET[i]) % 720) + 720) % 720
      const cycle = Math.floor((th - OFFSET[i]) / 720)
      if (cycle !== lastCycle.current[i]) {
        lastCycle.current[i] = cycle
        fires.current[i] = fault === "ignition-failure" ? Math.random() > 0.4 : true
      }
      const phi = th * DEG + PIN[i]
      const py = pistonPinY(phi)
      const cy = R * Math.cos(phi)
      const cz = R * Math.sin(phi)
      const p = pistons.current[i]
      if (p) p.position.set(x, py, 0)
      const rod = rods.current[i]
      if (rod) {
        rod.position.set(x, (py + cy) / 2, cz / 2)
        rod.rotation.x = Math.atan2(-cz, py - cy)
      }
      const li = lift(c - shift, INTAKE.start, INTAKE.dur)
      const le = lift(c - shift, EXHAUST.start, EXHAUST.dur)
      vIn.current[i]?.position.set(x, -li * 0.12, -VZ)
      vEx.current[i]?.position.set(x, -le * 0.12, VZ)
      intakeActive[i].current = sim.flow && li > 0.15 && !exploded
      exhaustOn[i].current = sim.flow && le > 0.15 && !exploded

      const noSpark = fault === "misfire" && i === 1
      const noFuel = fault === "injection-failure" && i === 0
      let strength = 1
      if (noSpark || noFuel || !fires.current[i]) strength = 0
      if (fault === "compression-loss" && i === 2) strength = 0.3

      const flash = flashes.current[i]
      if (flash) {
        const sparkWindow = c > 345 && c < 368
        flash.visible = sparkWindow && !noSpark && !exploded
        const s = fault === "ignition-failure" ? 0.45 : 1
        flash.scale.setScalar(s)
      }
      const burn = burns.current[i]
      if (burn) {
        const t = c >= 360 && c < 470 ? 1 - (c - 360) / 110 : 0
        const intensity = t * strength
        const top = py + 0.3
        const h = Math.max(DECK - top, 0.02)
        burn.visible = intensity > 0.02 && !exploded
        burn.position.set(x, top + h / 2, 0)
        burn.scale.set(1, h, 1)
        ;(burn.material as THREE.MeshBasicMaterial).opacity = 0.15 + intensity * 0.7
      }
      if (c >= 360 && c < 540) firing = i + 1
      if (fault === "misfire" && i === 1 && c > 360 && c < 420) shake = Math.sin(state.clock.elapsedTime * 90) * 0.012

      const spray = sprays.current[i]
      if (spray) spray.visible = c > 10 && c < 150 && !noFuel && !exploded && sim.flow
      if (i === 2) leakOn.current = fault === "compression-loss" && c > 180 && c < 540 && sim.flow && !exploded
    })
    if (root.current) root.current.position.y = shake

    tick.current += dt
    if (tick.current > 0.12) {
      tick.current = 0
      const c1 = ((th % 720) + 720) % 720
      writeTelemetry(telemetry, {
        cycle: Math.round(c1),
        stroke: STROKES[Math.floor(c1 / 180) % 4],
        firing,
      })
    }
  })

  return (
    <group ref={root} position={[0, -1, 0]}>
      <Part id="cylinder-block" labelAt={[2.1, 0.2, 0.7]}>
        <mesh position={[0, 0.725, 0]}>
          <boxGeometry args={[4.2, 2.45, 1.3]} />
          <Mat color="#7d8489" housing metal={0.55} rough={0.5} />
        </mesh>
        <mesh position={[0, -0.75, 0]}>
          <boxGeometry args={[4.0, 0.5, 1.2]} />
          <Mat color="#5d6368" housing metal={0.5} rough={0.55} />
        </mesh>
      </Part>

      <Part id="cylinder-head" explode={[0, 1.3, 0]} labelAt={[2.1, 2.25, 0.7]}>
        <mesh position={[0, 2.25, 0]}>
          <boxGeometry args={[4.2, 0.6, 1.3]} />
          <Mat color="#9aa1a6" housing metal={0.55} rough={0.45} />
        </mesh>
      </Part>

      <Part id="pistons" explode={[0, 0.5, 0]} labelAt={[XS[3], 1.6, 0.5]}>
        {XS.map((x, i) => (
          <group key={x} ref={(el) => { pistons.current[i] = el }}>
            <mesh position={[0, 0.075, 0]}>
              <cylinderGeometry args={[0.38, 0.38, 0.45, 32]} />
              <Mat color="#c7cbcf" metal={0.8} rough={0.25} />
            </mesh>
            <mesh position={[0, 0.2, 0]}>
              <cylinderGeometry args={[0.385, 0.385, 0.04, 32]} />
              <Mat color="#3a3f44" metal={0.9} rough={0.3} />
            </mesh>
          </group>
        ))}
      </Part>

      <Part id="connecting-rods" explode={[0, -0.3, 0.9]} labelAt={[XS[0], 0.6, 0.5]}>
        {XS.map((x, i) => (
          <mesh key={x} ref={(el) => { rods.current[i] = el }}>
            <boxGeometry args={[0.1, ROD, 0.14]} />
            <Mat color="#5c6268" metal={0.85} rough={0.3} />
          </mesh>
        ))}
      </Part>

      <Part id="crankshaft" explode={[0, -1.2, 0]} labelAt={[-1, -0.3, 0.7]}>
        <group ref={crank}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.12, 0.12, 4.6, 20]} />
            <Mat color="#4a4f55" metal={0.9} rough={0.25} />
          </mesh>
          {XS.map((x, i) => (
            <group key={x} position={[x, 0, 0]} rotation={[PIN[i], 0, 0]}>
              <mesh position={[0, R, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.1, 0.1, 0.32, 16]} />
                <Mat color="#6b7178" metal={0.9} rough={0.2} />
              </mesh>
              {[-0.2, 0.2].map((dx) => (
                <group key={dx}>
                  <mesh position={[dx, R / 2, 0]}>
                    <boxGeometry args={[0.08, R + 0.25, 0.3]} />
                    <Mat color="#4a4f55" metal={0.9} rough={0.3} />
                  </mesh>
                  <mesh position={[dx, -0.22, 0]}>
                    <boxGeometry args={[0.08, 0.26, 0.5]} />
                    <Mat color="#43484e" metal={0.9} rough={0.3} />
                  </mesh>
                </group>
              ))}
            </group>
          ))}
        </group>
      </Part>

      <Part id="camshafts" explode={[0, 2.2, 0]} labelAt={[1.2, CAM_Y + 0.3, 0]}>
        {[
          { ref: camI, z: -VZ, peak: INTAKE.start + INTAKE.dur / 2 },
          { ref: camE, z: VZ, peak: EXHAUST.start + EXHAUST.dur / 2 },
        ].map((cam) => (
          <group key={cam.z} position={[0, CAM_Y, cam.z]}>
            <group ref={cam.ref}>
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.06, 0.06, 4.4, 12]} />
                <Mat color="#3d4247" metal={0.9} rough={0.3} />
              </mesh>
              {XS.map((x, i) => (
                <group key={x} position={[x, 0, 0]} rotation={[-((OFFSET[i] + cam.peak) / 2) * DEG, 0, 0]}>
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.1, 0.1, 0.16, 20]} />
                    <Mat color="#565c62" metal={0.9} rough={0.25} />
                  </mesh>
                  <mesh position={[0, -0.09, 0]}>
                    <boxGeometry args={[0.16, 0.12, 0.12]} />
                    <Mat color="#565c62" metal={0.9} rough={0.25} />
                  </mesh>
                </group>
              ))}
            </group>
          </group>
        ))}
      </Part>

      <Part id="valves" explode={[0, 0.9, 0]} labelAt={[XS[1], 2.65, -0.5]}>
        {XS.map((x, i) =>
          (["in", "ex"] as const).map((kind) => (
            <group
              key={`${x}-${kind}`}
              ref={(el) => {
                ;(kind === "in" ? vIn : vEx).current[i] = el
              }}
              position={[x, 0, kind === "in" ? -VZ : VZ]}
            >
              <mesh position={[0, 2.315, 0]}>
                <cylinderGeometry args={[0.025, 0.025, 0.57, 8]} />
                <Mat color={kind === "in" ? "#b9c6d2" : "#c9a77a"} metal={0.85} rough={0.3} />
              </mesh>
              <mesh position={[0, DECK + 0.03, 0]}>
                <cylinderGeometry args={[0.12, 0.06, 0.04, 20]} />
                <Mat color={kind === "in" ? "#b9c6d2" : "#c9a77a"} metal={0.85} rough={0.3} />
              </mesh>
            </group>
          )),
        )}
      </Part>

      <Part id="spark-plugs" explode={[0, 1.8, 0]} labelAt={[XS[2], 3.1, 0]}>
        {XS.map((x) => (
          <group key={x} position={[x, 0, 0]}>
            <mesh position={[0, 2.3, 0]}>
              <cylinderGeometry args={[0.045, 0.045, 0.6, 10]} />
              <Mat color="#e5e5e2" metal={0.1} rough={0.6} />
            </mesh>
            <mesh position={[0, 2.85, 0]}>
              <cylinderGeometry args={[0.07, 0.07, 0.45, 10]} />
              <Mat color="#26292c" metal={0.2} rough={0.6} />
            </mesh>
          </group>
        ))}
      </Part>

      <Part id="fuel-injectors" explode={[0, 1, -1.2]} labelAt={[XS[0], 2.95, -0.9]}>
        {XS.map((x, i) => (
          <group key={x} position={[x, 0, -0.9]}>
            <mesh position={[0, 2.65, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 0.45, 10]} />
              <Mat color="#2f3438" metal={0.4} rough={0.5} />
            </mesh>
            <mesh ref={(el) => { sprays.current[i] = el }} position={[0, 2.33, 0]} visible={false}>
              <coneGeometry args={[0.09, 0.2, 14, 1, true]} />
              <meshBasicMaterial color="#ffd36b" transparent opacity={0.55} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          </group>
        ))}
      </Part>

      <Part id="intake-manifold" explode={[0, 0.5, -1.2]} labelAt={[-2.2, 2.25, -1.5]}>
        <mesh position={[0, 2.25, -1.5]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.28, 0.28, 4.0, 24]} />
          <Mat color="#3b4045" metal={0.2} rough={0.7} housing />
        </mesh>
        {XS.map((x) => (
          <mesh key={x} position={[x, 2.25, -0.95]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.12, 0.12, 0.9, 16]} />
            <Mat color="#3b4045" metal={0.2} rough={0.7} housing />
          </mesh>
        ))}
      </Part>

      <Part id="exhaust-manifold" explode={[0, 0.5, 1.2]} labelAt={[2.4, 1.4, 1.45]}>
        {XS.map((x) => (
          <mesh key={x} position={[x, 2.25, 0.95]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.11, 0.11, 0.9, 16]} />
            <Mat color="#8a5a3c" metal={0.6} rough={0.5} emissive="#ff5a1f" emissiveIntensity={sim.playing ? 0.12 : 0} housing />
          </mesh>
        ))}
        <mesh position={[0.4, 2.25, 1.42]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.17, 0.17, 4.4, 18]} />
          <Mat color="#8a5a3c" metal={0.6} rough={0.5} emissive="#ff5a1f" emissiveIntensity={sim.playing ? 0.12 : 0} housing />
        </mesh>
        <mesh position={[2.6, 1.5, 1.45]}>
          <cylinderGeometry args={[0.17, 0.17, 1.5, 18]} />
          <Mat color="#8a5a3c" metal={0.6} rough={0.5} housing />
        </mesh>
      </Part>

      <Part id="timing-system" explode={[-0.9, 0, 0]} labelAt={[-2.4, 1.4, 0.4]}>
        <Tube curve={beltCurve} radius={0.03} color="#1c1d1f" />
        <FlowParticles curve={beltCurve} count={30} speed={beltSpeed} color="#f2f2f2" size={0.05} jitter={0} />
        {[
          { y: 0, z: 0, r: 0.11 },
          { y: CAM_Y, z: VZ, r: 0.22 },
          { y: CAM_Y, z: -VZ, r: 0.22 },
        ].map((p, i) => (
          <group key={i} position={[-2.3, p.y, p.z]} ref={(el) => { pulleys.current[i] = el }}>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[p.r, p.r, 0.1, 28]} />
              <Mat color="#5f656b" metal={0.85} rough={0.3} />
            </mesh>
            <mesh position={[0, p.r * 0.7, 0]}>
              <boxGeometry args={[0.12, 0.05, 0.05]} />
              <Mat color="#d9534f" metal={0.2} rough={0.5} />
            </mesh>
          </group>
        ))}
      </Part>

      {XS.map((x, i) => (
        <group key={`fx-${x}`}>
          <mesh ref={(el) => { flashes.current[i] = el }} position={[x, DECK - 0.02, 0]} visible={false}>
            <sphereGeometry args={[0.09, 12, 12]} />
            <meshBasicMaterial color="#cfe8ff" toneMapped={false} />
          </mesh>
          <mesh ref={(el) => { burns.current[i] = el }} visible={false}>
            <cylinderGeometry args={[0.37, 0.37, 1, 28]} />
            <meshBasicMaterial color="#ff7a1a" transparent opacity={0.6} depthWrite={false} toneMapped={false} />
          </mesh>
          <FlowParticles curve={intakeCurves[i]} count={24} speed={gasSpeed} color="#7cc4ff" active={intakeActive[i]} size={0.06} />
          <FlowParticles curve={exhaustCurves[i]} count={30} speed={gasSpeed} color="#ff8a3d" active={exhaustOn[i]} size={0.06} />
        </group>
      ))}
      <FlowParticles curve={leakCurve} count={20} speed={0.7} color="#c9c9c9" active={leakOn} size={0.05} />
    </group>
  )
}
