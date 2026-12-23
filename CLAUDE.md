# CLAUDE.md — KandiCUT (repo kandicut, was mnl-vods)

Desktop app and browser version from one codebase (Node, no dependencies;
Windows, macOS and Linux) that records any live stream with streamlink, converts
it to .mp4 and cuts it into a video per set with ffmpeg. It was called MNL VODs
until 2.1.0; the MNL preset still writes and publishes the episode page for
edcmnl-site. Read `tutorials/` first (`README.md` is only the front page;
`docs/how-it-works.md` has the inside): they document every tab, with
labeled screenshots.

## Hard rules

- **No AI attribution, ever.** No `Co-Authored-By: Claude`, no "Generated with
  Claude Code", nothing similar in commits, PRs or files.
- Never `git push --force` or rewrite history unless the user asks for that
  exact action.
- Keep it dependency-free (Node built-ins only, plain browser JS, no build step).
  That includes tests: the headless-Chrome driver in `test/helpers/browser.js`
  uses Node's built-in WebSocket, not Puppeteer/Playwright.
- The server must keep listening on `127.0.0.1` only, keep every check in
  `server/guard.js` (Host, Origin, Sec-Fetch-Site, JSON only, the headers), and only touch
  bare file names (no `\`, `/`, `:`, leading `.`) inside the configured
  recordings and sets folders.
- Never delete or overwrite the user's recordings or sets without an explicit
  confirmation in the UI.
- The Episode Page only writes the episode's own files in the website folder
  and publishes only after a confirm. Never commit or push the website repo
  yourself unless the user says to publish; it has
  its own CLAUDE.md.
- LF line endings.
- It has to work on Windows, macOS and Linux. Anything system-specific goes in
  `server/platform.js` as a function that takes the platform as an argument,
  with a test in `test/platform.test.js` for all three. No Windows paths,
  `explorer`, or "Recycle Bin" anywhere else.
- Captures record `best` and sets are cut with `-c copy`, with no choices, in
  every 2.x version. The user removed those options on purpose, then decided on
  2026-12-22 to bring them back as `ROADMAP.md` describes (3.1 and 3.2). *Best*
  and *Original* stay the defaults. The user doesn't want the keyframe caveat
  repeated around the app and docs.
- **Where it's going: `ROADMAP.md`.** Everything MNL-only lives in the MNL preset
  (`server/presets.js`) and the Episode Page behind it (user's decision). Don't add
  MNL names, defaults or patterns anywhere else. Keep the roadmap current when
  plans change or a part ships.
- **Pause at every release.** Hand the user a build to try, and only publish it, or
  start the next version, after their feedback (user's decision, 2026-12-23).
- **The look is kandi:** pony beads and rainbow accents on a calm background. The user
  doesn't want purple as the main color, nor neon or hard-to-read colors. Themes are in
  `public/js/themes.js` (contrast is tested); CSS only uses their variables. Beads come from
  `scripts/brand.mjs` (icon, logo), `public/js/timeline.js` and `.bead` in the CSS.
  Don't use EDC's, Insomniac's or a festival's names or logos in the app's own brand.

## The user's real setup (don't touch it while developing)

Their folders are in `CLAUDE.local.md` (git-ignored: the repo is public, so nothing
about this computer belongs in here). Read it first if it's there.

- The user may have the app running on port 4545 from the desktop shortcut.
  Run your own server on another port (`PORT=4546`) and never stop theirs.
- The Exports Folder is often synced by MEGA. Exports write `name.mp4.tmp` and
  rename when done for that reason (MEGA ignores `*.tmp`). Keep that.
- Never run a dev/test server against the real `data/` with real folders and
  then click Save/Export/Capture. Use `KANDI_DATA_DIR` (below).

## Working on it

```bash
npm run dev          # server with auto-restart, http://localhost:4545
npm test             # every test/*.test.js, ~30 s, needs Node 22+
npm run test:real    # cut accuracy on the newest real recording (read-only, opt-in)
npm run shortcut     # desktop shortcut (Windows, macOS, Linux)
npm run package      # release downloads for all systems, into dist/ (git-ignored)
npm run screenshots  # remake docs/images/*.png and the tables in tutorials/
```

- **`KANDI_DATA_DIR`** points the server at throwaway settings. All end-to-end
  tests use it via `startServer()` in `test/helpers/harness.js` (spare port,
  temp folders). Tests check the real `data/config.json` is untouched; keep
  it that way.
- **Fake streamlink:** `test/fixtures/fake-streamlink.mjs`. The channel URL's
  path (or `$FAKE_MODE`) picks live / offline-then-live / slow / offline;
  `$FAKE_STREAM_TS` is the "stream". A streamlink path ending in `.js/.mjs`
  runs with Node (`toolCommand()` in `server/jobs.js`), which is how tests use it. The same
  goes for ffmpeg.
- **A dropped stream** (`server/capture.js`): streamlink quits, and a new one
  appends to the same `.ts` through `--stdout` and an open file, for
  `KANDI_RECONNECT_SECONDS` (180; the tests set it lower, 0 turns it off). ffmpeg
  copes with the clock starting over in the middle of the file. Tried with a real
  Twitch drop on 2026-12-22.
- **Whole show:** `test/helpers/walkthrough.js` clicks through everything from
  Settings to Publish with the real streamlink on a local live channel. It runs
  in `full-show.test.js` and, on a release's own app and browser version, in
  `scripts/try-release.mjs`. A new step in the app's workflow belongs in there.
- **Demo show:** `test/fixtures/demo-show.js` generates a show with waiting
  room, dings at known times and a silent end screen. Give generated videos
  an explicit length: older ffmpeg builds encode an endless lavfi source
  forever even with `-shortest` (that hung a test run once).
- **Screenshots script:** it shows temp paths as the real folder names only
  for the instant of each shot, then restores them, and aborts if the demo
  server's settings ever point at real folders. An earlier version saved the
  swapped paths through the Settings form and started the real streamlink
  against the real channel. Don't loosen these guards.
- `test/names.test.js` pins file names to sets already uploaded in
  MEGA. If the slug rule changes, those must still match.
- No automatic CI: the user turned that off. The only workflow, `check-release.yml`,
  is started by hand (approved 2026-12-22): it runs the tests and starts a
  published release on real Mac, Linux and Windows machines. Never give it a
  push, pull request or schedule trigger. Run `npm test`
  locally before every push. The media and browser tests skip themselves if
  ffmpeg or Chrome is missing. On Windows only the Ctrl+C test may be skipped.
- 2.0.0's downloads all started on GitHub's real Mac (Apple Silicon and Intel),
  Linux (x64 and ARM) and Windows machines on 2026-12-22. Nobody has captured a
  real show on macOS or Linux yet.
- **The app (2.0)** is `desktop/main.mjs` in Electron. It forks
  `server/index.js` (`KANDI_DESKTOP=1`, messages in `server/desktop.js`) and shows
  its page. Electron isn't an npm dependency: `scripts/desktop-package.mjs` puts
  our files into Electron's prebuilt zips. Don't fork the repo or the page per
  version. `electron` can only be imported in `desktop/main.mjs`; decisions go in
  `desktop/logic.mjs`, where tests reach them. Test hooks: `KANDI_HIDDEN`,
  `KANDI_DEBUG_PORT`. Nothing the app imports may look at `process.argv`: a
  packaged app has other arguments there (that once stopped it from starting).
- **The app's window** draws its own bar (`titleBarStyle: 'hidden'`): the menu is
  defined once in `desktop/main.mjs` and shown by `public/js/desktop.js`. The page only
  gets `desktop/preload.cjs`. No full screen, View menu, zoom keys, reload or developer
  tools (user's decision, 2026-12-23): it should feel like an app, not a browser. Size is
  in Settings, three steps. Only `.titlebar` may have `app-region: drag`: Windows
  takes every click there, also on a menu hanging over it (that broke the first item of
  every menu). Simulated clicks (DevTools) don't notice; ask the window with
  `WM_NCHITTEST` or use a real mouse.
- **Release downloads:** `scripts/package.mjs` bundles the newest Electron or Node
  LTS, ffmpeg and streamlink (checksums verified) for five targets, two downloads
  each.
  Every release attaches them plus `SHA256SUMS.txt`, and its notes end with
  `dist/CHECKSUMS.md` (all downloads and the .exe; the user asked for this). An app with `tools/` puts
  those first on PATH and keeps settings in `userDataDir()`, not `data/`. The
  tar writer (`scripts/tar.mjs`) exists because Windows' tar loses the
  executable permission. Only the package for this computer can be started and
  checked; say so for the others.
- **The guide must match the app.** `test/docs.test.js` compares the tutorials'
  tables with the labels in `scripts/screenshots.mjs`, and checks button names,
  links and versions. If a control changes: change the label, run
  `npm run screenshots`, and look at the pictures. It writes the tables itself.
- The repo is public (since 2026-12-22): nothing private in commits, issues or
  release notes.
- **Slow jobs:** `test/fixtures/slow-ffmpeg.mjs` (with `$REAL_FFMPEG`) gives
  time to cancel or look at a running job.

## Code notes

- Several captures: `Captures` in `server/capture.js` holds one `Capture` per stream;
  `/api/state` has `captures`. A preset's `streams` is the list, and `channelUrl` its first.
- Only `#page` scrolls, not the window.
- *Any Show* (`DEFAULT_PRESET`) is always there, on top, and can't be deleted; new users
  start on it. MNL is to leave the app later and only stay on the user's own computer.
- The icon is the logo in two rows, KANDI over CUT. The user couldn't read the letters
  on an earlier one: look at it at 16-48 px after any change. No play button.
- The first start asks for both folders and can't be skipped (`firstStart()` in `app.js`,
  `foldersConfirmed`).
