# The Episode Page

Only for the *MNL* preset. It writes the episode's page for
[edcmnl-site](https://github.com/ChampsDJ/edcmnl-site) in the site's own format. It
needs your own copy of that site, with `npm install` run once in it; choose it as
the **Website Folder** in Settings.

![Episode Page](../docs/images/episode.png)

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
| 11 | **Profile Link** | Filled in from the newest past episode the DJ played. Then it has a green ✓; point at it to see which one. |
| 12 | **MEGA Link** | Paste the set's MEGA link. |
| 13 | **More Links** | SoundCloud, Mixcloud or YouTube. |
| 14 | **Group · Move · Remove** | **Group** lists a group's artists; ↑ ↓ reorder; ✕ removes. |
| 15 | **Preview Files** | Every file it will write or change, before it does. |
| 16 | **Write Files** | Writes the page and cover, links the previous episode, updates the README. |
| 17 | **Build & Check Links** | Runs the site build and its link checker. |
| 18 | **Publish** | Commits only those files and pushes, after you confirm. |

1. It opens on the next Vol the site doesn't have yet. Check the air date
   and the next show date.
2. **Load From Cut Sets** brings in the DJ names in set order. If the page is on another Vol
   than the recording you're cutting, it offers to switch. Each DJ's
   profile link and spelling come from the newest past episode they played.
   b2b sets get one link per artist; for other group names, press **Group** and
   list the artists.
3. Paste each set's **MEGA link** (the page counts how many are still missing), and add any SoundCloud, Mixcloud or
   YouTube links.
4. Pick the **cover** flyer. The excerpt and intro write themselves from the
   month and edition until you edit them.
5. **Preview Files** shows every file it will write or change.
6. Now the three **Publish** steps. The next one is always lit. **Write Files** does three things:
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
