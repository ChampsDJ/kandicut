# Troubleshooting

- **"Another program is using port 4545":** something else on your computer has
  the app's address, maybe a version from before 3.0. Close it, or start the app with the `PORT` environment
  variable set to another number.
- **It takes long to open the first time:** that happens when the app is on a hard disk, and can take 20 seconds or more after
  the computer was turned on. On Windows a splash screen shows that it's loading. Close KandiCUT and move its folder to an SSD, often drive C:. Your settings, recordings and sets stay
  where they are. If you made a desktop shortcut, make it again: **File → Make Desktop Shortcut**.
- **KandiCUT can't update itself:** the message says why. If it isn't allowed to change the folder it's in, move
  the app somewhere of your own, like your home folder, or [update by hand](install.md#by-hand). If files of
  yours are in the app's folder, move them out first: an update replaces that folder.
- **"The update didn't work, so you still have…":** the old version was put back and works as before. Try again, or
  update by hand.
- **A folder called `.kandicut-update-…` next to the app:** what an update was prepared in. It goes away by
  itself, at the latest a while after the next start.
- **macOS says it can't be opened or is damaged:** do step 3 of
  [Install](install.md#install).
- **The stream was away for more than 3 minutes:** the capture has ended. Start a
  new one with another name, like `Neon Picnic Day 2b`, so the first part isn't replaced.
- **Captures stop working after Twitch or YouTube changes something:** press
  **Get Fixes** in the message, or in **Settings → Updates**. A stream that's still waiting goes on with the newer one by itself.
- **The watch list says anything other than "Not live":** that's what streamlink or yt-dlp answered. The app
  keeps trying.
- **YouTube says "Sign in to confirm you're not a bot":** YouTube is blocking your internet
  address for a while. KandiCUT then asks less and goes on by itself. If it stays that way, try later. The app can't sign in.
- **"streamlink isn't working", or ffmpeg, ffprobe or yt-dlp:** they come with the app, so a virus scanner may have
  blocked or removed one. Allow it there and press **Check Again** or restart the app, or download KandiCUT again.
- **The same, running from Git:** install them so they're on PATH, then press **Check Again**. On macOS and Linux the
  app also looks in the usual Homebrew, pipx and snap folders. If the first ffmpeg on PATH is a cut-down one, it
  switches to a full build it finds elsewhere, and tells you.
- **A folder called `.kandicut-download-…` in the Recordings Folder:** a download that was cut
  short, because the computer or the app stopped in the middle of it. When nothing is
  downloading, you can delete it.
- **Browse… doesn't open (running from Git on Linux):** install `zenity` or `kdialog`, or type the
  path.
- **A stream says it can't look whether it's live:** the frame has the reason. KandiCUT keeps trying, and there's a **Get Fixes** button when a
  newer streamlink or yt-dlp may help.
- **A recording isn't on Cut Sets:** it's still a `.ts`. Double-click it in **Files** to convert it.
- **The computer is full of `.ts` files:** once a recording is an `.mp4`, you can delete its `.ts` in **Files**.
- **The video doesn't play in the cutter (running from Git):** the browser has no H.264 support,
  as in some Linux Chromium builds. Use the app or Chrome, or install your system's
  media codecs. Exporting works either way.
- **"Already exists" when exporting:** the set is already in the Exports
  Folder. Export again and choose **Export and Replace**, or delete it in
  **Files**.
- **A cut is in the wrong place:** drag the edge in the lower timeline, or right-click the set and choose
  **Merge Up** to take the cut away.

Still stuck? Tell us with **Help → Report a Problem**: by **Email**, no account needed, or with a **GitHub Issue**.
It also has the versions you use, to copy into your message.
