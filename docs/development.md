# Development

## Run and test

```bash
npm start          # start the browser version
npm run dev        # restart automatically when server files change
npm test           # all tests, about 30 seconds (needs Node.js 22 or newer)
npm run test:real  # cut accuracy on one of your real recordings (read-only)
npm run screenshots  # remake the labeled screenshots, and the tables under them
npm run shortcut   # make the desktop shortcut
npm run package    # build the app and the browser version for every system, in dist/
```

`npm test` runs every `test/*.test.js`. The end-to-end ones start the real
server on a spare port with throwaway settings (`KANDI_DATA_DIR`) and throwaway
folders, so your real settings, recordings and sets are never touched:

| File | What it checks |
| --- | --- |
| `full-show.test.js` | a whole show from start to finish, clicked through in Chrome: the real streamlink waits for a live channel on your computer (`test/helpers/live-channel.js`) and records it, also after the stream drops, then it's converted, cut by the dings, exported and published to a throwaway website |
| `server.test.js` | security rules, settings checks, presets, exporting, deleting, cancelling, double-clicks |
| `capture.test.js` | capturing with a fake streamlink (`test/fixtures/fake-streamlink.mjs`): waiting while offline, recording, a stream that drops, Stop, auto-convert, overwrite, errors |
| `show.test.js` | a generated 7-minute show: the ding list, show start/end and Suggest Sets From Dings, through the real analysis |
| `browser.test.js` | the page in headless Chrome: saving folders, making sets with the mouse, keys and timeline drag, export, reload, delete |
| `names.test.js` | file names: the MNL preset still matches the sets already uploaded, and any show's are allowed on every system |
| `site.test.js` | episode pages in the site's format, linking, publishing to a throwaway git repo |
| `platform.test.js` | what differs between Windows, macOS and Linux: folders, quoting, pickers, finding and stopping programs, shortcuts. Checks all three from any of them |
| `jobs.test.js` | the job queue: finishing, cancelling, closing |
| `package.test.js` | the downloads: choosing versions, checksums, permissions, and using the programs that come with the app |
| `docs.test.js` | the README and tutorials against the app: screenshot tables, button names, links and versions |
| `desktop.test.js` | the app window: what may open in it, Browse…, quitting during a capture, and how the app is put together for each system |
| `already-running.test.js` | starting the app twice, or while the old MNL VODs is open |
| `themes.test.js` | every color theme is readable |
| `config.test.js` | loading settings from an older version or another system |
| `time.test.js`, `ding.test.js` | the smaller pieces |

The media tests make short test videos, so they need an ffmpeg build with
libx264 (on PATH, in `D:\ffmpeg\bin`, or set `FFMPEG` / `FFPROBE`). The page
tests need Chrome, Edge or Chromium (or set `CHROME`), and the whole show needs
streamlink (or set `STREAMLINK`). Without them those
tests are skipped. Nothing runs on its own when you push, so run them
first. One test (Ctrl+C handling) runs only on macOS and Linux, and two (the
Windows picker and `start.cmd`) only on Windows.

`npm run test:real` cuts a few minutes from your newest `EDCMNL-*.mp4` (or
`$KANDI_REAL_VOD`) into a temp folder. It lines each cut's audio up against the
recording to measure where the cut really starts, which must be within 2 s. The
recording is only read.

`npm run screenshots` remakes the pictures in the tutorials. It builds a
made-up show in temp folders (with the fake streamlink), drives the app in
headless Chrome, draws the numbered labels and saves `docs/images/*.png`. It also writes
the table under each picture, and `docs.test.js` fails if they differ. It reads your Website
Folder for the Episode Page picture, but never writes to it.

`npm run package` builds two downloads per system in `dist/`: the app and the
browser version. It gets the newest Electron, Node.js LTS, ffmpeg release and
streamlink at that moment, checks each one against its published SHA-256
checksum, and writes the versions to `tools/THIRD-PARTY.txt`. It takes Electron's
ready-made program for each system and puts the app's files, name and icon in, so
there's nothing to compile. The ones for your own computer are started and
checked: do they run with only their own programs, does the window show the page
and play H.264, does everything stop when it closes? For the other systems it
checks that every program is built for the right one. It needs Python with pip,
and Windows for the Windows app. Add a name like `-- windows-x64` to build one
system.

The icon and logo are drawn by `node scripts/brand.mjs`, bead by bead.
`node scripts/build-icon.mjs` makes `assets/kandicut.ico` from them.

## Make a release

1. Add a section to the top of `CHANGELOG.md` (New, Changed, Fixed, and
   Upgrade notes if there's something to do by hand) and its link at the
   bottom.
2. Set the same version in `package.json`, in the README.
3. Run `npm test`. When everything passes, commit and push.
4. Run `npm run package`. It includes the newest Electron, Node.js, ffmpeg and
   streamlink. Then `node scripts/try-release.mjs X.Y.Z dist` does a whole show in
   the two for your computer. Use them yourself for a while before you publish.
5. Tag that commit `vX.Y.Z`, push the tag, and create the GitHub release with
   the changelog section plus `dist/CHECKSUMS.md` as its notes, and the `.zip`, `.tar.gz` and
   `SHA256SUMS.txt` files from `dist/` attached.
6. On GitHub, open **Actions → Check a release → Run workflow** and type the
   version. It runs the tests, then does a whole show in the release's app and
   browser version on real Mac, Linux and Windows machines. For just your
   computer: `node scripts/try-release.mjs X.Y.Z`.
