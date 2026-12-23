# Troubleshooting

- **"Another program is using port 4545":** something else on your computer has
  the app's address, maybe the old MNL VODs. Close it, or start the app with the `PORT` environment
  variable set to another number.
- **The page doesn't open (browser version):** make sure the KandiCUT console or terminal window
  is open (from the Windows shortcut it starts minimized). Closing it stops the
  app. If the app is already running, the shortcut just opens the page again.
  To start it without the shortcut, run `start.cmd` or `./start.sh`.
- **macOS says it can't be opened or is damaged:** do step 3 of
  [Install](install.md#install).
- **The stream was away for more than 3 minutes:** the capture has ended. Start a
  new one with another name, like `Neon Picnic Day 2b`, so the first part isn't replaced.
- **Captures stop working after Twitch or YouTube changes something:** you may need a newer
  streamlink or yt-dlp. Press **Check for Updates** in **Settings → Tools**.
- **No notifications:** press **Try One** in Settings. If nothing appears, your system hides them: look at its
  notification settings, and at Do Not Disturb or Focus.
- **The watch list says anything other than "Not live":** that's what streamlink or yt-dlp answered. The app
  keeps trying every minute.
- **YouTube says "Sign in to confirm you're not a bot":** YouTube is blocking your internet
  address for a while. Try later. The app can't sign in.
- **A tool is "Not found on this computer":** check **Settings → Tools**
  and press **Check Again**. On macOS and Linux the app also looks in the usual
  Homebrew, pipx and snap folders. Some apps install a cut-down ffmpeg and put
  it first on PATH. The app spots that and switches to a full build it finds
  elsewhere, and tells you when it does.
- **A folder called `.kandicut-download-…` in the Recordings Folder:** a download that was cut
  short, because the computer or the app stopped in the middle of it. When nothing is
  downloading, you can delete it.
- **Browse… doesn't open (browser version on Linux):** install `zenity` or `kdialog`, or type the
  path.
- **The video doesn't play in the cutter (browser version):** the browser has no H.264 support,
  as in some Linux Chromium builds. Use the app or Chrome, or install your system's
  media codecs. Exporting works either way.
- **The Episode Page tab is gone:** it's part of the *MNL* preset. Pick that in the
  **Preset** menu at the top right.
- **"Already exists" when exporting:** the set is already in the Exports
  Folder. Export again and choose **Export and Replace**, or delete it on
  the Files tab.
- **A cut is in the wrong place:** drag the edge on the zoomed timeline, or use **⤒ Merge Up**
  to undo the cut.
- **Publish refuses:** press **Write Files** again so the files match the
  form. If you edited the site's README or the previous episode yourself,
  commit those first.

Still stuck? [Open an issue](https://github.com/ChampsDJ/kandicut/issues).
