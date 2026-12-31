// Tomorrowland in KandiCUT: a preset, and a page that goes through the years.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pastRoutes } from './past-server.mjs';

export const api = 1;
export const about = 'The People of Tomorrow: every edition in a storybook, with posters and past sets to download.'; // in the list of available add-ons

export const preset = {
  name: 'Tomorrowland',
  settings: { timeZone: 'Europe/Brussels', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

/** The page's past sets: the list, their pictures, and looking for new ones. */
export const routes = (kit) => pastRoutes(kit, { id: 'tomorrowland', dir: path.dirname(fileURLToPath(import.meta.url)), brand: 'Tomorrowland' });
