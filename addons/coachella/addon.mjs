// Coachella in KandiCUT: a preset, and the Timetable with every streamed stage. The set times are in timetable.txt.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pastRoutes } from './past-server.mjs';

export const api = 1;
export const about = 'Returning to the Desert: every year on the big wheel, with posters and past sets to download.'; // in the list of available add-ons

export const preset = {
  name: 'Coachella',
  settings: { timeZone: 'America/Los_Angeles', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

export const festival = {
  name: 'Coachella',
  about: "Two weekends, seven streams at once, from 4 PM.",
  channel: 'https://www.youtube.com/@coachella', // where Find Streams looks
  source: 'https://blog.youtube/news-and-events/coachella-livestream-schedule-weekend-one-2026/', // where the set times are from
  // Other ways the titles of the streams may write a stage's name.
  stages: {
    'Coachella Stage': { words: ['Main Stage'] },
    'Outdoor Theatre': { words: ['Outdoor Theater'] },
    'Sahara': { words: ['Sahara Tent'] },
    'Mojave': { words: ['Mojave Tent'] },
    'Gobi': { words: ['Gobi Tent'] },
    'Sonora': { words: ['Sonora Tent'] },
    'Quasar': { words: ['Quasar Stage'] },
    'Yuma': { words: ['Yuma Tent'] },
  },
};

/** The page's past sets: the list, their pictures, and looking for new ones. */
export const routes = (kit) => pastRoutes(kit, { id: 'coachella', dir: path.dirname(fileURLToPath(import.meta.url)), brand: '' });
