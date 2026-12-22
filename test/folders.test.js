import { test } from 'node:test';
import assert from 'node:assert/strict';
import { episodeFolderName, matchesEpisodeFolder } from '../public/js/time.js';

const T = 'Discord_Music_Night_LIVE_Vol_{ep3}';

test('episode folder names pad the Vol number like F:\\MNLVODs', () => {
  assert.equal(episodeFolderName(T, '51'), 'Discord_Music_Night_LIVE_Vol_051');
  assert.equal(episodeFolderName(T, '5'), 'Discord_Music_Night_LIVE_Vol_005');
  assert.equal(episodeFolderName(T, '123'), 'Discord_Music_Night_LIVE_Vol_123');
  assert.equal(episodeFolderName('Vol {ep}', '051'), 'Vol 051');
});

test('existing episode folders match whatever their padding', () => {
  assert.ok(matchesEpisodeFolder('Discord_Music_Night_LIVE_Vol_051', T, '51'));
  assert.ok(matchesEpisodeFolder('Discord_Music_Night_LIVE_Vol_51', T, '51'));
  assert.ok(matchesEpisodeFolder('discord_music_night_live_vol_051', T, '051'));
  assert.ok(!matchesEpisodeFolder('Discord_Music_Night_LIVE_Vol_151', T, '51'));
  assert.ok(!matchesEpisodeFolder('Discord_Music_Night_LIVE_Vol_510', T, '51'));
  assert.ok(!matchesEpisodeFolder('Discord_Music_Night_REWIND_LIVE_Vol_001', T, '1'));
  assert.ok(!matchesEpisodeFolder('Discord_Music_Night_LIVE_Vol_051', '', '51'));
});
