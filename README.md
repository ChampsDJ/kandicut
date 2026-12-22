# MNL VODs

A small web app that runs on your own PC. It records the
[EDC Discord Music Night LIVE](https://www.edcdiscordmusicnight.live) Twitch
stream with **streamlink** and cuts the recording into one video per DJ set
with **ffmpeg**, from a page in your browser instead of the command line.

```
 1 · Capture  ──►  2 · Convert (.ts → .mp4)  ──►  3 · Cut Sets  ──►  (MEGA sync)  ──►  4 · Episode Page
```

## What it does

**First: set your folders.** Until you do, a yellow banner says *Make sure you
set your folders!* Under **Settings → Folders**, pick (with **Browse…**):

- the **Recordings Folder**, where full captures go;
- the **Sets Folder**, where exported DJ sets go. Point it at the folder MEGA
  syncs (`F:\MNLVODs`) and each set uploads on its own. Leave it empty to use
  the recordings folder;
- the **Episode Folder**: inside the Sets Folder, each Vol's sets go in their
  own folder, `Discord_Music_Night_LIVE_Vol_{ep3}` by default (`{ep3}` is the
  Vol number with 3 digits, so Vol 51 goes in `Discord_Music_Night_LIVE_Vol_051`).
  If the Vol already has a folder (with any zero padding), it's used;
  otherwise it's created;
- the **Website Folder**, your copy of edcmnl-site, for the Episode Page tab.

Then press **Save Settings**.

**1 · Capture.** Type the Vol number and press **Start Capture**. The file name
follows the Vol number (`EDCMNL-51.ts`) and goes in the recordings folder. It runs
`streamlink --retry-streams 30 --output EDCMNL-<vol>.ts <channel> best`, waits
for the channel to go live, then records. You see the elapsed time, file size
and streamlink's log. **Stop Capture** ends it, and so does the stream ending.
Click the **Quality** list (or **Refresh**) to see the qualities the channel
offers while it's live.

**2 · Convert.** When the capture ends, the `.ts` is converted to `.mp4`
automatically (`ffmpeg -c copy -movflags +faststart`, which takes a few minutes
and doesn't re-encode). You can also do it by hand from the **Files** tab,
which lists the recordings and exported sets with their sizes. **Delete**
removes a file for good after you confirm (it refuses while the file is being
recorded or used by a job).

**3 · Cut Sets.** A visual editor for the full recording:

- A video player with ±1s / 10s / 1 min jumps, 1–8× speed and a time box
  that jumps to any time you type.
- A **whole-show timeline** and a **zoomed timeline** (2, 10 or 30 minutes)
  showing the audio level. Host talk between sets is quieter than the mixes,
  so the changeovers stand out.
- Sets appear as colored blocks. Drag a block's edge to move it. Back-to-back
  sets move together, so no gap opens up and the host talk stays in the set
  it follows.
- Press **N** (or **+ New Set Here**) where a DJ starts. That creates a new
  set and ends the previous set at the same spot. Each set's start and end
  have **Use Playhead** (or press **I** / **O**) and **Go** buttons. Name it and the file name fills itself in
  (`spectral_redshift_mix_edc_discord_music_night_live_vol50.mp4`).
- It warns you about overlapping sets, gaps, two sets that would write the
  same file, and sets that run past the end of the video.
- **Ding detection.** The host plays a short ding (a ~3150 Hz tone) at each
  set change. The audio analysis finds every ding, marks it on both timelines
  (tall yellow line = loud, short tick = quiet), and lists it in **The Ding
  List** with **Listen** and **+ Cut Here** buttons. **Suggest Sets From Dings**
  cuts 2.5 seconds after every loud ding and keeps the DJ names you've already
  typed. Some loud dings are other alerts, so undo wrong cuts with
  **⤒ Merge Up**.
  On Vol 50, every set change from the 2nd set on had a loud ding, and the
  suggested cuts landed within 1.5 s of the hand-picked ones (one was 10 s
  off). There were also 5 loud dings that weren't set changes. The pitch
  and the delay after the ding are in Settings.
- **Start of show.** The stream opens with a countdown over steady
  "waiting room" music. The app learns that music's level from the first two
  minutes and finds the first jump of 10 dB or more that stays loud. The show
  starts 2 seconds before that jump (Vol 50: 0:09:50, the same as the
  hand-picked start). The waiting room is shaded out, the first suggested set
  starts there, and you get a warning if the first set includes waiting-room
  music.
- **End of show.** The crew ends on a silent end screen. The app finds where
  the audio stops for good (silence that runs to the end of the file, so
  quiet moments mid-show don't count). It shades the end screen out on the
  timeline, ends the last suggested set there, and warns you if the last set
  runs past it.
- **Export All Sets** queues one ffmpeg job per set, saves them in the Vol's
  folder and shows progress and time left in the Jobs bar. Each set is written
  as `<name>.mp4.tmp` and renamed when ffmpeg finishes, so MEGA (which ignores
  `*.tmp`) never uploads a half-written set. A cancelled or failed export
  leaves nothing behind.
- **Copy ffmpeg Commands** gives you the same `&& ^` command list you used to
  write by hand. **Copy Site YAML** gives you the `djs:` block for the
  episode file in [edcmnl-site](https://github.com/ChampsDJ/edcmnl-site), with
  `MEGA_LINK_PLACEHOLDER` where each VOD link goes.

Your sets are saved automatically (in `data/projects/`), so you can close the
app and continue later.

**4 · Episode Page.** Writes the episode's page for
[edcmnl-site](https://github.com/ChampsDJ/edcmnl-site) in the site's own format:

- It opens on the next Vol the site doesn't have yet. **Load From Cut Sets**
  takes the DJ names in set order from the Cut Sets tab.
- Each DJ's profile link is filled in from the newest past episode they played
  (and their name is spelled the same way). b2b sets get one link per artist.
  For other group names, press 👥 and list the artists.
- Paste each MEGA link, add SoundCloud/Mixcloud/YouTube links, pick the cover
  flyer and the air date. The excerpt and intro write themselves from the
  month and the edition until you edit them.
- **Write Files** adds `src/episodes/vol-NN.md` and the cover, links the
  previous episode's "next show" text to the new page and updates the README
  count. **Preview Files** shows all of it first.
- **Build & Check Links** runs the site build and its MEGA/SoundCloud link
  checker as jobs.
- **Publish** commits only those files (`add vol 51; link vol 50 next show to
  vol 51`) and pushes, after you confirm. It refuses if the files on disk
  don't match the form, and only works on the `main` branch.

Drafts are saved as you type (in `data/episodes/`).

## Requirements

- Windows 10/11 (macOS and Linux should work, but they're untested)
- [Node.js](https://nodejs.org) 20 or newer
- [streamlink](https://streamlink.github.io)
- A **full** ffmpeg build with libx264, for example from
  [gyan.dev](https://www.gyan.dev/ffmpeg/builds/)

On startup the app checks the tools. Some apps install a cut-down ffmpeg that
can't encode H.264 and put it first on PATH. If the app finds one of those, it
switches to a full build it finds elsewhere on PATH and tells you. You can
check or change the paths under **Settings → Tools**.

## Run it

Double-click the **MNL VODs** shortcut on your desktop, or `start.cmd`.
It opens http://localhost:4545 in your browser. The console window starts
minimized; closing it stops the app. If the app is already running, the
shortcut just opens the page again.

To create the desktop shortcut (with the MNL icon) on a new machine:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
```

The icon is `assets/mnl-vods.ico`, built from `assets/icon.svg` and
`assets/icon-small.svg` by `node scripts/build-icon.mjs`.

Or run:

```bash
npm start        # starts the app and opens the browser
npm run dev      # restarts automatically when server files change
npm test         # all tests (see below)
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

The media tests make short test videos, so they need an ffmpeg build with
libx264 (on PATH, in `D:\ffmpeg\bin`, or set `FFMPEG` / `FFPROBE`). The page
test needs Chrome, Edge or Chromium (or set `CHROME`). Without them those
tests are skipped.

`npm run test:real` cuts a few minutes out of your newest `EDCMNL-*.mp4` (or
`$MNL_REAL_VOD`) into a temp folder and lines each cut's audio up against the
recording to measure where it really starts: original-quality cuts must land
within 2 s, re-encoded ones within 0.1 s. The recording is only read.

There are no dependencies to install. Leave the console window open while you
use the app. Closing it stops the app and any running capture or export.

## Settings

| Setting | Default |
| --- | --- |
| Recordings folder | `C:\streamlink-output` |
| Sets folder | (empty: same as the recordings folder) |
| Episode folder | `Discord_Music_Night_LIVE_Vol_{ep3}` (only with a sets folder) |
| Capture file name | `EDCMNL-{ep}` (.ts is added) |
| Set file name | `{slug}_mix_edc_discord_music_night_live_vol{ep}.mp4` |
| Channel | `https://www.twitch.tv/edcdiscordmusicnight` |
| Encoding | Original Quality (stream copy) |
| Website folder | `F:\websites\edcmnl-site` |

They're saved in `data/config.json`.

### Encoding options

- **Original Quality** (the default) copies the stream with no re-encoding
  (`-c copy`). It takes seconds per set and keeps exactly what Twitch sent.
  Each cut starts on the keyframe at or before the time you set. Twitch sends
  one every 2 seconds, so a set may start up to 2 seconds early, which falls
  in the host talk anyway.
- **Re-Encode** uses libx264 for frame-exact cuts. It takes minutes per set,
  and at fast presets it gives *lower* quality than the original. Set CRF to
  trade size for quality.

Unlike the old hand-written commands, `-ss`/`-to` come before `-i`. ffmpeg
then seeks straight to each set instead of decoding the whole show up to that
point.

Measured on a 60-second clip starting at 1:06:00 of a 1080p Vol 50 recording:

| Method | Time | Size |
| --- | --- | --- |
| Old command (`-ss` after `-i`, x264 ultrafast) | 117 s | 90 MB |
| Seek first, x264 ultrafast | 5.5 s | 90 MB |
| Seek first, NVENC (RTX 3070) | 12.5 s | 125 MB |
| Seek first, stream copy | 0.4 s | 46 MB |

## How it works

`server/` is a small Node HTTP server with no dependencies. It listens only on
`127.0.0.1` and runs streamlink/ffmpeg as child processes.
`public/` is the page (plain HTML/CSS/JS, no build step). The server sends
live updates to the page with Server-Sent Events.

```
server/
  index.js     routes, file serving (with Range support for video seeking)
  capture.js   streamlink capture (start/stop/progress)
  jobs.js      ffmpeg job queue (one at a time, progress, cancel)
  media.js     ffprobe, audio-level analysis, ffmpeg command builders
  tools.js     finds working streamlink/ffmpeg/ffprobe
  ding.js      finds the host's set-change ding
  site.js      episode pages for edcmnl-site (write, build, publish)
  config.js    settings in data/config.json
public/
  index.html, css/app.css
  js/app.js (capture, files, cutter), js/episode.js, js/ui.js, js/time.js
data/          (git-ignored) settings, saved sets, episode drafts, audio cache
```

### Safety

- The server listens only on `127.0.0.1` and rejects requests that use another
  host name, which blocks DNS-rebinding attacks.
- Every request that changes something must be JSON. Browsers won't send JSON
  from another site without asking first, so other websites can't start
  captures or exports.
- It reads, writes and deletes only plain file names inside the recordings
  and sets folders, and deletes only after you confirm in the page.
  On the website it touches only the episode's own files, and pushes only
  after you confirm.
- It never overwrites a file without asking. A cancelled or failed job
  removes its half-written file.

## Why it runs locally instead of on the website

The MNL site is a static site on GitHub Pages. It can't run programs on your
PC, and a public page that controls programs on your PC would be risky.
So this app runs on your desktop and you open it at `localhost`.
If you want, the site could later get a private "Studio" link that just opens
`http://localhost:4545`.

## License

MIT
