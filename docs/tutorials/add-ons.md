# Add-Ons

An add-on gives KandiCUT something extra for **one show**: a preset with everything filled in, and pages, buttons or folders of its
own. For a festival that's a [Timetable](#the-timetable): every stage with its sets, so you choose who you want and record just that.

If you only want other folders, links or file names, make a [preset](settings.md#presets) instead. That takes a minute and no code.

> **An add-on is a program.** It can do everything KandiCUT can, with your files too. Only use one from somebody you trust.

## Get One

It's all in **Settings**, under **Add-Ons**. They don't come with KandiCUT: you only get the ones you want.

![Settings → Add-Ons](../images/add-ons.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Your Add-Ons** | Each with how it is: in use with its preset, off, waiting for a restart, or why it doesn't work. |
| 2 | **On** | Turns it off without removing it. |
| 3 | **Remove** | Deletes its files after you confirm. Its preset and your settings stay. |
| 4 | **Add an Add-On** | Choose the .zip you got, or its folder. |
| 5 | **Restart Now** | Shows after a change, because add-ons are read when KandiCUT starts. |
| 6 | **Get** | Downloads that add-on. With a newer version of one you have, it says **Update**. |
| 7 | **Read the Guide on GitHub** | This page, with how to make your own. |

1. Press **Get** next to one under **Available Add-Ons**. The list comes from KandiCUT's page on GitHub, so this needs the internet.
2. Press **Restart Now**. If something is being recorded or exported, let that finish first.
3. Choose the add-on's preset with the **Preset** button at the bottom left.
4. Look at the folders in [Settings](settings.md#folders). Unless the add-on sets its own, they're the ones you were using.

What the add-on brings only shows while its preset is in use. With *Any Show*, KandiCUT looks as it always does.

You can have several add-ons. They stay when KandiCUT updates itself, and come along when you copy its folder. When there's a newer
version of one you got here, the list has **Update** next to it.

### From a File

For an add-on from somebody else, or one you downloaded [in your browser](https://github.com/ChampsDJ/kandicut/releases/tag/add-ons):

1. Press **+ Add an Add-On…** and choose the .zip you got. If it's unpacked already, choose its folder.
2. Check its name and press **Add**. Nothing of it runs before that.
3. Press **Restart Now**, and choose its preset.

For a newer version, do the same: KandiCUT asks before it replaces the old one.

## The Timetable

An add-on for a festival has this page. Every stage is a string, and every set a bead on it.

![Timetable](../images/timetable.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Day** | Every day has its own sets. What you chose stays when you look at another one. |
| 2 | **Stage** | Click it for all of its sets. Green means that KandiCUT has the link of its stream. |
| 3 | **Set** | Click the ones you want. |
| 4 | **Clock** | The festival's time, or yours. Only there when they differ. |
| 5 | **Find Streams** | Looks at the festival's channel for the stream of each stage. |
| 6 | **Change Set Times** | All of them as text. |
| 7 | **What You Get** | One recording per stage, and about how large they get. |
| 8 | **Set Up in Source** | Fills in a frame for each stage, with its link, start and stop. |

1. Click the sets you want, or a stage for all of it. The bottom says how many recordings that makes, and about how large they get.
2. Press **Find Streams** when the festival's streams are announced. Many festivals make a new link for every stage and every day, so this
   is something for the day itself. KandiCUT looks at the channel, and goes by the titles. Check them, and choose what it couldn't tell.
3. Press **Set Up in Source**. Every stage gets a frame with its name, link, start and stop: 5 minutes before the first set you chose,
   until 15 minutes after the last.
4. Press **Schedule All** there, or **Start All** when nothing is scheduled.

Leave KandiCUT open. It's one recording per stage, also when there's a set in between that you didn't choose.

Afterward, open a recording in [Cut Sets](cut-sets.md#paste-set-times) and press **Paste Set Times**: the set times of that stage and day are in it already.

**Change Set Times** shows all the times as text, for a change or for next year:

```
2027-07-02 Friday
Main Stage
18:00-19:00 Marlow's
23:15-00:45 Sable & Finch
Forest Stage
18:30 Mossy
```

A line with a date begins a day, then comes the name of a stage, and under it the sets. Times are the festival's, from 0:00 to 24:00, and before 9 in the
morning they belong to the night of the day before. Without an end, a set lasts until the next one. Your times are kept when the add-on is updated. **Back to
the Add-On's** undoes them.

## Turn One Off or Take It Out

Turn off **On** to keep an add-on without using it, or press ✕ to remove it. Both need a restart. Its preset stays, with your settings, and works like
any other. You can delete it in Settings then, or bring the add-on back later and go on where you were.

## By Hand

An add-on is just a folder with a file called `addon.mjs` in it. Close KandiCUT, and put that folder in `addons` inside KandiCUT, so you get
`addons/neon-picnic/addon.mjs`:

| System | Where `addons` is |
| --- | --- |
| Windows | `KandiCUT\addons` |
| macOS | right-click **KandiCUT** in Applications → **Show Package Contents**, then `Contents/Resources/addons` |
| Linux | `kandicut-app/addons` |

If you [update by hand](install.md#by-hand), copy the `addons` folder over yourself.

## Make Your Own

You need a text editor. A festival takes two text files, and a page of your own a little JavaScript.

### 1. A Festival

Make a folder in [`addons`](#by-hand), or anywhere and add it in Settings. Its name can only have small letters, digits and `-`, like `neon-picnic`.
Put a file called `addon.mjs` in it:

```js
export const api = 1;

export const preset = {
  name: 'Neon Picnic',
  settings: {
    timeZone: 'America/New_York',
    captureName: '{event}',
    setTemplate: '{artist} - {event}.mp4',
  },
};

export const festival = {
  name: 'Neon Picnic',
  channel: 'https://www.youtube.com/@neonpicnic',
  stages: {
    'Forest Stage': { words: ['The Woods'] },
    'Beach': { url: 'https://www.twitch.tv/neonpicnicbeach' },
  },
};
```

Next to it goes `timetable.txt`, with the set times [as above](#the-timetable).

Close KandiCUT and open it again, and choose *Neon Picnic* with the **Preset** button. The **Timetable** is there.

| Line | What it is |
| --- | --- |
| `api` | Which version of the add-on rules it's made for. That's `1`. |
| `preset` | Its `name`, which no other add-on can have, and `settings`. |
| `timeZone` | The time zone of the festival. Its set times are always in this one. |
| `captureName`, `setTemplate` | The [file names](settings.md#file-names) of recordings and sets. |
| `channel` | Where **Find Streams** looks: a YouTube channel. Leave it out if every stage has a link. |
| `stages` | Only for stages that need something: `words` are other ways a title may write its name, and `url` is a link that's the same every day. |
| `about` | A line about it, shown above the timetable. |
| `source` | A link to where the set times are from. It's shown under the timetable. |

What you leave out of `settings` can be chosen in KandiCUT as usual.

**For a show without set times,** leave out `festival` and put the streams in `settings`:

```js
streams: [
  { stage: 'Main Stage', url: 'https://www.twitch.tv/neonpicnic' },
  { stage: 'Beach', url: 'https://www.youtube.com/@neonpicnic', tool: 'yt-dlp' },
],
```

That's up to 20, each with a name and a link. YouTube links need `tool: 'yt-dlp'`.

### 2. A Page of Its Own

Make a folder called `public` next to `addon.mjs`, with two files. This is `page.js`:

```js
export function start(kit) {
  kit.addTab({
    view: 'picnic-info',
    label: 'Festival Info',
    html: `
      <div class="panel">
        <h2>Neon Picnic</h2>
        <p>Gates open at 2 PM. The Forest stage starts an hour later.</p>
        <p id="picnic-count"></p>
      </div>`,
  });
  return {
    show() {
      const { files } = kit.getState();
      document.querySelector('#picnic-count').textContent = `Files in the Recordings Folder: ${files.length}`;
    },
  };
}
```

And this is `page.css`, with the color of its icon:

```css
.rail [data-view="picnic-info"] { --b: #b3a3e4; }
```

The icon can be your own as well: give `addTab` an `icon`, drawn on 32 by 32. `bead` makes a pony bead (its middle, width and height), and everything else is lines:

```js
icon: (bead) => `<path d="M4 26h24M9 26V15h14v11"/>${bead(16, 9, 10)}`,
```

Open KandiCUT again: **Festival Info** is on the left, with the other screens. `show()` runs each time somebody opens it.

For a festival, a page can show its sets in another way: all the headliners, say. This is a `page.js` with the last set of every stage. A click chooses it in the Timetable too:

```js
export function start(kit) {
  kit.addTab({
    view: 'picnic-last',
    label: 'Last Sets',
    full: true,
    html: '<div class="addon-page"><div class="head"><h2>Last Sets</h2></div><div id="picnic-last"></div></div>',
  });
  return {
    async show() {
      const { days } = await kit.festival.read();
      document.querySelector('#picnic-last').innerHTML = days.map((day) => `<h3>${day.label}</h3>`
        + day.stages.map((stage) => kit.festival.bead(day, stage, stage.sets.at(-1))).join('')).join('');
    },
  };
}
```

An add-on can also have its own buttons, a folder in Settings, and code that runs outside the window. [How It Works](../how-it-works.md#add-ons) lists
everything it can use. Two small examples are in our tests: [the festival](../../test/fixtures/festival/addon.mjs) from above, and
[a show with a page, a folder and a route](../../test/fixtures/addon/addon.mjs).

### 3. Change It Later

Changes to a page or to `timetable.txt` are there the next time you open KandiCUT. **The preset is different:** KandiCUT copies it into your settings the first time, and
from then on your copy counts. That way an add-on never undoes what you chose. To start again from what's in `addon.mjs`:

1. [Turn the add-on off](#turn-one-off-or-take-it-out), restart, and delete the preset in **Settings → Presets**.
2. Turn it on again, and restart.

### 4. Share It

Zip the whole folder, like `neon-picnic`, and send people the .zip and this page. Don't put passwords or anything private in it: whoever gets it can read it all.

## When It Doesn't Work

An add-on with a mistake in it doesn't run, and KandiCUT works without it. A message says why, and so does the list in Settings:

| It says | What to do |
| --- | --- |
| *it's made for another version of KandiCUT* | Get a newer add-on. If it's your own, look at the `api` line. |
| *it has no preset* | `preset` needs a `name` and `settings`. |
| *its festival has no name* | `festival` needs a `name`. |
| *there's already a preset called …* | Another add-on has that name, or it's called *Any Show*. Choose another one. |
| *the setting … is somebody else's* | Its extra folder has the name of another setting. Choose another one. |
| something else | Usually a typing mistake in the code, like a missing comma or quote. |

**It isn't in the list?** If you put it there by hand, check that `addon.mjs` is directly in the add-on's folder, that the folder's name has no
capitals or spaces, and that you closed KandiCUT completely and opened it again.

[All tutorials](README.md)
