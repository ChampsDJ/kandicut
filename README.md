# MNL VODs

**Current version: 2.1.0** · Windows, macOS and Linux · [What's new](CHANGELOG.md) ·
[Releases](https://github.com/ChampsDJ/mnl-vods/releases)

**MNL VODs** turns a live
[EDC Discord Music Night LIVE](https://www.edcdiscordmusicnight.live) Twitch
show into one video per DJ set, ready to upload and post. It's a desktop app for
Windows, macOS and Linux, and there's a version that runs in your browser too.

On show night it records the stream. When the show ends, it converts the
recording to `.mp4`. Then you cut it into sets on a visual timeline. The
host's set-change dings, the start of the show and the end screen are found
for you. Each set is saved straight into that Vol's folder in your MEGA sync
folder, and the app can then write and publish the episode's page on the
website.

It runs on your own computer and drives two free tools, **streamlink** and
**ffmpeg**. The app itself never uploads anything: MEGA's own sync uploads the
sets, and the website is only pushed when you press Publish.

It's made for the MNL crew, but it's open source and most of it isn't tied to
MNL: the channel, folders, file names and ding pitch are all settings. Only the
Episode Page tab is specific to the
[MNL website](https://github.com/ChampsDJ/edcmnl-site), and you can ignore it.
The [roadmap](ROADMAP.md) has what's next: any show and not just MNL, YouTube,
export formats, and tools for festivals.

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
- [Versions and releases](#versions-and-releases)
- [Questions and ideas](#questions-and-ideas)

## Quick start

### Install (once)

1. Download the app for your computer from the
   [latest release](https://github.com/ChampsDJ/mnl-vods/releases/latest).
   streamlink and ffmpeg are inside, so there's nothing else to install.

   | Computer | File ends in |
   | --- | --- |
   | Windows 10/11 | `windows-x64.zip` |
   | Mac with Apple Silicon (M1 or newer) | `macos-arm64.tar.gz` |
   | Mac with an Intel processor | `macos-x64.tar.gz` |
   | Linux | `linux-x64.tar.gz` |
   | Linux on ARM | `linux-arm64.tar.gz` |

   The files with `browser-version` in the name are for the
   [browser version](#app-or-browser-version).

2. Unpack it somewhere it can stay.
   - **Windows:** right-click the .zip and choose **Extract All**; don't run it
     from inside the .zip.
   - **Mac:** double-click it, and drag **MNL VODs** into Applications.
   - **Linux:** unpack it anywhere, like your home folder.
3. Get past the warning. The app isn't signed, because that costs money every
   year, so your system doesn't know it.
   - **Windows:** if *Windows protected your PC* shows, press **More info → Run
     anyway**.
   - **Mac:** open Terminal and run this once. It tells macOS you trust the app:

     ```bash
     xattr -dr com.apple.quarantine "/Applications/MNL VODs.app"
     ```

   To check first that your download is the real one, compare its SHA-256 with
   the list in the release notes: `Get-FileHash <file>` in PowerShell, or
   `shasum -a 256 <file>` on macOS and Linux.

4. Start it.

   | System | Start | Shortcut |
   | --- | --- | --- |
   | Windows | `MNL VODs.exe` in the `MNL VODs` folder | **File → Make Desktop Shortcut** |
   | macOS | **MNL VODs** in Applications | drag it to the Dock |
   | Linux | `./mnl-vods` in the `mnl-vods-app` folder | **File → Make Desktop Shortcut** (also adds it to your app menu) |

5. Go to **Settings → Folders**, choose your folders (see below), and press
   **Save Settings**. Until you do, a yellow *Make sure you set your folders!*
   banner shows on every tab.

The **Episode Page** tab also needs your own copy of edcmnl-site, with
`npm install` run once in it. The other tabs work without it.

### Update

Close the app (not during a capture or export), and replace its folder, or on a
Mac the app itself, with the one from the new release. Keep it in the same place
so your shortcut still works. On a Mac, do step 3 again.

Your settings, saved sets and drafts aren't in that folder, so they stay:

| System | Where they are |
| --- | --- |
| Windows | `%APPDATA%\mnl-vods` |
| macOS | `~/Library/Application Support/mnl-vods` |
| Linux | `~/.config/mnl-vods` |

Check the *Upgrade notes* in the [changelog](CHANGELOG.md) for anything to do
by hand.

### App or browser version?

They're the same program with the same settings, so you can switch any time.
Only one runs at a time: if the browser version is already open, the app shows
that one.

| | App | Browser version |
| --- | --- | --- |
| Opens in | its own window | your browser, next to a console or terminal window |
| Closing it during a capture | asks first | closing the page is fine; closing the console window stops it |
| Computer going to sleep | kept awake during captures and jobs | up to your computer's settings |
| Inside | Electron, streamlink, ffmpeg | Node.js, streamlink, ffmpeg (a smaller download) |

To use the browser version, download the file with `browser-version` in its name
and unpack it. You get a folder called `mnl-vods`.

| System | Start | Desktop shortcut |
| --- | --- | --- |
| Windows | double-click `start.cmd` | double-click `Make Desktop Shortcut.cmd` |
| macOS | run `xattr -dr com.apple.quarantine` on the folder once, then double-click `MNL VODs.command` | run `./make-shortcut.sh` in the folder |
| Linux | run `./start.sh` in the folder | run `./make-shortcut.sh` in the folder |

The page opens at http://localhost:4545. On Linux, if the desktop icon doesn't
start, right-click it and choose **Allow Launching**. **Browse…** needs `zenity`
or `kdialog` there; most desktops have one.

### Running it from Git instead

A copy from Git is the browser version. It uses the programs on your computer and
keeps its settings in its own `data/` folder. Install [Node.js](https://nodejs.org) 20 or newer,
[streamlink](https://streamlink.github.io) and a **full** ffmpeg build with
libx264 (Windows: [gyan.dev](https://www.gyan.dev/ffmpeg/builds/); macOS:
`brew install node streamlink ffmpeg`; Linux: your package manager, and
`pipx install streamlink`). Then:

```bash
git clone https://github.com/ChampsDJ/mnl-vods.git
cd mnl-vods
npm run shortcut   # desktop shortcut
npm start          # or start it from here
```

To update, close the app, run `git pull` and start it again. To move from Git
to a download, copy what's in `data/` to the folder in the table above.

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

Each tab below has a labeled screenshot. The numbers on the picture match the
table under it. (The screenshots come from a made-up demo show; regenerate
them with `npm run screenshots`.)

### Settings → Folders (do this first)

![Settings → Folders](docs/images/settings-folders.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Reminder** | Shows on every tab until you save your folders. |
| 2 | **Recordings Folder** | Where captures (`.ts` and `.mp4`) are saved. Files and Cut Sets read from here. |
| 3 | **Sets Folder** | Where exported sets go. Use the folder MEGA syncs, and sets upload on their own. |
| 4 | **Episode Folder** | Each Vol's own folder inside the Sets Folder. `{ep3}` = Vol number with 3 digits. |
| 5 | **Website Folder** | Your copy of edcmnl-site, for the Episode Page tab. |
| 6 | **Browse…** | Pick a folder instead of typing it. |

- Each folder must be a full path (like `C:\streamlink-output` or
  `/Users/you/Movies/MNL VODs`; `~` works too). Press **Browse…** to pick one.
- The **Episode Folder** names each Vol's folder inside the Sets Folder:
  `{ep3}` is the Vol number with 3 digits (Vol 51 → `…_Vol_051`), `{ep}` is
  without. If the Vol already has a folder, with any zero padding, it's used;
  if not, it's created. Leave it empty to put sets straight in the Sets
  Folder.
- Leave the **Sets Folder** empty to keep sets with the recordings.
- Press **Save Settings** at the bottom of the page when you're done. The
  reminder goes away.

### 1 · Capture

![1 · Capture](docs/images/capture.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Vol #** | The episode number. The file is named after it: `EDCMNL-52.ts`. |
| 2 | **Twitch Channel** | The MNL channel. Change it to record someone else. |
| 3 | **Retry Every** | How often to check whether the channel is live yet. |
| 4 | **Saves To** | The Recordings Folder. Change it in Settings. |
| 5 | **Auto-Convert** | Converts the `.ts` to `.mp4` as soon as the capture ends. |
| 6 | **Start** | Starts waiting for the stream, then records. |
| 7 | **Stop** | Stops early. What was recorded is kept and converted. |
| 8 | **Recording** | Shows on every tab while a capture is running. |
| 9 | **Status** | Waiting for the stream, recording (with the file size), reconnecting after a drop, or idle. |
| 10 | **Time Recorded** | How long it has been recording. |
| 11 | **streamlink's Log** | Exactly what streamlink is doing, starting with the command it was given. |

Type the **Vol #** and press **Start Capture**. The app runs:

```
streamlink --retry-streams 30 --output EDCMNL-52.ts <channel> best
```

- If the channel isn't live yet, it checks again every 30 seconds until it
  is. You can start it well before the show.
- **If the stream drops,** the app looks for it every 5 seconds, for 3 minutes.
  When it's back, it records on into the same file. Only what aired while it was
  away is missing, and the Capture tab says when and for how long.
- **When the show is over,** those 3 minutes pass first, then the capture ends and
  is converted. Press **Stop Capture** if you don't want to wait.
- **Stop Capture** asks first, then ends it. Whatever was recorded is kept and
  converted.
- It always records the best quality the channel offers.
- It won't overwrite an existing recording (`.ts` or `.mp4`) without asking.
  Only one capture runs at a time.

### 2 · Files

![2 · Files](docs/images/files.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Recordings Folder** | Everything in it, newest first. |
| 2 | **Refresh** | Read the folder again. |
| 3 | **Open Folder** | Opens it in your computer's file manager. |
| 4 | **Convert** | `.ts` → `.mp4`, without re-encoding. (Convert Again if there's already an `.mp4`.) |
| 5 | **Open in Cutter** | Opens the recording in Cut Sets. |
| 6 | **Delete** | Deletes the file for good, after you confirm. |
| 7 | **This Vol's Sets** | The folder the sets for this Vol are in. |
| 8 | **Vol #** | Which Vol's sets to show. |
| 9 | **An Exported Set** | With its size, date and Delete button. |

- **Convert** remuxes a `.ts` to `.mp4` (`ffmpeg -c copy -movflags
  +faststart`). It takes a few minutes and doesn't re-encode. This happens
  automatically after each capture, unless you untick **Convert to .mp4
  automatically when the capture ends** on the Capture tab.
- **Delete** removes a file for good, not to the Recycle Bin or Trash. It
  always asks first, and it refuses while the file is being recorded or used by a job.
- **Convert Again** replaces the `.mp4` only once the new one is finished.
- Type a **Vol #** in Exported Sets to look at another Vol's sets.

### 3 · Cut Sets

Pick the **Source Video** and check the **Vol #**. The first time you open a
recording, the app analyzes its audio in the background, which takes a
minute or two for a full show.

**The player and timelines**

![3 · Cut Sets: the player and timelines](docs/images/cut-player.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Source Video** | Which recording to cut. |
| 2 | **Vol #** | Filled in from the file name. Decides the sets' file names and folder. |
| 3 | **Jump** | Back or forward 1 minute, 10 seconds or 1 second. |
| 4 | **Play** | Play / pause (Space). |
| 5 | **Time** | Where you are. Type a time like `1:23:45` and press Enter to jump there. |
| 6 | **Speed** | 1× to 8×. |
| 7 | **Volume** | Preview volume (doesn't change the export). |
| 8 | **Whole Show** | The full recording: loudness, sets (colors), dings (yellow lines), and the shaded waiting room and end screen. Click to jump. |
| 9 | **Zoom** | How much the timeline below shows: 2, 10 or 30 minutes. |
| 10 | **Zoomed Timeline** | Close up around the playhead. Drag a set's edge to move a cut. |

Host talk between sets is quieter than the mixes, so the changeovers stand
out on the timelines.

**Keyboard shortcuts** (when you're not typing in a box)

| Key | Does |
| --- | --- |
| Space | Play / pause |
| ← / → | Back / forward 5 s (Shift: 10 s, Alt or Option: 1 s) |
| ↑ / ↓ | Forward / back 1 minute |
| N | New set at the playhead |
| I / O | Move the selected set's start / end to the playhead |
| Enter / Esc | Leave a text box |

**Making sets**

![3 · Cut Sets: one set](docs/images/cut-set.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **New Set Here** | New set at the playhead (N). The set before it ends there. |
| 2 | **DJ Name** | Type the DJ. The file name fills itself in. |
| 3 | **Export** | Untick to leave this set out of the export. |
| 4 | **Merge Up** | Removes this cut: the set joins the one above. |
| 5 | **Delete Set** | Removes the set (not any file). |
| 6 | **Start** | When the set starts. Type a time to change it. |
| 7 | **Use Playhead** | Moves the start to where you are (I). The End row has the same, with O. |
| 8 | **Go** | Jumps to the start to listen. (End's Go jumps to 10 s before the end.) |
| 9 | **End** | When the set ends. Back-to-back sets share this time. |
| 10 | **File Name** | Automatic from the DJ name and Vol. Edit it if you like (↺ Auto puts it back). |

- **Fastest: Suggest Sets From Dings** (below). It makes every set at once.
- **By hand:** play to where a DJ starts and press **N** (or **+ New Set
  Here**). The new set starts there, and the previous set ends there.
- Type each **DJ Name**: `Spectral Redshift` →
  `spectral_redshift_mix_edc_discord_music_night_live_vol51.mp4`.
- **Drag** a set's edge on the zoomed timeline to move it. Back-to-back sets
  move together, so no gap opens up, and the host talk stays with the set it
  follows.
- Warnings appear under the sets for overlaps, gaps, two sets with the same
  file name, waiting-room music in the first set, and a last set that runs
  past the end screen.

**The Ding List and exporting**

![3 · Cut Sets: The Ding List and exporting](docs/images/cut-dings.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Suggest Sets From Dings** | Makes all the sets at once from the loud dings, the show start and the end screen. |
| 2 | **Found** | How many loud and quiet dings the analysis found. |
| 3 | **Quiet Dings** | Also list the quiet dings. |
| 4 | **Show Start** | Where the waiting-room music ends. Listen, or use it as the first set's start. |
| 5 | **Show End** | Where the audio stops for the end screen. Listen, or use it as the last set's end. |
| 6 | **Listen** | Plays from 8 s before the ding. |
| 7 | **+ Cut Here** | Starts a set just after the ding (greyed out once a set starts there). |
| 8 | **Saved To** | The Vol's folder in your Sets Folder, and whether it's new. |
| 9 | **Export All Sets** | Shows a summary, then runs one ffmpeg job per set. |
| 10 | **Copy Commands** | The ffmpeg commands, to run by hand (in Command Prompt on Windows). |
| 11 | **Copy Site YAML** | The `djs:` block for the website. |

- The host plays a short ding at each set change. **Suggest Sets From Dings**
  makes one set per gap between loud dings, cut 2.5 s after each one. The
  first set starts at the show start and the last one ends at the end
  screen. It keeps any DJ names you'd already typed.
- Not every loud ding is a set change: the host's other alerts can sound the
  same. **Listen** before you trust a cut, and use **⤒ Merge Up** to undo a
  wrong one.
- Sets keep the stream's original quality and take seconds each to export.

**Export All Sets** shows what it's about to do first:

![Export All Sets: the check before it starts](docs/images/export-dialog.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **The Sets** | Every set that will be exported, with its file name and length. |
| 2 | **Where** | The folder they go in. |
| 3 | **Export** | Starts the jobs. (Says Export and Replace if some already exist.) |

- Each set is written as `name.mp4.tmp` and renamed when it's done. MEGA
  ignores `*.tmp`, so it never uploads a half-written set. A cancelled or
  failed set leaves nothing behind.
- Re-exporting a set that already exists asks before replacing it.

Your sets save automatically as you work, so you can close the app and pick
up later.

### 4 · Episode Page

This writes the episode's page for
[edcmnl-site](https://github.com/ChampsDJ/edcmnl-site) in the site's own
format.

![4 · Episode Page](docs/images/episode.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Website Folder** | The site was found, its newest Vol, and how many DJs it knows. |
| 2 | **Vol #** | Starts on the next Vol the site doesn't have. |
| 3 | **Air Date** | When the show aired. |
| 4 | **Next Show** | For the "next show" line, if it's set. |
| 5 | **Edition** | From the flyer, like "Holiday Special". Optional. |
| 6 | **Cover** | The main lineup flyer. Copied to the site as `vol-NN.jpg`. |
| 7 | **Excerpt** | Written for you until you edit it (↺ Automatic puts it back). |
| 8 | **Intro** | The same. |
| 9 | **Load From Cut Sets** | The DJ names, in set order, from Cut Sets. |
| 10 | **Add DJ** | Add one by hand. |
| 11 | **Profile Link** | Filled in from the newest past episode the DJ played. |
| 12 | **MEGA Link** | Paste the set's MEGA link. |
| 13 | **More Links** | SoundCloud, Mixcloud or YouTube. |
| 14 | **Group · Move · Remove** | 👥 lists a group's artists; ↑ ↓ reorder; ✕ removes. |
| 15 | **Preview Files** | Every file it will write or change, before it does. |
| 16 | **Write Files** | Writes the page and cover, links the previous episode, updates the README. |
| 17 | **Build & Check Links** | Runs the site build and its link checker. |
| 18 | **Publish** | Commits only those files and pushes, after you confirm. |

1. It opens on the next Vol the site doesn't have yet. Check the air date
   and the next show date.
2. **Load From Cut Sets** brings in the DJ names in set order. Each DJ's
   profile link and spelling come from the newest past episode they played.
   b2b sets get one link per artist; for other group names, press 👥 and list
   the artists.
3. Paste each set's **MEGA link**, and add any SoundCloud, Mixcloud or
   YouTube links.
4. Pick the **cover** flyer. The excerpt and intro write themselves from the
   month and edition until you edit them.
5. **Preview Files** shows every file it will write or change.
6. **Write Files** does three things:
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

Every ffmpeg task (convert, export, audio analysis, site build) is a job, and
jobs run one at a time, in order. The bar sits at the bottom of every tab.

![The Jobs bar](docs/images/jobs.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Jobs** | What is running and what is done. Click to open or close. |
| 2 | **Status** | Queued, running, done, failed or canceled. |
| 3 | **Progress** | With the time left. |
| 4 | **Cancel** | Stops the job. Nothing half-written is left behind. |
| 5 | **Command & Log** | The exact ffmpeg command and its output. |
| 6 | **Clear Finished** | Tidies the list. |

## Settings

| Setting | Default |
| --- | --- |
| Recordings Folder | Windows: `C:\streamlink-output`, macOS: `~/Movies/MNL VODs`, Linux: `~/Videos/MNL VODs` |
| Sets Folder | empty (sets go with the recordings) |
| Episode Folder | `Discord_Music_Night_LIVE_Vol_{ep3}` |
| Website Folder | Windows: `F:\websites\edcmnl-site`, elsewhere: empty |
| Channel | `https://www.twitch.tv/edcdiscordmusicnight` |
| Retry Every | 30 s |
| Convert to .mp4 automatically | on |
| Capture file name | `EDCMNL-{ep}` (`.ts` is added) |
| Set file name | `{slug}_mix_edc_discord_music_night_live_vol{ep}.mp4` |
| Ding pitch / cut after the ding | 3150 Hz / 2.5 s |
| Tools | `streamlink`, `ffmpeg`, `ffprobe` (the ones that come with the download, else found on PATH) |

In the file names, `{ep}` is the Vol number and `{slug}` is the DJ name in
lowercase with underscores. So `Georgio's Mix` gives `georgios`, and `J.A.R.`
gives `jar`. Settings are saved in `config.json` ([where](#update)).

## How it works

The app is a small Node.js web server on your computer with a plain HTML/CSS/JS
page as its front end: no dependencies and no build step. The desktop app is
[Electron](https://www.electronjs.org) showing that same page in its own window.
It starts the server, and stops it when you close the window. The browser version
is the server on its own. The page talks to
the server, and the server runs streamlink and ffmpeg for you and streams
progress back to the page (Server-Sent Events). It only listens on
`127.0.0.1`, so nothing outside your computer can reach it.

**Capture** runs `streamlink --retry-streams` as a child process and watches
its log and the file's size to know when recording really starts.

**Convert and export** are ffmpeg jobs in a queue that runs one at a time.
The server reads ffmpeg's `-progress` output for the progress bar and time
left. Both write to a `.tmp` file that's renamed only when ffmpeg finishes
cleanly.

**Cutting** copies the video and audio untouched (`-c copy`), so a set is
exactly what Twitch sent and nothing is re-encoded. ffmpeg seeks straight to
the set (`-ss`/`-to` before `-i`) instead of decoding the show up to it: a
60-second clip from 1:06:00 into Vol 50 took 0.4 s, against 117 s with the old
hand-written command. A copy starts on the video keyframe at or just before
the cut, which lands in the host talk.

**The audio analysis** decodes the recording's audio once to 8 kHz mono
through ffmpeg, and the result is cached with your [settings](#update). From it, the app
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
  platform.js    everything that differs between Windows, macOS and Linux
  pick-folder.js the system's own folder and image pickers
  config.js      settings, and where they are saved
  desktop.js     talks to the app window (only when that started it)
desktop/
  main.mjs       the app window: menu, Browse…, quitting, staying awake
  logic.mjs      its decisions, kept apart so the tests can check them
public/
  index.html, css/app.css
  js/app.js      capture, files, cutter
  js/episode.js  the Episode Page tab
  js/show.js     show start/end and set suggestions from the audio
  js/time.js     times and file names (shared with the server)
  js/ui.js       dialogs, toasts, API calls
start.cmd        starts the browser version on Windows
start.sh         starts the browser version on macOS and Linux
test/            see Development and tests
scripts/         downloads, desktop shortcut, screenshots, icon
data/            (git-ignored) settings, saved sets, drafts and audio cache of a
                 copy from Git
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
- The app's window shows only its own page, which has no access to Node.js.
  Links open in your browser.
- On the website it touches only the episode's own files, and pushes only
  after you confirm.

### Why it runs on your computer, not on the website

The MNL site is a static site on GitHub Pages. It can't run programs on your
computer, and a public page that could would be a risk. So this app runs on
your own computer.

## Troubleshooting

- **"Another program is using port 4545":** something else on your computer has
  the app's address. Close it, or start the app with the `PORT` environment
  variable set to another number.
- **The page doesn't open (browser version):** make sure the MNL VODs console or terminal window
  is open (from the Windows shortcut it starts minimized). Closing it stops the
  app. If the app is already running, the shortcut just opens the page again.
  To start it without the shortcut, run `start.cmd` or `./start.sh`.
- **macOS says it can't be opened or is damaged:** do step 3 of
  [Install](#install-once).
- **The stream was away for more than 3 minutes:** the capture has ended. Start a
  new one with another Vol #, like `52b`, so the first part isn't replaced.
- **Captures stop working after Twitch changes something:** you may need a newer
  streamlink than the one in your download. Get the latest release of this app,
  or install the newest streamlink and put its full path in **Settings → Tools**.
- **"streamlink not found" or "ffmpeg not found":** check **Settings → Tools**
  and press **Check Again**. On macOS and Linux the app also looks in the usual
  Homebrew, pipx and snap folders. Some apps install a cut-down ffmpeg and put
  it first on PATH. The app spots that and switches to a full build it finds
  elsewhere, and tells you when it does.
- **Browse… doesn't open (browser version on Linux):** install `zenity` or `kdialog`, or type the
  path.
- **The video doesn't play in the cutter (browser version):** the browser has no H.264 support,
  as in some Linux Chromium builds. Use the app or Chrome, or install your system's
  media codecs. Exporting works either way.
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
npm start          # start the browser version
npm run dev        # restart automatically when server files change
npm test           # all tests, about 30 seconds (needs Node.js 22 or newer)
npm run test:real  # cut accuracy on one of your real recordings (read-only)
npm run screenshots  # remake the labeled screenshots in docs/images/
npm run shortcut   # make the desktop shortcut
npm run package    # build the app and the browser version for every system, in dist/
```

`npm test` runs every `test/*.test.js`. The end-to-end ones start the real
server on a spare port with throwaway settings (`MNL_DATA_DIR`) and throwaway
folders, so your real settings, recordings and sets are never touched:

| File | What it checks |
| --- | --- |
| `full-show.test.js` | a whole show from start to finish, clicked through in Chrome: the real streamlink waits for a live channel on your computer (`test/helpers/live-channel.js`) and records it, also after the stream drops, then it's converted, cut by the dings, exported and published to a throwaway website |
| `server.test.js` | security rules, settings checks, exporting into per-Vol folders, deleting, cancelling, double-clicks |
| `capture.test.js` | capturing with a fake streamlink (`test/fixtures/fake-streamlink.mjs`): waiting while offline, recording, a stream that drops, Stop, auto-convert, overwrite, errors |
| `show.test.js` | a generated 7-minute show: the ding list, show start/end and Suggest Sets From Dings, through the real analysis |
| `browser.test.js` | the page in headless Chrome: saving folders, making sets with the mouse, keys and timeline drag, export, reload, delete |
| `names.test.js` | file names still match the sets already uploaded |
| `site.test.js` | episode pages in the site's format, linking, publishing to a throwaway git repo |
| `platform.test.js` | what differs between Windows, macOS and Linux: folders, quoting, pickers, finding and stopping programs, shortcuts. Checks all three from any of them |
| `jobs.test.js` | the job queue: finishing, cancelling, closing |
| `package.test.js` | the downloads: choosing versions, checksums, permissions, and using the programs that come with the app |
| `docs.test.js` | this README against the app: screenshot tables, button names, links and versions |
| `desktop.test.js` | the app window: what may open in it, Browse…, quitting during a capture, and how the app is put together for each system |
| `config.test.js` | loading settings from an older version or another system |
| `time.test.js`, `ding.test.js`, `folders.test.js` | the smaller pieces |

The media tests make short test videos, so they need an ffmpeg build with
libx264 (on PATH, in `D:\ffmpeg\bin`, or set `FFMPEG` / `FFPROBE`). The page
tests need Chrome, Edge or Chromium (or set `CHROME`), and the whole show needs
streamlink (or set `STREAMLINK`). Without them those
tests are skipped. Nothing runs on its own when you push, so run them
first. One test (Ctrl+C handling) runs only on macOS and Linux, and two (the
Windows picker and `start.cmd`) only on Windows.

`npm run test:real` cuts a few minutes from your newest `EDCMNL-*.mp4` (or
`$MNL_REAL_VOD`) into a temp folder. It lines each cut's audio up against the
recording to measure where the cut really starts, which must be within 2 s. The
recording is only read.

`npm run screenshots` remakes the pictures in this README. It builds a
made-up show in temp folders (with the fake streamlink), drives the app in
headless Chrome, draws the numbered labels and saves `docs/images/*.png`. It
prints each picture's legend table to paste here, and `docs.test.js` fails if you
forget. It reads your Website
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

The desktop icon is `assets/mnl-vods.ico`, built from `assets/icon.svg` and
`assets/icon-small.svg` by `node scripts/build-icon.mjs`.

## Versions and releases

[CHANGELOG.md](CHANGELOG.md) lists what's new, changed and fixed in each
version. Each one is also a tagged
[release](https://github.com/ChampsDJ/mnl-vods/releases) with the same notes.

| Version | In short |
| --- | --- |
| [2.1.0](https://github.com/ChampsDJ/mnl-vods/releases/tag/v2.1.0) | Carries on when the stream drops |
| [2.0.0](https://github.com/ChampsDJ/mnl-vods/releases/tag/v2.0.0) | A real desktop app with its own window; open source |
| [1.0.0](https://github.com/ChampsDJ/mnl-vods/releases/tag/v1.0.0) | Windows, macOS and Linux downloads with everything included, and always the original quality |
| [0.6.0](https://github.com/ChampsDJ/mnl-vods/releases/tag/v0.6.0) | End-to-end tests, the fixes they led to, and the full guide |
| [0.5.0](https://github.com/ChampsDJ/mnl-vods/releases/tag/v0.5.0) | A folder per Vol, and exports that are safe to sync |
| [0.4.0](https://github.com/ChampsDJ/mnl-vods/releases/tag/v0.4.0) | Episode Page, Sets Folder, deleting files |
| [0.3.0](https://github.com/ChampsDJ/mnl-vods/releases/tag/v0.3.0) | Desktop shortcut, folder picker, live quality list |
| [0.2.0](https://github.com/ChampsDJ/mnl-vods/releases/tag/v0.2.0) | Ding and show start/end detection, exports in seconds |
| [0.1.0](https://github.com/ChampsDJ/mnl-vods/releases/tag/v0.1.0) | First version: capture, convert, cut, export |

To make a new release:

1. Add a section to the top of `CHANGELOG.md` (New, Changed, Fixed, and
   Upgrade notes if there's something to do by hand) and its link at the
   bottom.
2. Set the same version in `package.json`, at the top of this README and in
   the table above.
3. Run `npm test`. When everything passes, commit and push.
4. Run `npm run package`. It includes the newest Electron, Node.js, ffmpeg and
   streamlink.
5. Tag that commit `vX.Y.Z`, push the tag, and create the GitHub release with
   the changelog section plus `dist/CHECKSUMS.md` as its notes, and the `.zip`, `.tar.gz` and
   `SHA256SUMS.txt` files from `dist/` attached.
6. On GitHub, open **Actions → Check a release → Run workflow** and type the
   version. It runs the tests, then does a whole show in the release's app and
   browser version on real Mac, Linux and Windows machines. For just your
   computer: `node scripts/try-release.mjs X.Y.Z`.

## Questions and ideas

What's planned is in the [roadmap](ROADMAP.md).
Found a bug or have an idea? [Open an issue](https://github.com/ChampsDJ/mnl-vods/issues).
Say which system you're on, and copy the **Command & Log** text if a job failed.

## License

[MIT](LICENSE). The downloads also contain Electron or Node.js, ffmpeg (GPL), streamlink and
Python under their own licenses, listed in `tools/THIRD-PARTY.txt`.
