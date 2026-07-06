# Sky Map Tasks

A local web app for plotting tasks as meteors above a target house.

## Run

```bash
npm install
npm run dev
```

Open the local Vite URL shown in the terminal.

## Task Files

Tasks are saved as iCalendar `.ics` files using `VTODO` entries. The standard
`PRIORITY` field is written on the 0-9 iCalendar scale, while the app preserves
the full 1-999 priority and impact values in extension fields:

- `X-SKYMAP-PRIORITY`
- `X-SKYMAP-IMPACT`

In Chromium-based browsers, the app remembers the last chosen task file with the
File System Access API and attempts to reopen it on the next launch.

## Mapping

- Impact controls meteor size on an absolute 1-999 scale.
- Priority controls vertical placement on an absolute 1-999 scale.
- A `1/1` meteor sits around the middle of the night sky.
- Higher priority values move closer to the house, with `999` nearly on top of
  the target.
