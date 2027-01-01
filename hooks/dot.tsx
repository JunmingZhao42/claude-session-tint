import type { ClientModule } from 'claude-code'

/** The size the hooks module gives the dot, in cells. */
const COLUMNS = 3

/** The dot beside the message box: the session's colour, or a ring when it has none. A click asks for the panel. */
const Dot: ClientModule<{ color: string | null }> = ({ color }, surface) => {
  const { Box, Text } = surface.elements

  surface.onPointer(event => {
    // On the way up and still over the dot, as a button does: a press can be taken back by sliding off it.
    const isInside = event.x >= 0 && event.y >= 0 && event.x < COLUMNS && event.y < 1

    if (event.type === 'up' && event.button === 'left' && isInside) {
      surface.post('toggle')
    }
  })

  // The desktop app lets the pointer through anything unpainted: a fill too faint to see makes the whole cell clickable.
  return (
    <Box width={COLUMNS} height={1} justifyContent="center" backgroundColor="rgba(128, 128, 128, 0.01)">
      <Text {...(color !== null && { color })} dimColor={color === null}>
        {color === null ? '○' : '●'}
      </Text>
    </Box>
  )
}

export default Dot
