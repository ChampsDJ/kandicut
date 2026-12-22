import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStreamsJson } from '../server/streams.js';

test('live channel: lists qualities high to low and marks best/worst', () => {
  const s = (u) => ({ type: 'hls', url: `https://x/${u}.m3u8` });
  const json = JSON.stringify({
    plugin: 'twitch',
    streams: { audio_only: s('a'), '160p30': s('160'), '360p30': s('360'), '720p30': s('720'), '1080p': s('1080'), worst: s('160'), best: s('1080') },
  });
  const r = parseStreamsJson(json);
  assert.equal(r.live, true);
  assert.deepEqual(r.streams.map((x) => x.name), ['1080p', '720p30', '360p30', '160p30', 'audio_only']);
  assert.equal(r.streams.find((x) => x.best).name, '1080p');
  assert.equal(r.streams.find((x) => x.worst).name, '160p30');
});

test('offline channel is not an error', () => {
  const r = parseStreamsJson(JSON.stringify({ error: 'No playable streams found on this URL: https://www.twitch.tv/x' }));
  assert.deepEqual(r, { live: false, streams: [], error: null });
});

test('other streamlink errors are reported', () => {
  const r = parseStreamsJson(JSON.stringify({ error: 'No plugin can handle URL: nope' }));
  assert.equal(r.live, false);
  assert.match(r.error, /No plugin/);
});
