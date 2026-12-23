# Cut and export sets

This is the **Cut Sets** tab.

Pick the **Source Video** and check the **Event Name**. The first time you open a
recording, the app analyzes its audio in the background, which takes a
minute or two for a full show.

## The player and timelines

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
| 8 | **Whole Show** | The full recording: each set is a bead on the string, and the small beads below show how loud it is. White lines are dings. Click to jump. |
| 9 | **Zoom** | How much the timeline below shows: 2, 10 or 30 minutes. |
| 10 | **Zoomed Timeline** | Close up around the playhead. Drag a set's edge to move a cut. |

Every set is a bead on the string, in its own color. The beads below light up as high
as the show is loud. Talk between sets is quieter than the music, so the changeovers
stand out.

### Keyboard shortcuts

These work when you're not typing in a box.

| Key | Does |
| --- | --- |
| Space | Play / pause |
| ← / → | Back / forward 5 s (Shift: 10 s, Alt or Option: 1 s) |
| ↑ / ↓ | Forward / back 1 minute |
| N | New set at the playhead |
| I / O | Move the selected set's start / end to the playhead |
| Enter / Esc | Leave a text box |

## Making sets

![Cut Sets: one set](../docs/images/cut-set.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **New Set Here** | New set at the playhead (N). The set before it ends there. |
| 2 | **Artist** | Type the name. The file name fills itself in. |
| 3 | **Export** | Untick to leave this set out of the export. |
| 4 | **Merge Up** | Removes this cut: the set joins the one above. |
| 5 | **Delete Set** | Removes the set (not any file). |
| 6 | **Start** | When the set starts. Type a time to change it. |
| 7 | **Use Playhead** | Moves the start to where you are (I). The End row has the same, with O. |
| 8 | **Go** | Jumps to the start to listen. (End's Go jumps to 10 s before the end.) |
| 9 | **End** | When the set ends. Back-to-back sets share this time. |
| 10 | **File Name** | Automatic from the artist and event. Edit it if you like (↺ Auto puts it back). |

- **Fastest: Suggest Sets From Dings** (below), for shows with a set-change sound. It
  makes every set at once.
- **By hand:** play to where an artist starts and press **N** (or **+ New Set
  Here**). The new set starts there, and the previous set ends there.
- Type each **Artist**: `Crux` → `Crux - Neon Picnic Day 1.mp4`.
- **Drag** a set's edge on the zoomed timeline to move it. Back-to-back sets
  move together, so no gap opens up.
- Warnings appear under the sets for overlaps, gaps, two sets with the same
  file name, waiting-room music in the first set, and a last set that runs
  past the end screen.

## The Ding List and exporting

![Cut Sets: The Ding List and exporting](../docs/images/cut-dings.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Suggest Sets From Dings** | Makes all the sets at once from the loud dings, the show start and the end screen. |
| 2 | **Found** | How many loud and quiet dings the analysis found. |
| 3 | **Quiet Dings** | Also list the quiet dings. |
| 4 | **Show Start** | Where the waiting-room music ends. Listen, or use it as the first set's start. |
| 5 | **Show End** | Where the audio stops for the end screen. Listen, or use it as the last set's end. |
| 6 | **Listen** | Plays from 8 s before the ding. |
| 7 | **+ Cut Here** | Starts a set just after the ding (greyed out once a set starts there). |
| 8 | **Saved To** | The Exports Folder. **Change Exports Folder** picks another one. |
| 9 | **Export All Sets** | Shows a summary, then runs one ffmpeg job per set. |
| 10 | **Copy Commands** | The ffmpeg commands, to run by hand (in Command Prompt on Windows). |

- Some hosts play the same short sound at each set change. Turn on **Listen for a
  set-change sound** in Settings and give its pitch, and the app finds them all.
  Without it, this part only shows where the show starts and ends.
- **Suggest Sets From Dings** makes one set per gap between loud dings, cut 2.5 s after each one. The
  first set starts at the show start and the last one ends at the end
  screen. It keeps any names you'd already typed.
- Not every loud ding is a set change: the host's other alerts can sound the
  same. **Listen** before you trust a cut, and use **⤒ Merge Up** to undo a
  wrong one.
- Sets keep the stream's original quality and take seconds each to export.

### Export

**Export All Sets** shows what it's about to do first:

![Export All Sets: the check before it starts](../docs/images/export-dialog.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **The Sets** | Every set that will be exported, with its file name and length. |
| 2 | **Where** | The folder they go in. |
| 3 | **Export** | Starts the jobs. (Says Export and Replace if some already exist.) |

- Each set is written as `name.mp4.tmp` and renamed when it's done, so
  a sync app like MEGA never uploads a half-written set. A cancelled or
  failed set leaves nothing behind.
- Re-exporting a set that already exists asks before replacing it.

Your sets save automatically as you work, so you can close the app and pick
up later.

## The right folder

Sets go exactly in the **Exports Folder** shown above the button. **Change Exports
Folder** picks another one, or makes a new one. With the *MNL* preset the app warns you
when the folder doesn't look like the one for the Vol you're cutting.

Next: [Files and jobs](files-and-jobs.md)
