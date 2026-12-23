# Install and Update

## Install

1. Download the app for your computer from the
   [latest release](https://github.com/ChampsDJ/kandicut/releases/latest).
   streamlink, yt-dlp and ffmpeg are inside, so there's nothing else to install.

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
   - **Mac:** double-click it, and drag **KandiCUT** into Applications.
   - **Linux:** unpack it anywhere, like your home folder.
3. Get past the warning. The app isn't signed, because that costs money every
   year, so your system doesn't know it.
   - **Windows:** if *Windows protected your PC* shows, press **More info → Run
     anyway**.
   - **Mac:** open Terminal and run this once. It tells macOS you trust the app:

     ```bash
     xattr -dr com.apple.quarantine "/Applications/KandiCUT.app"
     ```

   To check first that your download is the real one, compare its SHA-256 with
   the list in the release notes: `Get-FileHash <file>` in PowerShell, or
   `shasum -a 256 <file>` on macOS and Linux.

4. Start it.

   | System | Start | Shortcut |
   | --- | --- | --- |
   | Windows | `KandiCUT.exe` in the `KandiCUT` folder | **File → Make Desktop Shortcut** |
   | macOS | **KandiCUT** in Applications | drag it to the Dock |
   | Linux | `./kandicut` in the `kandicut-app` folder | **File → Make Desktop Shortcut** (also adds it to your app menu) |

5. The first time, it asks for two folders before you can go on. Keep what it
   suggests or press **Browse…**, then **Save Folders**. You can change them in
   [Settings](settings.md#folders) any time.

![The first start](../docs/images/first-start.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Recordings Folder** | Where whole streams are saved. Pick a drive with room: a few GB per hour. |
| 2 | **Exports Folder** | Where the sets you cut go. |
| 3 | **Save Folders** | And you're in. |

## Update

Close the app (not during a capture or export), and replace its folder, or on a
Mac the app itself, with the one from the new release. Keep it in the same place
so your shortcut still works. On a Mac, do step 3 again.

Your settings, saved sets and drafts aren't in that folder, so they stay:

| System | Where they are |
| --- | --- |
| Windows | `%APPDATA%\kandicut` |
| macOS | `~/Library/Application Support/kandicut` |
| Linux | `~/.config/kandicut` |

Coming from **MNL VODs** (2.1.0 or older)? Your settings, saved sets and drafts are
copied over from its `mnl-vods` folder the first time KandiCUT starts, and your
settings become the *MNL* preset. The old folder stays as it was.

Check the *Upgrade notes* in the [changelog](../CHANGELOG.md) for anything to do
by hand.

## The App's Window

The menu is in the bar at the top. **Alt** opens it too.

| Key | Does |
| --- | --- |
| Ctrl+Q (Mac: Cmd+Q) | Quit. It asks first when something is still running |

Text too small or too big? **Settings → Colors & Layout → Display Size** has three sizes.

## App or Browser Version?

They're the same program with the same settings, so you can switch any time.
Only one runs at a time: if the browser version is already open, the app shows
that one.

| | App | Browser version |
| --- | --- | --- |
| Opens in | its own window | your browser, next to a console or terminal window |
| Closing it during a capture | asks first | closing the page is fine; closing the console window stops it |
| Computer going to sleep | kept awake during captures and jobs | up to your computer's settings |
| Inside | Electron, streamlink, yt-dlp, ffmpeg | Node.js, streamlink, yt-dlp, ffmpeg (a smaller download) |

To use the browser version, download the file with `browser-version` in its name
and unpack it. You get a folder called `kandicut-browser-version`.

| System | Start | Desktop shortcut |
| --- | --- | --- |
| Windows | double-click `start.cmd` | double-click `Make Desktop Shortcut.cmd` |
| macOS | run `xattr -dr com.apple.quarantine` on the folder once, then double-click `KandiCUT.command` | run `./make-shortcut.sh` in the folder |
| Linux | run `./start.sh` in the folder | run `./make-shortcut.sh` in the folder |

The page opens at http://localhost:4545. On Linux, if the desktop icon doesn't
start, right-click it and choose **Allow Launching**. **Browse…** needs `zenity`
or `kdialog` there; most desktops have one.

## Running It From Git Instead

A copy from Git is the browser version. It uses the programs on your computer and
keeps its settings in its own `data/` folder. Install [Node.js](https://nodejs.org) 22 or newer,
[streamlink](https://streamlink.github.io), [yt-dlp](https://github.com/yt-dlp/yt-dlp) and a **full** ffmpeg build with
libx264 (Windows: [gyan.dev](https://www.gyan.dev/ffmpeg/builds/); macOS:
`brew install node streamlink yt-dlp ffmpeg`; Linux: your package manager, and
`pipx install streamlink` and `pipx install "yt-dlp[default]"`). Then:

```bash
git clone https://github.com/ChampsDJ/kandicut.git
cd kandicut
npm run shortcut   # desktop shortcut
npm start          # or start it from here
```

To update, close the app, run `git pull` and start it again. To move from Git
to a download, copy what's in `data/` to the folder in the table above.
