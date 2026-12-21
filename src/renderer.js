/**
 * StavePad — SVG Five-Line Staff & Grand Staff Engraving Engine
 */
(function (global) {
  'use strict';

  const StavePad = (global.StavePad = global.StavePad || {});

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SVG_WIDTH = 960;
  const LEFT_X = 22;
  const RIGHT_X = 938;
  const LINE_GAP = 10;
  const STEP_Y = LINE_GAP / 2; // 5px per diatonic step
  const STAFF_HEIGHT = LINE_GAP * 4; // 40px
  const TREBLE_TOP = 64;
  const BASS_TOP = 204;

  function trebleY(diatonic, top = TREBLE_TOP) {
    // Bottom line (E4, diatonic = 2) is at top + STAFF_HEIGHT
    return top + STAFF_HEIGHT - (diatonic - 2) * STEP_Y;
  }

  function bassY(diatonic, top = BASS_TOP) {
    // Bottom line (G2, diatonic = -10) is at top + STAFF_HEIGHT
    return top + STAFF_HEIGHT - (diatonic + 10) * STEP_Y;
  }

  function noteY(hand, diatonic, top) {
    return hand === 'right' ? trebleY(diatonic, top) : bassY(diatonic, top);
  }

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function trebleClefSvg(x, top) {
    // G clef anchored around line 2 (top + 30)
    return `<g class="staff-clef" transform="translate(${x}, ${top + 28}) scale(0.84) translate(-35, -92)" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M32 101C15 94 22 77 38 62Q50 48 41 36Q29 42 35 68L44 115Q46 127 36 125Q31 124 32 119 M32 101C54 111 57 81 40 82C27 82 27 97 37 98"/>
      <circle cx="34" cy="118" r="2.8" fill="currentColor" stroke="none"/>
    </g>`;
  }

  function bassClefSvg(x, top) {
    // F clef anchored around line 4 (top + 10)
    return `<g class="staff-clef" transform="translate(${x}, ${top + 10}) scale(0.82) translate(-23, -68)" fill="currentColor">
      <path d="M22 70C17 58 45 49 44 70C44 85 30 96 17 101C30 91 39 78 37 65C35 55 24 57 22 65"/>
      <circle cx="23" cy="68" r="4.6"/>
      <circle cx="50" cy="62" r="2.4"/>
      <circle cx="50" cy="74" r="2.4"/>
    </g>`;
  }

  function timeSignatureSvg(x, top, numerator, denominator) {
    return `<g class="staff-timesig" fill="currentColor" text-anchor="middle">
      <text x="${x}" y="${top + 18}" font-size="22" font-weight="700">${numerator}</text>
      <text x="${x}" y="${top + 38}" font-size="22" font-weight="700">${denominator}</text>
    </g>`;
  }

  function restSvg(x, top, beats) {
    if (beats === 0.5) {
      return `<g class="note-rest" transform="translate(${x}, ${top + 19})">
        <circle cx="-2" cy="-2" r="2.4" fill="currentColor"/>
        <path d="M-2 -1 Q3 2 6 -5 L1 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
      </g>`;
    }
    if (beats === 1) {
      return `<path class="note-rest" d="M-2 -11 L5 -3 L-2 4 L5 12 Q-5 9 -2 17 Q-9 11 -1 8 L-5 3 L1 -3 L-4 -9 Z" transform="translate(${x}, ${top + 20})" fill="currentColor"/>`;
    }
    if (beats === 2) {
      // Half rest sits on middle line (top + 20)
      return `<rect class="note-rest" x="${x - 6}" y="${top + 15}" width="12" height="5" fill="currentColor"/>`;
    }
    // Whole / full-bar rest hangs under 4th line (top + 10)
    return `<rect class="note-rest" x="${x - 7}" y="${top + 10}" width="14" height="5" fill="currentColor"/>`;
  }

  function accidentalSvg(x, y, acc) {
    if (acc === '#') {
      return `<text class="note-accidental" x="${x - 13}" y="${y + 5}" font-size="16" font-weight="700" text-anchor="middle" fill="currentColor">♯</text>`;
    }
    if (acc === 'b') {
      return `<text class="note-accidental" x="${x - 12}" y="${y + 4}" font-size="16" font-weight="700" text-anchor="middle" fill="currentColor">♭</text>`;
    }
    return '';
  }

  /**
   * Compute eighth-note beam groups within a system for one hand.
   */
  function computeBeams(positionedNotes, beatsPerBar, staffTop) {
    const beamMap = new Map();
    const beams = [];

    let i = 0;
    while (i < positionedNotes.length) {
      const a = positionedNotes[i];
      if (a.ev.isRest || a.ev.beats !== 0.5) {
        i++;
        continue;
      }

      // Group up to 4 consecutive eighths in a 4/4 half-bar (beats 0..2 or 2..4),
      // or pairs within the same beat.
      let group = [a];
      const bar = a.ev.bar;
      const halfBarStart = beatsPerBar === 4 && (a.ev.beatInBar === 0 || a.ev.beatInBar === 2);

      if (halfBarStart) {
        let j = i + 1;
        while (
          j < positionedNotes.length &&
          group.length < 4 &&
          !positionedNotes[j].ev.isRest &&
          positionedNotes[j].ev.beats === 0.5 &&
          positionedNotes[j].ev.bar === bar &&
          Math.abs(positionedNotes[j].ev.at - group[group.length - 1].ev.at - 0.5) < 1e-4
        ) {
          group.push(positionedNotes[j]);
          j++;
        }
        if (group.length === 3) {
          group = group.slice(0, 2);
        }
      } else if (
        i + 1 < positionedNotes.length &&
        !positionedNotes[i + 1].ev.isRest &&
        positionedNotes[i + 1].ev.beats === 0.5 &&
        positionedNotes[i + 1].ev.bar === bar &&
        Math.floor(positionedNotes[i + 1].ev.beatInBar) === Math.floor(a.ev.beatInBar) &&
        Math.abs(positionedNotes[i + 1].ev.at - a.ev.at - 0.5) < 1e-4
      ) {
        group.push(positionedNotes[i + 1]);
      }

      if (group.length >= 2) {
        const avgY = group.reduce((sum, item) => sum + item.y, 0) / group.length;
        const midLineY = staffTop + 20;
        const stemDown = avgY <= midLineY;
        const first = group[0];
        const last = group[group.length - 1];
        const tilt = Math.max(-7, Math.min(7, (last.y - first.y) * 0.45));
        const span = Math.max(1, last.x - first.x);

        let yStart = first.y + (stemDown ? 30 : -30);
        let yEnd = yStart + tilt;

        for (const item of group) {
          const beamAtX = yStart + ((yEnd - yStart) * (item.x - first.x)) / span;
          if (!stemDown && item.y - beamAtX < 24) {
            const shift = item.y - 24 - beamAtX;
            yStart += shift;
            yEnd += shift;
          }
          if (stemDown && beamAtX - item.y < 24) {
            const shift = item.y + 24 - beamAtX;
            yStart += shift;
            yEnd += shift;
          }
        }

        const stemOffsetX = stemDown ? -5.8 : 5.8;
        for (const item of group) {
          const beamAtX = yStart + ((yEnd - yStart) * (item.x - first.x)) / span;
          beamMap.set(item.ev.id, { stemDown, stemTipY: beamAtX, stemOffsetX });
        }

        beams.push({
          x1: first.x + stemOffsetX,
          y1: yStart,
          x2: last.x + stemOffsetX,
          y2: yEnd,
          stemDown
        });
        i += group.length;
      } else {
        i++;
      }
    }

    return { beamMap, beams };
  }

  /**
   * Render a full song into containerEl as stacked SVG systems.
   * Returns a controller handle with fast 60fps `updatePlayhead(context, options)`!
   */
  function renderScore(containerEl, song, options = {}) {
    const hasLeft = song.left.length > 0;
    let handMode = options.handMode || (options.showGrandStaff ? 'both' : 'right');
    if (!hasLeft && handMode !== 'right') handMode = 'right';

    const showRight = handMode === 'both' || handMode === 'right';
    const showLeft = hasLeft && (handMode === 'both' || handMode === 'left');
    const showGrandStaff = showRight && showLeft;

    const showLyrics = options.showLyrics !== false;
    const showSolfege = options.showSolfege !== false;
    const showNoteNames = Boolean(options.showNoteNames);
    const showBeatNumbers = options.showBeatNumbers !== false;
    const labelMode = options.labelMode || 'solfege'; // 'solfege' | 'jianpu'
    const metronomeEnabled = options.metronomeEnabled !== false;
    const checkedBeats = options.checkedBeats || new Array(song.beatsPerBar).fill(true);
    const onSeekBeat = typeof options.onSeekBeat === 'function' ? options.onSeekBeat : null;

    const rightTop = TREBLE_TOP;
    const leftTop = showGrandStaff ? BASS_TOP : TREBLE_TOP;
    const lowestStaffBottom = (showLeft ? leftTop : rightTop) + STAFF_HEIGHT;

    const barsPerSys = song.barsPerSystem || 4;
    const totalSystems = Math.ceil(song.totalBars / barsPerSys);
    const extraBottom = showGrandStaff
      ? (showSolfege ? 64 : 44) + (showNoteNames ? 16 : 0)
      : showLyrics && showRight
        ? 88
        : 68;
    const svgHeight = lowestStaffBottom + extraBottom;

    containerEl.innerHTML = '';

    const systemLayouts = [];
    const noteDomById = new Map();
    const beatMarkerNodes = [];

    for (let sys = 0; sys < totalSystems; sys++) {
      const startBar = sys * barsPerSys;
      const barCount = Math.min(barsPerSys, song.totalBars - startBar);
      const endBar = startBar + barCount;
      const startBeat = startBar * song.beatsPerBar;
      const endBeat = endBar * song.beatsPerBar;

      const headerWidth = sys === 0 ? 84 : 52;
      const contentStartX = LEFT_X + headerWidth;
      const usableWidth = RIGHT_X - contentStartX;
      // Keep measure width consistent even if the final system has fewer than barsPerSys bars
      const barWidth = usableWidth / barsPerSys;
      const systemEndX = contentStartX + barWidth * barCount;

      const barRects = [];
      for (let b = 0; b < barCount; b++) {
        const bx = contentStartX + b * barWidth;
        barRects.push({
          barIndex: startBar + b,
          x: bx,
          width: barWidth,
          padLeft: 18,
          padRight: 14
        });
      }

      const beatToX = (beat) => {
        const clamped = Math.max(startBeat, Math.min(endBeat - 0.0001, beat));
        const bIdx = Math.floor((clamped - startBeat) / song.beatsPerBar);
        const rect = barRects[Math.min(bIdx, barRects.length - 1)];
        const localBeat = clamped - (startBar + bIdx) * song.beatsPerBar;
        const innerW = rect.width - rect.padLeft - rect.padRight;
        return rect.x + rect.padLeft + (localBeat / song.beatsPerBar) * innerW;
      };

      const beatSlotRect = (barIdx, beatZeroBased) => {
        const rect = barRects[barIdx - startBar];
        const innerW = rect.width - rect.padLeft - rect.padRight;
        const slotW = innerW / song.beatsPerBar;
        const x = rect.x + rect.padLeft + beatZeroBased * slotW;
        return { x, width: slotW };
      };

      // Build SVG markup
      let markup = '';

      // Subtle paper band & clickable beat slots (behind staff)
      markup += `<g class="beat-slots">`;
      for (const rect of barRects) {
        for (let bt = 0; bt < song.beatsPerBar; bt++) {
          const slot = beatSlotRect(rect.barIndex, bt);
          const absBeat = rect.barIndex * song.beatsPerBar + bt;
          const isChecked = metronomeEnabled && Boolean(checkedBeats[bt]);
          markup += `<rect class="beat-slot-bg${isChecked ? ' is-beat-checked' : ''}" data-seek-beat="${absBeat}" data-bar="${rect.barIndex}" data-beat-in-bar="${bt}" x="${(slot.x - 6).toFixed(1)}" y="${TREBLE_TOP - 22}" width="${slot.width.toFixed(1)}" height="${lowestStaffBottom + 24 - (TREBLE_TOP - 22)}" rx="6"/>`;
        }
      }
      markup += `</g>`;

      // Active beat highlight band (updated dynamically)
      const bandTop = TREBLE_TOP - 18;
      const bandHeight = lowestStaffBottom + 18 - bandTop;
      markup += `<rect class="active-beat-band" x="0" y="${bandTop}" width="40" height="${bandHeight}" rx="6" opacity="0"/>`;

      // Staff lines
      const drawFiveLines = (top) => {
        let paths = '';
        for (let i = 0; i < 5; i++) {
          const y = top + i * LINE_GAP;
          paths += `<line x1="${LEFT_X}" y1="${y}" x2="${systemEndX}" y2="${y}"/>`;
        }
        return `<g class="staff-lines">${paths}</g>`;
      };

      if (showRight) markup += drawFiveLines(rightTop);
      if (showLeft) markup += drawFiveLines(leftTop);

      if (showGrandStaff) {
        // Grand staff left connector + brace
        markup += `<line class="staff-barline" x1="${LEFT_X}" y1="${rightTop}" x2="${LEFT_X}" y2="${leftTop + STAFF_HEIGHT}" stroke-width="2"/>`;
        const midY = (rightTop + leftTop + STAFF_HEIGHT) / 2;
        markup += `<path class="staff-brace" d="M${LEFT_X - 3} ${rightTop} C${LEFT_X - 16} ${rightTop + 22}, ${LEFT_X - 6} ${midY - 12}, ${LEFT_X - 15} ${midY} C${LEFT_X - 6} ${midY + 12}, ${LEFT_X - 16} ${leftTop + STAFF_HEIGHT - 22}, ${LEFT_X - 3} ${leftTop + STAFF_HEIGHT}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>`;
      } else {
        markup += `<line class="staff-barline" x1="${LEFT_X}" y1="${TREBLE_TOP}" x2="${LEFT_X}" y2="${TREBLE_TOP + STAFF_HEIGHT}" stroke-width="1.6"/>`;
      }

      // Clefs & Time Signature & subtle hand markers
      if (showRight) {
        markup += trebleClefSvg(LEFT_X + 20, rightTop);
        if (sys === 0) {
          markup += timeSignatureSvg(LEFT_X + 58, rightTop, song.beatsPerBar, song.beatUnit);
          if (showGrandStaff) {
            markup += `<text class="hand-clef-tag hand-tag-right" x="${LEFT_X + 2}" y="${rightTop - 22}">右手</text>`;
          }
        }
      }
      if (showLeft) {
        markup += bassClefSvg(LEFT_X + 18, leftTop);
        if (sys === 0) {
          markup += timeSignatureSvg(LEFT_X + 58, leftTop, song.beatsPerBar, song.beatUnit);
          if (showGrandStaff) {
            markup += `<text class="hand-clef-tag hand-tag-left" x="${LEFT_X + 2}" y="${leftTop - 12}">左手</text>`;
          }
        }
      }

      // Barlines & Measure numbers & Beat markers
      const barTop = TREBLE_TOP;
      const barBottom = lowestStaffBottom;

      for (let b = 0; b < barCount; b++) {
        const rect = barRects[b];
        const isLastBarOfSong = rect.barIndex === song.totalBars - 1;
        const barRightX = rect.x + rect.width;

        // Measure number cleanly positioned at top-left corner of each bar
        markup += `<text class="measure-num" x="${(rect.x + 4).toFixed(1)}" y="${TREBLE_TOP - 42}">m.${rect.barIndex + 1}</text>`;

        // Internal barline
        if (isLastBarOfSong) {
          markup += `<line class="staff-barline" x1="${(barRightX - 5).toFixed(1)}" y1="${barTop}" x2="${(barRightX - 5).toFixed(1)}" y2="${barBottom}" stroke-width="1.2"/>`;
          markup += `<line class="staff-barline" x1="${barRightX.toFixed(1)}" y1="${barTop}" x2="${barRightX.toFixed(1)}" y2="${barBottom}" stroke-width="3.6"/>`;
        } else {
          markup += `<line class="staff-barline" x1="${barRightX.toFixed(1)}" y1="${barTop}" x2="${barRightX.toFixed(1)}" y2="${barBottom}" stroke-width="1.15"/>`;
        }

        // Beat ruler markers above each bar (showing checked/unchecked metronome state per beat!)
        if (showBeatNumbers) {
          for (let bt = 0; bt < song.beatsPerBar; bt++) {
            const absBeat = rect.barIndex * song.beatsPerBar + bt;
            const bx = beatToX(absBeat);
            const isChecked = metronomeEnabled && Boolean(checkedBeats[bt]);
            const isAccent = bt === 0;
            markup += `<g class="staff-beat-pip ${isChecked ? 'checked' : 'unchecked'}${isAccent ? ' accent' : ''}" data-seek-beat="${absBeat}" data-abs-beat="${absBeat}" data-beat-in-bar="${bt}" transform="translate(${bx.toFixed(1)}, ${TREBLE_TOP - 28})">
              <circle r="${isAccent ? 7.5 : 6.5}" class="pip-circle"/>
              <text y="3.5" text-anchor="middle" class="pip-label">${bt + 1}</text>
            </g>`;
          }
        }
      }

      // Render notes for a hand
      const renderHand = (hand) => {
        const events = (hand === 'right' ? song.right : song.left).filter(
          (e) => e.bar >= startBar && e.bar < endBar
        );
        const top = hand === 'right' ? rightTop : leftTop;
        const bottom = top + STAFF_HEIGHT;

        const positioned = events.map((ev) => ({
          ev,
          x: beatToX(ev.at),
          y: ev.isRest ? top + 20 : noteY(hand, ev.info.diatonic, top)
        }));
        const maxNoteY = positioned.reduce(
          (max, item) => (item.ev.isRest ? max : Math.max(max, item.y)),
          bottom + 10
        );
        const annotationStartY = Math.max(bottom + 34, maxNoteY + 19);

        const { beamMap, beams } = computeBeams(positioned, song.beatsPerBar, top);
        let handSvg = `<g class="staff-hand staff-hand-${hand}">`;

        // Draw beams first
        for (const bm of beams) {
          const thickness = 4.2;
          const y1b = bm.stemDown ? bm.y1 - thickness : bm.y1 + thickness;
          const y2b = bm.stemDown ? bm.y2 - thickness : bm.y2 + thickness;
          handSvg += `<polygon class="note-beam" points="${bm.x1.toFixed(1)},${bm.y1.toFixed(1)} ${bm.x2.toFixed(1)},${bm.y2.toFixed(1)} ${bm.x2.toFixed(1)},${y2b.toFixed(1)} ${bm.x1.toFixed(1)},${y1b.toFixed(1)}"/>`;
        }

        const accidentals = new Set();
        // Draw each note or rest
        for (const { ev, x, y } of positioned) {
          if (ev.isRest) {
            handSvg += `<g class="note-group is-rest" data-note-id="${ev.id}" data-seek-beat="${ev.at}">${restSvg(x, top, ev.beats)}</g>`;
            continue;
          }

          const bm = beamMap.get(ev.id);
          const isWhole = ev.beats >= 4;
          const isHollow = ev.beats >= 2;
          const isDotted = ev.beats === 1.5 || ev.beats === 3;
          const isEighth = ev.beats === 0.5;
          const stemDown = bm ? bm.stemDown : !isWhole && y <= top + 20;

          handSvg += `<g class="note-group hand-${hand}" data-note-id="${ev.id}" data-hand="${hand}" data-seek-beat="${ev.at}">`;

          // Halo ring for active / next cue (hidden by CSS unless .is-current or .is-next)
          handSvg += `<circle class="note-halo" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15"/>`;

          // "下一音" badge (visible only when .is-next, supported on both treble and bass!)
          const badgeY = Math.min(top - 6, y - 16);
          handSvg += `<g class="next-badge" transform="translate(${x.toFixed(1)}, ${badgeY.toFixed(1)})">
            <rect x="-18" y="-11" width="36" height="15" rx="7.5"/>
            <text y="-0.5" text-anchor="middle">下一音</text>
          </g>`;

          // Ledger lines
          for (let ly = bottom + LINE_GAP; ly <= y + 0.5; ly += LINE_GAP) {
            handSvg += `<line class="ledger-line" x1="${(x - 11).toFixed(1)}" y1="${ly}" x2="${(x + 11).toFixed(1)}" y2="${ly}"/>`;
          }
          for (let ly = top - LINE_GAP; ly >= y - 0.5; ly -= LINE_GAP) {
            handSvg += `<line class="ledger-line" x1="${(x - 11).toFixed(1)}" y1="${ly}" x2="${(x + 11).toFixed(1)}" y2="${ly}"/>`;
          }

          // Accidental
          const accidentalKey = ev.bar + ':' + ev.pitch;
          if (ev.info.accidental && !accidentals.has(accidentalKey)) {
            accidentals.add(accidentalKey);
            handSvg += accidentalSvg(x, y, ev.info.accidental);
          }

          // Notehead
          if (isWhole) {
            handSvg += `<ellipse class="note-head hollow whole" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="7.2" ry="4.8"/>`;
            handSvg += `<ellipse class="note-head-inner" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="3.4" ry="2.7" transform="rotate(-24 ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
          } else if (isHollow) {
            handSvg += `<ellipse class="note-head hollow" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="6.2" ry="4.4" transform="rotate(-18 ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
          } else {
            handSvg += `<ellipse class="note-head solid" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="6.2" ry="4.5" transform="rotate(-18 ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
          }

          // Stem & Flag
          if (!isWhole) {
            const sx = x + (bm ? bm.stemOffsetX : stemDown ? -5.8 : 5.8);
            const syStart = y + (stemDown ? 1 : -1);
            const syEnd = bm ? bm.stemTipY : y + (stemDown ? 30 : -30);
            handSvg += `<line class="note-stem" x1="${sx.toFixed(1)}" y1="${syStart.toFixed(1)}" x2="${sx.toFixed(1)}" y2="${syEnd.toFixed(1)}"/>`;

            if (isEighth && !bm) {
              if (stemDown) {
                handSvg += `<path class="note-flag" d="M${sx.toFixed(1)} ${syEnd.toFixed(1)} C${(sx + 8).toFixed(1)} ${(syEnd - 5).toFixed(1)}, ${(sx + 10).toFixed(1)} ${(syEnd - 15).toFixed(1)}, ${(sx + 4).toFixed(1)} ${(syEnd - 20).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`;
              } else {
                handSvg += `<path class="note-flag" d="M${sx.toFixed(1)} ${syEnd.toFixed(1)} C${(sx + 8).toFixed(1)} ${(syEnd + 5).toFixed(1)}, ${(sx + 10).toFixed(1)} ${(syEnd + 15).toFixed(1)}, ${(sx + 4).toFixed(1)} ${(syEnd + 20).toFixed(1)}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`;
              }
            }
          }

          // Augmentation dot
          if (isDotted) {
            const onLine = Math.abs((bottom - y) % LINE_GAP) < 0.5;
            const dotY = onLine ? y - STEP_Y : y;
            handSvg += `<circle class="note-dot" cx="${(x + 10.5).toFixed(1)}" cy="${dotY.toFixed(1)}" r="2"/>`;
          }

          // Annotations (solfege / jianpu / pitch name / lyric)
          let labelY = annotationStartY;
          if (showSolfege) {
            const text = labelMode === 'jianpu' ? ev.info.jianpu : ev.info.solfegeLatin;
            handSvg += `<text class="note-solfege" x="${x.toFixed(1)}" y="${labelY}" text-anchor="middle">${escapeXml(text)}</text>`;
            labelY += 15;
          }
          if (showNoteNames) {
            handSvg += `<text class="note-pitch-name" x="${x.toFixed(1)}" y="${labelY}" text-anchor="middle">${escapeXml(ev.info.label)}</text>`;
            labelY += 14;
          }
          if (hand === 'right' && showLyrics && ev.lyric) {
            handSvg += `<text class="note-lyric" x="${x.toFixed(1)}" y="${labelY + 2}" text-anchor="middle">${escapeXml(ev.lyric)}</text>`;
          }

          handSvg += `</g>`;
        }

        handSvg += `</g>`;
        return handSvg;
      };

      if (showRight) markup += renderHand('right');
      if (showLeft) markup += renderHand('left');

      // Playhead cursor line (sweeps smoothly across the system)
      const cursorTop = TREBLE_TOP - 16;
      const cursorBottom = lowestStaffBottom + 22;
      markup += `<g class="playhead-group" opacity="0">
        <line class="playhead-line" x1="0" y1="${cursorTop}" x2="0" y2="${cursorBottom}"/>
        <polygon class="playhead-cap" points="-5,${cursorTop - 2} 5,${cursorTop - 2} 0,${cursorTop + 6}"/>
      </g>`;

      // Mount SVG element
      const wrapper = document.createElement('div');
      wrapper.className = 'score-system';
      wrapper.dataset.systemIndex = String(sys);

      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${SVG_WIDTH} ${svgHeight}`);
      svg.setAttribute('class', 'score-svg');
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', `${song.title} 第 ${startBar + 1} 至 ${endBar} 小节五线谱`);
      svg.innerHTML = markup;

      // Click-to-seek handler
      if (onSeekBeat) {
        svg.addEventListener('click', (evt) => {
          const target = evt.target.closest('[data-seek-beat]');
          if (!target) return;
          const beatVal = Number(target.dataset.seekBeat);
          if (!Number.isNaN(beatVal)) {
            onSeekBeat(beatVal);
          }
        });
      }

      wrapper.appendChild(svg);
      containerEl.appendChild(wrapper);

      // Index DOM refs for fast 60fps updates
      svg.querySelectorAll('.note-group[data-note-id]').forEach((el) => {
        noteDomById.set(el.dataset.noteId, el);
      });
      svg.querySelectorAll('.staff-beat-pip').forEach((el) => {
        beatMarkerNodes.push({
          el,
          absBeat: Number(el.dataset.absBeat),
          beatInBar: Number(el.dataset.beatInBar)
        });
      });

      systemLayouts.push({
        sys,
        wrapper,
        svg,
        startBar,
        endBar,
        startBeat,
        endBeat,
        barRects,
        beatToX,
        beatSlotRect,
        playheadGroup: svg.querySelector('.playhead-group'),
        activeBeatBand: svg.querySelector('.active-beat-band')
      });
    }

    let lastActiveSystem = -1;
    let lastCurrentRightId = null;
    let lastCurrentLeftId = null;
    let lastNextRightId = null;
    let lastNextLeftId = null;
    let lastActiveAbsBeat = -1;

    function updateMetronomeVisuals(enabled, beatChecks) {
      for (const item of beatMarkerNodes) {
        const checked = enabled && Boolean(beatChecks[item.beatInBar]);
        item.el.classList.toggle('checked', checked);
        item.el.classList.toggle('unchecked', !checked);
      }
      containerEl.querySelectorAll('.beat-slot-bg').forEach((slot) => {
        const bi = Number(slot.dataset.beatInBar);
        slot.classList.toggle('is-beat-checked', enabled && Boolean(beatChecks[bi]));
      });
    }

    function updatePlayhead(context, opts = {}) {
      const { beat, barIndex, beatNumber, currentRight, currentLeft, nextRight, nextLeft } = context;
      const isPlaying = Boolean(opts.isPlaying);
      const autoScroll = Boolean(opts.autoScroll);
      const absBeatFloor = barIndex * song.beatsPerBar + (beatNumber - 1);

      // Update system playhead + active beat band
      let activeSysIdx = -1;
      for (const layout of systemLayouts) {
        const inSystem = barIndex >= layout.startBar && barIndex < layout.endBar;
        layout.wrapper.classList.toggle('is-active-system', inSystem);
        if (inSystem) {
          activeSysIdx = layout.sys;
          const x = layout.beatToX(beat);
          layout.playheadGroup.setAttribute('transform', `translate(${x.toFixed(1)}, 0)`);
          layout.playheadGroup.setAttribute('opacity', '1');

          const slot = layout.beatSlotRect(barIndex, Math.min(song.beatsPerBar - 1, beatNumber - 1));
          layout.activeBeatBand.setAttribute('x', (slot.x - 6).toFixed(1));
          layout.activeBeatBand.setAttribute('width', slot.width.toFixed(1));
          layout.activeBeatBand.setAttribute('opacity', '1');
        } else {
          layout.playheadGroup.setAttribute('opacity', '0');
          layout.activeBeatBand.setAttribute('opacity', '0');
        }
      }

      // Auto-scroll smoothly when switching systems during playback
      if (autoScroll && activeSysIdx !== -1 && activeSysIdx !== lastActiveSystem) {
        systemLayouts[activeSysIdx].wrapper.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest'
        });
      }
      lastActiveSystem = activeSysIdx;

      // Update beat pip highlight
      if (absBeatFloor !== lastActiveAbsBeat) {
        for (const item of beatMarkerNodes) {
          item.el.classList.toggle('is-now', item.absBeat === absBeatFloor);
        }
        lastActiveAbsBeat = absBeatFloor;
      }

      // Update current / next note classes cleanly (both treble & bass!)
      const nextRightId = showRight && nextRight ? nextRight.id : null;
      const nextLeftId = showLeft && nextLeft ? nextLeft.id : null;
      const curRightId = showRight && currentRight && !currentRight.isRest ? currentRight.id : null;
      const curLeftId = showLeft && currentLeft && !currentLeft.isRest ? currentLeft.id : null;

      if (curRightId !== lastCurrentRightId) {
        if (lastCurrentRightId && noteDomById.has(lastCurrentRightId)) {
          noteDomById.get(lastCurrentRightId).classList.remove('is-current');
        }
        if (curRightId && noteDomById.has(curRightId)) {
          noteDomById.get(curRightId).classList.add('is-current');
        }
        lastCurrentRightId = curRightId;
      }

      if (curLeftId !== lastCurrentLeftId) {
        if (lastCurrentLeftId && noteDomById.has(lastCurrentLeftId)) {
          noteDomById.get(lastCurrentLeftId).classList.remove('is-current');
        }
        if (curLeftId && noteDomById.has(curLeftId)) {
          noteDomById.get(curLeftId).classList.add('is-current');
        }
        lastCurrentLeftId = curLeftId;
      }

      if (nextRightId !== lastNextRightId) {
        if (lastNextRightId && noteDomById.has(lastNextRightId)) {
          noteDomById.get(lastNextRightId).classList.remove('is-next');
        }
        if (nextRightId && noteDomById.has(nextRightId)) {
          noteDomById.get(nextRightId).classList.add('is-next');
        }
        lastNextRightId = nextRightId;
      }

      if (nextLeftId !== lastNextLeftId) {
        if (lastNextLeftId && noteDomById.has(lastNextLeftId)) {
          noteDomById.get(lastNextLeftId).classList.remove('is-next');
        }
        if (nextLeftId && noteDomById.has(nextLeftId)) {
          noteDomById.get(nextLeftId).classList.add('is-next');
        }
        lastNextLeftId = nextLeftId;
      }

      // Subtle dim on already-passed notes during playback
      const activeEvents = [];
      if (showRight) activeEvents.push(...song.right);
      if (showLeft) activeEvents.push(...song.left);
      if (isPlaying) {
        for (const ev of activeEvents) {
          const el = noteDomById.get(ev.id);
          if (el) el.classList.toggle('is-past', ev.end <= beat - 0.01);
        }
      } else {
        for (const ev of activeEvents) {
          const el = noteDomById.get(ev.id);
          if (el) el.classList.remove('is-past');
        }
      }
    }

    return {
      updatePlayhead,
      updateMetronomeVisuals
    };
  }

  StavePad.renderer = {
    renderScore,
    trebleY,
    bassY
  };
})(typeof window !== 'undefined' ? window : globalThis);
