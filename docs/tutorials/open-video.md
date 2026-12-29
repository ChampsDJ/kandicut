# Open a Video You Already Have

For a show that's already on your computer: from a camera, a screen recording, or a download.

The quickest way: drag the file onto KandiCUT's window. Or press **Open Video** on the **Source** screen, or **Open a Video** on an empty **Cut Sets**.

![Open Video](../images/open-video.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Video** | The file you want to cut. You can paste its path too. |
| 2 | **Browse…** | Pick it in a window. |
| 3 | **What It Is** | Its picture and length, once it was read. |
| 4 | **Event Name** | Filled in from the file. It's in the sets' file names. |
| 5 | **What Happens** | Whether it opens right away, or a copy is made first. |
| 6 | **Open in Cut Sets** | Goes on to Cut Sets as soon as the video is ready. |

1. Press **Browse…** and choose the video, or paste its path.
2. Check the **Event Name**.
3. Press **Open in Cut Sets**, and [cut it](cut-sets.md) like a recording.

It takes `.mp4`, `.m4v`, `.mov`, `.mkv`, `.webm`, `.ts`, `.m2ts`, `.mts`, `.mpg`, `.mpeg`, `.avi`, `.wmv`
and `.flv`.

## What Happens to Your File

Nothing. KandiCUT only reads it, and it stays where it is. It's listed with your recordings under its
new name:

- **On the same disk as your Recordings Folder,** most `.mp4` files open right away and take no extra
  room. It's one file with two names, so deleting it in Files doesn't delete yours. The room
  on the disk only comes back once both are gone.
- **On another disk, or in another kind of file,** it's copied to your Recordings Folder in the same
  quality. That's a working copy: when you press **Close Video**, KandiCUT offers to delete it. Your original and your sets stay, and the sets
  come back when you open it again with the same event name.
- **A kind that can't be played in the app,** like ProRes from a camera, is made into H.264 first.
  Sets exported as *Original* then have the quality of that copy.

The window shows how far a copy is. It never replaces a recording: if the name is taken, type
another **Event Name**.

Videos from the internet go on [Source](capture.md#youtube-and-finished-videos).

Next: [Cut and Export Sets](cut-sets.md)
