"use client"

import { Suspense, useEffect, useRef, useState, type ComponentRef, type ComponentType, type MutableRefObject } from "react"
import { Canvas } from "@react-three/fiber"
import { ContactShadows, Environment, OrbitControls } from "@react-three/drei"

type OrbitImpl = ComponentRef<typeof OrbitControls>
import type { LabModuleId, SimState, Telemetry } from "@/lib/automotive-lab/types"
import { LabSceneProvider, type SceneProps } from "./scenes/shared"
import EngineScene from "./scenes/engine-scene"
import TurboScene from "./scenes/turbo-scene"
import CoolingScene from "./scenes/cooling-scene"

const SCENES: Partial<Record<LabModuleId, { Scene: ComponentType<SceneProps>; camera: [number, number, number] }>> = {
  "four-stroke-engine": { Scene: EngineScene, camera: [5.5, 3.2, 6.5] },
  turbocharger: { Scene: TurboScene, camera: [3.5, 2.6, 6.5] },
  "cooling-system": { Scene: CoolingScene, camera: [2.5, 2.8, 7.5] },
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

  return (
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
        }}
      >
        <Scene sim={sim} names={names} onSelect={onSelect} telemetry={telemetry} />
      </LabSceneProvider>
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
  )
}
