import { expect, mock, test } from 'claude-code/testing'
import type { On, ThemeColors } from 'claude-code'

import { paletteOf } from '../hooks/palette'
import { leastRecent } from '../hooks/sessions'
import { cardOf, contrast, DEEP_ROW, LIGHT_ROW, sceneOf, TINT_NAMES } from '../hooks/tints'

const BAND = {
  plugin: 'session-tint',
  component: 'AbovePrompt',
  surface: 'desktop',
  requestId: 'above-prompt',
} as const

/** Stands for the engine beneath the mod. Answers the scenes that were set, newest last, and a count of clears. */
function engine(on: On, host: string | undefined, store: Record<string, unknown> = {}) {
  const seen = { scenes: [] as string[], clears: 0, toasts: [] as string[], cards: [] as boolean[], palettes: [] as (ThemeColors | undefined)[], isOpen: false, host, platform: 'macos', ran: [] as string[], picker: {} as object }
  mock.clock(on, { now: 1000 })
  mock.store(on, store)
  // Read at each ask, so a test can go on as another session of the same store.
  on('env.get', () => ({ value: seen.host }))
  on('command.register', () => ({ value: { command: 'tint' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'cli-id' }))
  on('session.info', () => ({ value: { transcriptPath: '', platform: seen.platform } }) as never)
  on('process.run', (_, e) => {
    seen.ran.push(JSON.stringify(e))

    return { value: seen.picker } as never
  })
  on('session.root', () => ({ value: '/Users/me/project' }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('ui.toast', (_, e) => {
    seen.toasts.push(JSON.stringify(e))

    return { value: undefined }
  })
  on('theme.set', (_, e) => {
    const backdrop = e.backdrop
    seen.cards.push(e.style !== undefined)
    seen.palettes.push(e.colors)
    if (backdrop !== undefined && 'scene' in backdrop && backdrop.scene !== undefined) seen.scenes.push(backdrop.scene)

    return { value: { isDrawn: true, requestId: 'backdrop' } }
  })
  on('ui.open', () => {
    seen.isOpen = true

    return { value: { isPlaced: true } }
  })
  on('ui.close', () => {
    seen.isOpen = false

    return { value: undefined }
  })
  on('ui.panes', () => ({ value: seen.isOpen ? [{ id: 'session-look', isPlaced: true, isShown: true }] : [] }) as never)
  on('theme.clear', () => {
    seen.clears += 1

    return { value: { isDrawn: false, reason: 'cleared' } }
  })

  return seen
}

const typed = (args: string) =>
  ({ command: 'tint', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } }) as const

const START = { cwd: '/Users/me/project', surface: null, isInteractive: false } as const

test('a new session takes a colour no other session has', async ($, on) => {
  const seen = engine(on, 'b', { sessions: { a: { tint: 'blue', at: 5 } } })
  await $.session.start(START)
  expect(seen.toasts).toEqual([])
  expect(seen.scenes).toEqual(['tint-peach'])
})

test('a reopened session keeps its colour', async ($, on) => {
  const seen = engine(on, 'a', { sessions: { a: { tint: 'rose', at: 5 } } })
  await $.session.start(START)
  expect(seen.scenes).toEqual(['tint-rose'])
})

test('a session turned off stays off', async ($, on) => {
  const seen = engine(on, 'a', { sessions: { a: { tint: null, at: 5 } } })
  await $.session.start(START)
  expect(seen.scenes).toEqual([])
  expect(seen.clears).toBe(0)
})

const PROMPT = { text: 'hi', origin: { kind: 'composer' } } as never

test('a prompt brings the tint back', async ($, on) => {
  const seen = engine(on, 'a', { sessions: { a: { tint: 'rose', at: 5 } } })
  await $.prompt.submit(PROMPT)
  expect(seen.scenes).toEqual(['tint-rose'])
})

test('an old session still in use keeps its colour from a new one', async ($, on) => {
  const sessions = Object.fromEntries(TINT_NAMES.map((tint, at) => [`s${at}`, { tint, at }]))
  const seen = engine(on, 's0', { sessions })
  await $.prompt.submit(PROMPT)
  seen.host = 'new'
  await $.session.start(START)
  expect(seen.scenes).toEqual([`tint-${TINT_NAMES[0]}`, `tint-${TINT_NAMES[1]}`])
})

test('a prompt leaves a session that is off alone', async ($, on) => {
  const seen = engine(on, 'a', { sessions: { a: { tint: null, at: 5 } } })
  await $.prompt.submit(PROMPT)
  expect(seen.scenes).toEqual([])
})

test('outside the desktop app nothing is given', async ($, on) => {
  const seen = engine(on, undefined)
  await $.session.start(START)
  expect(seen.scenes).toEqual([])
})

test('a damaged store does not stop the session', async ($, on) => {
  const seen = engine(on, 'a', { sessions: { a: { tint: 'plaid' }, b: 7 } })
  await $.session.start(START)
  expect(seen.scenes).toEqual(['tint-blue'])
})

test('the command sets a colour, names the session and turns off', async ($, on) => {
  const seen = engine(on, 'a')
  const props = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80 }
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  await $.session.start(START)
  await $.command.run(typed('Teal'))
  expect(seen.scenes.at(-1)).toBe('tint-teal')

  const ui = await $.ui.mount({ ...BAND, props } as never) as any
  expect(await ui.find({ type: 'Text', text: 'engine' })).toBeDefined()

  await $.command.run(typed('name  proof  repair'))
  expect(await ui.find({ type: 'Text', text: 'proof repair' })).toBeDefined()
  expect(seen.scenes.at(-1)).toBe('tint-teal')

  await $.command.run(typed('off'))
  expect(seen.clears).toBe(1)
  expect(await ui.find({ type: 'Text', text: 'engine' })).toBeDefined()
  await ui.unmount()
})

const panel = ($: any, surface: string, bodyColumns = 40) =>
  $.ui.mount({
    plugin: 'session-tint',
    component: 'Pane',
    requestId: 'session-look',
    surface,
    props: { title: 'Session look', isFocused: false, bodyColumns, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  }) as Promise<any>

test('the panel sets the colour and the label', async ($, on) => {
  const seen = engine(on, 'a')
  await $.session.start(START)
  expect((await $.command.run(typed(''))).text).toBe('The Session look panel is open.')
  expect(seen.isOpen).toBe(true)

  for (const surface of ['desktop', 'terminal', 'mobile', 'vscode']) {
    const ui = await panel($, surface)
    for (const tint of TINT_NAMES) expect(await ui.find({ key: `pick-${tint}` })).toBeDefined()

    await ui.press({ key: 'pick-teal' })
    expect(seen.scenes.at(-1)).toBe('tint-teal')
    const clears = seen.clears
    await ui.press({ key: 'pick-none' })
    expect(seen.clears).toBe(clears + 1)
    await ui.press({ key: 'pick-rose' })
    await ui.input({ key: 'name', text: ' proof repair ' })

    const band = (await $.ui.mount({
      ...BAND,
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80 },
    } as never)) as any
    expect(await band.find({ type: 'Text', text: 'proof repair' })).toBeDefined()
    await ui.input({ key: 'name', text: '' })
    await band.unmount()
    await ui.unmount()
  }

  expect(seen.toasts).toEqual([])
  expect((await $.command.run(typed('plaid'))).text).toMatch('no colour called "plaid"')
})

test('the panel offers the same at every width', async ($, on) => {
  engine(on, 'a')
  await $.session.start(START)

  for (const width of [24, 35, 36, 53, 54, 90]) {
    const ui = await panel($, 'desktop', width)
    for (const key of [...TINT_NAMES.map(tint => `pick-${tint}`), 'own', 'cards', 'name']) {
      expect(await ui.find({ key })).toBeDefined()
    }
    await ui.unmount()
  }
})

test('a click on the dot opens the panel, and another closes it', async ($, on) => {
  const seen = engine(on, 'a')
  await $.session.start(START)
  const props = { maxColumns: 12, floatRows: 0, floatColumns: 0, isWorking: false, view: {} }
  const ui = (await $.ui.mount({ plugin: 'session-tint', component: 'BesidePrompt', surface: 'desktop', requestId: 'site:beside-prompt', props } as never)) as any
  const click = async (x = 2) => {
    await ui.pointer({ type: 'down', x: 2, y: 1, button: 'left' })
    await ui.pointer({ type: 'up', x, y: 1, button: 'left' })
    await ui.advance(50)
  }
  const shades = async () => JSON.stringify(await ui.findAll({ type: 'Box', in: 'dot' }))

  // It darkens under the pointer, and is itself again when the pointer goes.
  const atRest = await shades()
  await ui.pointer({ type: 'enter', x: 2, y: 1 })
  await ui.advance(50)
  const under = await shades()
  expect(under === atRest).toBe(false)
  await ui.pointer({ type: 'leave', x: 2, y: 1 })
  await ui.advance(50)
  expect(await shades()).toBe(atRest)

  await ui.pointer({ type: 'enter', x: 2, y: 1 })
  await click()
  expect(await shades()).toBe(under)
  expect(seen.isOpen).toBe(true)
  await click(9)
  expect(seen.isOpen).toBe(true)
  await click()
  expect(seen.isOpen).toBe(false)
  expect(seen.toasts).toEqual([])
  await ui.unmount()
})

test('a colour of one\'s own comes from the system panel, and lasts', async ($, on) => {
  const seen = engine(on, 'a')
  await $.session.start(START)
  const ui = await panel($, 'desktop')
  expect(await ui.find({ key: 'change' })).toBe(undefined)

  // The empty place asks for a colour, and cancelling leaves things as they are.
  seen.picker = { exitCode: 1, stdout: '', stderr: 'execution error: User cancelled. (-128)' }
  await ui.press({ key: 'own' })
  expect(seen.ran[0]).toMatch('choose color default color {17990, 29041, 37779}')
  expect(seen.scenes).toEqual(['tint-blue'])

  seen.picker = { exitCode: 0, stdout: '31354, 40606, 36751\n', stderr: '' }
  await ui.press({ key: 'own' })
  expect(seen.scenes.at(-1)).toBe('tint-7a9e8f')
  expect(await ui.find({ type: 'Text', text: '#7A9E8F' })).toBeDefined()

  // It is remembered under a preset, and put back with no asking.
  await ui.press({ key: 'pick-teal' })
  const asked = seen.ran.length
  await ui.press({ key: 'own' })
  expect(seen.scenes.at(-1)).toBe('tint-7a9e8f')
  expect(seen.ran.length).toBe(asked)

  // Pressed while it shows, or by its own button, it is mixed anew.
  seen.picker = { exitCode: 0, stdout: '49344, 31354, 32896\n', stderr: '' }
  await ui.press({ key: 'own' })
  expect(seen.scenes.at(-1)).toBe('tint-c07a80')
  expect(seen.toasts).toEqual([])
  const count = seen.scenes.length
  seen.picker = { exitCode: 0, stdout: 'nonsense', stderr: '' }
  await ui.press({ key: 'change' })
  expect(seen.scenes.length).toBe(count)
  expect(seen.toasts.length).toBe(1)

  // It belongs to this session alone, and outlives a reopening.
  await ui.press({ key: 'pick-teal' })
  seen.host = 'b'
  await $.session.start(START)
  const before = seen.ran.length
  seen.picker = { exitCode: 1, stdout: '', stderr: '(-128)' }
  await ui.press({ key: 'own' })
  expect(seen.ran.length).toBe(before + 1)
  seen.host = 'a'
  await $.session.start(START)
  await ui.press({ key: 'own' })
  expect(seen.scenes.at(-1)).toBe('tint-c07a80')
  await ui.unmount()

  await $.command.run(typed('#7A9E8F'))
  expect(seen.scenes.at(-1)).toBe('tint-7a9e8f')
})

test('a session with a preset that is gone keeps its colour', async ($, on) => {
  const seen = engine(on, 'a', { sessions: { a: { tint: 'amber', at: 5 } } })
  await $.session.start(START)
  expect(seen.scenes).toEqual(['tint-cea86f'])
})

test('the system panel is offered on a Mac alone', async ($, on) => {
  const seen = engine(on, 'a')
  seen.platform = 'linux'
  const ui = await panel($, 'desktop')
  expect(await ui.find({ key: 'own' })).toBe(undefined)
  await ui.unmount()
})

test('the rest of the window takes the tint too', async ($, on) => {
  const seen = engine(on, 'a', { sessions: { a: { tint: 'rose', at: 5 } } })
  await $.session.start(START)
  expect(seen.palettes).toEqual([paletteOf('rose')])
  // The side panels follow the palette under these code themes alone.
  expect(paletteOf('rose')?.codeTheme).toEqual({ light: 'claude-light', dark: 'claude-dark' })
})

test('any colour gives a palette the app will paint, in both modes', () => {
  for (const tint of [...TINT_NAMES, '#ff0000', '#ffcc00', '#00ff00', '#0000ff', '#000000', '#ffffff'] as const) {
    const inputs = paletteOf(tint)?.inputs
    expect(Object.keys(inputs?.light ?? {}).length > 90).toBe(true)
    expect(Object.keys(inputs?.dark ?? {}).length > 90).toBe(true)
  }
})

test('any colour gives a readable background', () => {
  for (const hex of ['#ff0000', '#0000ff', '#00ff00', '#ffff00', '#000000', '#ffffff'] as const) {
    expect(sceneOf(hex)).toMatch(/t-from\{stop-color:#[0-9a-f]{6}\}/)
    expect(sceneOf(hex).includes('NaN')).toBe(false)
  }
})

test('the cards belong to one session, and last through a pick, a label and a reopening', async ($, on) => {
  const seen = engine(on, 'a')
  await $.session.start(START)
  expect(seen.cards).toEqual([false])

  const ui = await panel($, 'desktop')
  await ui.press({ key: 'cards' })
  expect(seen.cards.at(-1)).toBe(true)
  await ui.press({ key: 'pick-teal' })
  expect(seen.cards.at(-1)).toBe(true)
  await ui.input({ key: 'name', text: 'proof repair' })
  expect(seen.cards.at(-1)).toBe(true)
  await ui.input({ key: 'name', text: '' })
  expect(seen.cards.at(-1)).toBe(true)
  await ui.unmount()

  seen.host = 'b'
  await $.session.start(START)
  expect(seen.cards.at(-1)).toBe(false)

  seen.host = 'a'
  await $.session.start(START)
  expect(seen.cards.at(-1)).toBe(true)
  expect(seen.scenes.at(-1)).toBe('tint-teal')

  expect((await $.command.run(typed('cards'))).text).toBe('Glass cards are off for this session.')
  expect(seen.cards.at(-1)).toBe(false)
  expect((await $.command.run(typed('cards on'))).text).toBe('Glass cards are on for this session.')
  expect(seen.toasts).toEqual([])
})

test('the cards have a colour of their own in each mode, and replies none without them', async ($, on) => {
  const seen = engine(on, 'a', { sessions: { a: { tint: 'rose', at: 5 } } })
  const given = () => (['light', 'dark'] as const).map(mode => seen.palettes.at(-1)?.inputs[mode]?.['bg-assistant-message'])
  await $.session.start(START)
  expect(given()).toEqual([undefined, undefined])

  await $.command.run(typed('cards on'))
  expect(given()).toEqual([cardOf('rose').light, cardOf('rose').dark])

  await $.command.run(typed('cards off'))
  expect(given()).toEqual([undefined, undefined])
})

test('words are easy to read on the cards, in any colour and both modes', () => {
  for (const tint of [...TINT_NAMES, '#ff0000', '#ffff00', '#00ff00', '#0000ff', '#000000', '#ffffff'] as const) {
    const { light, dark } = cardOf(tint)
    expect(contrast(light, '#0b0b0b') > 7).toBe(true)
    expect(contrast(dark, '#efefef') > 7).toBe(true)
  }
})

test('a session with no colour stays plain when the cards change', async ($, on) => {
  const seen = engine(on, 'a', { sessions: { a: { tint: null, at: 5 } } })
  await $.session.start(START)
  await $.command.run(typed('cards off'))
  await $.command.run(typed('cards on'))
  expect(seen.scenes).toEqual([])
})

test('every scene is accepted, and another mod\'s backdrop is left alone', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  const mount = (plugin: string, scene: string, surface: string) =>
    $.ui.mount({
      plugin: 'session-tint',
      component: 'Backdrop',
      surface,
      requestId: 'backdrop',
      props: { plugin, scene, glass: { blur: 28, opacity: 0.55 } },
    } as never) as Promise<any>

  for (const surface of ['desktop', 'mobile']) {
    for (const tint of [...TINT_NAMES, '7a9e8f']) {
      const ui = await mount('session-tint', `tint-${tint}`, surface)
      expect(await ui.find({ type: 'Svg' })).toBeDefined()
      await ui.unmount()
    }
  }

  const other = await mount('theme-examples', 'tint-blue', 'desktop')
  expect(await other.find({ type: 'Svg' })).toBe(undefined)
  await other.unmount()
})

test('sessions in a row get every colour once, then the oldest comes round', () => {
  const entries: Parameters<typeof leastRecent>[0] = {}
  for (let at = 0; at < TINT_NAMES.length; at += 1) entries[`s${at}`] = { tint: leastRecent(entries), at }
  expect(new Set(Object.values(entries).map(entry => entry.tint)).size).toBe(TINT_NAMES.length)
  expect(leastRecent(entries)).toBe(entries.s0!.tint!)
})

test('the picker offers every colour once', () => {
  expect([...LIGHT_ROW, ...DEEP_ROW].sort()).toEqual([...TINT_NAMES].sort())
})
