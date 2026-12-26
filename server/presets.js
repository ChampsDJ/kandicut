// Presets: the settings that belong to one show, kept together under a name.
import { DEFAULT_EXTRAS } from '../public/js/extras.js';
import { DEFAULT_EXPORT } from '../public/js/formats.js';

export const PRESET_KEYS = ['channelUrl', 'streams', 'streamQuality', 'videoQuality', 'retrySeconds', 'outputDir', 'setsDir', 'captureName', 'setTemplate', 'exportAs', 'extras', 'watch', 'timeZone', 'autoRemux'];

/** What every preset records and exports in until something else is chosen. */
export const BEST = { streamQuality: 'best', videoQuality: 'best', exportAs: DEFAULT_EXPORT, extras: DEFAULT_EXTRAS, watch: { on: false, list: [] }, timeZone: '', autoRemux: false };

/** What a new preset starts with, whatever show was in use: nothing of that show comes along. */
export const FRESH = { channelUrl: '', streams: [], ...BEST, captureName: '{event}', setTemplate: '{artist} - {event}.mp4' };

/** The one that comes with the app. It's always on top and can't be deleted. */
export const DEFAULT_PRESET = 'Any Show';

/** What a new install has. */
export const builtInPresets = () => structuredClone([{ name: DEFAULT_PRESET, settings: { channelUrl: '', captureName: FRESH.captureName, setTemplate: FRESH.setTemplate } }]);

/**
 * Settings saved by version 2 or older, which only knew one show: they become the default preset's own, so everything
 * is the same after the update.
 */
export function fromVersion2(saved) {
  const { episodeFolder, ...cfg } = saved; // sets now go exactly in the Exports Folder
  const names = (t) => String(t).replaceAll('{ep}', '{number}').replaceAll('{slug}', '{artist_slug}').replaceAll('{name}', '{artist}');
  for (const key of ['captureName', 'setTemplate']) if (key in cfg) cfg[key] = names(cfg[key]);
  // Sets used to go in a folder inside this one (also when that setting isn't in the file: it was the default): have it checked before the next export.
  if (episodeFolder !== '' && cfg.setsDir) cfg.foldersConfirmed = false;
  const [any] = builtInPresets();
  const settings = Object.fromEntries(PRESET_KEYS.filter((k) => k in cfg).map((k) => [k, cfg[k]]));
  return { ...cfg, preset: any.name, presets: [{ name: any.name, settings: { ...any.settings, ...settings } }] };
}

/**
 * Before 3.5 every KandiCUT came with the preset of one show, marked with `oneStream`. Where nobody ever used it (then it
 * has no folder of its own), it goes.
 */
export const isLeftover = ({ settings }) => settings.oneStream === true && !('outputDir' in settings);
