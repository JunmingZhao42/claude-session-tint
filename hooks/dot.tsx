import type { ClientModule } from 'claude-code'

// The region the hooks module gives the button, in cells of some 8 by 16 points.
const COLUMNS = 4
const ROWS = 3
// As large as the app's own buttons beside it, some 28 points, and a dot of half that.
const BUTTON = { width: 3.6, height: 1.75 }
const DOT = { width: 1.8, height: 0.875 }

// The app lets the pointer through anything unpainted, so at rest the button has a fill too faint to see.
const SHADE = { rest: 'rgba(128, 128, 128, 0.01)', over: 'rgba(128, 128, 128, 0.2)', down: 'rgba(128, 128, 128, 0.34)' }
const CLEAR = 'rgba(0, 0, 0, 0)'

/** The button beside the message box: a dot in the session's colour, or a ring when it has none. A click asks for the panel. */
const Dot: ClientModule<{ color: string | null }, { shade: keyof typeof SHADE }> = ({ color }, surface) => {
  const { Box } = surface.elements
  const shade = surface.state?.shade ?? 'rest'
  // Set each time and not only on a change: a press and its release can both come before the next drawing.
  const become = (next: keyof typeof SHADE) => surface.setState({ shade: next })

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
      <Box {...BUTTON} alignItems="center" justifyContent="center" padding={0} borderStyle="round" borderColor={CLEAR} backgroundColor={SHADE[shade]}>
        <Box {...DOT} padding={0} borderStyle="round" borderColor={color ?? '#8a8a8a'} {...(color !== null && { backgroundColor: color })} />
      </Box>
    </Box>
  )
}

export default Dot
