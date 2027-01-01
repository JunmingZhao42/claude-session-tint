/**
 * The presets: muted hues, in the order they are given to new sessions, so that colours given one after another differ well.
 */
const PRESETS = {
  blue: '#467193',
  peach: '#e6b79f',
  teal: '#5b947c',
  plum: '#875a78',
  lemon: '#e7e398',
  rose: '#c07a80',
  sky: '#82b0cd',
  olive: '#8c9058',
  violet: '#8f82b8',
  mint: '#a5d3b5',
  sand: '#b9ad97',
} as const

/** Presets there once were. A session that has one keeps it, as a colour of its own. */
export const RETIRED: Readonly<Record<string, Hex>> = {
  amber: '#cea86f',
  slate: '#6c727d',
  rust: '#b57554',
  pink: '#b688a0',
  indigo: '#606ca3',
}

export type TintName = keyof typeof PRESETS
export type Hex = `#${string}`
/** A preset, or a colour of the person's own. */
export type Tint = TintName | Hex

export const TINT_NAMES = Object.keys(PRESETS) as TintName[]

/** The presets as the panel shows them: each light tint stands over a deep one of about the same hue. The
 *  deep row is one short, which leaves the last place to the person's own colour. */
export const LIGHT_ROW: readonly TintName[] = ['peach', 'lemon', 'mint', 'sky', 'violet', 'sand']
export const DEEP_ROW: readonly TintName[] = ['rose', 'olive', 'teal', 'blue', 'plum']

export const isPreset = (tint: unknown): tint is TintName => typeof tint === 'string' && Object.hasOwn(PRESETS, tint)
export const isHex = (tint: unknown): tint is Hex => typeof tint === 'string' && /^#[0-9a-f]{6}$/.test(tint)
export const isTint = (tint: unknown): tint is Tint => isPreset(tint) || isHex(tint)

/** The tint's hue at full strength, for the dot and the panel's blocks. */
export const dotOf = (tint: Tint): Hex => (isPreset(tint) ? PRESETS[tint] : tint)

/** How a tint is called: a preset by its name, a colour of the person's own by its code. */
export const titleOf = (tint: Tint): string => (isPreset(tint) ? `${tint.charAt(0).toUpperCase()}${tint.slice(1)}` : tint.toUpperCase())

const channelsOf = (hex: string): number[] => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))

export const hexOf = (channels: readonly number[]): Hex =>
  `#${channels.map(value => Math.round(value).toString(16).padStart(2, '0')).join('')}`

/** `amount` of `hex` over `ground`, both six-digit hex. */
export function mix(hex: string, ground: string, amount: number): Hex {
  const under = channelsOf(ground)

  return hexOf(channelsOf(hex).map((value, at) => value * amount + (under[at] ?? 0) * (1 - amount)))
}

/** The grey as light as a hue, which it fades towards as it loses saturation. */
function greyOf(hex: string): Hex {
  const [red = 0, green = 0, blue = 0] = channelsOf(hex)
  const level = red * 0.299 + green * 0.587 + blue * 0.114

  return hexOf([level, level, level])
}

/** WCAG contrast between two colours. */
export function contrast(one: string, other: string): number {
  const light = (hex: string) => {
    const [red = 0, green = 0, blue = 0] = channelsOf(hex).map(value => {
      const part = value / 255

      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
    })

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05
  }
  const ratio = light(one) / light(other)

  return Math.max(ratio, 1 / ratio)
}

/** How much of a hue's saturation the background keeps. The dot and the blocks keep all of it, so they are easy to tell apart. */
const SATURATION = 0.62

// A window's ground, the app's muted text on it, and the contrast that text keeps: chat can sit straight on the tint.
export const WINDOWS = {
  light: { ground: '#ffffff', muted: '#6b6b6b', least: 3.6 },
  dark: { ground: '#101114', muted: '#9a9a9a', least: 3.9 },
} as const

