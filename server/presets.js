// Presets: the settings that belong to one show, kept together under a name.
import { DEFAULT_EXTRAS } from '../public/js/extras.js';
import { DEFAULT_EXPORT } from '../public/js/formats.js';

export const PRESET_KEYS = ['channelUrl', 'streams', 'streamQuality', 'videoQuality', 'retrySeconds', 'outputDir', 'setsDir', 'captureName', 'setTemplate', 'exportAs', 'extras', 'watch', 'timeZone', 'autoRemux', 'episodePage', 'sitePath', 'oneStream'];

/** What every preset records and exports in until something else is chosen. */
export const BEST = { streamQuality: 'best', videoQuality: 'best', exportAs: DEFAULT_EXPORT, extras: DEFAULT_EXTRAS, watch: { on: false, list: [] }, timeZone: '' };

/** EDC Discord Music Night LIVE, the show this app was first made for. */
export const MNL = {
  name: 'MNL',
  settings: {
    channelUrl: 'https://www.twitch.tv/edcdiscordmusicnight',
    captureName: 'EDCMNL-{number}',
    setTemplate: '{artist_slug}_mix_edc_discord_music_night_live_vol{number}.mp4',
    episodePage: true,
    oneStream: true, // it's only ever live on that channel
  },
};
export const MNL_STREAMS = [{ stage: '', url: MNL.settings.channelUrl, tool: 'streamlink' }];

/** What a new preset starts with, whatever show was in use: nothing of that show comes along. */
export const FRESH = { channelUrl: '', streams: [], ...BEST, captureName: '{event}', setTemplate: '{artist} - {event}.mp4', episodePage: false, sitePath: '', oneStream: false };

/** What only MNL has: the Episode Page for its website, and just one channel. */
export const ownParts = (name) => (name === MNL.name ? { oneStream: true } : { episodePage: false, sitePath: '', oneStream: false });

/** MNL's streams: its own channel, unless there's exactly one other link that streamlink records. */
export const oneStream = (streams) => (streams.length === 1 && streams[0].url && streams[0].tool === 'streamlink' ? [{ ...streams[0], stage: '' }] : structuredClone(MNL_STREAMS));

/** New installs start with this one. It's always on top and can't be deleted. */
export const DEFAULT_PRESET = 'Any Show';

/** What a new install has. */
export const builtInPresets = () => structuredClone([
  { name: DEFAULT_PRESET, settings: { channelUrl: '', captureName: '{event}', setTemplate: '{artist} - {event}.mp4', episodePage: false } },
  MNL,
]);

/**
 * Settings saved by version 2 or older, which only knew one show: they become
 * the MNL preset, still in use, so everything looks the same after the update.
 */
export function fromVersion2(saved) {
  const { episodeFolder, ...rest } = saved; // sets now go exactly in the Exports Folder
  const names = (t) => String(t).replaceAll('{ep}', '{number}').replaceAll('{slug}', '{artist_slug}').replaceAll('{name}', '{artist}');
  const cfg = { ...MNL.settings, ...rest };
  cfg.captureName = names(cfg.captureName);
  cfg.setTemplate = names(cfg.setTemplate);
  // Sets used to go in a folder inside this one (also when that setting isn't in the file: it was the default): have it checked before the next export.
  if (episodeFolder !== '' && cfg.setsDir) cfg.foldersConfirmed = false;
  const [any] = builtInPresets();
  const settings = Object.fromEntries(PRESET_KEYS.filter((k) => k in cfg).map((k) => [k, cfg[k]]));
  return { ...cfg, preset: MNL.name, presets: [any, { name: MNL.name, settings }] };
}
