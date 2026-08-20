# Titan Quest 2 — Mastery Reset Tool

A browser-based tool that removes one or both of a Titan Quest 2
character's chosen masteries so they can be picked again. Runs entirely
client-side — nothing is uploaded anywhere.

**Live tool:** https://slickdomi.github.io/titan-quest-2-reset-mastery/

This is a fan-made, unofficial tool. It is not affiliated with or endorsed
by the developers or publisher of Titan Quest 2.

Found a bug? [Open an issue](https://github.com/slickdomi/titan-quest-2-reset-mastery/issues).
Made by [domi.zip](https://domi.zip/) — [support on Ko-fi](https://ko-fi.com/domi_zip).

## Save file location

- **Windows:** `%LOCALAPPDATA%\TQ2\Saved\SaveGames\`
- **Linux (Steam Play / Proton):**
  `~/.steam/steam/steamapps/compatdata/1154030/pfx/drive_c/users/steamuser/Local Settings/Application Data/TQ2/Saved/SaveGames/`
  (if your Steam library isn't on the default drive, swap in your library
  folder's path instead of `~/.steam/steam/`)

Look for `Data_PlayerLocal.sav` inside.

## Usage

1. Open the live tool (link above), or open `web/index.html` directly in a
   browser (no server needed).
2. **Back up your save folder first.**
3. Drop in your `Data_PlayerLocal.sav` file. The tool shows which
   masteries are currently chosen, each with a checkbox (checked by
   default).
4. Uncheck any mastery you want to *keep*, then click "Remove selected
   masteries" and download the result.
5. Replace the original `Data_PlayerLocal.sav` in your save folder with
   the downloaded file.
6. **Load into a single-player game once** to apply the change. After
   that it also works in multiplayer/co-op.

## How it works

Titan Quest 2's SaveGame files use a custom "GrimSave" plugin format built
on top of Unreal Engine's tagged-property serialization, but diverging
from stock GVAS in several ways (field ordering, extra type-reference
fields, inline encodings for `Bool`/`Byte` properties, and more — see
`tools/src/properties.js` for the full reverse-engineered writeup).

The parser verifies its own work: whenever it deep-parses a struct, array,
or map, it checks that parsing consumed *exactly* the number of bytes the
file's own `Size` field declared. Any mismatch — including a thrown
exception — falls back to treating that value as an opaque raw byte blob,
preserved byte-for-byte on re-serialization. That's what makes editing
safe: anything the parser doesn't fully understand round-trips unchanged
instead of risking silent corruption.

In `Data_PlayerLocal.sav`, the path to the mastery data is:

```
m_SerializedSaveGameData (StructProperty)
  -> DataArray (ArrayProperty<SaveGameData>, one entry per save "category")
    -> element with polyName === "Mastery"
      -> m_Masteries (StructProperty)
        -> Masteries (ArrayProperty<TQ2MasteryInstance>, one entry per chosen mastery)
```

Removing a mastery means deleting its entry from that `Masteries` array,
leaving any other chosen mastery's entry (and everything else — default
abilities, mastery slot unlocks, quest tags, spent ability points
elsewhere, etc.) untouched.

## Repo layout

- `web/` — the browser UI.
  - `template.html` + `app.js` — source.
  - `index.html` — generated, self-contained build output (also what
    GitHub Pages serves).
- `tools/` — the parser/serializer library and its build/test tooling.
  - `src/` — isomorphic library (no Node `Buffer` usage; works unchanged
    in a browser via plain `Uint8Array`/`DataView`).
  - `scripts/` — build and test scripts.
- `fixtures/` — synthetic, made-up `.sav` files used for testing. **Not**
  derived from any real player's save data — generated from scratch by
  `tools/scripts/make-fake-saves.js` to exercise the same parser code
  paths as a real save (nested structs, the polymorphic mastery-data
  container, etc).
- `.github/workflows/` — CI (tests) and GitHub Pages deployment.

## Development

All builds and tests run inside Docker so the environment is reproducible.

Build the Node image:

```sh
docker build -t tq2-save-tools tools/
```

Regenerate the fake test fixtures:

```sh
docker run --rm -v "$PWD/tools:/app" -v "$PWD:/repo" -w /app \
  tq2-save-tools node scripts/make-fake-saves.js /repo/fixtures
```

Round-trip test (parses a save, re-serializes with no changes, and asserts
the output is byte-for-byte identical to the input — the core correctness
check for the whole parser):

```sh
docker run --rm -v "$PWD/tools:/app" -v "$PWD/fixtures:/data:ro" -w /app \
  tq2-save-tools node scripts/roundtrip.js /data/FakeHero_2024-01-01--00-00-00_Data_PlayerLocal.sav
```

Full reset flow — removes *all* chosen masteries (parse, list them, remove,
write output, re-parse the output to confirm it's still valid):

```sh
docker run --rm -v "$PWD/tools:/app" -v "$PWD/fixtures:/data:ro" -w /app \
  tq2-save-tools node scripts/test-reset.js \
  /data/FakeHero_2024-01-01--00-00-00_Data_PlayerLocal.sav /app/out/reset.sav
```

Selective removal — removes only one chosen mastery and confirms the other
one is left untouched:

```sh
docker run --rm -v "$PWD/tools:/app" -v "$PWD/fixtures:/data:ro" -w /app \
  tq2-save-tools node scripts/test-remove-selected.js \
  /data/FakeHero_2024-01-01--00-00-00_Data_PlayerLocal.sav
```

Rebuild `web/index.html` after touching `tools/src/`:

```sh
docker run --rm -v "$PWD/tools:/app" -v "$PWD/web:/web" -w /app \
  tq2-save-tools node scripts/build-bundle.js
docker run --rm -v "$PWD/tools:/app" -v "$PWD/web:/web" -w /app \
  tq2-save-tools node scripts/build-web.js
```

(Or `npm run build` inside `tools/` if running Node directly instead of
via Docker.)

### Real-browser end-to-end test (optional)

`tools/Dockerfile.browser` builds an image with headless Chromium and
puppeteer-core, for driving the actual HTML file through a real browser
(file input, click handlers, the works) rather than just testing the
library in Node:

```sh
docker build -f tools/Dockerfile.browser -t tq2-save-tools-browser tools/
docker run --rm -v "$PWD/tools:/app" -w /app tq2-save-tools-browser \
  npm install --no-save puppeteer-core@23
docker run --rm -v "$PWD/tools:/app" -v "$PWD/web:/web:ro" -v "$PWD/fixtures:/data:ro" -w /app \
  tq2-save-tools-browser node scripts/browser-test.js \
  /web/index.html /data/FakeHero_2024-01-01--00-00-00_Data_PlayerLocal.sav /app/out/browser_reset.sav

# Drives the checkboxes: unchecks one mastery, removes only the other.
docker run --rm -v "$PWD/tools:/app" -v "$PWD/web:/web:ro" -v "$PWD/fixtures:/data:ro" -w /app \
  tq2-save-tools-browser node scripts/browser-test-selective.js \
  /web/index.html /data/FakeHero_2024-01-01--00-00-00_Data_PlayerLocal.sav
```

## CI / deployment

`.github/workflows/ci.yml` runs the round-trip and reset tests against the
fake fixtures on every push/PR.

`.github/workflows/deploy-pages.yml` rebuilds `web/index.html` and deploys
it to GitHub Pages on every push to `main`. It enables Pages itself on
first run (`enablement: true`); if that's blocked by an org/repo policy,
enable it manually once under **Settings → Pages → Source: GitHub
Actions** and re-run the workflow.
