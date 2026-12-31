# Development

## Run and Test

```bash
npm start          # start it, with the page in your browser
npm run dev        # restart automatically when server files change
npm test           # all tests, about a minute and a half (needs Node.js 22 or newer)
npm run test:messy # somebody who clicks, types and drags at random, about a minute
npm run test:real  # cut accuracy on one of your real recordings (read-only)
npm run screenshots  # remake the labeled screenshots, and the tables under them
npm run shortcut   # make the desktop shortcut
npm run package    # build the app for every system, in dist/
```

`npm test` runs every `test/*.test.js`. The end-to-end ones start the real
server on a spare port with throwaway settings (`KANDI_DATA_DIR`) and throwaway
folders, so your real settings, recordings and sets are never touched:

| File | What it checks |
| --- | --- |
| `full-show.test.js` | a whole show from start to finish, clicked through in Chrome: the real streamlink waits for a live channel on your computer (`test/helpers/live-channel.js`) and records it, also after the stream drops, then it's converted, cut into sets and exported |
| `hacking.test.js` | attacks that were really tried on 4.0, and mostly worked: commands hidden in names, ffmpeg options that reach other files, tools and sites that answer nonsense or never stop, damaged settings, evil .zip files, and text in the page |
| `security.test.js` | what an attacker could try: other websites, odd names and bodies, code in names, videos that are really lists of other files, links that are really scripts, planted programs, the app window's limits, and private things in the repo or the downloads |
| `addons.test.js` | add-ons, with a made-up one (`test/fixtures/addon`): what it adds, only with its own preset, several at once, one that's broken, and one that's gone and comes back. |
| `server.test.js` | security rules, settings checks, presets, exporting, deleting, canceling, double-clicks |
| `capture.test.js` | capturing with a fake streamlink (`test/fixtures/fake-streamlink.mjs`): waiting while offline, recording, a stream that drops, Stop, auto-convert, overwrite, errors |
| `export.test.js` | every export format for real, cut exactly where it was set, your own ffmpeg options, graphics cards, sizes and disk space |
| `readers.test.js` | looking at a file for its picture never keeps it from being deleted, and a stream without a picture is asked less and less often |
| `fmp4.test.js` | streams that come as fragmented MP4, like Twitch's newer ones: their picture, their length, and what's left after a drop |
| `extras.test.js` | what can be added to exports, for real: details, a cover, the same loudness, fades. Also clips and the tracklist |
| `tools.test.js` | the page in headless Chrome: undo, double-clicks, small windows, pasted set times, extras, the tracklist, clips, the watch list and notifications |
| `addon-files.test.js` | Add-Ons in Settings: adding one from a .zip or a folder, off and on, removing, and files that try to get out of their folder |
| `addon-shop.test.js` | Available Add-Ons in Settings: the list, getting one, a newer one, and what's refused; and the script that makes their downloads |
| `app-update.test.js` | updates of KandiCUT itself: the right file for each computer, what's refused, the swap and its way back, add-ons that come along, and every window about it |
| `update-button.test.js` | the update button pressed for real, against the real server and a pretend GitHub: a new version, none, a damaged or slow download, canceling, files of your own, and waiting for a capture |
| `warm.test.js` | the quicker start from a hard disk: only there, and never in the way of starting |
| `launcher.test.js` | the splash screen on Windows, built and started for real: first on the screen, gone when the window is there, and never in the way of an update |
| `watch.test.js` | the watch list with a fake streamlink, what notifications say, and updates of the tools from a pretend website |
| `open-video.test.js` | a video from your computer: opened at once, copied or re-encoded, and your own file never touched |
| `lineup.test.js` | set times: the ways people write them, past midnight, time zones, a stream that was away |
| `ytdlp.test.js` | YouTube live streams and finished videos with a fake yt-dlp (`test/fixtures/fake-yt-dlp.mjs`): recording, waiting, downloading, canceling, bad links |
| `show.test.js` | a generated 7-minute show: show start and end, through the real analysis |
| `browser.test.js` | the page in headless Chrome: the first start, presets, one or more links, the app's menu and sizes, making sets with the mouse, keys and timeline drag, export, reload, delete, two questions at once |
| `screens.test.js` | more of the page: the timeline that comes along with the playhead, cuts it holds on to, Play, menus on a right-click, unsaved settings, and the screen it opens on |
| `small-things.test.js` | what somebody ran into by just using it: messages, links without https, sets on top of each other, the Jobs drawer after an export, a damaged video, and the length of a .ts after a drop |
| `names.test.js` | file names: any show's are allowed on every system |
| `platform.test.js` | what differs between Windows, macOS and Linux: folders, quoting, pickers, finding and stopping programs, shortcuts. Checks all three from any of them |
| `harness.test.js` | the helper that starts a server for a test, when its port was just taken |
| `jobs.test.js` | the job queue: finishing, failing, canceling, closing |
| `polite.test.js` | how KandiCUT asks YouTube and other sites: one question at a time, pauses, a break when the site wants one, and never more than so many an hour |
| `refusals.test.js` | when it says no, so nothing gets lost: files in use, names that appear in the meantime, recordings without a picture, and tools without a checksum |
| `downloads.test.js` | several finished videos at once: one size for all, one after the other with a pause, waiting when the site wants a break, and what the Jobs drawer says about it |
| `tidy-folder.test.js` | the other layout of the app's folder: every file in its place, add-ons untouched, and the way back |
| `package.test.js` | the downloads: choosing versions, checksums, permissions, and using the programs that come with the app |
| `docs.test.js` | the README and tutorials against the app: screenshot tables, button names, links and versions |
| `desktop.test.js` | the app window: what may open in it, Browse…, quitting during a capture, and how the app is put together for each system |
| `already-running.test.js` | starting the app twice, or while a version from before 3.0 is open |
| `themes.test.js` | every color theme is readable |
| `config.test.js` | loading settings from an older version or another system, or a broken file, and values that make no sense |
| `time.test.js` | the smaller pieces |

