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

export type InterfaceInk = { [Role in keyof typeof ink]: `#${string}` }

export const interfaceThemes = [
  { id: "paper", name: "Paper", ink },
  {
    id: "graphite", name: "Graphite",
    ink: {
      paper: "#222320",
      cream: "#2c2d29",
      carbon: "#f4eedc",
      quiet: "#c6bfae",
      rule: "#69665b",
      red: "#e9bb71",
      tint: "#38372f",
      edge: "#161714",
      impression: "#282925",
    },
  },
  {
    id: "midnight", name: "Midnight",
    ink: {
      paper: "#121b2c",
      cream: "#1b2940",
      carbon: "#e6efff",
      quiet: "#adbed4",
      rule: "#506787",
      red: "#86dece",
      tint: "#273b53",
      edge: "#0b1320",
      impression: "#172337",
    },
  },
  {
    id: "linen", name: "Linen",
    ink: {
      paper: "#e8efe5",
      cream: "#f7faf2",
      carbon: "#23352b",
      quiet: "#4b6456",
      rule: "#91a79a",
      red: "#2d5d4b",
      tint: "#d3e3d4",
      edge: "#b9cfc0",
      impression: "#dbe8d9",
    },
  },
] as const satisfies ReadonlyArray<{ id: string; name: string; ink: InterfaceInk }>

export type InterfaceThemeId = (typeof interfaceThemes)[number]["id"]

export function interfaceInk(id?: InterfaceThemeId): InterfaceInk {
  return interfaceThemes.find((theme) => theme.id === id)?.ink ?? ink
}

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