- Set names nobody typed (`customFile: false`) are made again from the pattern in use
  when a recording is opened.
- Settings: the flat ones in `config.json` are in use; `presets` holds a copy per
  show (`PRESET_KEYS`), and saving updates the one in use. Settings without
  `presets` are from version 2 and become the MNL preset (`fromVersion2`). Tests that
  save settings without `presets` get the MNL preset that way.
- `public/js/time.js` (times, file names) and
  `public/js/show.js` (show start/end, set suggestions) are shared by the
  server, the page and the tests. Keep them free of Node and DOM APIs.
- `data/` is git-ignored: settings, saved set lists (`projects/`), episode
  drafts (`episodes/`), audio analysis cache (`cache/`).
- Some apps install a cut-down `ffmpeg.exe` on PATH (no libx264).
  `server/tools.js` detects this and switches to a full build. Don't
  remove that check.
- Exports are one ffmpeg job per set in a serial queue (`server/jobs.js`).
  `-ss/-to` go before `-i` (fast; starts on the keyframe at or before the
  cut, measured 0.25–1.45 s early on Vol 50). Converts and exports both write
  a `.tmp` and rename it (`viaTemp()` in `server/index.js`).
- The Jobs drawer is fixed at the bottom; the page keeps padding equal to its
  height so it never covers buttons. Background audio analysis doesn't open it.
