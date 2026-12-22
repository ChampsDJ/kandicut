# MNL VODs

**MNL VODs** turns a live
[EDC Discord Music Night LIVE](https://www.edcdiscordmusicnight.live) Twitch
show into one video per DJ set, ready to upload and post, from a page in your
browser.

On show night it records the stream. When the show ends, it converts the
recording to `.mp4`. Then you cut it into sets on a visual timeline. The
host's set-change dings, the start of the show and the end screen are found
for you. Each set is saved straight into that Vol's folder in your MEGA sync
folder, and the app can then write and publish the episode's page on the
website.

It runs on your own PC and drives the same tools you used by hand,
**streamlink** and **ffmpeg**. The app itself never uploads anything: MEGA's
own sync uploads the sets, and the website is only pushed when you press
Publish.

```
 1 · Capture  ──►  2 · Convert (.ts → .mp4)  ──►  3 · Cut Sets  ──►  MEGA sync  ──►  4 · Episode Page
   streamlink        ffmpeg, no re-encode        ffmpeg, per set     (your folder)     edcmnl-site
```

- [Quick start](#quick-start)
- [Using it, tab by tab](#using-it-tab-by-tab)
- [Settings](#settings)
- [How it works](#how-it-works)
- [Troubleshooting](#troubleshooting)
- [Development and tests](#development-and-tests)

## Quick start

### Install (once)

1. Install [Node.js](https://nodejs.org) 20 or newer,
   [streamlink](https://streamlink.github.io) and a **full** ffmpeg build with
   libx264 (for example from [gyan.dev](https://www.gyan.dev/ffmpeg/builds/)).
   There's nothing else to install: the app has no dependencies. It's built
   for Windows 10/11; macOS and Linux should work but are untested.
2. Make the desktop shortcut (with the MNL icon):

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
   ```

3. Double-click **MNL VODs** on your desktop. The page opens at
   http://localhost:4545.
4. Go to **Settings → Folders**, choose your folders (see below), and press
   **Save Settings**. Until you do, a yellow *Make sure you set your folders!*
   banner shows on every tab.

### A show night

1. **Capture:** before the show, type the Vol number and press **Start
   Capture**. The app waits for the channel to go live, records the whole
   show, and stops when the stream ends.
2. **Convert:** this happens on its own when the capture ends. You get
   `EDCMNL-51.mp4` next to `EDCMNL-51.ts`.
3. **Cut Sets:** open the recording, press **Suggest Sets From Dings**, type
   each DJ's name, check each cut by ear, then press **Export All Sets**. The
   sets land in `…\Discord_Music_Night_LIVE_Vol_051\` and MEGA uploads them.
4. **Episode Page:** press **Load From Cut Sets**, paste each set's MEGA
   link, pick the flyer, then **Write Files → Build & Check Links →
   Publish**.

## Using it, tab by tab

### Settings → Folders (do this first)

| Folder | What goes there |
| --- | --- |
| **Recordings Folder** | Full captures (`EDCMNL-51.ts` and `.mp4`). |
| **Sets Folder** | Exported DJ sets. Point it at the folder MEGA syncs (like `F:\MNLVODs`), and each set uploads on its own. Leave it empty to keep sets with the recordings. |
| **Episode Folder** | Inside the Sets Folder, each Vol gets its own folder: `Discord_Music_Night_LIVE_Vol_{ep3}` by default. `{ep3}` is the Vol number with 3 digits (Vol 51 → `…_Vol_051`), `{ep}` is without. If the Vol already has a folder, with any zero padding, it's used; if not, it's created. Leave it empty to put sets straight in the Sets Folder. |
| **Website Folder** | Your copy of edcmnl-site, for the Episode Page tab. |

Each folder has a **Browse…** button. They must be full paths (like
`C:\streamlink-output`).

### 1 · Capture

Type the **Vol #** and press **Start Capture**. The file is named after the
Vol (`EDCMNL-51.ts`) and saved in the Recordings Folder. The app runs:

```
streamlink --retry-streams 30 --output EDCMNL-51.ts <channel> best
```

- If the channel isn't live yet, it checks again every 30 seconds until it
  is. You can start it well before the show.
- While it records you see the elapsed time, the file size and streamlink's
  log.
- **Stop Capture** ends it early, and so does the stream ending. Whatever was
  recorded is kept and converted.
- **Quality:** click the list (or **↻ Refresh**) to see what the channel
  offers. Twitch only lists qualities while the channel is live. **Best** is
  the default.
- It won't overwrite an existing recording without asking. Only one capture
  runs at a time.

### 2 · Files

- **Recordings** lists everything in the Recordings Folder with its size and
  date:
  - **Convert to .mp4** remuxes a `.ts` by hand (`ffmpeg -c copy -movflags
    +faststart`). It takes a few minutes and doesn't re-encode. This happens
    automatically after each capture unless you untick **Convert to .mp4
    automatically when the capture ends** on the Capture tab.
  - **Open in Cutter** opens the recording in Cut Sets.
- **Exported Sets** shows one Vol's sets folder. Type a **Vol #** to switch
  Vols. **Open Folder** opens it in Explorer.
- **Delete** removes a file for good, not to the Recycle Bin. It always
  asks first, and it refuses while the file is being recorded or used by a
  job.

### 3 · Cut Sets

Pick the **Source Video** and check the **Vol #**. It's filled in from the
file name, and it decides the sets' file names and folder. The first time
you open a recording, the app analyzes its audio in the background, which
takes a minute or two for a full show.

**Finding your way around**

- The player has −1m / −10s / −1s and +1s / +10s / +1m jump buttons, Play,
  1–8× speed, and a time box: type a time like `1:23:45` and press Enter to
  jump there.
- **Whole Show** shows the full recording's audio level. Click anywhere to
  jump there. The **zoomed timeline** below (2, 10 or 30 minutes) is for fine
  work.
- Host talk between sets is quieter than the mixes, so the changeovers stand
  out. The waiting room before the show and the end screen after it are
  shaded out.

**Keyboard shortcuts** (when you're not typing in a box)

| Key | Does |
| --- | --- |
| Space | Play / pause |
| ← / → | Back / forward 5 s (Shift: 10 s, Alt: 1 s) |
| ↑ / ↓ | Forward / back 1 minute |
| N | New set at the playhead |
| I / O | Move the selected set's start / end to the playhead |
| Enter / Esc | Leave a text box |

**Making sets**

- **Fastest: Suggest Sets From Dings.** The host plays a short ding at each
  set change. This makes one set per gap between loud dings, cut 2.5 s after
  each one. The first set starts at the start of the show and the last ends at
  the end screen. It keeps any DJ names you'd already typed.
- **By hand:** play to where a DJ starts and press **N** (or **+ New Set
  Here**). The new set starts there, and the previous set ends there.
- **Each set** has:
  - a **DJ Name** box. The file name fills itself in:
    `Spectral Redshift` → `spectral_redshift_mix_edc_discord_music_night_live_vol51.mp4`.
  - **Start** and **End** times with **⤓ Use Playhead** and **▶ Go**.
  - **Export**, to leave a set out without deleting it.
  - **⤒ Merge Up**, which removes a cut by joining a set into the one above.
  - **✕**, which deletes the set.
  - The file name can be edited. **↺ Auto** goes back to the automatic one.
- **Drag** a set's edge on the timeline to move it. Back-to-back sets move
  together, so no gap opens up, and the host talk stays with the set it
  follows.
- Warnings appear under the sets for overlaps, gaps, two sets with the same
  file name, waiting-room music in the first set, and a last set that runs
  past the end screen.

**The Ding List** lists every ding found: tall yellow lines on the timeline
are loud dings, short ticks are quiet ones. Each has **▶ Listen** (plays from
8 s before) and **+ Cut Here**. The **show start** and **show end** rows let
you listen to them and use them as the first set's start and the last set's
end. Not every loud ding is a set change: the host's other alerts can sound
the same. So listen before you trust a cut, and use **⤒ Merge Up** to undo a
wrong one.

**Exporting**

- **Encoding**:
  - **Original Quality** (the default) copies the video without re-encoding.
    It takes seconds per set. A set may start up to 2 s early (see
    [Encoding](#encoding)).
  - **Re-Encode** is frame-exact, but takes minutes per set.
- The line under it shows exactly where the sets will be saved, and whether
  that's a new folder.
- **Export All Sets** shows a summary first, then queues one ffmpeg job per
  set. Progress and time left show in the **Jobs** bar at the bottom. You can
  keep working while it runs.
- Each set is written as `name.mp4.tmp` and renamed when it's done. MEGA
  ignores `*.tmp`, so it never uploads a half-written set. A cancelled or
  failed set leaves nothing behind.
- Re-exporting a set that already exists asks before replacing it.
- **Copy ffmpeg Commands** gives the same `&& ^` command list you used to type
  by hand. **Copy Site YAML** gives the `djs:` block for the website, with
  `MEGA_LINK_PLACEHOLDER` where the links go.

Your sets save automatically as you work, so you can close the app and pick
up later.

### 4 · Episode Page

This writes the episode's page for
[edcmnl-site](https://github.com/ChampsDJ/edcmnl-site) in the site's own
format.

1. It opens on the next Vol the site doesn't have yet. Check the **air date**
   and the **next show** date.
2. **Load From Cut Sets** brings in the DJ names in set order. Each DJ's
   profile link and spelling come from the newest past episode they played.
   b2b sets get one link per artist; for other group names, press 👥 and list
   the artists.
3. Paste each set's **MEGA link**, and add SoundCloud, Mixcloud or YouTube
   links if there are any.
4. Pick the **cover** flyer. The **excerpt** and **intro** write themselves
   from the month and edition until you edit them. **↺ Automatic** puts them
   back.
5. **Preview Files** shows every file it will write or change.
6. **Write Files** does the following:
   - adds `src/episodes/vol-51.md` and the cover;
   - links the previous episode's "next show" line to the new page;
   - updates the README count.
7. **Build & Check Links** runs the site build and its MEGA and SoundCloud
   link checker. The results show in the Jobs bar.
8. **Publish** asks first. Then it commits only those files (`add vol 51; link
   vol 50 next show to vol 51`) and pushes, and GitHub Pages deploys the site.
   It refuses if the files on disk don't match the form, if you have other
   edits to the README or the previous episode, or if the site isn't on
   `main`.

Drafts are saved as you type.

### The Jobs bar

Every ffmpeg task (convert, export, audio analysis, site build) is a job. Jobs
run one at a time, in order. Click the bar to see each job's progress, time
left and full command and log. **Cancel** stops a job, and **Clear Finished**
tidies the list.

## Settings

| Setting | Default |
| --- | --- |
| Recordings Folder | `C:\streamlink-output` |
| Sets Folder | empty (sets go with the recordings) |
| Episode Folder | `Discord_Music_Night_LIVE_Vol_{ep3}` |
| Website Folder | `F:\websites\edcmnl-site` |
| Channel | `https://www.twitch.tv/edcdiscordmusicnight` |
| Quality / retry | `best`, every 30 s |
| Convert to .mp4 automatically | on |
| Capture file name | `EDCMNL-{ep}` (`.ts` is added) |
| Set file name | `{slug}_mix_edc_discord_music_night_live_vol{ep}.mp4` |
| Ding pitch / cut after the ding | 3150 Hz / 2.5 s |
| Tools | `streamlink`, `ffmpeg`, `ffprobe` (found on PATH) |

In the file names, `{ep}` is the Vol number and `{slug}` is the DJ name in
lowercase with underscores. So `Georgio's Mix` gives `georgios`, and `J.A.R.`
gives `jar`. Settings are saved in `data/config.json`.

### Encoding

- **Original Quality** copies the stream with no re-encoding (`-c copy`). It
  takes seconds per set and keeps exactly what Twitch sent. A copy can only
  start on a keyframe, so each set starts on the keyframe at or before the
  time you set. Twitch sends one every 2 s, so a set may start up to 2 s
  early, which falls in the host talk anyway. Measured on Vol 50, the cuts
  started 0.25–1.45 s early, never late.
- **Re-Encode** uses libx264 for frame-exact cuts. It takes minutes per set,
  and at fast presets it gives *lower* quality than the original. Set CRF to
  trade size for quality.

The app puts `-ss`/`-to` *before* `-i`, unlike the old hand-written commands,
so ffmpeg seeks straight to each set instead of decoding the whole show up to
that point. On a 60-second clip from 1:06:00 into the 1080p Vol 50 recording:

| Method | Time | Size |
| --- | --- | --- |
| Old command (`-ss` after `-i`, x264 ultrafast) | 117 s | 90 MB |
| Seek first, x264 ultrafast | 5.5 s | 90 MB |
| Seek first, NVENC (RTX 3070) | 12.5 s | 125 MB |
| Seek first, stream copy | 0.4 s | 46 MB |

## How it works

The app is a small Node.js web server on your PC with a plain HTML/CSS/JS
page as its front end: no dependencies and no build step. The page talks to
the server, and the server runs streamlink and ffmpeg for you and streams
progress back to the page (Server-Sent Events). It only listens on
`127.0.0.1`, so nothing outside your PC can reach it.

**Capture** runs `streamlink --retry-streams` as a child process and watches
its log and the file's size to know when recording really starts.

**Convert and export** are ffmpeg jobs in a queue that runs one at a time.
The server reads ffmpeg's `-progress` output for the progress bar and time
left. Exports write to a `.tmp` file that's renamed only when ffmpeg finishes
cleanly.

**The audio analysis** decodes the recording's audio once to 8 kHz mono
through ffmpeg, and the result is cached in `data/cache/`. From it, the app
works out four things:

- **Levels**: one loudness value per second, drawn on the timelines.
- **Dings**: a Goertzel filter (a cheap single-frequency detector) listens
  for a short, pure tone at the ding pitch (3150 Hz) that stands out from
  the music around it. Each one is rated loud or quiet. On Vol 50 every set
  change from the 2nd set on had a loud ding, and the suggested cuts landed
  within 1.5 s of the hand-picked ones (one was 10 s off). There were also 5
  loud dings that weren't set changes.
- **Show start**: the stream opens with a countdown over steady waiting-room
  music. The app learns that music's level from the first two minutes, then
  finds the first jump of 10 dB or more that stays loud. The show starts 2 s
  before it (Vol 50: 0:09:50, the same as the hand-picked start).
- **Show end**: the crew ends on a silent end screen. The show ends where the
  audio stops for good. Only silence that runs to the end of the file counts,
  so quiet moments mid-show don't.

**The Episode Page** reads the site's past episodes for DJ names and links.
It writes files in the site's exact format and runs the site's own build and
link checker. To publish, it uses git in your website folder and commits only
the files it wrote.

```
server/
  index.js       routes, file serving (with Range support for video seeking)
  capture.js     streamlink capture (start, stop, progress)
  jobs.js        ffmpeg job queue (one at a time, progress, cancel)
  media.js       ffprobe, audio analysis, ffmpeg command builders
  ding.js        finds the host's set-change ding
  site.js        episode pages for edcmnl-site (write, build, publish)
  tools.js       finds working streamlink/ffmpeg/ffprobe
  streams.js     asks streamlink which qualities are live
  pick-folder.js Windows folder and image pickers
  config.js      settings in data/config.json
public/
  index.html, css/app.css
  js/app.js      capture, files, cutter
  js/episode.js  the Episode Page tab
  js/show.js     show start/end and set suggestions from the audio
  js/time.js     times and file names (shared with the server)
  js/ui.js       dialogs, toasts, API calls
test/            see Development and tests
data/            (git-ignored) settings, saved sets, episode drafts, audio cache
```

### Safety

- The server listens only on `127.0.0.1` and rejects requests that use another
  host name, which blocks DNS-rebinding attacks.
- Every request that changes something must be JSON. Browsers won't send JSON
  from another site without asking first, so other websites can't start
  captures, exports or deletes.
- It reads, writes and deletes only plain file names inside your recordings
  and sets folders, and deletes only after you confirm in the page.
- It never overwrites a recording or a set without asking. A cancelled or
  failed job removes its half-written file.
- On the website it touches only the episode's own files, and pushes only
  after you confirm.

### Why it runs on your PC, not on the website

The MNL site is a static site on GitHub Pages. It can't run programs on your
PC, and a public page that could would be a risk. So this app runs on your
desktop and you open it at `localhost`.

## Troubleshooting

- **The page doesn't open:** make sure the MNL VODs console window is open.
  It starts minimized, and closing it stops the app. If the app is already
  running, the shortcut just opens the page again. To start it without the
  shortcut, run `start.cmd`.
- **"streamlink not found" or "ffmpeg not found":** check **Settings → Tools**
  and press **Check Again**. Some apps install a cut-down ffmpeg that can't
  encode H.264 and put it first on PATH. The app spots that and switches to
  a full build it finds elsewhere, and tells you when it does.
- **No qualities listed:** Twitch only lists them while the channel is live.
  Leave **Best** and start the capture; it waits.
- **Export says "Enter the Vol # first":** with an Episode Folder set, sets
  go in that Vol's folder, so the cutter needs the Vol number.
- **"Already exists" when exporting:** the set is already in the Vol's
  folder. Export again and choose **Export and Replace**, or delete it on
  the Files tab.
- **A suggested cut is wrong:** listen to it from The Ding List, then use
  **⤒ Merge Up** or drag the edge.
- **Publish refuses:** press **Write Files** again so the files match the
  form. If you edited the site's README or the previous episode yourself,
  commit those first.

## Development and tests

```bash
npm start          # start the app and open the browser
npm run dev        # restart automatically when server files change
npm test           # all tests, about 10 seconds
npm run test:real  # cut accuracy on one of your real recordings (read-only)
```

`npm test` runs every `test/*.test.js`. The end-to-end ones start the real
server on a spare port with throwaway settings (`MNL_DATA_DIR`) and throwaway
folders, so your real settings, recordings and sets are never touched:

| File | What it checks |
| --- | --- |
| `server.test.js` | security rules, settings checks, exporting into per-Vol folders, deleting, cancelling, double-clicks |
| `capture.test.js` | capturing with a fake streamlink (`test/fixtures/fake-streamlink.mjs`): waiting while offline, recording, Stop, auto-convert, overwrite, errors |
| `show.test.js` | a generated 7-minute show: the ding list, show start/end and Suggest Sets From Dings, through the real analysis |
| `browser.test.js` | the page in headless Chrome: saving folders, making sets with the mouse, keys and timeline drag, export, reload, delete |
| `names.test.js` | file names still match the sets already uploaded |
| `site.test.js` | episode pages in the site's format, linking, publishing to a throwaway git repo |
| `time.test.js`, `ding.test.js`, `streams.test.js`, `folders.test.js` | the smaller pieces |

The media tests make short test videos, so they need an ffmpeg build with
libx264 (on PATH, in `D:\ffmpeg\bin`, or set `FFMPEG` / `FFPROBE`). The page
test needs Chrome, Edge or Chromium (or set `CHROME`). Without them those
tests are skipped. GitHub Actions runs everything on each push.

`npm run test:real` cuts a few minutes from your newest `EDCMNL-*.mp4` (or
`$MNL_REAL_VOD`) into a temp folder. It lines each cut's audio up against the
recording to measure where the cut really starts: original-quality cuts
must land within 2 s, re-encoded ones within 0.1 s. The recording is only
read.

The desktop icon is `assets/mnl-vods.ico`, built from `assets/icon.svg` and
`assets/icon-small.svg` by `node scripts/build-icon.mjs`.

## License

MIT
