import assert from 'node:assert/strict';
import test from 'node:test';
import { bucketKind, poolCodesFor, queueLimits, quotaBucket, quotaSizes, remoteLocations, wlCode } from '../src/quotaRules.js';

// A made-up train: origin A, terminus H, junction D has the longest halt.
const stop = (code, seq, arrival, departure) => ({ code, seq, arrival, departure });
const train = {
  number: '99999',
  stops: [
    stop('A', 1, null, '06:00'),
    stop('B', 2, '07:00', '07:02'),
    stop('C', 3, '08:00', '08:05'),
    stop('D', 4, '09:00', '09:20'),
    stop('E', 5, '10:00', '10:02'),
    stop('F', 6, '11:00', '11:10'),
    stop('G', 7, '12:00', '12:02'),
    stop('H', 8, '13:00', null),
  ],
};

test('remote locations are the intermediate stops with the longest halts', () => {
  assert.deepEqual(remoteLocations(train), ['D']);
});

test('general quota is split by where the journey starts and ends', () => {
  assert.equal(quotaBucket(train, 0, 7, 'GN'), 'GN'); // origin → terminus
  assert.equal(quotaBucket(train, 0, 3, 'GN'), 'GN'); // origin → remote location
  assert.equal(quotaBucket(train, 0, 2, 'GN'), 'PQ'); // origin → roadside station
  assert.equal(quotaBucket(train, 3, 7, 'GN'), 'RL-D'); // from the remote location
  assert.equal(quotaBucket(train, 1, 7, 'GN'), 'RS'); // roadside → terminus
  assert.equal(quotaBucket(train, 1, 4, 'GN'), 'PQ'); // intermediate → intermediate
});

test('other quotas keep their own pool', () => {
  for (const quota of ['TQ', 'PT', 'LD', 'SS', 'HP']) assert.equal(quotaBucket(train, 1, 4, quota), quota);
});

test('waiting-list codes', () => {
  assert.deepEqual(['GN', 'RL-D', 'PQ', 'RS', 'TQ', 'LD'].map(wlCode), ['GNWL', 'RLWL', 'PQWL', 'RSWL', 'TQWL', 'WL']);
  assert.equal(bucketKind('RL-KOTA'), 'RL');
});

test('the berth split adds up to the whole class and general keeps the largest share', () => {
  const sizes = quotaSizes('SL', 720, ['D']);
  const sum = Object.values(sizes).reduce((a, b) => a + b, 0);
  assert.equal(sum, 720);
  assert.ok(sizes.GN > sizes.TQ && sizes.GN > sizes.PQ && sizes.PQ > sizes.RS);
  assert.deepEqual(Object.keys(sizes).sort(), poolCodesFor(train).sort());
});

test('RAC only for general and tatkal in sleeper classes; premium tatkal has no waiting list', () => {
  assert.ok(queueLimits('SL', 'GN', 300).racTotal > 0);
  assert.equal(queueLimits('SL', 'PQ', 50).racTotal, 0);
  assert.equal(queueLimits('CC', 'GN', 300).racTotal, 0);
  assert.equal(queueLimits('SL', 'PT', 40).wlLimit, 0);
  // Longer lists relative to the share mean lower confirmation: RL < PQ < RS.
  const [rl, pq, rs] = ['RL-D', 'PQ', 'RS'].map((q) => queueLimits('SL', q, 50).wlLimit);
  assert.ok(rl < pq && pq < rs);
});