/** How much of a hue to mix into a window: as much as its muted text stays readable on, so any colour can be picked. */
export function depthIn(hue: string, { ground, muted, least }: (typeof WINDOWS)[keyof typeof WINDOWS]): number {
  let depth = 0.5

  while (depth > 0.1 && contrast(mix(hue, ground, depth), muted) < least) {
    depth -= 0.01
  }

  return depth
}

/** A tint as the window takes it: some saturation gone. */
export function softHueOf(tint: Tint): Hex {
  const hue = dotOf(tint)

  return mix(hue, greyOf(hue), SATURATION)
}

/**
 * The still scene behind the window: one slow fade of the tint from corner to corner, with no shapes to read as patches.
 * It follows the window's light or dark mode. Its id has a hyphen: the desktop app may drop one that has none.
 */
export function sceneOf(tint: Tint): string {
  const hue = softHueOf(tint)
  const stops = ({ ground }: { ground: string }, from: number, to: number) =>
    `.t-from{stop-color:${mix(hue, ground, from)}}.t-to{stop-color:${mix(hue, ground, to)}}`
  const light = depthIn(hue, WINDOWS.light)
  const dark = depthIn(hue, WINDOWS.dark)

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">' +
    `<style>${stops(WINDOWS.light, light * 1.3, light * 0.8)}@media (prefers-color-scheme: dark){${stops(WINDOWS.dark, dark, dark * 0.8)}}</style>` +
    '<defs><linearGradient id="t-fade" x1="0" y1="0" x2="1" y2="1">' +
    '<stop class="t-from" offset="0"/><stop class="t-to" offset="1"/></linearGradient></defs>' +
    '<rect width="1600" height="1000" fill="url(#t-fade)"/></svg>'
  )
}

/** How much white a glass card adds to the background: less in the dark, where a little light goes far. */
const FROST = { light: 0.5, dark: 0.1 } as const

/** A glass card's colour in each mode: the middle of the scene's fade, seen through a sheet of white. */
export function cardOf(tint: Tint): { light: Hex; dark: Hex } {
  const hue = softHueOf(tint)
  const light = mix(hue, WINDOWS.light.ground, depthIn(hue, WINDOWS.light) * 1.05)
  const dark = mix(hue, WINDOWS.dark.ground, depthIn(hue, WINDOWS.dark) * 0.9)

  return { light: mix('#ffffff', light, FROST.light), dark: mix('#ffffff', dark, FROST.dark) }
}

const svg = (width: number, height: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`

/** The panel's block for a tint: flat, with a tick on the session's own. It fills its button to the
 *  edge: the app shades a button under the pointer, which would show round anything smaller. */
export const BLOCK = { width: 56, height: 38 }

export function blockOf(tint: Tint, isChosen: boolean): string {
  const hue = dotOf(tint)
  const ink = contrast(hue, '#ffffff') > 2.6 ? '#fff' : '#1a1a1a'
  const tick = `<path d="M22 19.5l4 4 8-9" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`

  return svg(BLOCK.width, BLOCK.height, `<rect width="56" height="38" rx="6" fill="${hue}"/>${isChosen ? tick : ''}`)
}

/** The place of the person's own colour while they have none. */
export const EMPTY_BLOCK = svg(
  BLOCK.width,
  BLOCK.height,
  '<rect width="56" height="38" rx="6" fill="#808080" fill-opacity="0.15"/><path d="M28 13v12M22 19h12" stroke="#808080" stroke-width="1.75" stroke-linecap="round"/>',
)

/** A switch like the app's own, which a mod has no element for. */
export const SWITCH = { width: 30, height: 18 }

export function switchOf(isOn: boolean): string {
  const track = isOn ? 'fill="#257ee2"' : 'fill="#808080" fill-opacity="0.4"'

  return svg(SWITCH.width, SWITCH.height, `<rect width="30" height="18" rx="9" ${track}/><circle cx="${isOn ? 21 : 9}" cy="9" r="7" fill="#fff"/>`)
}
