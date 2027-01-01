# session-tint

A Claude Code mod that gives each session in the Claude desktop app its own soft background colour, so you can tell sessions apart at a glance.

A new session takes the preset that has gone unused the longest, and keeps its colour when you reopen it.

## Use

A small dot in the session's colour sits to the right of the message box. Click it to open the **Session look** panel:

- **Colour:** eleven presets, and one card for a colour of your own. The card opens the macOS colour picker and remembers what you chose for that session, even while a preset shows. **Remove** takes the colour away.
- **Glass cards:** puts replies and tool rows on see-through cards. Off until you turn it on, and drawn in light mode only.
- **Label:** shows a name of your choice above the message box. Press Enter to save it, or clear it and press Enter to remove it.

Everything in the panel belongs to the session you are in.

The same from the message box:

| Command | What it does |
|---|---|
| `/tint` | Opens the panel |
| `/tint teal` | Sets a preset: blue, peach, teal, plum, lemon, rose, sky, olive, violet, mint or sand |
| `/tint #7a9e8f` | Sets any colour by its code |
| `/tint off` | Takes the colour away |
| `/tint cards on` | Turns glass cards on (or `off`) |
| `/tint name <text>` | Sets the label; with no text, removes it |

The background is softer than the colour you pick: it loses some saturation, and is mixed in only as far as the app's grey text stays readable on it, in light and dark mode.

## Requirements

- The Claude desktop app's Code tab. The terminal draws no backgrounds.
- Built and tested with Claude Code 2.1.358 on macOS.
- The colour picker needs macOS. Elsewhere, use `/tint #rrggbb`.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install session-tint --marketplace JunmingZhao42/session-tint
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```bash
claude plugin install session-tint --marketplace JunmingZhao42/session-tint
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `JunmingZhao42/session-tint`, then Add plugin.

Sessions that are already open need `/reload-plugins` or a restart.

## Good to know

- A session has one theme at a time, so another theme mod can replace the colour. It comes back with your next message.
- The dot sits in the space beside the message box and goes away when the window is too narrow for it. `/tint` still opens the panel.
- Some colours are close to each other, above all if you are colour-blind. A label is the sure way to tell sessions apart.

## What it reads and keeps

It stores each session's colour, label and glass cards choice under the session's id in the mod's own store on your machine, for the 200 sessions used last. It reads one environment variable, the desktop app's id for the session. To open the colour picker it runs macOS's `osascript` with a fixed script. It reads none of your messages and makes no network requests.

## Develop

```bash
claude plugin validate .
claude plugin test .
```

To run it from a local folder, add the folder to `CLAUDE_CODE_PLUGIN_DIRS` in the `env` block of `~/.claude/settings.json`, and type `/reload-plugins` after a change.

## License

MIT. See [LICENSE](LICENSE).
