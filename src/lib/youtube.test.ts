// The YouTube link parsers. A link the parser rejects shows no player and no link — silently — so
// what is accepted and what is not is pinned here (ported from the reference site; the `video-embed` spec).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { durationLabel, youtubeEmbedSrc, youtubeId, youtubePlaylistId, youtubeWatchInList } from './youtube.ts';

test('youtubeId: the two link forms the store uses', () => {
  assert.equal(youtubeId('https://youtu.be/KPWUIAtNTl8'), 'KPWUIAtNTl8');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=KPWUIAtNTl8'), 'KPWUIAtNTl8');
});

test('youtubeId: anything else is rejected, never half-parsed', () => {
  assert.equal(youtubeId('https://youtu.be/KPWUIAtNTl8?t=10'), null);
  assert.equal(youtubeId('http://youtu.be/KPWUIAtNTl8'), null);
  assert.equal(youtubeId('https://www.youtube.com/playlist?list=PLabcdefghij'), null);
  assert.equal(youtubeId(undefined), null);
});

test('youtubePlaylistId: a playlist URL gives its id; a video URL does not', () => {
  assert.equal(youtubePlaylistId('https://www.youtube.com/playlist?list=PLx3pZ_ab-cdEFGHij'), 'PLx3pZ_ab-cdEFGHij');
  assert.equal(youtubePlaylistId('https://youtu.be/KPWUIAtNTl8'), null);
  assert.equal(youtubePlaylistId('https://www.youtube.com/playlist?list=PL'), null);
  assert.equal(youtubePlaylistId('https://www.youtube.com/playlist?list=PLabcdefghij&si=share'), null);
  assert.equal(youtubePlaylistId(undefined), null);
});

test('youtubeWatchInList: inside the list when there is one', () => {
  assert.equal(youtubeWatchInList('KPWUIAtNTl8', 'PLabcdefghij'), 'https://www.youtube.com/watch?v=KPWUIAtNTl8&list=PLabcdefghij');
  assert.equal(youtubeWatchInList('KPWUIAtNTl8', null), 'https://www.youtube.com/watch?v=KPWUIAtNTl8');
});

test('durationLabel: ISO 8601 → the chip text', () => {
  assert.equal(durationLabel('PT2M36S'), '2:36');
  assert.equal(durationLabel('PT11M'), '11:00');
  assert.equal(durationLabel('PT1H2M3S'), '1:02:03');
  assert.equal(durationLabel('PT'), null);
});

test('youtubeEmbedSrc: the privacy-enhanced host, autoplay on the click, start and list only when given', () => {
  assert.equal(youtubeEmbedSrc('KPWUIAtNTl8'), 'https://www.youtube-nocookie.com/embed/KPWUIAtNTl8?autoplay=1&rel=0&modestbranding=1');
  assert.equal(
    youtubeEmbedSrc('KPWUIAtNTl8', 12.7, 'PLabcdefghij'),
    'https://www.youtube-nocookie.com/embed/KPWUIAtNTl8?autoplay=1&rel=0&modestbranding=1&start=12&list=PLabcdefghij',
  );
  assert.equal(youtubeEmbedSrc('KPWUIAtNTl8', 0), 'https://www.youtube-nocookie.com/embed/KPWUIAtNTl8?autoplay=1&rel=0&modestbranding=1');
});
