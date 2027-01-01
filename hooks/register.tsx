import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ThemeStyle } from 'claude-code'

import type { Look } from '../types'
import { paletteOf } from './palette'
import { keep, leastRecent } from './sessions'
import type { Entry } from './sessions'
import { BLOCK, blockOf, DEEP_ROW, dotOf, EMPTY_BLOCK, hexOf, isHex, isTint, LIGHT_ROW, sceneOf, SWITCH, switchOf, TINT_NAMES, titleOf } from './tints'
import type { Tint, TintName } from './tints'

// A scene's name holds no "#", so a colour of the person's own goes by its bare code there.
const SCENE = 'tint-'
const sceneNameOf = (tint: Tint) => `${SCENE}${tint.replace('#', '')}`
const tintOfScene = (scene: string): Tint | undefined =>
  [scene.slice(SCENE.length), `#${scene.slice(SCENE.length)}`].find(isTint)
const PANEL = 'session-look'
// The app's card colour, by the one name a pane takes for it: it follows the tint and the window's mode. Without it the
// app paints a side panel in the background of the person's code theme.
const PANEL_GROUND = 'userMessageBackground'
// Opacity 0: on desktop it is a veil over the chat column alone, which fades out towards the window's edges and so reads as
// a vignette over any colour. The title bar, the sidebar and the message box are frosted by shares of the app's own.
const GLASS = { blur: 28, opacity: 0 }
// See-through cards behind replies and tool rows. The app drops a card whose words could be unreadable over some backdrop:
// white glass under 40% in a light window, and white glass at any strength in a dark one, which then shows the plain tint.
const SHEET = 'rgba(255, 255, 255, 0.42)'
const CARDS: ThemeStyle = {
  // Glass reads from light, not from an outline: a sheen from the top, a hairline that barely shows, a wide faint shadow.
  AssistantMessage: {
    backgroundColor: SHEET,
    fill: { gradient: { angle: 170, stops: ['rgba(255, 255, 255, 0.22)', 'rgba(255, 255, 255, 0)'] } },
    borderColor: 'rgba(255, 255, 255, 0.28)',
    radius: 18,
    paddingX: 18,
    paddingY: 14,
    shadow: { y: 4, blur: 24, color: 'rgba(20, 30, 45, 0.05)' },
  },
  ToolUse: { backgroundColor: SHEET, radius: 10 },
}

const NONE: Look = { tint: null }
const look = atom({ plugin: 'session-tint', key: 'look' } as const, NONE, { shape: 'look-3' })

