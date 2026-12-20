#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

// Load browser-compatible modules in Node
require(path.resolve(__dirname, '../src/scores.js'));

const { SONGS, parsePitch, getNoteContextAtBeat } = globalThis.StavePad;

assert.ok(Array.isArray(SONGS) && SONGS.length >= 6, 'Should include at least 6 songs');

// Pitch math sanity checks
assert.equal(parsePitch('C4').midi, 60);
assert.equal(parsePitch('C4').diatonic, 0);
assert.equal(parsePitch('A4').midi, 69);
assert.equal(parsePitch('G3').midi, 55);
assert.equal(parsePitch('G3').diatonic, -3);
assert.equal(parsePitch('C5').midi, 72);
assert.equal(parsePitch('C5').diatonic, 7);
assert.equal(parsePitch('R'), null);

// Validate every song's measures, timeline continuity, and next-note cue
for (const song of SONGS) {
  assert.ok(song.totalBars > 0, `${song.id}: must have bars`);
  assert.equal(song.totalBeats, song.totalBars * song.beatsPerBar, `${song.id}: totalBeats mismatch`);

  for (const hand of ['right', 'left']) {
    const events = song[hand];
    assert.ok(events.length > 0, `${song.id} (${hand}): must have events`);
    assert.equal(events[0].at, 0, `${song.id} (${hand}): must start at beat 0`);
    for (let i = 1; i < events.length; i++) {
      assert.ok(
        Math.abs(events[i].at - events[i - 1].end) < 1e-4,
        `${song.id} (${hand}) event ${i}: gap/overlap between ${events[i - 1].end} and ${events[i].at}`
      );
    }
    const lastEnd = events[events.length - 1].end;
    assert.ok(
      Math.abs(lastEnd - song.totalBeats) < 1e-4,
      `${song.id} (${hand}): ends at ${lastEnd}, expected ${song.totalBeats}`
    );
  }

  // Check next-note context at beat 0 and mid-song
  const ctx0 = getNoteContextAtBeat(song, 0);
  assert.equal(ctx0.barIndex, 0);
  assert.equal(ctx0.beatNumber, 1);
  assert.ok(ctx0.nextRight, `${song.id}: should have a nextRight note at beat 0`);

  const ctxMid = getNoteContextAtBeat(song, song.totalBeats / 2);
  assert.ok(ctxMid.barIndex >= 0 && ctxMid.barIndex < song.totalBars);

  console.log(
    `[PASS] ${song.id.padEnd(16)} | ${song.beatsPerBar}/${song.beatUnit} | ${String(song.totalBars).padStart(2)} bars | ${String(song.playableRight.length).padStart(2)} melody notes | ${song.title}`
  );
}

// Specific checks for Two Tigers & Merry Christmas
const tigers = SONGS.find((s) => s.id === 'two-tigers');
assert.equal(tigers.totalBars, 8);
assert.equal(tigers.beatsPerBar, 4);
const tCtx0 = getNoteContextAtBeat(tigers, 0);
assert.equal(tCtx0.currentPlayable.pitch, 'C4');
assert.equal(tCtx0.nextRight.pitch, 'D4');
assert.equal(tCtx0.direction, 'up');

const xmas = SONGS.find((s) => s.id === 'merry-christmas');
assert.equal(xmas.beatsPerBar, 3);
const xCtx0 = getNoteContextAtBeat(xmas, 0);
assert.equal(xCtx0.currentRight.isRest, true, 'Merry Christmas beat 0 is a rest before pickup');
assert.equal(xCtx0.nextRight.pitch, 'G4', 'Merry Christmas first upcoming note is pickup G4');
assert.equal(xCtx0.beatsUntilNext, 2);

const xCtxPickup = getNoteContextAtBeat(xmas, 2);
assert.equal(xCtxPickup.currentPlayable.pitch, 'G4');
assert.equal(xCtxPickup.nextRight.pitch, 'C5');

console.log('\nAll StavePad score & timeline checks passed!');
