"use client"

import { createContext, useContext, useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react"
import * as THREE from "three"
import { useFrame } from "@react-three/fiber"
import type { SimState, Telemetry } from "@/lib/automotive-lab/types"

export interface SceneProps {
  sim: SimState
  names: Record<string, string>
  onSelect: (id: string | null) => void
  telemetry: MutableRefObject<Telemetry>
}

export const HIGHLIGHT = new THREE.Color("#5fe35a")
const ZERO = new THREE.Vector3()
/** Removes the half of every housing that faces the camera's default position (+z). */
const CUT_PLANE = [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)]

interface LabCtx {
  selected: string | null
  onSelect: (id: string | null) => void
  transparent: boolean
  cutaway: boolean
  exploded: boolean
  labels: boolean
  names: Record<string, string>
  faultAffects: string[]
  labelRegistry: LabelRegistry
}

/** 3D anchors (registered by parts) paired with DOM labels (registered by the overlay). */
export interface LabelRegistry {
  anchors: Map<string, THREE.Object3D>
  elements: Map<string, HTMLElement>
}

export function createLabelRegistry(): LabelRegistry {
  return { anchors: new Map(), elements: new Map() }
}

/**
 * Positions the DOM label overlay from inside the render loop. A single overlay replaces
 * drei's Html, which mounts a separate React root per label and races React's dev double-mount.
 */