`node --test addons/festival-tests/pages.test.js` clicks through the festivals' add-ons. Run it after a change to one of them, or to what add-ons get. What several of them
use is in `addons/shared`: change it there, then `node addons/shared/sync.mjs` copies it. `node --test addons/festival-tests/attack.test.js` attacks each page: damaged
and hostile files, answers that make no sense, and somebody who clicks and types at random (`SEED=7` repeats one). Neither of them asks the real YouTube.

`npm run test:messy` isn't part of `npm test`. Three messy users go through the page at once, with throwaway folders and a pretend
stream. After every step it looks for errors, a page that stands still, sets that disappear or aren't saved, files that changed, and
messages that make no sense. Every run is different: `npm run test:messy -- --seed 7` makes the same choices as the one that said
*Seed 7*. `--users`, `--steps` and `--seconds` make it bigger. What each one did is in the file it names at the end.

The media tests make short test videos, so they need an ffmpeg build with
libx264: put the ones from a downloaded KandiCUT (`tools/ffmpeg`) in a folder `.ffmpeg` here, so the
tests use what people have. Without that it's the ones on PATH, or in `FFMPEG` / `FFPROBE`. The page
tests need Chrome, Edge or Chromium (or set `CHROME`), and the whole show needs
streamlink (or set `STREAMLINK`). Without them those
tests are skipped. Nothing runs on its own when you push, so run them
first. One test (Ctrl+C handling) runs only on macOS and Linux, and two (the
Windows picker and planted programs) only on Windows.

`npm run test:real` cuts a few minutes from your newest `.mp4` recording of 1 GB or more (or
`$KANDI_REAL_VOD`) into a temp folder. It lines each cut's audio up against the
recording to measure where the cut really starts, which must be within 2 s. The
recording is only read.

`npm run screenshots` remakes the pictures in the tutorials, in about a minute and a half. It builds a
made-up festival in temp folders (with the fake streamlink and yt-dlp, and stages from `test/fixtures/stage-picture.js`), drives the app in
headless Chrome, draws the numbers and saves `docs/images/*.png`. It also writes
the table under each picture, and `docs.test.js` fails if they differ.

`npm run package` builds the app for each system in `dist/`. It gets the newest Electron, ffmpeg release,
streamlink and yt-dlp at that moment, checks each one against its published SHA-256
checksum, and writes the versions to `tools/THIRD-PARTY.txt`. It takes Electron's
ready-made program for each system and puts the app's files, name and icon in, so
there's almost nothing to compile: only the small `KandiCUT.exe` with the splash screen (`desktop/launcher.cs`), with the C# compiler every Windows has. The ones for your own computer are started and
checked: do they run with only their own programs, does the window show the page
and play H.264, does everything stop when it closes? For the other systems it
checks that every program is built for the right one. It needs Python with pip,
and Windows for the Windows app. Add a name like `-- windows-x64` to build one
system. On Windows and Linux, everything but the program you open and the add-ons is in `app/`. `scripts/tidy-folder.mjs`
makes a copy of an unpacked app the way it was before that (`flat`), or the other way around.

The icon and logo are drawn by `node scripts/brand.mjs`, bead by bead.
`node scripts/build-icon.mjs` makes `assets/kandicut.ico` from them.

## How We Test

Five layers, from quick to real. A change belongs in the lowest one that can catch it breaking.

1. **Rules on their own:** times, file names, show start and end, quoting, who may ask the server what.
   Written as functions without side effects, so every system is checked from any system.
2. **The real server** with throwaway settings and folders, spoken to over HTTP: every refusal
   (bad names, other websites, double clicks) and that nothing is left behind.
