/** What this session shows. `tint` is null while the person has it off or none was given; `own` is the last
 *  colour they mixed themselves, kept while a preset shows. */
export type Look = { tint: string | null; name?: string; cards?: boolean; own?: string }

declare module 'claude-code' {
  interface PluginState {
    'session-tint': { look: Shaped<Look> }
  }
}
