# Add-Ons

Most people never need one. An add-on gives KandiCUT something extra for **one show**: a preset with everything filled in,
and if the show needs it, a tab, a button or a folder of its own. KandiCUT comes with none, and never gets one by itself.

If you only want other folders, links or file names, make a [preset](settings.md#presets) instead. That takes a minute and no code.

> **An add-on is a program.** It can do everything KandiCUT can, with your files too. Only use one from somebody you trust.

## Add One

An add-on is a folder with a file called `addon.mjs` in it.

1. Close KandiCUT.
2. Open the `addons` folder inside KandiCUT:

   | System | Where it is |
   | --- | --- |
   | Windows | `KandiCUT\addons` |
   | macOS | right-click **KandiCUT** in Applications → **Show Package Contents**, then `Contents/Resources/addons` |
   | Linux | `kandicut-app/addons` |

3. Put the add-on's folder in it, so you get `addons/neon-picnic/addon.mjs`. If it came as a .zip, unpack it first, and
   check that there isn't a second folder in between.
4. Open KandiCUT and choose the add-on's preset in the **Preset** menu at the top right.
5. Look at the folders in [Settings](settings.md#folders). Unless the add-on sets its own, they're the ones you were using.

What the add-on brings only shows while its preset is in use. With *Any Show*, KandiCUT looks as it always does.

You can have several add-ons, each in its own folder. They stay when KandiCUT updates itself, and come along when you copy its folder. If you
[update by hand](install.md#by-hand), copy the `addons` folder over yourself.

## Take One Out

Close KandiCUT, take the add-on's folder out of `addons`, and open KandiCUT again. Its preset stays, with your settings, and works like any other. You can
delete it in Settings now, or put the add-on back later and go on where you were.

## Make Your Own

You need a text editor. A preset takes a few lines, and a tab a little JavaScript.

### 1. A Preset for a Festival

Make a folder in `addons`. Its name can only have small letters, digits and `-`, like `neon-picnic`. Put a file called `addon.mjs` in it:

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

1. [Take the add-on out](#take-one-out), open KandiCUT and delete the preset in **Settings → Presets**.
2. Close KandiCUT, put the add-on back, and open it again.

### 4. Share It

Zip the whole folder, like `neon-picnic`, and send people this page. Don't put passwords or anything private in it: whoever gets it can read it all.

## When It Doesn't Work

An add-on with a mistake in it is turned off, and KandiCUT works without it. A message says why:

| It says | What to do |
| --- | --- |
| *it's made for another version of KandiCUT* | Get a newer add-on. If it's your own, look at the `api` line. |
| *it has no preset* | `preset` needs a `name` and `settings`. |
| *there's already a preset called …* | Another add-on has that name, or it's called *Any Show*. Choose another one. |
| *the setting … is somebody else's* | Its extra folder has the name of another setting. Choose another one. |
| something else | Usually a typing mistake in the code, like a missing comma or quote. |

**Nothing happens at all?** Then KandiCUT didn't find it. Check that `addon.mjs` is directly in the add-on's folder, that the folder's name has no
capitals or spaces, and that you closed KandiCUT completely and opened it again.

[All tutorials](README.md)
