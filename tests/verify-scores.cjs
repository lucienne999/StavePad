#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

// Load browser-compatible modules in Node
require(path.join(ROOT, 'src/version.js'));
require(path.join(ROOT, 'src/scores.js'));

const { VERSION, RELEASES, SONGS, parsePitch, getNoteContextAtBeat } = globalThis.StavePad;

// 1. Version consistency across VERSION, src/version.js, index.html, sw.js, CHANGELOG.md
const versionFile = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();
assert.equal(VERSION, versionFile, 'src/version.js VERSION must match VERSION file');
assert.ok(Array.isArray(RELEASES) && RELEASES[0].version === VERSION, 'RELEASES[0] must match VERSION');

const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
assert.ok(indexHtml.includes(`v${VERSION}`), `index.html must contain v${VERSION}`);

const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
assert.ok(
  swJs.includes(`stavepad-cache-v${VERSION}`),
  `sw.js CACHE_NAME must include stavepad-cache-v${VERSION}`
);

const changelog = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8');
assert.ok(changelog.includes(`## ${VERSION}`), `CHANGELOG.md must document ## ${VERSION}`);

// Verify all SW & manifest assets exist on disk
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
for (const icon of manifest.icons) {
  assert.ok(fs.existsSync(path.join(ROOT, icon.src)), `Missing manifest icon: ${icon.src}`);
}
for (const match of swJs.matchAll(/'(\.\/[^']+)'/g)) {
  const asset = match[1];
  if (asset !== './') {
    assert.ok(fs.existsSync(path.join(ROOT, asset)), `Missing SW asset: ${asset}`);
  }
}
console.log(`[PASS] Version & PWA consistency verified: v${VERSION}`);

// 2. Pitch math sanity checks
assert.equal(parsePitch('C4').midi, 60);
assert.equal(parsePitch('C4').diatonic, 0);
assert.equal(parsePitch('A4').midi, 69);
assert.equal(parsePitch('G2').midi, 43);
assert.equal(parsePitch('G2').diatonic, -10);
assert.equal(parsePitch('C5').midi, 72);
assert.equal(parsePitch('R'), null);

// 3. Validate every song's right & left hand measures, timeline continuity, and next-note cues
assert.ok(Array.isArray(SONGS) && SONGS.length >= 8, 'Should include at least 8 two-hand songs');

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

  const ctx0 = getNoteContextAtBeat(song, 0);
  assert.equal(ctx0.barIndex, 0);
  assert.equal(ctx0.beatNumber, 1);
  assert.ok(ctx0.nextRight, `${song.id}: should have a nextRight note at beat 0`);
  assert.ok(ctx0.nextLeft, `${song.id}: should have a nextLeft note at beat 0`);

  console.log(
    `[PASS] ${song.id.padEnd(16)} | ${song.beatsPerBar}/${song.beatUnit} | ${String(song.totalBars).padStart(2)} bars | R:${String(song.playableRight.length).padStart(2)} L:${String(song.playableLeft.length).padStart(2)} | ${song.title}`
  );
}

// 4. Piece-specific two-hand cues
const always = SONGS.find((s) => s.id === 'always-with-me');
assert.deepEqual(always.timeSignature, [3, 4]);
assert.equal(always.defaultBpm, 90);
assert.equal(always.totalBars, 36);
const intro = getNoteContextAtBeat(always, 0);
assert.equal(intro.currentPlayable, null);
assert.equal(intro.currentLeftPlayable.pitch, 'F3');
assert.equal(intro.nextRight.pitch, 'F4');
assert.equal(intro.beatsUntilNext, 1);
for (const beat of [30, 54]) {
  const ctx = getNoteContextAtBeat(always, beat);
  assert.equal(ctx.currentPlayable.info.midi, 70);
  assert.equal(ctx.nextRight.pitch, 'Bb4');
  assert.equal(ctx.nextRight.beats, 0.5);
}
const ending = getNoteContextAtBeat(always, 107.5);
assert.equal(ending.currentPlayable.pitch, 'F4');
assert.equal(ending.currentLeftPlayable.pitch, 'F3');
assert.equal(ending.nextRight, null);
assert.equal(ending.nextLeft, null);

const tigers = SONGS.find((s) => s.id === 'two-tigers');
const tCtx0 = getNoteContextAtBeat(tigers, 0);
assert.equal(tCtx0.currentPlayable.pitch, 'C4');
assert.equal(tCtx0.nextRight.pitch, 'D4');
assert.equal(tCtx0.currentLeftPlayable.pitch, 'C3');
assert.equal(tCtx0.nextLeft.pitch, 'C3');

const canon = SONGS.find((s) => s.id === 'canon-duet');
assert.equal(canon.totalBars, 8);
const cCtx0 = getNoteContextAtBeat(canon, 0);
assert.equal(cCtx0.currentPlayable.pitch, 'E5');
assert.equal(cCtx0.nextRight.pitch, 'D5');
assert.equal(cCtx0.currentLeftPlayable.pitch, 'C3');
assert.equal(cCtx0.nextLeft.pitch, 'G2');
assert.equal(cCtx0.leftDirection, 'down');

const xmas = SONGS.find((s) => s.id === 'merry-christmas');
const xCtx0 = getNoteContextAtBeat(xmas, 0);
assert.equal(xCtx0.currentRight.isRest, true);
assert.equal(xCtx0.nextRight.pitch, 'G4');
assert.equal(xCtx0.nextLeft.pitch, 'C3');

console.log('\nAll StavePad v' + VERSION + ' checks passed!');
