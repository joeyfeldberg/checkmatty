export const ink = {
  paper: "#f1e9d6",
  cream: "#fff9e8",
  carbon: "#232323",
  quiet: "#685f51",
  rule: "#b8aa91",
  red: "#a63125",
  tint: "#ead5c0",
  edge: "#ccc0a7",
  impression: "#f7edd8",
} as const

export function color(value: `#${string}`): number {
  return Number.parseInt(value.slice(1), 16)
}

export function hex(value: number): `#${string}` {
  return `#${value.toString(16).padStart(6, "0")}`
}

export function mixInk(stock: number, pigment: number, opacity: number): number {
  // Reuse a bounded set of terminal styles during a fade.
  const step = Math.round(opacity * 12) / 12
  const mix = (shift: number) => {
    const from = (stock >> shift) & 255
    const to = (pigment >> shift) & 255
    return Math.round(from + (to - from) * step)
  }
  return (mix(16) << 16) | (mix(8) << 8) | mix(0)
}

export function legibleInk(pigment: number, background: number): number {
  const brightness = (rgb: number) =>
    ((rgb >> 16) * 299 + (rgb >> 8 & 255) * 587 + (rgb & 255) * 114) / 1000
  const stock = brightness(background)
  if (Math.abs(brightness(pigment) - stock) >= 70) return pigment
  return mixInk(pigment, stock > 140 ? 0x191715 : 0xfff9e8, 0.75)
}
