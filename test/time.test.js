import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, formatTime, slugify, fillTemplate } from '../public/js/time.js';
import { cutArgs } from '../server/media.js';

test('parseTime', () => {
  assert.equal(parseTime('01:06:00'), 3960);
  assert.equal(parseTime('1:06:00.5'), 3960.5);
  assert.equal(parseTime('62:03'), 3723);
  assert.equal(parseTime('90'), 90);
  assert.ok(Number.isNaN(parseTime('1:xx')));
  assert.ok(Number.isNaN(parseTime('')));
});

test('formatTime', () => {
  assert.equal(formatTime(3960), '01:06:00');
  assert.equal(formatTime(3960.5, true), '01:06:00.5');
  assert.equal(formatTime(3960.25, true), '01:06:00.25');
  assert.equal(formatTime(-4), '00:00:00');
});

test('slugify and templates', () => {
  assert.equal(slugify('Spectral Redshift'), 'spectral_redshift');
  assert.equal(slugify('DJ A b2b DJ B!'), 'dj_a_b2b_dj_b');
  assert.equal(slugify("Georgio's Mix"), 'georgios_mix');
  assert.equal(slugify("Champs' Mix"), 'champs_mix');
  assert.equal(slugify('J.A.R.'), 'jar');
  assert.equal(slugify("HXADCBL (Ronin)'s Mix"), 'hxadcbl_ronin_mix');
  assert.equal(slugify('Mr.Blasty'), 'mr_blasty');
  assert.equal(slugify('DJ Panda x Champs present PRØJECT: CHΔMPΔNDΔ'), 'dj_panda_x_champs_present_project_champanda');
  assert.equal(slugify('Beyoncé'), 'beyonce');
  assert.equal(
    fillTemplate('{artist_slug}_mix_edc_discord_music_night_live_vol{number}.mp4', { artist: "Georgio's Mix", event: '51' }),
    'georgios_mix_edc_discord_music_night_live_vol51.mp4',
  );
  assert.equal(
    fillTemplate('{artist_slug}_mix_edc_discord_music_night_live_vol{number}.mp4', { artist: 'Papabear mini', event: '50' }),
    'papabear_mini_mix_edc_discord_music_night_live_vol50.mp4',
  );
  assert.equal(
    fillTemplate('{artist_slug}_mix_edc_discord_music_night_live_vol{number}.mp4', { artist: 'Crux', event: '50' }),
    'crux_mix_edc_discord_music_night_live_vol50.mp4',
  );
});

test('cutArgs copies the original, with fast seeking', () => {
  const args = cutArgs({ input: 'in.mp4', output: 'out.mp4', start: 590, end: 3960, overwrite: false, forDisplay: true });
  assert.deepEqual(args, ['-hide_banner', '-n', '-ss', '00:09:50', '-to', '01:06:00', '-i', 'in.mp4', '-c', 'copy', '-avoid_negative_ts', 'make_zero', '-movflags', '+faststart', 'out.mp4']);
});

test('only the names we offer are filled in', () => {
  assert.equal(fillTemplate('{artist}{constructor}{toString}{nope}.mp4', { artist: 'A', event: '' }), 'A{constructor}{toString}{nope}.mp4');
});
