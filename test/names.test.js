import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventFromFile, isFolderOf, eventNumber, fillTemplate } from '../public/js/time.js';
import { MNL } from '../server/presets.js';

// Real set names from the website and the file names already uploaded to
// MEGA (F:\MNLVODs, Vols 38-50). The MNL preset must keep producing
// exactly these, so new uploads sit alongside the old ones. (Sets that were
// renamed by hand, like vonklaus for Admiral Von Klaus, aren't listed.)
const TEMPLATE = '{artist_slug}_mix_edc_discord_music_night_live_vol{number}.mp4';
const UPLOADED = [
  ["Crux", 38, "crux_mix_edc_discord_music_night_live_vol38.mp4"],
  ["BlueDimension", 38, "bluedimension_mix_edc_discord_music_night_live_vol38.mp4"],
  ["JuiceGrenade", 38, "juicegrenade_mix_edc_discord_music_night_live_vol38.mp4"],
  ["Spectral Redshift", 39, "spectral_redshift_mix_edc_discord_music_night_live_vol39.mp4"],
  ["RAAIN", 39, "raain_mix_edc_discord_music_night_live_vol39.mp4"],
  ["JuiceGrenade", 39, "juicegrenade_mix_edc_discord_music_night_live_vol39.mp4"],
  ["J.A.R.", 39, "jar_mix_edc_discord_music_night_live_vol39.mp4"],
  ["KB", 39, "kb_mix_edc_discord_music_night_live_vol39.mp4"],
  ["Champs", 40, "champs_mix_edc_discord_music_night_live_vol40.mp4"],
  ["Ekso", 40, "ekso_mix_edc_discord_music_night_live_vol40.mp4"],
  ["Floorpocket", 40, "floorpocket_mix_edc_discord_music_night_live_vol40.mp4"],
  ["Ghostyy", 40, "ghostyy_mix_edc_discord_music_night_live_vol40.mp4"],
  ["DJ Panda", 41, "dj_panda_mix_edc_discord_music_night_live_vol41.mp4"],
  ["Georgio", 41, "georgio_mix_edc_discord_music_night_live_vol41.mp4"],
  ["Spectral Redshift", 41, "spectral_redshift_mix_edc_discord_music_night_live_vol41.mp4"],
  ["Stacey88", 41, "stacey88_mix_edc_discord_music_night_live_vol41.mp4"],
  ["PapaDCBL: Papabear b2b HXADCBL", 41, "papadcbl_papabear_b2b_hxadcbl_mix_edc_discord_music_night_live_vol41.mp4"],
  ["KB", 42, "kb_mix_edc_discord_music_night_live_vol42.mp4"],
  ["JuiceGrenade", 42, "juicegrenade_mix_edc_discord_music_night_live_vol42.mp4"],
  ["HXADCBL", 42, "hxadcbl_mix_edc_discord_music_night_live_vol42.mp4"],
  ["Spectral Redshift", 43, "spectral_redshift_mix_edc_discord_music_night_live_vol43.mp4"],
  ["Ekso", 43, "ekso_mix_edc_discord_music_night_live_vol43.mp4"],
  ["Crux", 43, "crux_mix_edc_discord_music_night_live_vol43.mp4"],
  ["Stacey88", 43, "stacey88_mix_edc_discord_music_night_live_vol43.mp4"],
  ["Goosi", 43, "goosi_mix_edc_discord_music_night_live_vol43.mp4"],
  ["Champs", 44, "champs_mix_edc_discord_music_night_live_vol44.mp4"],
  ["RAAIN", 44, "raain_mix_edc_discord_music_night_live_vol44.mp4"],
  ["BlueDimension", 44, "bluedimension_mix_edc_discord_music_night_live_vol44.mp4"],
  ["Delanada", 44, "delanada_mix_edc_discord_music_night_live_vol44.mp4"],
  ["Shellbellskii b2b Floorpocket", 44, "shellbellskii_b2b_floorpocket_mix_edc_discord_music_night_live_vol44.mp4"],
  ["Floorpocket", 45, "floorpocket_mix_edc_discord_music_night_live_vol45.mp4"],
  ["Shellbellskii", 45, "shellbellskii_mix_edc_discord_music_night_live_vol45.mp4"],
  ["Geo", 45, "geo_mix_edc_discord_music_night_live_vol45.mp4"],
  ["Goosi", 45, "goosi_mix_edc_discord_music_night_live_vol45.mp4"],
  ["J.A.R.", 45, "jar_mix_edc_discord_music_night_live_vol45.mp4"],
  ["Papabear", 45, "papabear_mix_edc_discord_music_night_live_vol45.mp4"],
  ["Champs", 46, "champs_mix_edc_discord_music_night_live_vol46.mp4"],
  ["Chanroy", 46, "chanroy_mix_edc_discord_music_night_live_vol46.mp4"],
  ["KB", 46, "kb_mix_edc_discord_music_night_live_vol46.mp4"],
  ["Goosi", 46, "goosi_mix_edc_discord_music_night_live_vol46.mp4"],
  ["HXADCBL", 46, "hxadcbl_mix_edc_discord_music_night_live_vol46.mp4"],
  ["Delanada", 47, "delanada_mix_edc_discord_music_night_live_vol47.mp4"],
  ["Ekso", 47, "ekso_mix_edc_discord_music_night_live_vol47.mp4"],
  ["Floorpocket", 47, "floorpocket_mix_edc_discord_music_night_live_vol47.mp4"],
  ["Georgio", 47, "georgio_mix_edc_discord_music_night_live_vol47.mp4"],
  ["J.A.R.", 47, "jar_mix_edc_discord_music_night_live_vol47.mp4"],
  ["Ghostyy", 47, "ghostyy_mix_edc_discord_music_night_live_vol47.mp4"],
  ["RAAIN", 48, "raain_mix_edc_discord_music_night_live_vol48.mp4"],
  ["Champs", 48, "champs_mix_edc_discord_music_night_live_vol48.mp4"],
  ["JuiceGrenade", 48, "juicegrenade_mix_edc_discord_music_night_live_vol48.mp4"],
  ["Slush", 48, "slush_mix_edc_discord_music_night_live_vol48.mp4"],
  ["Spectral Redshift", 48, "spectral_redshift_mix_edc_discord_music_night_live_vol48.mp4"],
  ["Culture Consumer", 48, "culture_consumer_mix_edc_discord_music_night_live_vol48.mp4"],
  ["HXADCBL", 48, "hxadcbl_mix_edc_discord_music_night_live_vol48.mp4"],
  ["Ekso", 49, "ekso_mix_edc_discord_music_night_live_vol49.mp4"],
  ["Crux", 49, "crux_mix_edc_discord_music_night_live_vol49.mp4"],
  ["Shellbellskii", 49, "shellbellskii_mix_edc_discord_music_night_live_vol49.mp4"],
  ["Yahir", 49, "yahir_mix_edc_discord_music_night_live_vol49.mp4"],
  ["Ageha Mist", 49, "ageha_mist_mix_edc_discord_music_night_live_vol49.mp4"],
  ["Spectral Redshift", 50, "spectral_redshift_mix_edc_discord_music_night_live_vol50.mp4"],
  ["Crux", 50, "crux_mix_edc_discord_music_night_live_vol50.mp4"],
  ["Floorpocket", 50, "floorpocket_mix_edc_discord_music_night_live_vol50.mp4"],
  ["Yahir", 50, "yahir_mix_edc_discord_music_night_live_vol50.mp4"],
  ["Papabear", 50, "papabear_mix_edc_discord_music_night_live_vol50.mp4"],
  ["HXADCBL", 50, "hxadcbl_mix_edc_discord_music_night_live_vol50.mp4"],
];

