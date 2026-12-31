// EDC Las Vegas in KandiCUT: a preset, and the Timetable with every streamed stage. The set times are in timetable.txt.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pastRoutes } from './past-server.mjs';

export const api = 1;
export const about = 'Under the Electric Sky: every EDC since 1997, with flyers and past sets to download.'; // in the list of available add-ons

export const preset = {
  name: 'EDC Las Vegas',
  settings: { timeZone: 'America/Los_Angeles', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

export const festival = {
  name: 'EDC Las Vegas',
  about: "Three nights from dusk till dawn. In 2026 six stages were streamed, from 6:45 PM.",
  channel: 'https://www.youtube.com/@insomniac', // where Find Streams looks
  source: 'https://clashfinder.com/m/edc2026/', // where the set times are from
  // Other ways the titles of the streams may write a stage's name.
  stages: {
    'kineticFIELD': { words: ['kinetic'] },
    'circuitGROUNDS': { words: ['circuit'] },
    'cosmicMEADOW': { words: ['cosmic'] },
    'quantumVALLEY': { words: ['quantum'] },
    'bassPOD': { words: ['bass pod'] },
    'bionicJUNGLE': { words: ['bionic'] },
  },
};

/** The page's past sets: the list, their pictures, and looking for new ones. */
export const routes = (kit) => pastRoutes(kit, { id: 'edc-las-vegas', dir: path.dirname(fileURLToPath(import.meta.url)), brand: 'EDC' });
