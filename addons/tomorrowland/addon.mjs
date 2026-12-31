// Tomorrowland in KandiCUT: a preset, and the Timetable with every streamed stage. The set times are in timetable.txt.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pastRoutes } from './past-server.mjs';

export const api = 1;
export const about = 'The People of Tomorrow: every edition in a storybook, with posters and past sets to download.'; // in the list of available add-ons

export const preset = {
  name: 'Tomorrowland',
  settings: { timeZone: 'Europe/Brussels', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

export const festival = {
  name: 'Tomorrowland',
  about: "Two weekends in Boom. In 2026 only Mainstage and Freedom were streamed, from 2 PM.",
  channel: 'https://www.youtube.com/@tomorrowland', // where Find Streams looks
  source: 'https://clashfinder.com/m/tomorrowland2026w1/', // where the set times are from
  // Other ways the titles of the streams may write a stage's name.
  stages: {
    'Mainstage': { words: ['Main Stage'] },
    'Freedom': { words: ['Freedom Stage', 'Freedom by Bud'] },
  },
};

/** The page's past sets: the list, their pictures, and looking for new ones. */
export const routes = (kit) => pastRoutes(kit, { id: 'tomorrowland', dir: path.dirname(fileURLToPath(import.meta.url)), brand: 'Tomorrowland' });
