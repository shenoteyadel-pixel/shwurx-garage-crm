"use client"

import { Mat } from "./shared"

/** Spur gear lying in the XY plane, turning about Z. */
export function Gear({ r, teeth, w = 0.18, color, housing }: { r: number; teeth: number; w?: number; color: string; housing?: boolean }) {
  const pitch = ((Math.PI * 2 * r) / teeth) * 0.5
  return (
    <group>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[r, r, w, 36]} />
        <Mat color={color} metal={0.85} rough={0.3} housing={housing} />
      </mesh>
      {Array.from({ length: teeth }, (_, i) => {
        const a = (i / teeth) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.cos(a) * (r + 0.05), Math.sin(a) * (r + 0.05), 0]} rotation={[0, 0, a]}>
            <boxGeometry args={[0.12, Math.min(pitch, 0.14), w]} />
            <Mat color={color} metal={0.85} rough={0.3} housing={housing} />
          </mesh>
        )
      })}
    </group>
  )
}

/** Car wheel: tyre and rim, turning about X. */
export function Wheel({ r = 0.7, width = 0.45, tyre = "#26292c", rim = "#b9bec3" }: { r?: number; width?: number; tyre?: string; rim?: string }) {
  return (
    <group rotation={[0, 0, Math.PI / 2]}>
      <mesh>
        <cylinderGeometry args={[r, r, width, 40, 1, true]} />
        <Mat color={tyre} metal={0.05} rough={0.9} />
      </mesh>
      <mesh>
        <cylinderGeometry args={[r * 0.66, r * 0.66, width * 0.9, 32]} />
        <Mat color={rim} metal={0.85} rough={0.25} />
      </mesh>
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} rotation={[0, (i / 5) * Math.PI * 2, 0]} position={[0, width * 0.47, 0]}>
          <boxGeometry args={[0.1, 0.03, r * 1.25]} />
          <Mat color={rim} metal={0.85} rough={0.25} />
        </mesh>
      ))}
    </group>
  )
}

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(Math.max(v, lo), hi)
export const approach = (cur: number, target: number, dt: number, tau: number) => cur + (target - cur) * (1 - Math.exp(-dt / tau))
