# How It Works

The app is a small Node.js web server on your computer with a plain HTML/CSS/JS
page as its front end: no dependencies and no build step. The desktop app is
[Electron](https://www.electronjs.org) showing that same page in its own window.
It starts the server, and stops it when you close the window. The browser version
is the server on its own. The page talks to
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
60-second clip from 1:06:00 into Vol 50 took 0.4 s, against 117 s with the old
hand-written command. A copy starts on the video keyframe at or just before
the cut, at most a couple of seconds early.

**The audio analysis** decodes the recording's audio once to 8 kHz mono
through ffmpeg, and the result is cached with your [settings](../tutorials/install.md#update). From it, the app
works out:

- **Levels**: one loudness value per second, drawn on the timelines.
- **Suggested cuts**: places where 20 seconds of sound sit at least 18 dB below the
  middle of the 10 minutes around them, so the music has stopped. Smaller drops, from
  12 dB, are the weaker guesses. Guesses are at least 10 minutes apart. Tried on five
  MNL shows (four of them joined from their finished sets) with 22 set changes: 21 were
  found, with 2 wrong ones. On the 10 changes that weren't looked at while choosing those
  numbers, it found all 10 with none wrong. No festival has been tried yet, and sets mixed
  into each other without a pause can't be found.
- **Dings** (*MNL* preset): a Goertzel filter (a cheap single-frequency detector) listens
  for a short, pure tone at the pitch in your settings that stands out from
  the music around it. Each one is rated loud or quiet. On MNL's Vol 50 every set
  change from the 2nd set on had a loud ding, and the suggested cuts landed
  within 1.5 s of the hand-picked ones (one was 10 s off). There were also 5
  loud dings that weren't set changes.
- **Show start**: many streams open with a countdown over steady waiting-room
  music. The app learns that music's level from the first two minutes, then
  finds the first jump of 10 dB or more that stays loud. The show starts 2 s
  before it (Vol 50: 0:09:50, the same as the hand-picked start).
- **Show end**: many end on a silent end screen. The show ends where the
  audio stops for good. Only silence that runs to the end of the file counts,
  so quiet moments mid-show don't.

**The Episode Page** reads the site's past episodes for DJ names and links.
It writes files in the site's exact format and runs the site's own build and
link checker. To publish, it uses git in your website folder and commits only
the files it wrote.

```
server/
  guard.js       who may talk to the server
  index.js       routes, file serving (with Range support for video seeking)
  capture.js     recording with streamlink or yt-dlp (start, stop, progress)
  ytdlp.js       what a YouTube link is, and the yt-dlp commands
  jobs.js        ffmpeg job queue (one at a time, progress, cancel)
  media.js       ffprobe, audio analysis, ffmpeg command builders
  ding.js        finds the host's set-change ding
  site.js        episode pages for edcmnl-site (write, build, publish)
  presets.js     the presets that come with the app, and settings from version 2
  tools.js       finds working streamlink/yt-dlp/ffmpeg/ffprobe
  platform.js    everything that differs between Windows, macOS and Linux
  pick-folder.js the system's own folder and image pickers
  config.js      settings, and where they are saved
  save.js        writes settings, sets and drafts without ever leaving half a file
  desktop.js     talks to the app window (only when that started it)
desktop/
  main.mjs       the app window: its bar and menu, sizes, Browse…, quitting
  preload.cjs    the few things the page may ask of the window
  logic.mjs      its decisions, kept apart so the tests can check them
public/
  index.html, css/app.css
  js/app.js      capture, files, cutter
  js/episode.js  the Episode Page tab
  js/timeline.js the bead timelines
  js/show.js     show start/end and set suggestions from the audio
  js/themes.js   the colors (shared with the server)
  js/desktop.js  the bar and menu of the app window, About
  js/menu.js     drop-down menus
  js/time.js     times and file names (shared with the server)
  js/ui.js       dialogs, toasts, API calls
start.cmd        starts the browser version on Windows
start.sh         starts the browser version on macOS and Linux
test/            see development.md
scripts/         downloads, desktop shortcut, screenshots, icon
data/            (git-ignored) settings, saved sets, drafts and audio cache of a
                 copy from Git
```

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
- It reads, writes and deletes only plain file names inside your recordings
  and exports folders, and deletes only after you confirm in the page.
- It never overwrites a recording or a set without asking. A canceled or
  failed job removes its half-written file.
- The app's window shows only its own page, which has no access to Node.js. It can
  only ask the window for what's in `desktop/preload.cjs`, like the size of
  everything. It has no developer tools. Links open in your browser.
- On the website it touches only the episode's own files, and pushes only
  after you confirm. Only real links (`https://…`) get on the page.

**What it doesn't protect against:** other programs and other people logged in on the same
computer. They can reach `127.0.0.1` too, and there's no password. Don't leave it running on a
computer you share with people you don't trust.
