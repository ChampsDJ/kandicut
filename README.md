<p align="center"><img src="assets/icon-256.png" alt="KANDI and CUT in two rows of letter beads" width="200"></p>

<p align="center"><img src="assets/logo.svg" alt="KandiCUT" width="560"></p>

<p align="center"><b>Record live streams. Cut them into sets.</b></p>

<p align="center">
<a href="https://github.com/ChampsDJ/kandicut/releases/latest">Download</a> ·
<a href="tutorials/README.md">Tutorials</a> ·
<a href="CHANGELOG.md">What's New</a> ·
<a href="ROADMAP.md">Roadmap</a>
</p>

![Cut Sets in KandiCUT](docs/images/overview.png)

KandiCUT is a free desktop app for Windows, macOS and Linux. It waits for a stream to
go live, records it in the best quality there is, and helps you cut the recording into one
video per artist. Use it for a weekly show or for a festival with five stages at once.

**Current version: 3.2.1**

## What It Does

- **Records on its own.** Start it before the show. It waits, records, and stops when
  the show is over. If the stream drops, it picks up again in the same file.
- **Records several streams at once,** each stage in its own file.
- **Takes YouTube too:** it records live streams, and downloads finished videos to cut.
- **Cuts videos you already have** *(new in 3.3)***:** from a camera, a screen recording or a download.
- **Shows the whole night as beads.** Every set is a bead on a string, and the sound
  lights up below it, so you can see where one set ends and the next begins.
- **Exports in seconds,** in the quality that was streamed. *New in 3.3:* or as H.264, H.265, AV1,
  ProRes, DNxHR, MP3 and more.
- **Makes clips** *(new in 3.3)***:** a good moment, also upright for phones.
- **Finishes the job** *(new in 3.3)***:** a cover, fades, every set equally loud, one file with chapters, and a
  tracklist for the description.
- **Watches your channels** *(new in 3.3)***:** it records them whenever they go live, and tells you.
- **Made for festivals** *(new in 3.3)***:** paste the set times to get every cut, start and stop at
  set times, and see how many hours still fit on the disk.
- **Keeps each show's settings in a preset:** its links, folders and file names.
- **Looks how you like it:** dark, light, and six more colors.

## Get It

Download the file for your computer from the
[latest release](https://github.com/ChampsDJ/kandicut/releases/latest). Everything it
needs is inside.

| Computer | File ends in |
| --- | --- |
| Windows 10/11 | `windows-x64.zip` |
| Mac with Apple Silicon (M1 or newer) | `macos-arm64.tar.gz` |
| Mac with an Intel processor | `macos-x64.tar.gz` |
| Linux | `linux-x64.tar.gz` |
| Linux on ARM | `linux-arm64.tar.gz` |

Unpack it and start **KandiCUT**. The app isn't signed, so your system warns you the
first time: [Install and Update](tutorials/install.md) shows how to get past that. It
also covers updating, and the version that runs in your browser.

## Your First Show

1. **First start:** choose where recordings and finished sets go.
2. **Capture:** type the event's name, paste the stream's link and press
   **Start Capture**.
3. **Cut Sets:** open the recording, press **N** where each artist starts, and type
   their names.
4. Press **Export All Sets**.

## Tutorials

| Tutorial | For |
| --- | --- |
| [Install and Update](tutorials/install.md) | every system, step by step |
| [Record a Stream](tutorials/capture.md) | one stream or several, YouTube, and what happens when a stream drops |
| [Open a Video You Already Have](tutorials/open-video.md) | cutting a file from your own computer |
| [Cut and Export Sets](tutorials/cut-sets.md) | the player, the timelines, exporting |
| [Files and Jobs](tutorials/files-and-jobs.md) | converting, deleting, and what's running |
| [Settings, Presets and Colors](tutorials/settings.md) | folders, file names, a preset per show |
| [The Episode Page](tutorials/episode-page.md) | only for EDC Discord Music Night LIVE |
| [Troubleshooting](tutorials/troubleshooting.md) | when something doesn't work |

## Good to Know

- **Your recordings stay on your computer.** The app has no account and uploads
  nothing. Its server only answers its own page, on your own computer.
- **It never deletes or replaces a recording or a set without asking.**
- It uses three free tools, [streamlink](https://streamlink.github.io),
  [yt-dlp](https://github.com/yt-dlp/yt-dlp) and [ffmpeg](https://ffmpeg.org), which come
  with it. Twitch and YouTube are the sites that are tested; there are many more for
  [live streams](https://streamlink.github.io/plugins.html) and
  [finished videos](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md).
- Only record what you're allowed to.

It started as *MNL VODs*, made for
[EDC Discord Music Night LIVE](https://www.edcdiscordmusicnight.live). That show is now
one of its presets.

## Help, Ideas and Code

- Found a bug or have an idea? [Open an issue](https://github.com/ChampsDJ/kandicut/issues).
  Say which system you're on, and copy the **Command & Log** text if a job failed.
- [How It Works](docs/how-it-works.md) explains the inside, and
  [Development](docs/development.md) how to run, test and release it.

## Built With

KandiCUT is plain JavaScript, HTML and CSS with no packages or frameworks. The hard work is
done by these free, open source projects. Thank you!

| Project | What it does here |
| --- | --- |
| [streamlink](https://streamlink.github.io) | records streams from Twitch and other channels |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | records YouTube live streams and downloads finished videos |
| [FFmpeg](https://ffmpeg.org) | converts, cuts, and reads the sound |
| [Electron](https://www.electronjs.org) | the app's window, on every system |
| [Node.js](https://nodejs.org) | runs the app's own code |
| [Python](https://www.python.org) | runs streamlink and yt-dlp |

The ready-made programs in the downloads come from
[BtbN](https://github.com/BtbN/FFmpeg-Builds) (FFmpeg for Windows and Linux),
[Martin Riedl](https://ffmpeg.martin-riedl.de) (FFmpeg for Mac),
[streamlink's Windows builds](https://github.com/streamlink/windows-builds) and
[python-build-standalone](https://github.com/astral-sh/python-build-standalone).
[rcedit](https://github.com/electron/rcedit) puts the name and icon in the Windows app.

Made by [ChampsDJ](https://github.com/ChampsDJ).

## License

[MIT](LICENSE). The downloads also contain Electron or Node.js, ffmpeg (GPL),
streamlink, yt-dlp and Python under their own licenses, listed in `tools/THIRD-PARTY.txt`.
