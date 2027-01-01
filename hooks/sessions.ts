import type { EngineInterface } from 'claude-code'

import { isHex, isTint, RETIRED, TINT_NAMES } from './tints'
import type { Hex, Tint, TintName } from './tints'

/** One session's entry. `tint` null means the person turned it off, which a reopened session keeps. */
export type Entry = { tint: Tint | null; name?: string; cards?: boolean; own?: Hex; at: number }
type Entries = Record<string, Entry>

const KEY = 'sessions'
const KEPT = 200
const TRIES = 8

/** What the store holds, less anything that is not an entry of ours. */
function parse(value: unknown): Entries {
  const entries: Entries = {}

  for (const [id, one] of Object.entries(typeof value === 'object' && value !== null ? value : {})) {
    if (typeof one !== 'object' || one === null) continue
    const { tint: held, name, cards, own, at } = one as Record<string, unknown>
    const tint = typeof held === 'string' && Object.hasOwn(RETIRED, held) ? RETIRED[held] : held
    if (tint !== null && !isTint(tint)) continue
    const mixed = isHex(own) ? own : isHex(tint) ? tint : undefined
    entries[id] = { tint, at: typeof at === 'number' ? at : 0, ...(typeof name === 'string' && { name }), ...(typeof cards === 'boolean' && { cards }), ...(mixed !== undefined && { own: mixed }) }
  }

  return entries
}

/** The tint no session has used for longest, so the sessions used last all differ. */
export function leastRecent(entries: Entries): TintName {
  const usedAt = (tint: TintName) =>
    Math.max(-1, ...Object.values(entries).flatMap(entry => (entry.tint === tint ? [entry.at] : [])))

  return TINT_NAMES.reduce((best, tint) => (usedAt(tint) < usedAt(best) ? tint : best))
}

/**
 * Changes one session's entry and answers it. Sessions share the store and can start together, so the write goes
 * through only over the version that was read, and is worked out again when another session got there first.
 */
export async function keep(
  $: EngineInterface,
  id: string,
  change: (own: Entry | undefined, all: Entries) => Omit<Entry, 'at'>,
): Promise<Entry> {
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const held = await $.store.get(KEY, { isVersioned: true })
    const entries = parse(held.value)
    const entry: Entry = { ...change(entries[id], entries), at: await $.clock.now() }
    const newest = Object.entries({ ...entries, [id]: entry })
      .sort(([, a], [, b]) => b.at - a.at)
      .slice(0, KEPT)
    const { isSet } = await $.store.set(KEY, Object.fromEntries(newest), { ifVersion: held.version })

    if (isSet) return entry
  }

  throw new Error('other sessions kept changing the saved tints; try again')
}
