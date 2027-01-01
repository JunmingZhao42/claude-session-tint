import type { ThemeColors } from 'claude-code'

import { makeColors } from './make-colors.js'
import { cardOf, depthIn, mix, softHueOf, WINDOWS } from './tints'
import type { Tint } from './tints'

/**
 * How much of the chat's own depth each of the app's surfaces takes: the page and the sidebar, then cards and side
 * panels, then bubbles and menus. All are paler than the chat, which stays the most coloured thing in the window.
 */
const SHARES = [0.5, 0.34, 0.14] as const
/** The app's own dark surfaces, which rise from the page up. */
const DARK_GROUNDS = ['#0b0b0b', '#151515', '#1a1a1a'] as const
const TRIES = 6

let made: { tint: Tint; colors: ThemeColors | undefined } | undefined

/**
 * The app's colours in a tint, for its light and its dark mode. The app drops a palette whose text it finds too faint
 * to read, so one it would drop is made paler, and given up for the app's own colours if that does not help.
 */
export function paletteOf(tint: Tint): ThemeColors | undefined {
  if (made?.tint === tint) return made.colors

  const hue = softHueOf(tint)
  let colors: ThemeColors | undefined

  for (let attempt = 0; attempt < TRIES && colors === undefined; attempt += 1) {
    const fade = 1 - attempt / TRIES
    const light = SHARES.map(share => mix(hue, '#ffffff', depthIn(hue, WINDOWS.light) * share * fade))
    const dark = DARK_GROUNDS.map(ground => mix(hue, ground, depthIn(hue, WINDOWS.dark) * 0.4 * fade))
    const { theme, problems } = makeColors({
      label: 'Session tint',
      light: { gray: { anchors: anchors(light, '#0b0b0b') } },
      dark: { gray: { anchors: anchors(dark, '#efefef') } },
      // The app paints its side panels in the background of the code theme, and only Claude's own leave that to the palette.
      codeTheme: { light: 'claude-light', dark: 'claude-dark' },
    })

    if (!problems.some(problem => problem.startsWith("Desktop won't paint"))) colors = theme
  }

  made = { tint, colors }

  return colors
}

/** A palette that also holds the glass cards' colour in each mode, which a style alone cannot tell apart. */
export function withCards({ inputs, ...colors }: ThemeColors, tint: Tint): ThemeColors {
  const card = cardOf(tint)

  return {
    ...colors,
    inputs: {
      light: { ...inputs.light, 'bg-assistant-message': card.light },
      dark: { ...inputs.dark, 'bg-assistant-message': card.dark },
    },
  }
}

function anchors([page = '', card = '', raised = '']: readonly string[], text: string) {
  return { 'surface-0': page, 'surface-1': card, 'surface-2': raised, 'text-primary': text }
}
