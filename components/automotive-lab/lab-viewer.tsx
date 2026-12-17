"use client"

import { Suspense, useEffect, useRef, useState, type ComponentRef, type ComponentType, type MutableRefObject } from "react"
import { Canvas } from "@react-three/fiber"
import { ContactShadows, Environment, OrbitControls } from "@react-three/drei"

type OrbitImpl = ComponentRef<typeof OrbitControls>
import type { LabModuleId, SimState, Telemetry } from "@/lib/automotive-lab/types"
import { createLabelRegistry, LabelProjector, LabSceneProvider, type SceneProps } from "./scenes/shared"
import EngineScene from "./scenes/engine-scene"
import TurboScene from "./scenes/turbo-scene"
import CoolingScene from "./scenes/cooling-scene"
import SuperchargerScene from "./scenes/supercharger-scene"
import LubricationScene from "./scenes/lubrication-scene"
import FuelIgnitionScene from "./scenes/fuel-ignition-scene"
import TransmissionScene from "./scenes/transmission-scene"
import DifferentialScene from "./scenes/differential-scene"
import BrakesScene from "./scenes/brakes-scene"
import SuspensionScene from "./scenes/suspension-scene"
import HybridEvScene from "./scenes/hybrid-ev-scene"

const SCENES: Partial<Record<LabModuleId, { Scene: ComponentType<SceneProps>; camera: [number, number, number] }>> = {
  "four-stroke-engine": { Scene: EngineScene, camera: [5.5, 3.2, 6.5] },
  turbocharger: { Scene: TurboScene, camera: [3.5, 2.6, 6.5] },
  "cooling-system": { Scene: CoolingScene, camera: [2.5, 2.8, 7.5] },
  supercharger: { Scene: SuperchargerScene, camera: [3.5, 2.6, 6.8] },
  lubrication: { Scene: LubricationScene, camera: [3.0, 2.4, 6.8] },
  "fuel-ignition": { Scene: FuelIgnitionScene, camera: [3.5, 2.8, 7.0] },
  transmission: { Scene: TransmissionScene, camera: [3.5, 2.6, 6.8] },
  "differential-awd": { Scene: DifferentialScene, camera: [4.5, 3.6, 7.5] },
  "brakes-abs": { Scene: BrakesScene, camera: [2.5, 2.2, 6.8] },
  "suspension-steering": { Scene: SuspensionScene, camera: [5.0, 2.0, 5.5] },
  "hybrid-ev": { Scene: HybridEvScene, camera: [3.0, 3.0, 7.5] },
}

export function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas")
    return !!(c.getContext("webgl2") || c.getContext("webgl"))
  } catch {
    return false
  }
}

export default function LabViewer({
  moduleId,
  sim,
  names,
  faultAffects,
  onSelect,
  telemetry,
  resetSignal,
}: {
  moduleId: LabModuleId
  sim: SimState
  names: Record<string, string>
  faultAffects: string[]
  onSelect: (id: string | null) => void
  telemetry: MutableRefObject<Telemetry>
  resetSignal: number
}) {
  const entry = SCENES[moduleId]
  const controls = useRef<OrbitImpl>(null)
  const [registry] = useState(createLabelRegistry)
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  }, [])
  useEffect(() => {
    controls.current?.reset()
  }, [resetSignal])
  useEffect(() => () => void (document.body.style.cursor = ""), [])

  if (!entry) return null
  const { Scene, camera } = entry
  const labelIds = Object.keys(names)

  return (
    <div className="relative h-full w-full">
    <Canvas
      dpr={[1, 1.75]}
      camera={{ position: camera, fov: 40 }}
      gl={{ localClippingEnabled: true, antialias: true }}
      onPointerMissed={() => onSelect(null)}
      aria-hidden="true"
    >
      <ambientLight intensity={0.45} />
      <directionalLight position={[5, 8, 5]} intensity={1.4} />
      <directionalLight position={[-6, 3, -4]} intensity={0.4} />
      <Suspense fallback={null}>
        <Environment preset="warehouse" />
      </Suspense>
      <LabSceneProvider
        value={{
          selected: sim.selected,
          onSelect,
          transparent: sim.transparent,
          cutaway: sim.cutaway,
          exploded: sim.exploded,
          labels: sim.labels,
          names,
          faultAffects,
          labelRegistry: registry,
        }}
      >
        <Scene sim={sim} names={names} onSelect={onSelect} telemetry={telemetry} />
      </LabSceneProvider>
      <LabelProjector registry={registry} />
      <ContactShadows position={[0, -2.4, 0]} opacity={0.35} scale={14} blur={2.4} far={4} />
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping={!reduced}
        minDistance={3}
        maxDistance={16}
        maxPolarAngle={Math.PI * 0.85}
      />
    </Canvas>
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {labelIds.map((id) => {
          const selected = sim.selected === id
          if (!sim.labels && !selected) return null
          const faulty = faultAffects.includes(id)
          return (
            <button
              key={id}
              type="button"
              ref={(el) => {
                if (!el) return
                registry.elements.set(id, el)
                return () => {
                  if (registry.elements.get(id) === el) registry.elements.delete(id)
                }
              }}
              onClick={() => onSelect(id)}
              style={{ visibility: "hidden" }}
              className={
                "pointer-events-auto absolute left-0 top-0 whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide shadow-sm backdrop-blur " +
                (selected
                  ? "border-primary bg-primary text-primary-foreground"
                  : faulty
                    ? "border-destructive/70 bg-background/85 text-destructive"
                    : "border-border bg-background/80 text-foreground")
              }
            >
              {names[id]}
            </button>
          )
        })}
      </div>
    </div>
  )
}
