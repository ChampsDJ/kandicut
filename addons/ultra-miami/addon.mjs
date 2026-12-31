// Ultra Miami in KandiCUT: a preset, and the Timetable with every streamed stage. The set times are in timetable.txt.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pastRoutes } from './past-server.mjs';

export const api = 1;
export const about = 'United We Dance: every Ultra around the world, with flyers and past sets to download.'; // in the list of available add-ons

export const preset = {
  name: 'Ultra Miami',
  settings: { timeZone: 'America/New_York', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

export const festival = {
  name: 'Ultra Miami',
  about: "In 2026 five stages were streamed: Friday from 4 PM, Saturday and Sunday from 3 PM.",
  channel: 'https://www.youtube.com/@UMFTV', // where Find Streams looks
  source: 'https://festtimetable.com/en-US/events/ultra-miami-2026', // where the set times are from
  // Other ways the titles of the streams may write a stage's name.
  stages: {
    'Main Stage': { words: ['Mainstage', 'Ultra Main Stage'] },
    'Worldwide Stage': { words: ['Worldwide'] },
    'Live Stage': { words: ['The Live Stage'] },
    'RESISTANCE Megastructure': { words: ['Megastructure'] },
    'RESISTANCE The Cove': { words: ['The Cove', 'Cove'] },
  },
};

/** The page's past sets: the list, their pictures, and looking for new ones. */
export const routes = (kit) => pastRoutes(kit, { id: 'ultra-miami', dir: path.dirname(fileURLToPath(import.meta.url)), brand: 'Ultra' });
