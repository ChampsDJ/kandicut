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

   For a Mac with an Intel processor and Linux on ARM, 3.10 is the last version. It keeps working and doesn't look for newer ones, and
   its downloads stay on [its own page](https://github.com/ChampsDJ/kandicut/releases/tag/v3.10).
   [Get Fixes](settings.md#get-fixes) still gets it newer versions of streamlink, yt-dlp and ffmpeg.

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

![The first start](../images/first-start.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Recordings Folder** | Where whole streams are saved. Pick a drive with room: a few GB per hour. |
| 2 | **Exports Folder** | Where the sets you cut go. |
| 3 | **Save Folders** | And you're in. |

## Update

**From 3.4 on, KandiCUT updates itself.** It looks for a new version when it starts and every hour. If there is one,
**Update to …** shows next to the menu at the top. You can also look yourself: **Help → Check for Updates**, or **Check
for Updates** in [Settings](settings.md#kandicut-updates).

1. Click it to see what's new, and press **Update**. Nothing is downloaded before that.
2. It gets the right file for your computer and tries it. That takes a few minutes, and you can keep working.
3. KandiCUT closes and opens again as the new version. If you pressed **Hide**, it's installed when you
   close KandiCUT, or when you press **Restart to Update**.

Not now? **Later** asks again when you open KandiCUT the next time. **Never** skips this version, and only tells
you about the next one. You can still get it with **Help → Check for Updates**.

It never restarts during a capture, a job or while a capture is scheduled. If the new version doesn't
start on your computer, the old one comes back by itself. It needs about 1.5 GB of free room for a moment.

### By Hand

For 3.3.1 and older, for 3.8 and older on Windows and Linux, or when the app isn't allowed to change its own folder: close the app
(not during a capture or export), and replace its folder, or on a
Mac the app itself, with the one from the new release. Keep it in the same place
so your shortcut still works. On a Mac, do step 3 again.

Your settings and saved sets aren't in that folder, so they stay:

| System | Where they are |
| --- | --- |
| Windows | `%APPDATA%\kandicut` |
| macOS | `~/Library/Application Support/kandicut` |
| Linux | `~/.config/kandicut` |

Coming from 2.1.0 or older, when the app had another name? Your settings and saved sets are copied over
the first time KandiCUT starts, into the *Any Show* preset. Only the stream's link isn't, because that preset never saves one. The old settings folder stays as it was.

Check the *Upgrade notes* in the [changelog](../CHANGELOG.md) for anything to do
by hand.

## The App's Window

The menu is in the bar at the top. **Alt** opens it too.

| Key | Does |
| --- | --- |
| Ctrl+Q (Mac: Cmd+Q) | Quit. It asks first when something is still running |

Text too small or too big? **Settings → Colors & Layout → Display Size** has three sizes.

## If You Used the Browser Version

Up to 3.3.1 there was a second download, with `browser-version` in its name. There's only the app now. Close the
browser version, [install the app](#install), and everything is there: both use the same settings folder. Then
delete the old `kandicut-browser-version` folder, if you didn't put anything of your own in it, and its shortcut.

## Running It From Git Instead

For developers: a copy from Git runs in your browser. It uses the programs on your computer and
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

The page opens at http://localhost:4545.

To update, close the app, run `git pull` and start it again. To move from Git
to a download, copy what's in `data/` to the folder in the table above.
