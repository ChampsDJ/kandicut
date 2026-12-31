# How It Works

The app is a small Node.js web server on your computer with a plain HTML/CSS/JS
page as its front end: no dependencies and no build step. The desktop app is
[Electron](https://www.electronjs.org) showing that same page in its own window.
It starts the server, and stops it when you close the window. A copy
from Git is the server on its own, with the page in your browser. The page talks to
the server, and the server runs streamlink, yt-dlp and ffmpeg for you and streams
progress back to the page (Server-Sent Events). It only listens on
`127.0.0.1`, so nothing outside your computer can reach it.

**Capture** runs `streamlink --retry-streams` as a child process, one for each stream,
and watches its log and the file's size to know when recording really starts. For YouTube it first asks yt-dlp what a link is. A live stream
goes through `yt-dlp -o -` straight into the `.ts` file; a finished video is a job that
runs next to the queue, in a hidden folder of its own until it's done. yt-dlp needs
Node.js to read YouTube's pages, and gets the one the app runs on.

**Convert and export** are ffmpeg jobs in a queue that runs one at a time (only downloads run beside it).
The server reads ffmpeg's `-progress` output for the progress bar and time
left. Both write to a `.tmp` file that's renamed only when ffmpeg finishes
cleanly.

**Cutting** copies the video and audio untouched (`-c copy`), so a set is
exactly what was streamed and nothing is re-encoded. ffmpeg seeks straight to
the set (`-ss`/`-to` before `-i`) instead of decoding the show up to it: a
60-second clip from 1:06:00 into a real recording took 0.4 s, against 117 s when ffmpeg decodes everything before it. A copy starts on the video keyframe at or just before
the cut, at most a couple of seconds early.

**Other formats** are re-encoded (`encode.js`), with the same fast seek but cut exactly. ffmpeg
lists every graphics card encoder it was built with, so the app tries each one on a moment of black
video and only offers those that work.

**Extras** (`extras.js`): the details and the cover go in next to what's copied. For the same loudness, ffmpeg first listens to
each set (`ebur128`), and then turns it up or down to −14 LUFS as a whole, so quiet and loud parts keep their difference. A limiter holds back
what would go over. That re-encodes the sound, but not the picture. A copied picture begins at a keyframe, so the app looks up that
keyframe first and starts the sound there too.

**Streams that come as fragmented MP4** (`fmp4.js`): some Twitch channels don't send MPEG-TS. ffmpeg can't start in the middle of those without their
header, so the picture of a running capture gets the header and the end of the file. After a drop a second header follows, with a clock that starts
over. Converting then joins the parts one after the other, or everything after the drop would be lost.

**A live stream from its start** (`from-start.js`): yt-dlp gets picture and sound as two growing files, in a hidden folder next to the recordings. When it ends, or
you stop it, ffmpeg joins them without re-encoding. If KandiCUT was closed in the middle, it joins what's there the next time it starts.

**The artist's name on a clip** (`clip-name.js`): the page draws it, with the fonts of your computer, and sends the picture along. ffmpeg only lays it over the clip, so it looks like
the preview.

**Deleting** goes through the app window to the system's bin. *Delete Forever* skips it. A video from another disk that had to be copied is remembered
(`copies.js`), and that copy can go only while the original is still there, unchanged.

**The watch list** (`watch.js`) asks `streamlink --json` (or yt-dlp, for YouTube) about each channel, one after the other, every minute. A channel
that's live gets a normal capture.

**Get Fixes** (`updates.js`) gets newer versions of streamlink, yt-dlp and ffmpeg. They go in the settings folder, and that folder goes first on PATH. On Windows they're the
makers' own ready-made folders. On macOS and Linux they're the packages from PyPI, run by the Python inside the app.
ffmpeg comes from the same builds as the one in the app, counts as newer when its number is (9.2 after 9.1), and is only used after a test export (`tryFfmpeg`). When a new KandiCUT
comes with the same version or a newer one, it uses its own again. A downloaded app never runs any other copy of its tools. One
from Git uses what it finds on PATH, or the paths in `data/config.json` (`ffmpegPath` and so on).

**Updates of KandiCUT** (`app-update.js`) come from this project's releases on GitHub. The app knows its system and processor,
takes only the file with that name, and compares it with the checksum GitHub has for it. It unpacks it in a folder next to the app,
checks the version inside, and starts it once as a trial. A running app can't replace itself, so a small script
(`desktop/swap.mjs`) does the rest once the app has closed: it gives the old folder another name, the new one its place,
and starts it. The new version reports back when its window is open. If it doesn't within a minute and a half, the old one gets its
place back. When you just closed the app, the new version does the same without a window (`KANDI_TRY`) and closes again. Opening the app in the
meantime waits for that (`beingUpdated` in `desktop/logic.mjs`). Because the old folder is deleted afterward, an update refuses to start when there's a file in it that didn't come with
the app (`files.txt` lists those that did).

**Set times:** when a capture starts, and when its stream comes back after a drop, the server writes
that down in `recordings.json`. A pasted lineup is read into minutes on a clock, put in order past
midnight, and moved to the day on which most of it is in the recording. The time the stream was away
is taken off.

**Open Video** gives your file a second name in the recordings folder (a hard link), which takes no time
and no room. On another disk that isn't possible, and some files don't play in the page: then ffmpeg
makes an `.mp4`, copying the video and the sound if they can stay as they are.

**A schedule** is a capture that waits for its time before it starts streamlink or yt-dlp. It only
exists while the app runs.

**The audio analysis** decodes the recording's audio once to 8 kHz mono
through ffmpeg, and the result is cached with your [settings](tutorials/install.md#update). From it, the app
works out:

- **Levels**: one loudness value per second, to find where the show starts and ends.
- **Waveform**: 20 times per second the highest and lowest peak and the loudness between them, drawn on the timelines.
- **Show start**: many streams open with a countdown over steady waiting-room
  music. The app learns that music's level from the first two minutes, then
  finds the first jump of 10 dB or more that stays loud. The show starts 2 s
  before it (in the show it was made with: 0:09:50, the same as the hand-picked start).
- **Show end**: many end on a silent end screen. The show ends where the
  audio stops for good. Only silence that runs to the end of the file counts,
  so quiet moments mid-show don't.

```
server/
  guard.js       who may talk to the server
  index.js       routes, file serving (with Range support for video seeking)
  capture.js     recording with streamlink or yt-dlp (start, stop, progress)
  from-start.js  a live stream from its start: picture and sound apart, joined when it's over
  ytdlp.js       what a YouTube link is, and the yt-dlp commands
  jobs.js        ffmpeg job queue (one at a time, progress, cancel)
  encode.js      the ffmpeg options of every export format, graphics cards, your own options
  extras.js      details, covers, loudness, fades and clips
  open-video.js  a video that's already on this computer
  watch.js       the watch list
  notify.js      what's worth a notification
  updates.js     newer versions of streamlink, yt-dlp and ffmpeg
  app-update.js  newer versions of KandiCUT
  recordings.js  when each recording started, and when its stream was away
  media.js       ffprobe, audio analysis, ffmpeg command builders
  stills.js      a picture from a random moment of a video, made once, and one of a stream that's being recorded
  fmp4.js        streams that come as fragmented MP4, in a .ts by name: a picture out of the middle, and joining the parts after a drop
  copies.js      which videos in the recordings folder are copies of one on another disk
  readers.js     stops what looks at a file before that's deleted
  about.js       how long the videos in Files are, asked once
  addons.js      loads add-ons, their routes and their files
  addon-shop.js  the add-ons you can get from Settings
  festival.js    the festival of an add-on: its stages, set times, and what you chose
  addon-files.js adds, turns off and removes them
  zip.js         reads a .zip
  layout.js      where things are in the app of each system
  presets.js     the preset that comes with the app, and settings from version 2
  tools.js       finds working streamlink/yt-dlp/ffmpeg/ffprobe
  platform.js    everything that differs between Windows, macOS and Linux
  pick-folder.js the system's own folder and image pickers
  config.js      settings, and where they are saved
  save.js        writes settings and sets without ever leaving half a file
  desktop.js     talks to the app window (only when that started it)
desktop/
  main.mjs       the app window: its bar and menu, sizes, Browse…, quitting
  preload.cjs    the few things the page may ask of the window
  logic.mjs      its decisions, kept apart so the tests can check them
  swap.mjs       the last step of an update, once the app has closed
  warm.mjs       a quicker start from a hard disk
  launcher.cs    KandiCUT.exe on Windows: the splash screen, which then starts KandiCUT-app.exe (Electron)
public/
  index.html, css/app.css
  js/app.js      Cut Sets, the jobs, and what holds the screens together
  js/job-row.js  what a job says in the Jobs drawer: quality, size, percent, and what it waits for
  js/downloads.js  downloading finished videos: which size, and several at once
  js/source.js   the Source screen: a tile for every stream
  js/files.js    the Files screen
  js/settings.js the Settings window
  js/addons.js   what add-ons show in the window
  js/addon-list.js  their panel in Settings
  js/timeline.js the timelines: waveform, beads and playhead
  js/icons.js    every icon
  js/formats.js  the export formats, and how large they get (shared with the server)
  js/export-window.js  the question before an export
  js/export-format.js  the window to choose a format
  js/extras.js   what can be added to a set, the tracklist, clip shapes (shared with the server)
  js/export-extras.js  the windows for extras and the tracklist
  js/clip.js     the window to make a clip
  js/clip-name.js  the artist's name on the picture of a clip
  js/festival.js  the Timetable of a festival add-on
  js/timetable.js  reads its set times, and which stream is which stage (shared with the tests)
  js/undo.js     undo and redo
  js/watch-list.js  the watch list on the Source screen
  js/tool-updates.js  Get Fixes, in Settings
  js/app-update.js  a new KandiCUT: the button in the bar and its windows
  js/lineup.js   reads set times and finds them in a recording
  js/open-video.js  the Open Video window
  js/set-times.js  the windows for pasted set times and for a schedule
  js/space.js    how many hours still fit on the disk
  js/show.js     show start and end from the audio
  js/themes.js   the colors (shared with the server)
  js/desktop.js  the bar and menu of the app window, About, What's New
  js/links.js    where a problem is reported (shared with the window)
  js/trouble.js  what streamlink and yt-dlp say when something is wrong (shared with the server)
  js/menu.js     menus: under a button, on a right-click, and the app's own lists
  js/time.js     times and file names (shared with the server)
  js/ui.js       dialogs, toasts, API calls
test/            see development.md
addons/          the festivals' add-ons, what they share, and their tests. Your own go here too (git-ignored)
scripts/         downloads, desktop shortcut, screenshots, icon; start.cmd (Windows) and start.sh start a copy from Git
docs/            the tutorials, the changelog, the roadmap, and this
data/            (git-ignored) settings, saved sets and audio cache of a copy from Git
```

## Add-ons

An add-on brings its own preset, and whatever that show needs besides: a folder in Settings, a page, a button, the Timetable of a festival. All of it
only shows while its preset is in use. [Add-Ons](tutorials/add-ons.md) in the tutorials shows how to add one and make your own, step by step;
this is the full list of what one can use. The ones in `test/fixtures/addon` and `test/fixtures/festival` are small examples.

They all sit in one place inside KandiCUT, each in a folder of its own (small letters, digits and `-`), and are read when it starts:

| KandiCUT | Its add-ons |
| --- | --- |
| Windows | `KandiCUT\addons` |
| macOS | `KandiCUT.app/Contents/Resources/addons` (right-click the app → **Show Package Contents**) |
| Linux | `kandicut-app/addons` |
| a copy from Git | `addons` (git ignores what's in it) |

**Settings → Add-Ons** (`addon-files.js`) puts them there from a .zip or a folder. Because an add-on is a program, the server only takes one that was
chosen in the system's own picker, never a path the page sends. It refuses links, names that lead out of the folder or don't work on every system,
and anything over 100 MB, and runs nothing of it before the next start. The ones that are off are in `addonsOff` in the settings.

**Available Add-Ons** (`addon-shop.js`) are this project's own. They're in a release on GitHub called `add-ons`, which only has them and `add-ons.json`, the list. The list is read when
somebody opens that part of Settings. A page can only ask for a name that's in the list: the address is made by the server, the .zip has to match its checksum, and then goes the same way
as one from the picker. The date in an add-on's `version.txt` says whether there's a newer one. One without that file is somebody's own, and never replaced from here.

An update copies them to the new version before it takes over. Two add-ons can't have the same preset name or the same extra setting: the second one is turned off.

- **`addon.mjs`** runs in the server. It exports `api` (the version of this interface: `1`), `preset` (`{ name, settings }`)
  and, if it needs them:
  - `folders`: `{ key: name }`, folder settings that only this preset has.
  - `festival`: `{ name, channel, stages, about, source, timetable }`, for the Timetable (`festival.js`). Without `timetable`, it's read from
    `timetable.txt`. What somebody changes there is in the settings folder, in `festivals/<folder>.json`, so a new version of the add-on doesn't undo it.
  - `fix(settings, { chosen })`: returns settings to change, each time they're saved. `chosen` is true when the preset was just picked.
  - `routes(kit)`: `{ 'GET name': (req, url, res) => answer }`, at `/api/addons/<folder>/name`. The kit has `config()`, `dataDir`,
    `jobs`, `readJson`, `saveJson`, `sendFile`, `SENT`, `HttpError`, `wasPicked(file)` (did somebody choose this picture in the picker?) and `hold(text)`
    (something mustn't be cut short: returns the function to call when it's done), and since 4.1 `listStreams(link, most)` (what a channel streams, will stream and
    has streamed, from yt-dlp).
- **`public/page.js`** runs in the page, with `public/page.css` next to it. Its `start(kit)` adds things with `kit.addTab({ view, label, html, icon, full })`
  and `kit.add(element, where, html)`. `icon` is one of KandiCUT's (`source`, `files`, `cut`, `page`, `times`), or since 4.1 one of your own, 32 by 32: `(bead) => '<path d="M4 26h24"/>' + bead(16, 14, 10)`. And `full: true` gives the page the whole window. The kit also has `getState`, `exportable`, `recordingOf`, `showView`, `showWay`, and since 4.1 `fillStreams({ event, streams })`, which sets up Source,
  and `download(videos)`: asks once which quality, and puts them in Jobs, one after the other with 10 seconds in between. A video is `{ url, name, title, seconds }`, and `name` is what its file is called.
  A festival's add-on also gets `kit.festival`: `read()` gives `{ name, timeZone, days }`, `bead(day, stage, set, note)` a set as HTML that can be clicked like in the Timetable, `clock(ms)` a
  time over there, and `open(date)` goes to a day in the Timetable. A page with the class `addon-page` looks and scrolls like the rest. It can return
  `used()`, `show(view)`, `job(job)` `folderNote()` and `timesFor(name, start, seconds)` (the text for **Paste Set Times**), which are called when its preset is chosen, its tab opens, a job
  changes, and before an export.

The preset is copied into the settings the first time, and from then on that copy counts: later changes to `preset.settings` don't reach it. `fix` does.

An add-on that doesn't load is turned off, and the app says why. Its preset and settings are kept.

**An add-on is a program.** It can do everything KandiCUT can, with your files too. Only use one from somebody you trust.

## Safety

- The server listens only on `127.0.0.1`, and rejects requests that use another
  host name, which blocks DNS-rebinding attacks.
- It only answers its own page. Browsers say which website a request comes from, and
  everything from another one is refused, also just reading your settings or videos.
- Every request that changes something must be JSON, which other websites can't
  send without asking first. The answer to that is always no.
- The page may only load and run its own files (a Content Security Policy), so a
  name or title with code in it stays text.
- Only videos are served from your folders, whatever else is in them.
- ffmpeg only opens real videos. It can also read playlists and lists of files, whatever their
  name ends in, and one of those could pull other files on your computer into a recording.
- Links and names go to streamlink, yt-dlp and ffmpeg as separate arguments, never through a
  command line, so nothing in them can become a command or an option. The tools are only looked
  for on PATH, not in whatever folder the app happens to be started from.
- yt-dlp's log loses the video addresses, because your internet address is in them.
- Your own ffmpeg options, and the filters in them, are checked against a list, read the way ffmpeg reads them. None of them can open another file, or write
  anywhere but the set.
- It reads, writes and deletes only plain file names inside your recordings
  and exports folders, and deletes only after you confirm in the page. The exceptions are a cover
  image and a video you choose yourself: those are only read.
- It goes online for what you ask: recording and downloading, and looking at the channels on your watch list. It asks
  github.com, pypi.org or (for a Mac's ffmpeg) ffmpeg.martin-riedl.de for updates of its tools only when you click, over HTTPS. An update is only
  used if it matches its published checksum and starts, and nothing about you is sent along.
- Every hour it asks github.com whether there's a new KandiCUT. You can turn that off. It's only downloaded when you say so, always
  from this project's own releases. The app isn't signed, so what an update can be trusted with is the GitHub account it comes from.
- It never overwrites a recording or a set without asking. A canceled or
  failed job removes its half-written file.
- The app's window shows only its own page, which has no access to Node.js. It can
  only ask the window for what's in `desktop/preload.cjs`, like the size of
  everything. It has no developer tools. Links open in your browser.
- An add-on's page can only be loaded from its own `public` folder, and its routes are behind the same checks as the rest. The add-on
  itself isn't limited in any way.

**What it doesn't protect against:** other programs and other people logged in on the same
computer. They can reach `127.0.0.1` too, and there's no password. Don't leave it running on a
computer you share with people you don't trust.
