# Cut and Export Sets

This is the **Cut Sets** tab.

Pick the **Source Video** and check the **Event Name**. The first time you open a
recording, the app analyzes its audio in the background, which takes a
minute or two for a full show.

## The Player and Timelines

![Cut Sets: the player and timelines](../docs/images/cut-player.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Source Video** | Which recording to cut. |
| 2 | **Event Name** | Filled in from the recording. It's in the sets' file names. |
| 3 | **Jump** | Back or forward 1 minute, 10 seconds or 1 second. |
| 4 | **Play** | Play / pause (Space). |
| 5 | **Time** | Where you are. Type a time like `1:23:45` and press Enter to jump there. |
| 6 | **Speed** | 1× to 8×. |
| 7 | **Volume** | Preview volume (doesn't change the export). |
| 8 | **Whole Show** | The full recording: each set is a bead on the string, and the small beads below show how loud it is. Click to jump. |
| 9 | **Zoom** | How much the timeline below shows: 2, 10 or 30 minutes. |
| 10 | **Zoomed Timeline** | Close up around the playhead. Drag a set's edge to move a cut. |

Every set is a bead on the string, in its own color. The beads below light up as high
as the show is loud. Talk between sets is quieter than the music, so the changeovers
stand out.

### Keyboard Shortcuts

These work when you're not typing in a box.

| Key | Does |
| --- | --- |
| Space | Play / pause |
| ← / → | Back / forward 5 s (Shift: 10 s, Alt or Option: 1 s) |
| ↑ / ↓ | Forward / back 1 minute |
| N | New set at the playhead |
| I / O | Move the selected set's start / end to the playhead |
| Enter / Esc | Leave a text box |

## Making Sets

![Cut Sets: one set](../docs/images/cut-set.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **New Set Here** | New set at the playhead (N). The set before it ends there. |
| 2 | **Paste Set Times** | Makes all the sets from a lineup with times. |
| 3 | **Artist** | Type the name. The file name fills itself in. |
| 4 | **Export** | Untick to leave this set out of the export. |
| 5 | **Merge Up** | Removes this cut: the set joins the one above. |
| 6 | **Delete Set** | Removes the set (not any file). |
| 7 | **Start** | When the set starts. Type a time to change it. |
| 8 | **Use Playhead** | Moves the start to where you are (I). The End row has the same, with O. |
| 9 | **Go** | Jumps to the start to listen. (End's Go jumps to 10 s before the end.) |
| 10 | **End** | When the set ends. Back-to-back sets share this time. |
| 11 | **File Name** | Automatic from the artist and event. Edit it if you like (↺ Auto puts it back). |

- Play to where an artist starts and press **N** (or **+ New Set Here**). The new set
  starts there, and the previous set ends there. The beads show where to look: they're low
  where the music stops between two sets.
- Type each **Artist**: `Crux` → `Crux - Neon Picnic Day 1.mp4`.
- **Drag** a set's edge on the zoomed timeline to move it. Back-to-back sets
  move together, so no gap opens up.
- Warnings appear under the sets for overlaps, gaps, two sets with the same
  file name, waiting-room music in the first set, and a last set that runs
  past the end screen.

## Paste Set Times

Festivals post their set times. **Paste Set Times** turns them into sets, with the artists' names.

![Paste Set Times](../docs/images/lineup.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **The Lineup** | Paste it as you found it. A line needs a time and a name. |
| 2 | **The Recording Started** | The app remembers this for everything it records. For other videos it guesses. |
| 3 | **The Times Are In** | The time zone of the show. |
| 4 | **The Sets** | Where each one is in the recording, before anything changes. |
| 5 | **Make the Sets** | Replaces the sets you have now, if there are any. |

- It reads the usual ways to write a lineup: `8:00 PM - 9:00 PM Crux`, `Crux 20:00`, or the name
  and the time on lines of their own. A set without an end time lasts until the next one.
- Paste several stages at once, each under its name. **Stage** then picks the one you recorded.
- Sets past midnight are fine, and so is a stream that dropped: the app knows when it was away.
- Recordings from before 3.3 and downloaded videos may not have a start time, so the app guesses
  from the file. Check that one.
- Artists rarely start on the minute. Use the timeline to put each cut in the right spot.

## Exporting

![Cut Sets: exporting](../docs/images/cut-export.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Change Format** | What the sets are exported as. *Original* keeps the quality of the stream. |
| 2 | **Saved To** | The Exports Folder. **Change Exports Folder** picks another one. |
| 3 | **Export All Sets** | Shows a summary, then runs one ffmpeg job per set. |
| 4 | **Copy Commands** | The ffmpeg commands, to run by hand (in Command Prompt on Windows). |

Sets keep the stream's original quality and take seconds each to export, unless you choose
[another format](#export-formats).

**Export All Sets** shows what it's about to do first:

![Export All Sets: the check before it starts](../docs/images/export-dialog.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **The Sets** | Every set that will be exported, with its file name and length. |
| 2 | **Where** | The format, and the folder they go in. |
| 3 | **Export** | Starts the jobs. (Says Export and Replace if some already exist.) |

- Each set is written as `name.mp4.tmp` and renamed when it's done, so
  a sync app like MEGA never uploads a half-written set. A canceled or
  failed set leaves nothing behind.
- Re-exporting a set that already exists asks before replacing it.

## Export Formats

**Change Format** has the choices, with what each is for.

![Export Format](../docs/images/format.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Video** | *Original* copies the stream as it is. The others make a new video, for older or newer devices. |
| 2 | **For a Video Editor** | Very large files that edit smoothly. |
| 3 | **Only the Sound** | For a phone, a podcast or a music program. |
| 4 | **Size and Time** | About how large your sets get together, and how long it takes. |
| 5 | **Size** | Smaller, if you like. Never larger than the recording. |
| 6 | **Frames per Second** | Fewer make smaller files. |
| 7 | **Quality** | Good is fine for nearly everything. *Fit a File Size…* aims at a number of MB per set. |
| 8 | **Graphics Card** | Much faster. Only there when yours can do the format. |
| 9 | **Use This Format** | Saves it with the preset. The file names get the right ending. |

- **Original** is the default: the same quality, in seconds.
- **H.264** plays everywhere. **H.265** and **AV1** make smaller files for newer devices, and take longer.
- **ProRes** and **DNxHR** are for a video editor. An hour can be more than 100 GB.
- **AAC** copies the sound as it was streamed. **MP3** and **Opus** are made from it, so they're never
  better than AAC. **FLAC** and **WAV** keep it exactly, in larger files.
- Everything that's made anew is cut exactly where you set it.
- The sizes are estimates: dark and still shows get smaller, busy ones larger.
- **Custom** takes your own ffmpeg options, like `-c:v libx264 -crf 20 -c:a copy`. Only options for
  the picture, the sound and their quality work. The input, the times and the file name are added
  for you.
- With no graphics card that can do it, the choice isn't there and the processor does the work.
- The format is saved in the [preset](settings.md#presets).

## Your Work Is Saved

Your sets save automatically as you work, so you can close the app and pick
up later.

## The Right Folder

Sets go exactly in the **Exports Folder** shown above the button. **Change Exports
Folder** picks another one, or makes a new one. With the *MNL* preset the app warns you
when the folder doesn't look like the one for the Vol you're cutting.

Next: [Files and Jobs](files-and-jobs.md)
