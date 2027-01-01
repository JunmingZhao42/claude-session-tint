import type { ClientModule } from 'claude-code'

// The region the hooks module gives the dot, in cells of some 8 by 16 points.
const COLUMNS = 4
const ROWS = 3
// What takes a click is as large as the app's own buttons beside it, some 28 points, round a dot of half that.
const TARGET = { width: 3.6, height: 1.75 }
const DOT = { width: 1.8, height: 0.875 }
// The app lets the pointer through anything unpainted: a fill too faint to see makes the whole target clickable.
const UNSEEN = 'rgba(128, 128, 128, 0.01)'
const NO_COLOUR = '#8a8a8a'

/** How much of its light the dot keeps: it darkens a little under the pointer, and more while pressed. */
const LIGHT = { rest: 1, over: 0.86, down: 0.74 }

const darken = (hex: string, light: number): string =>
  `#${[1, 3, 5].map(at => Math.round(parseInt(hex.slice(at, at + 2), 16) * light).toString(16).padStart(2, '0')).join('')}`

/** The dot beside the message box: the session's colour, or a ring when it has none. A click asks for the panel. */
const Dot: ClientModule<{ color: string | null }, { press: keyof typeof LIGHT }> = ({ color }, surface) => {
  const { Box } = surface.elements
  const ink = darken(color ?? NO_COLOUR, LIGHT[surface.state?.press ?? 'rest'])
  // Set each time and not only on a change: a press and its release can both come before the next drawing.
  const become = (press: keyof typeof LIGHT) => surface.setState({ press })

  surface.onPointer(event => {
    const isInside = event.x >= 0 && event.y >= 0 && event.x < COLUMNS && event.y < ROWS

    if (event.type === 'enter') become('over')
    if (event.type === 'leave') become('rest')
    if (event.type === 'down' && event.button === 'left') become('down')

    // On the way up and still over it, as a button does: a press can be taken back by sliding off.
    if (event.type === 'up' && event.button === 'left') {
      become(isInside ? 'over' : 'rest')
      if (isInside) surface.post('toggle')
    }
  })

  return (
    <Box width={COLUMNS} height={ROWS} alignItems="center" justifyContent="center">
      <Box {...TARGET} alignItems="center" justifyContent="center" backgroundColor={UNSEEN}>
        <Box {...DOT} padding={0} borderStyle="round" borderColor={ink} {...(color !== null && { backgroundColor: ink })} />
      </Box>
    </Box>
  )
}

export default Dot
