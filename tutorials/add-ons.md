# Add-Ons

Most people never need one. An add-on gives KandiCUT something extra for **one show**: a preset with everything filled in,
and if the show needs it, a tab, a button or a folder of its own. KandiCUT comes with none, and never gets one by itself.

If you only want other folders, links or file names, make a [preset](settings.md#presets) instead. That takes a minute and no code.

> **An add-on is a program.** It can do everything KandiCUT can, with your files too. Only use one from somebody you trust.

## Add One

It's all in **Settings**, under **Add-Ons**.

![Settings → Add-Ons](../docs/images/add-ons.png)

| # | Control | What it does |
| --- | --- | --- |
| 1 | **Your Add-Ons** | Each with how it is: in use with its preset, off, waiting for a restart, or why it doesn't work. |
| 2 | **On** | Untick to turn it off without removing it. |
| 3 | **Remove** | Deletes its files after you confirm. Its preset and your settings stay. |
| 4 | **Add an Add-On** | Choose the .zip you got, or its folder. |
| 5 | **Restart Now** | Shows after a change, because add-ons are read when KandiCUT starts. |

1. Press **+ Add an Add-On…** and choose the .zip you got. If it's unpacked already, choose its folder.
2. Check its name and press **Add**. Nothing of it runs before that.
3. Press **Restart Now**. If something is being recorded or exported, let that finish first.
4. Choose the add-on's preset in the **Preset** menu at the top right.
5. Look at the folders in [Settings](settings.md#folders). Unless the add-on sets its own, they're the ones you were using.

What the add-on brings only shows while its preset is in use. With *Any Show*, KandiCUT looks as it always does.

You can have several add-ons. They stay when KandiCUT updates itself, and come along when you copy its folder. For a newer version of
one, add it the same way: KandiCUT asks before it replaces the old one.

## Turn One Off or Take It Out

Untick **On** to turn an add-on off, or press ✕ to remove it. Both need a restart. Its preset stays, with your settings, and works like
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

You need a text editor. A preset takes a few lines, and a tab a little JavaScript.

### 1. A Preset for a Festival

Make a folder in [`addons`](#by-hand), or anywhere and add it in Settings. Its name can only have small letters, digits and `-`, like `neon-picnic`. Put a file called `addon.mjs` in it:

```js
export const api = 1;

export const preset = {
  name: 'Neon Picnic',
  settings: {
    streams: [
      { stage: 'Main Stage', url: 'https://www.twitch.tv/neonpicnic' },
      { stage: 'Forest', url: 'https://www.twitch.tv/neonpicnicforest' },
      { stage: 'Beach', url: 'https://www.youtube.com/@neonpicnic', tool: 'yt-dlp' },
    ],
    timeZone: 'America/New_York',
    captureName: '{event}',
    setTemplate: '{artist} - {event}.mp4',
  },
};
```

Close KandiCUT and open it again, and choose *Neon Picnic* in the **Preset** menu. All three stages are filled in on the **Source** tab.

| Line | What it is |
| --- | --- |
| `api` | Which version of the add-on rules it's made for. That's `1`. |
| `name` | What the preset is called. No other add-on can have the same name. |
| `streams` | A name and a link for each stage, up to 20. YouTube links need `tool: 'yt-dlp'`. |
| `timeZone` | The time zone of the set times. |
| `captureName`, `setTemplate` | The [file names](settings.md#file-names) of recordings and sets. |

What you leave out of `settings` can be chosen in KandiCUT as usual.

### 2. A Tab of Its Own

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

And this is `page.css`, with the color of the tab's bead:

```css
.tabs [data-view="picnic-info"] { --b: #b3a3e4; }
```

Open KandiCUT again: **Festival Info** is next to the other tabs. `show()` runs each time somebody opens it.

An add-on can also have its own buttons, a folder in Settings, and code that runs outside the window. [How It Works](../docs/how-it-works.md#add-ons) lists
everything it can use, and
[the small example from our tests](https://github.com/ChampsDJ/kandicut/tree/main/test/fixtures/addon) has most of it.

### 3. Change It Later

Changes to a tab are there the next time you open KandiCUT. **The preset is different:** KandiCUT copies it into your settings the first time, and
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
| *there's already a preset called …* | Another add-on has that name, or it's called *Any Show*. Choose another one. |
| *the setting … is somebody else's* | Its extra folder has the name of another setting. Choose another one. |
| something else | Usually a typing mistake in the code, like a missing comma or quote. |

**It isn't in the list?** If you put it there by hand, check that `addon.mjs` is directly in the add-on's folder, that the folder's name has no
capitals or spaces, and that you closed KandiCUT completely and opened it again.

[All tutorials](README.md)
