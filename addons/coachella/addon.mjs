// Coachella in KandiCUT: a preset, and a page that goes through the years.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pastRoutes } from './past-server.mjs';

export const api = 1;
export const about = 'Returning to the Desert: every year on the big wheel, with posters and past sets to download.'; // in the list of available add-ons

export const preset = {
  name: 'Coachella',
  settings: { timeZone: 'America/Los_Angeles', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

/** The page's past sets: the list, their pictures, and looking for new ones. */
export const routes = (kit) => pastRoutes(kit, { id: 'coachella', dir: path.dirname(fileURLToPath(import.meta.url)), brand: '' });