3. **The page in a real browser,** with real clicks and keys.
4. **A whole show,** through every tab, with the real streamlink and ffmpeg.
5. **The finished downloads,** started with nothing else on PATH, doing a whole show each and updating themselves
   (`scripts/try-release.mjs`), on three kinds of machines before the release counts as checked.

Rules that keep it honest:

- A bug gets a test that fails without the fix, at the layer where it was missed.
- Anything new that reads a request, a file name or a text someone else wrote gets a case in
  `security.test.js`.
- Tests never touch real settings or recordings, and check that they didn't.
- Simulated clicks can't see what the system does with the window (dragging, its own buttons).
  Changes to the app's bar or menu are tried by hand in the real window.
- By hand before a release: two live channels at once, an ad break or a dropped stream, and one
  export that you watch.

## Make a Release

1. Add a section to the top of `docs/CHANGELOG.md` (New, Changed, Fixed, and
   Upgrade notes if there's something to do by hand) and its link at the
   bottom.
2. Set the same version in `package.json` and the README. It's `3.2`, or `3.2.1` when it only
   fixes things; only `package.json` always needs three numbers (`3.2.0`). While a version is only being
   tried, its changelog section starts with *Not released yet*, the README keeps the last
   released one, and new things in the guide say which version they're in. Take those notes out now.
3. Run `npm test` with KandiCUT's own ffmpeg in `.ffmpeg`: that's the one people have, and another version can
   behave differently. When everything passes, commit and push.
4. On GitHub, open **Actions → Build a release → Run workflow**, tick *publish* and give it a title (`A Smaller App`). GitHub
   builds all the downloads from `main`, tags that commit `v3.2`, and makes a *pre-release*, which the app doesn't offer to anybody.
   The notes come from the changelog (`scripts/release-notes.mjs`): the logo with the icon below it, like the README, the downloads,
   the changelog section and the checksums. Without *publish* it only builds, and the downloads are kept with that run for five days.
   The same on your own computer: `npm run package`, and `node scripts/try-release.mjs 3.2 dist` for a whole show in it.
   The app finds updates by the names of the downloads, and only in the release marked *Latest*, so don't rename a
   download or leave one out.
5. That starts **Check a release** by itself (or start it there and type the
   version). It runs the tests, then does a whole show in the release's app and
   updates it, on real Mac, Linux and Windows machines. For just your
   computer: `node scripts/try-release.mjs 3.2`. Machines that fail, or that GitHub has none
   of at the moment, are tried again every 10 minutes until they pass, up to 50 times
   (`retry-check.yml`). A test that always fails needs a fix, not another try: cancel the run.
   Once all of them pass, take *pre-release* off and mark it *Latest*: from then on, everybody gets it.
   If only the test was wrong, fix it on `main` and start the check again with `main` under *tests*.

## Release the Add-Ons

The festivals' add-ons aren't in KandiCUT's downloads. They have a release of their own, `add-ons`, so new past sets don't need a new KandiCUT:

1. Commit and push the change to `main`.
2. On GitHub, open **Actions → Release the add-ons → Run workflow**. It packs what's in Git (`scripts/package-addons.mjs`) and replaces the downloads and the list. In the app, whoever has
   an add-on that changed sees **Update** next to it.

That release is never *Latest*: there, the app looks for a new KandiCUT. If an add-on needs something new in KandiCUT, release that first. `KANDI_ADDON_SITE` is a pretend GitHub for this, for the tests.

## What an Update Relies On

An installed KandiCUT has to be able to update to any later one, so these stay as they are:

- the names of the downloads, and the folder inside them (`KandiCUT`, `KandiCUT.app`, `kandicut-app`),
- where `package.json`, `files.txt` and the program are in it,
- that `KandiCUT.exe` runs a script like Node does when `ELECTRON_RUN_AS_NODE` is set: versions up to 3.6.3 update with it,
- one of the layouts in `server/layout.js`. Since 3.9.1, downloads have the second one, with everything in `app/`. 3.8.1 and 3.9 can update to that; 3.8 and older can't,
  and say that you can download it yourself. An app that still has the first layout moves its own files when it starts (`tidyUp` in `server/app-update.js`), as if it were an
  update to itself: with the same swap, and the same way back,
- that a version started with `KANDI_UPDATED` writes that file once its window is open, and since 4.0 that with `KANDI_TRY` as well it shows no window and closes again.

`KANDI_PACE` is how fast it asks sites: `0` takes the pauses out, for the tests. `KANDI_ADDONS_DIR` is another folder for add-ons, so the tests never load yours. `KANDI_UPDATE_SITE` makes the app look for updates on a pretend GitHub, also for the tests. It only takes an address on this computer. With `KANDI_KEEP_LAYOUT` the app
leaves its files where they are: the release scripts use it, because they look at the download as it is.