/** The desktop app's own id for the session: it stays the same when the session is reopened. Unset elsewhere. */
async function hostId($: EngineInterface): Promise<string | undefined> {
  return (await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')) || undefined
}

/** Shows an entry. Answers why nothing draws it, if nothing does. */
async function show($: EngineInterface, { tint, name, cards = false, own }: Omit<Entry, 'at'>): Promise<string | undefined> {
  await update($, look, () => ({ tint, cards, ...(name !== undefined && { name }), ...(own !== undefined && { own }) }))

  if (tint === null) return undefined

  const colors = paletteOf(tint)
  const set = await $.theme.set({
    backdrop: { scene: sceneNameOf(tint), glass: GLASS },
    ...(colors !== undefined && { colors }),
    ...(cards && { style: CARDS }),
  })

  return set.isDrawn ? undefined : set.reason
}

/** Shows the session's own tint, giving it one if it is new, and marks it as in use. Does nothing outside the desktop app. */
async function tintSession($: EngineInterface): Promise<void> {
  const id = await hostId($)

  if (id !== undefined) {
    await show($, await keep($, id, (own, all) => own ?? { tint: leastRecent(all) }))
  }
}

/** Gives this session a tint the person chose, or none. Answers why nothing draws it, if nothing does. */
async function pick($: EngineInterface, tint: Tint | null): Promise<string | undefined> {
  const id = (await hostId($)) ?? (await $.session.id())
  const fault = await show($, await keep($, id, own => ({ ...own, tint, ...(isHex(tint) && { own: tint }) })))

  if (tint === null) {
    await $.theme.clear()
  }

  return fault
}

/** Turns this session's glass cards on or off. A session has none until the person asks for them. */
async function setCards($: EngineInterface, cards: boolean): Promise<void> {
  const id = (await hostId($)) ?? (await $.session.id())
  await show($, await keep($, id, own => ({ ...own, tint: own?.tint ?? null, cards })))
}

/** Sets or, when empty, takes away the session's own label. */
async function setName($: EngineInterface, text: string): Promise<void> {
  const name = text.trim().slice(0, 60)
  const id = (await hostId($)) ?? (await $.session.id())
  await show($, await keep($, id, ({ name: _, ...own } = { tint: null, at: 0 }) => ({ ...own, ...(name !== '' && { name }) })))
}

/** Opens the panel. Answers why it is not on screen, if it is not. */
async function openPanel($: EngineInterface): Promise<string | undefined> {
  const opened = await $.ui.open({ id: PANEL, title: 'Session look', backgroundColor: PANEL_GROUND })

  return opened.isPlaced ? undefined : opened.reason
}

/** Lets the person pick any colour in the system's own colour panel. Answers none where they cancel it. */
async function askColour($: EngineInterface, from: Tint | null): Promise<Tint | undefined> {
  // AppleScript counts a channel to 65535: a byte times 257. Only numbers of ours go into the script.
  const start = [1, 3, 5].map(at => parseInt(dotOf(from ?? 'blue').slice(at, at + 2), 16) * 257)
  const { exitCode, stdout, stderr } = await $.process.run(
    ['/usr/bin/osascript', '-e', 'activate', '-e', `choose color default color {${start.join(', ')}}`],
    { timeoutMs: 600_000 },
  )

  if (exitCode !== 0) {
    if (stderr.includes('-128')) return undefined
    throw new Error(`the colour panel did not open: ${stderr.trim()}`)
  }

  const channels = stdout.split(',').map(part => Number(part) / 257)
  const hex = hexOf(channels)

  if (channels.length !== 3 || !isTint(hex)) throw new Error('the colour panel gave no colour')

  return hex
}

/** A pick from a button, which has nowhere to answer: what goes wrong is a toast. */
async function press($: EngineInterface, run: () => Promise<string | undefined | void>): Promise<void> {
  try {
    const fault = await run()
    if (fault !== undefined) $.ui.toast(`Nothing draws the colour yet: ${fault}`)
  } catch (error) {
    $.ui.toast(`session-tint: ${error instanceof Error ? error.message : String(error)}`)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({
        name: 'tint',
        description: 'Open the panel for this session\'s colour, glass cards and label.',
        argumentHint: `[${TINT_NAMES.join(' | ')} | #rrggbb | off | cards on/off | name <text>]`,
      })
      await tintSession($)
    } catch (error) {
      // A tint must never cost the person their session.
      $.ui.toast(`session-tint: ${error instanceof Error ? error.message : String(error)}`)
    }

    return next(e)
  })

  // Again at each prompt: another mod or /clear may have taken the theme away, and a session in use must stay recent, or
  // a new one would be given its colour.
  on('prompt.submit', async ($, e, next) => {
    try {
      await tintSession($)
    } catch {
      // The next prompt tries again.
    }

    return next(e)
  })

  on('command.run', { command: 'tint' }, async ($, e) => {
    const [verb = '', ...rest] = e.args.trim().split(/\s+/)
    const word = verb.toLowerCase()

    if (word === 'name') {
      const name = rest.join(' ')
      const { tint } = await read($, look)
      await setName($, name)

      const hidden = tint === null ? ' It shows once the session has a colour.' : ''

      return { text: `${name === '' ? 'The label is gone.' : `This session's label is now "${name}".`}${name === '' ? '' : hidden}` }
    }

    if (word === 'cards') {
      const asked = rest[0]?.toLowerCase()
      const isOn = asked === 'on' || (asked !== 'off' && (await read($, look)).cards !== true)
      await setCards($, isOn)

      return { text: `Glass cards are ${isOn ? 'on' : 'off'} for this session.` }
    }

    if (word === 'off') {
      await pick($, null)

      return { text: 'Tint off for this session. /tint brings it back.' }
    }

    if (isTint(word)) {
      const fault = await pick($, word)

      return { text: `This session is now ${word}.${fault === undefined ? '' : ` Nothing draws it yet: ${fault}`}` }
    }

    const fault = await openPanel($)
    const answer = fault === undefined ? 'The Session look panel is open.' : `Colours: ${TINT_NAMES.join(', ')}, or a code such as #7a9e8f.`

    return { text: `${word === '' ? '' : `There is no colour called "${word}". `}${answer}` }
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    const tint = tintOfScene(e.props.scene)

    if (e.props.plugin !== 'session-tint' || tint === undefined || (e.surface !== 'desktop' && e.surface !== 'mobile')) {
      return next(e)
    }

    const { Svg } = $.ui.resolve(e)

    return <Svg alt={`A soft wash of ${titleOf(tint)}`} source={sceneOf(tint)} />
  })

  // The label, where the person gave the session one.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { tint, name } = await read($, look)

    if (e.props.hasSurvey || name === undefined || !isTint(tint)) {
      return next(e)
    }

    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box gap="sm" alignItems="center">
        <Text color={dotOf(tint)}>●</Text>
        <Text bold>{name}</Text>
      </Box>
    )
  })

  // The dot is there with no colour too, or there would be no way back to one but the command.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || e.props.maxColumns < 4) {
      return next(e)
    }

    const { tint } = await read($, look)
    const { Box, Client } = $.ui.resolve(e)

    // The app stands the cell on the foot of the line under the message box. The middle of the button, three and a half
    // rows up from there, is level with the send button, and stays so as the message box grows: both go by the foot.
    return (
      <Box width={4} height={5} flexDirection="column">
        <Client key="dot" module="./dot.tsx" props={{ color: isTint(tint) ? dotOf(tint) : null }} width={4} height={3} />
      </Box>
    )
  })

  on('ui.message', { element: 'dot' }, async ($, e, next) => {
    if (e.data !== 'toggle') {
      return next(e)
    }

    const isOpen = (await $.ui.panes()).some(pane => pane.id === PANEL && pane.isPlaced && pane.isShown)
    await press($, async () => {
      if (isOpen) return $.ui.close({ id: PANEL })
      const fault = await openPanel($)
      if (fault !== undefined) throw new Error(`the panel cannot open here (${fault})`)
    })

    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANEL }, async ($, e) => {
    const { tint, name, cards = false, own } = await read($, look)
    const elements = $.ui.resolve(e)
    const { Box, Button, Input, Text } = elements

    const hasSvg = e.surface !== 'terminal' && 'Svg' in elements

    const choice = (one: TintName) => (
      <Button key={`pick-${one}`} label={titleOf(one)} plain onPress={() => press($, () => pick($, one))}>
        <Box>
          {hasSvg ? (
            <elements.Svg source={blockOf(one, one === tint)} alt={titleOf(one)} width={BLOCK.width} height={BLOCK.height} />
          ) : (
            <Text color={dotOf(one)}>{`${one === tint ? '◉' : '●'} ${titleOf(one)}  `}</Text>
          )}
        </Box>
      </Button>
    )

    // A form: names down the left, each control beside its own, or under it where the panel has no room for both.
    const isNarrow = e.props.bodyColumns < 36
    const row = (title: string, control: ReturnType<typeof choice>, alignItems: 'center' | 'flex-start' = 'center') =>
      isNarrow ? (
        <Box flexDirection="column" gap="xs" alignItems="flex-start">
          <Text dimColor>{title}</Text>
          {control}
        </Box>
      ) : (
        <Box gap="md" alignItems={alignItems}>
          <Box width={11} flexShrink={0}>
            <Text dimColor>{title}</Text>
          </Box>
          {control}
        </Box>
      )
    // Light over deep, in rows of six, which with the names beside them take some 54 cells. A narrower panel halves them.
    const halves = e.props.bodyColumns >= 54 ? [[0, 6]] : [[0, 3], [3, 6]]
    const lines = halves.flatMap(([from, to]) => [LIGHT_ROW.slice(from, to), DEEP_ROW.slice(from, to)])
    const isMac = (await $.session.info()).platform === 'macos'

    // The person's own colour: a press puts it on, or mixes another where it is on already or there is none yet.
    const mine = isHex(own) ? own : undefined
    const mix = async () => {
      const chosen = await askColour($, mine ?? (isTint(tint) ? tint : null))

      return chosen === undefined ? undefined : pick($, chosen)
    }
    const ownBlock =
      mine === undefined && !isMac ? (
        []
      ) : (
        <Button key="own" label="Your own colour" plain onPress={() => press($, () => (mine === undefined || (mine === tint && isMac) ? mix() : pick($, mine)))}>
          <Box>
            {hasSvg ? (
              <elements.Svg
                source={mine === undefined ? EMPTY_BLOCK : blockOf(mine, mine === tint)}
                alt={mine === undefined ? 'Mix your own colour' : titleOf(mine)}
                width={BLOCK.width}
                height={BLOCK.height}
              />
            ) : (
              <Text {...(mine !== undefined && { color: mine })}>{mine === undefined ? '+ Your own' : `${mine === tint ? '◉' : '●'} ${titleOf(mine)}`}</Text>
            )}
          </Box>
        </Button>
      )

    // The room at the foot keeps the field's focus ring from being cut off by the panel's edge.
    return (
      <Box flexDirection="column" gap="lg" paddingBottom="md">
        {row(
          'Colour',
          <Box flexDirection="column" gap="xs">
            <Box flexDirection="column" gap="xs">
              {lines.map((line, at) => (
                <Box gap="xs">
                  {line.map(choice)}
                  {at === lines.length - 1 ? ownBlock : []}
                </Box>
              ))}
            </Box>
            <Box gap="sm" alignItems="center">
              <Text>{isTint(tint) ? titleOf(tint) : 'None'}</Text>
              {isMac && isHex(tint) ? <Button key="change" label="Change…" plain dimColor onPress={() => press($, mix)} /> : []}
              {isTint(tint) ? <Button key="pick-none" label="Remove" plain dimColor onPress={() => press($, () => pick($, null))} /> : []}
            </Box>
          </Box>,
          'flex-start',
        )}
        {row(
          'Glass cards',
          <Button key="cards" label={`Glass cards: ${cards ? 'on' : 'off'}`} plain onPress={() => press($, () => setCards($, !cards))}>
            <Box>
              {hasSvg ? (
                <elements.Svg source={switchOf(cards)} alt={cards ? 'On' : 'Off'} width={SWITCH.width} height={SWITCH.height} />
              ) : (
                <Text>{cards ? 'On' : 'Off'}</Text>
              )}
            </Box>
          </Button>,
        )}
        {row(
          'Label',
          <Input
            key="name"
            placeholder="Type and press Enter"
            value={name ?? ''}
            onSubmit={value => void press($, () => setName($, value))}
          />,
        )}
      </Box>
    )
  })
}
