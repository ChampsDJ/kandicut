// EDC Las Vegas in KandiCUT: a preset, and a page that goes through the years.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pastRoutes } from './past-server.mjs';

export const api = 1;
export const about = 'Under the Electric Sky: every EDC since 1997, with flyers and past sets to download.'; // in the list of available add-ons

export const preset = {
  name: 'EDC Las Vegas',
  settings: { timeZone: 'America/Los_Angeles', captureName: '{event}', setTemplate: '{artist} - {event}.mp4' },
};

/** The page's past sets: the list, their pictures, and looking for new ones. */
export const routes = (kit) => pastRoutes(kit, { id: 'edc-las-vegas', dir: path.dirname(fileURLToPath(import.meta.url)), brand: 'EDC' });