export function LabelProjector({ registry }: { registry: LabelRegistry }) {
  const point = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    for (const [id, el] of registry.elements) {
      const node = registry.anchors.get(id)
      if (!node) {
        el.style.visibility = "hidden"
        continue
      }
      node.updateWorldMatrix(true, false)
      point.setFromMatrixPosition(node.matrixWorld).project(camera)
      const behind = point.z > 1
      const x = ((point.x + 1) / 2) * size.width
      const y = ((1 - point.y) / 2) * size.height
      el.style.visibility = behind ? "hidden" : "visible"
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`
    }
  })
  return null
}

const Ctx = createContext<LabCtx | null>(null)
const PartCtx = createContext<string>("")

export function LabSceneProvider({ value, children }: { value: LabCtx; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLab() {
  const c = useContext(Ctx)
  if (!c) throw new Error("useLab must be used inside LabSceneProvider")
  return c
}

type V3 = [number, number, number]

/** A clickable, explodable, labelled mechanical component. */
export function Part({
  id,
  explode = [0, 0, 0],
  labelAt = [0, 0, 0],
  children,
}: {
  id: string
  explode?: V3
  labelAt?: V3
  children: ReactNode
}) {
  const ref = useRef<THREE.Group>(null)
  const anchor = useRef<THREE.Object3D>(null)
  const ctx = useLab()
  const [ex, ey, ez] = explode
  const target = useMemo(() => new THREE.Vector3(ex, ey, ez), [ex, ey, ez])
  const anchors = ctx.labelRegistry.anchors

  useEffect(() => {
    const node = anchor.current
    if (!node) return
    anchors.set(id, node)
    return () => {
      if (anchors.get(id) === node) anchors.delete(id)
    }
  }, [anchors, id])

  useFrame((_, dt) => {
    const g = ref.current
    if (!g) return
    g.position.lerp(ctx.exploded ? target : ZERO, 1 - Math.exp(-dt * 6))
  })

  return (
    <PartCtx.Provider value={id}>
      <group
        ref={ref}
        onClick={(e) => {
          e.stopPropagation()
          ctx.onSelect(id)
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          document.body.style.cursor = "pointer"
        }}
        onPointerOut={() => {
          document.body.style.cursor = ""
        }}
      >
        {children}
        <object3D ref={anchor} position={labelAt} />
      </group>
    </PartCtx.Provider>
  )
}

/** Standard metal material that reacts to selection, see-through and cutaway modes. */
export function Mat({
  color,
  metal = 0.65,
  rough = 0.38,
  housing = false,
  emissive,
  emissiveIntensity = 0,
  opacity,
}: {
  color: string
  metal?: number
  rough?: number
  housing?: boolean
  emissive?: string
  emissiveIntensity?: number
  opacity?: number
}) {
  const ctx = useLab()
  const id = useContext(PartCtx)
  const selected = !!id && ctx.selected === id
  const ghost = housing && ctx.transparent
  const cut = housing && ctx.cutaway
  const alpha = opacity ?? (ghost ? 0.16 : 1)
  return (
    <meshStandardMaterial
      key={`${ghost}-${cut}-${alpha < 1}`}
      color={color}
      metalness={metal}
      roughness={rough}
      transparent={alpha < 1}
      opacity={alpha}
      depthWrite={alpha >= 1}
      clippingPlanes={cut ? CUT_PLANE : []}
      side={cut || ghost ? THREE.DoubleSide : THREE.FrontSide}
      emissive={selected ? HIGHLIGHT : new THREE.Color(emissive ?? "#000000")}
      emissiveIntensity={selected ? 0.5 : emissiveIntensity}
    />
  )
}

/** Particles that travel along a path; used for air, exhaust, oil and coolant. */
export function FlowParticles({
  curve,
  count = 60,
  speed,
  color,
  size = 0.07,
  active = true,
  jitter = 0.05,
}: {
  curve: THREE.Curve<THREE.Vector3>
  count?: number
  /** Path lengths per second; a ref lets scenes drive it every frame. */
  speed: MutableRefObject<number> | number
  color: MutableRefObject<THREE.Color> | string
  size?: number
  active?: boolean | MutableRefObject<boolean>
  jitter?: number
}) {
  const pts = useRef<THREE.Points>(null)
  const mat = useRef<THREE.PointsMaterial>(null)
  const { positions, offsets, noise } = useMemo(() => {
    const offsets = Float32Array.from({ length: count }, (_, i) => i / count + Math.random() * (0.5 / count))
    const noise = Float32Array.from({ length: count * 3 }, () => (Math.random() - 0.5) * 2 * jitter)
    return { positions: new Float32Array(count * 3), offsets, noise }
  }, [count, jitter])
  const tmp = useMemo(() => new THREE.Vector3(), [])

  useFrame((_, dt) => {
    const p = pts.current
    if (!p) return
    p.visible = typeof active === "boolean" ? active : active.current
    if (!p.visible) return
    const s = typeof speed === "number" ? speed : speed.current
    for (let i = 0; i < count; i++) {
      offsets[i] = (offsets[i] + s * dt + 1) % 1
      curve.getPointAt(offsets[i], tmp)
      positions[i * 3] = tmp.x + noise[i * 3]
      positions[i * 3 + 1] = tmp.y + noise[i * 3 + 1]
      positions[i * 3 + 2] = tmp.z + noise[i * 3 + 2]
    }
    p.geometry.attributes.position.needsUpdate = true
    if (mat.current && typeof color !== "string") mat.current.color.copy(color.current)
  })

  return (
    <points ref={pts} visible={typeof active === "boolean" ? active : active.current} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={mat}
        color={typeof color === "string" ? color : color.current}
        size={size}
        sizeAttenuation
        transparent
        opacity={0.9}
        depthWrite={false}
      />
    </points>
  )
}

export function curveOf(points: V3[], closed = false) {
  return new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, "catmullrom", 0.2)
}

/** A hose or pipe following a curve. */
export function Tube({ curve, radius = 0.08, color, housing = false, opacity }: { curve: THREE.Curve<THREE.Vector3>; radius?: number; color: string; housing?: boolean; opacity?: number }) {
  const geo = useMemo(() => new THREE.TubeGeometry(curve, 64, radius, 12, false), [curve, radius])
  return (
    <mesh geometry={geo}>
      <Mat color={color} metal={0.1} rough={0.7} housing={housing} opacity={opacity} />
    </mesh>
  )
}

export function writeTelemetry(ref: MutableRefObject<Telemetry>, data: Telemetry) {
  ref.current = data
}