test('set file names match the ones already uploaded', () => {
  for (const [name, ep, file] of UPLOADED) assert.equal(fillTemplate(TEMPLATE, { artist: name, event: `Vol ${ep}` }), file, name);
});

test('the MNL preset has that naming', () => assert.equal(MNL.settings.setTemplate, TEMPLATE));

test('names for any show: readable, and allowed on every system', () => {
  const t = '{artist} - {event}.mp4';
  assert.equal(fillTemplate(t, { artist: 'Tiësto', event: 'Festival Day 2' }), 'Tiësto - Festival Day 2.mp4');
  assert.equal(fillTemplate(t, { artist: 'AC/DC: "Live"?', event: '../x' }), 'AC_DC_ _Live_ - .._x.mp4');
  assert.equal(fillTemplate(t, { artist: '', event: 'X.' }), 'Set - X.mp4');
  assert.equal(fillTemplate('{event_slug}-{artist_slug}', { artist: 'Ünï Cödé', event: 'Day 2!' }), 'day_2-uni_code');
  assert.equal(fillTemplate(t, { artist: '{event} $& {number}', event: 'B' }), '{event} $& {number} - B.mp4', 'names are never filled in themselves');
});

test('the number of an event, and the event of a recording', () => {
  for (const [event, n] of [['51', '51'], ['MNL 51', '51'], ['Festival Day 2', '2'], ['2026 Finale', '2026'], ['Closing', 'Closing']]) assert.equal(eventNumber(event), n);
  assert.equal(eventFromFile('EDCMNL-{number}', 'EDCMNL-51.mp4'), '51');
  assert.equal(eventFromFile('EDCMNL-{number}', 'crux_mix_vol51.mp4'), '');
  assert.equal(eventFromFile('{event}', 'Festival Day 2.ts'), 'Festival Day 2');
  assert.equal(eventFromFile('rec (a+b) {event}', 'rec (a+b) Night.mp4'), 'Night');
  assert.equal(eventFromFile('always the same', 'always the same.mp4'), '');
});

test('the folder of a Vol is told apart from others', () => {
  for (const [dir, event, ok] of [
    ['F:\\MNLVODs\\Discord_Music_Night_LIVE_Vol_051', '51', true], ['/mega/Vol 51/', 'MNL 51', true], ['/mega/Discord_Music_Night_LIVE_Vol_050', '51', false],
    ['F:\\MNLVODs', '51', false], ['F:\\2027\\MNLVODs', '27', false], ['/mega/Vol_051', '', false], ['/mega/Vol_151', '51', false],
  ]) assert.equal(isFolderOf(dir, event), ok, `${dir} for ${event}`);
});
