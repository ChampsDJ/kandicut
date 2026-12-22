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
    fillTemplate('{slug}_mix_edc_discord_music_night_live_vol{ep}.mp4', { name: "Georgio's Mix", episode: '51' }),
    'georgios_mix_edc_discord_music_night_live_vol51.mp4',
  );
  assert.equal(
    fillTemplate('{slug}_mix_edc_discord_music_night_live_vol{ep}.mp4', { name: 'Papabear mini', episode: '50' }),
    'papabear_mini_mix_edc_discord_music_night_live_vol50.mp4',
  );
  assert.equal(
    fillTemplate('{slug}_mix_edc_discord_music_night_live_vol{ep}.mp4', { name: 'Crux', episode: '50' }),
    'crux_mix_edc_discord_music_night_live_vol50.mp4',
  );
});

test('cutArgs stream copy', () => {
  const args = cutArgs({ input: 'in.mp4', output: 'out.mp4', start: 590, end: 3960, encode: { mode: 'copy' }, overwrite: false, forDisplay: true });
  assert.deepEqual(args, ['-hide_banner', '-n', '-ss', '00:09:50', '-to', '01:06:00', '-i', 'in.mp4', '-c', 'copy', '-avoid_negative_ts', 'make_zero', '-movflags', '+faststart', 'out.mp4']);
});

test('cutArgs matches the hand-written command, with fast seeking', () => {
  const args = cutArgs({
    input: 'C:\\streamlink-output\\EDCMNL-50.mp4',
    output: 'C:\\streamlink-output\\crux_mix_edc_discord_music_night_live_vol50.mp4',
    start: 3960,
    end: 7232,
    encode: { mode: 'x264', preset: 'ultrafast', crf: '' },
    overwrite: false,
    forDisplay: true,
  });
  assert.deepEqual(args, [
    '-hide_banner', '-n', '-ss', '01:06:00', '-to', '02:00:32', '-i', 'C:\\streamlink-output\\EDCMNL-50.mp4',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'copy', '-movflags', '+faststart',
    'C:\\streamlink-output\\crux_mix_edc_discord_music_night_live_vol50.mp4',
  ]);
});
