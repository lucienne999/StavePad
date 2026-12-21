/**
 * StavePad — Interactive Beat-Synced Two-Hand Sheet Music Controller
 */
(function (global) {
  'use strict';

  const StavePad = global.StavePad;
  const { SONGS, getSongById, getNoteContextAtBeat, audio, renderer } = StavePad;

  const $ = (id) => document.getElementById(id);

  const THEME_META = {
    classic: { color: '#f3efe6', statusBar: 'default' },
    studio: { color: '#eef2f7', statusBar: 'default' },
    nocturne: { color: '#12100e', statusBar: 'black-translucent' },
    cyber: { color: '#070912', statusBar: 'black-translucent' }
  };

  function safeStorageGet(key) {
    try {
      return global.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      global.localStorage.setItem(key, val);
    } catch (_) {
      // ignore private mode storage errors
    }
  }

  // Application state
  const state = {
    song: SONGS[0],
    bpm: SONGS[0].defaultBpm,
    theme: 'classic',
    handMode: 'both', // 'both' | 'right' | 'left'
    isPlaying: false,
    isCountingIn: false,
    countInBeat: 0,
    currentBeat: 0,
    metronomeEnabled: true,
    checkedBeats: [true, true, true, true],
    pianoSoundEnabled: false,
    countInEnabled: false,
    loopEnabled: false,
    showSolfege: true,
    labelMode: 'solfege',
    showNoteNames: false,
    showLyrics: true,
    showBeatMarkers: true,
    showKeyboard: true,
    focusMode: false
  };

  let scoreHandle = null;
  let wakeLockSentinel = null;
  let rafId = null;
  let lastFrameMs = 0;
  let lastTriggeredMetronomeBeat = -1;
  let lastTriggeredCountInBeat = -1;
  let lastTriggeredRightIdx = -1;
  let lastTriggeredLeftIdx = -1;
  let beatCardEls = [];
  let keyElsByMidi = new Map();

  // ---------------- Theme System ----------------
  function applyTheme(themeName, persist = true) {
    const valid = THEME_META[themeName] ? themeName : 'classic';
    state.theme = valid;
    document.documentElement.setAttribute('data-theme', valid);

    const metaColor = $('themeColorMeta');
    if (metaColor) metaColor.setAttribute('content', THEME_META[valid].color);
    const appleBar = $('appleStatusBarMeta');
    if (appleBar) appleBar.setAttribute('content', THEME_META[valid].statusBar);

    document.querySelectorAll('#themePicker button[data-theme-pick]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.themePick === valid));
    });

    if (persist) {
      safeStorageSet('stavepad-theme', valid);
    }
  }

  // ---------------- Hand Mode System ----------------
  function applyHandMode(mode, persist = true) {
    const valid = ['both', 'right', 'left'].includes(mode) ? mode : 'both';
    state.handMode = valid;
    document.querySelectorAll('#handModePicker button[data-hand-mode]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.handMode === valid));
    });
    if (persist) {
      safeStorageSet('stavepad-hand-mode', valid);
    }
    renderCurrentScore();
  }

  // ---------------- Reference Keyboard (G2 to G5, 3 Octaves) ----------------
  function buildMiniKeyboard() {
    const container = $('miniKeyboard');
    container.innerHTML = '';
    keyElsByMidi = new Map();

    // 22 white keys: G2..G5 covers both bass clef accompaniment and treble melody
    const whitePitches = [
      'G2', 'A2', 'B2',
      'C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3',
      'C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4',
      'C5', 'D5', 'E5', 'F5', 'G5'
    ];
    const blackAfter = {
      G2: 'G#2', A2: 'A#2',
      C3: 'C#3', D3: 'D#3', F3: 'F#3', G3: 'G#3', A3: 'A#3',
      C4: 'C#4', D4: 'D#4', F4: 'F#4', G4: 'G#4', A4: 'A#4',
      C5: 'C#5', D5: 'D#5', F5: 'F#5'
    };

    const totalWhites = whitePitches.length;

    whitePitches.forEach((pitch, idx) => {
      const info = StavePad.parsePitch(pitch);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'piano-key white' + (pitch === 'C4' ? ' is-middle-c' : '');
      btn.dataset.midi = String(info.midi);
      btn.title = `${pitch} (${info.solfegeLatin} / ${info.solfegeCn})`;
      btn.innerHTML =
        `<span class="key-badge key-badge-rnow">右</span>` +
        `<span class="key-badge key-badge-rnext">右下</span>` +
        `<span class="key-badge key-badge-lnow">左</span>` +
        `<span class="key-badge key-badge-lnext">左下</span>` +
        `<span class="key-label">${pitch}</span>` +
        `<span class="key-sub">${info.solfegeLatin}</span>`;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        audio.unlock();
        audio.playNote(info.midi, 0.7);
      });
      container.appendChild(btn);
      keyElsByMidi.set(info.midi, btn);

      if (blackAfter[pitch]) {
        const bInfo = StavePad.parsePitch(blackAfter[pitch]);
        const bBtn = document.createElement('button');
        bBtn.type = 'button';
        bBtn.className = 'piano-key black';
        bBtn.dataset.midi = String(bInfo.midi);
        bBtn.title = blackAfter[pitch];
        const leftPct = ((idx + 0.71) / totalWhites) * 100;
        const widthPct = (0.56 / totalWhites) * 100;
        bBtn.style.left = leftPct + '%';
        bBtn.style.width = widthPct + '%';
        bBtn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          audio.unlock();
          audio.playNote(bInfo.midi, 0.7);
        });
        container.appendChild(bBtn);
        keyElsByMidi.set(bInfo.midi, bBtn);
      }
    });
  }

  function updateMiniKeyboard(context) {
    for (const el of keyElsByMidi.values()) {
      el.classList.remove('is-right-current', 'is-right-next', 'is-left-current', 'is-left-next');
    }

    const showRight = state.handMode === 'both' || state.handMode === 'right';
    const showLeft = state.handMode === 'both' || state.handMode === 'left';

    if (showRight) {
      if (context.currentPlayable && keyElsByMidi.has(context.currentPlayable.info.midi)) {
        keyElsByMidi.get(context.currentPlayable.info.midi).classList.add('is-right-current');
      }
      if (context.nextRight && keyElsByMidi.has(context.nextRight.info.midi)) {
        keyElsByMidi.get(context.nextRight.info.midi).classList.add('is-right-next');
      }
    }

    if (showLeft) {
      if (context.currentLeftPlayable && keyElsByMidi.has(context.currentLeftPlayable.info.midi)) {
        keyElsByMidi.get(context.currentLeftPlayable.info.midi).classList.add('is-left-current');
      }
      if (context.nextLeft && keyElsByMidi.has(context.nextLeft.info.midi)) {
        keyElsByMidi.get(context.nextLeft.info.midi).classList.add('is-left-next');
      }
    }
  }

  // ---------------- Song Selector ----------------
  function initSongSelector() {
    const dialog = $('catalog');
    const search = $('catalogSearch');
    const back = $('catalogBack');
    const list = $('catalogList');
    const groups = new Map();
    for (const song of SONGS) {
      if (!groups.has(song.category)) groups.set(song.category, []);
      groups.get(song.category).push(song);
    }
    groups.set('全部曲目', SONGS);
    let category = '';

    function card(title, detail, badge, onSelect) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'catalog-card';
      const name = document.createElement('strong');
      const meta = document.createElement('small');
      const tag = document.createElement('span');
      name.textContent = title;
      meta.textContent = detail;
      tag.textContent = badge;
      button.append(name, meta, tag);
      button.addEventListener('click', onSelect);
      list.append(button);
      return button;
    }

    function renderCatalog() {
      const query = search.value.trim().toLowerCase();
      list.replaceChildren();
      list.scrollTop = 0;
      back.hidden = !category && !query;
      if (back.hidden) {
        $('catalogStatus').textContent = `按分类选曲 · 共 ${SONGS.length} 首`;
        for (const [name, songs] of groups) {
          const preview = songs.slice(0, 2).map(song => song.title).join('、');
          card(name, preview, `${songs.length} 首 ›`, () => {
            category = name;
            renderCatalog();
            back.focus();
          });
        }
        return;
      }
      const songs = query ? SONGS.filter(song =>
        [song.title, song.subtitle, song.category].some(value => value.toLowerCase().includes(query))
      ) : groups.get(category);
      $('catalogStatus').textContent = `${query ? '搜索结果' : category} · ${songs.length} 首`;
      if (!songs.length) list.textContent = '没有找到曲目，请换个关键词试试。';
      for (const song of songs) {
        const current = song.id === state.song.id;
        const detail = `${song.difficulty} · ${song.beatsPerBar}/${song.beatUnit} · ${song.totalBars} 小节 · ${song.defaultBpm} BPM`;
        const button = card(song.title, detail, current ? '当前' : '›', () => {
          dialog.close();
          if (!current) loadSong(song.id);
        });
        if (current) button.setAttribute('aria-current', 'true');
      }
    }

    function showCategories() {
      category = '';
      search.value = '';
      renderCatalog();
    }

    $('openCatalog').addEventListener('click', () => {
      showCategories();
      dialog.showModal();
    });
    $('closeCatalog').addEventListener('click', () => dialog.close());
    back.addEventListener('click', () => {
      const index = [...groups.keys()].indexOf(category);
      showCategories();
      (list.children[index] || search).focus();
    });
    search.addEventListener('input', renderCatalog);
  }

  // ---------------- Metronome & Per-Beat Checkboxes ----------------
  function renderBeatCheckboxes() {
    const row = $('beatCheckboxes');
    row.innerHTML = '';
    beatCardEls = [];

    const count = state.song.beatsPerBar;
    if (state.checkedBeats.length !== count) {
      state.checkedBeats = new Array(count).fill(true);
    }

    $('timeSigHint').textContent = `${state.song.beatsPerBar}/${state.song.beatUnit} 拍 · 勾选发声拍`;

    for (let i = 0; i < count; i++) {
      const card = document.createElement('label');
      card.className =
        'beat-check-card' +
        (i === 0 ? ' is-accent' : '') +
        (state.checkedBeats[i] ? ' is-checked' : '') +
        (state.metronomeEnabled ? '' : ' is-master-off');
      card.title = `勾选/取消第 ${i + 1} 拍节拍器提示`;

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = Boolean(state.checkedBeats[i]);
      input.setAttribute('aria-label', `第 ${i + 1} 拍节拍开关`);

      const box = document.createElement('span');
      box.className = 'beat-box';
      box.setAttribute('aria-hidden', 'true');
      box.textContent = '✓';

      const num = document.createElement('span');
      num.className = 'beat-num';
      num.textContent = String(i + 1);

      const role = document.createElement('span');
      role.className = 'beat-role';
      role.textContent = i === 0 ? '强' : '拍';

      input.addEventListener('change', () => {
        state.checkedBeats[i] = input.checked;
        if (input.checked && !state.metronomeEnabled) {
          state.metronomeEnabled = true;
          $('metronomeToggle').checked = true;
        }
        syncMetronomeUI();
        if (input.checked && !state.isPlaying) {
          audio.unlock();
          audio.playMetronomeClick(i === 0 ? 'accent' : 'regular');
        }
      });

      card.append(input, box, num, role);
      row.appendChild(card);
      beatCardEls.push({ card, input });
    }

    syncMetronomeUI();
  }

  function syncMetronomeUI() {
    const badge = $('metronomeStatusBadge');
    const activeCount = state.checkedBeats.filter(Boolean).length;
    const effectivelyOn = state.metronomeEnabled && activeCount > 0;

    badge.textContent = !state.metronomeEnabled
      ? '已关闭'
      : activeCount === state.song.beatsPerBar
        ? '已开启'
        : `已勾选 ${activeCount}/${state.song.beatsPerBar} 拍`;
    badge.classList.toggle('is-on', effectivelyOn);
    badge.classList.toggle('is-off', !effectivelyOn);

    beatCardEls.forEach(({ card, input }, idx) => {
      input.checked = Boolean(state.checkedBeats[idx]);
      card.classList.toggle('is-checked', Boolean(state.checkedBeats[idx]));
      card.classList.toggle('is-master-off', !state.metronomeEnabled);
    });

    if (scoreHandle) {
      scoreHandle.updateMetronomeVisuals(state.metronomeEnabled, state.checkedBeats);
    }
  }

  function highlightActiveBeatCard(beatZeroBased) {
    beatCardEls.forEach(({ card }, idx) => {
      card.classList.toggle('is-now', idx === beatZeroBased);
    });
  }

  // ---------------- Score Rendering & HUD Sync ----------------
  function renderCurrentScore() {
    const song = state.song;
    const modeLabel =
      state.handMode === 'both' ? '双手大谱表' : state.handMode === 'left' ? '左手低音' : '右手旋律';

    $('scoreTitle').textContent = song.title;
    $('scoreDesc').textContent = song.description;
    $('scoreMetaBadges').innerHTML =
      `<span class="meta-badge">${song.key}</span>` +
      `<span class="meta-badge">${song.beatsPerBar}/${song.beatUnit} 拍</span>` +
      `<span class="meta-badge">共 ${song.totalBars} 小节</span>` +
      `<span class="meta-badge">${modeLabel}</span>`;

    scoreHandle = renderer.renderScore($('scoreContainer'), song, {
      handMode: state.handMode,
      showLyrics: state.showLyrics,
      showSolfege: state.showSolfege,
      labelMode: state.labelMode,
      showNoteNames: state.showNoteNames,
      showBeatNumbers: state.showBeatMarkers,
      metronomeEnabled: state.metronomeEnabled,
      checkedBeats: state.checkedBeats,
      onSeekBeat: (beatVal) => {
        seekToBeat(beatVal, { previewNote: true });
      }
    });

    syncVisuals(false);
  }

  function formatBeatsRemaining(beats) {
    if (beats === null || beats === undefined) return '尾声';
    if (beats <= 0.12) return '即将落键';
    const rounded = Math.round(beats * 2) / 2;
    if (rounded === 0.5) return '半拍后';
    if (rounded === 1.5) return '1.5 拍后';
    return `${rounded} 拍后`;
  }

  function syncVisuals(autoScroll = false) {
    const song = state.song;
    const context = getNoteContextAtBeat(song, state.currentBeat);

    if (scoreHandle) {
      scoreHandle.updatePlayhead(context, {
        isPlaying: state.isPlaying && !state.isCountingIn,
        autoScroll
      });
    }

    const pct = Math.min(100, Math.max(0, (state.currentBeat / song.totalBeats) * 100));
    $('positionText').textContent = `第 ${context.barIndex + 1} / ${song.totalBars} 小节 · 第 ${context.beatNumber} 拍`;
    $('progressFill').style.width = pct.toFixed(1) + '%';

    if (state.isCountingIn) {
      highlightActiveBeatCard(Math.floor(state.countInBeat) % song.beatsPerBar);
    } else {
      highlightActiveBeatCard(context.beatNumber - 1);
    }

    const isLeftOnly = state.handMode === 'left';
    const isBoth = state.handMode === 'both';

    const primaryNow = isLeftOnly ? context.currentLeftPlayable : context.currentPlayable;
    const primaryRaw = isLeftOnly ? context.currentLeft : context.currentRight;
    const primaryNext = isLeftOnly ? context.nextLeft : context.nextRight;
    const primaryBeatsLeft = isLeftOnly ? context.beatsUntilNextLeft : context.beatsUntilNext;
    const primaryDir = isLeftOnly ? context.leftDirection : context.direction;

    // Now card
    if (primaryNow) {
      const info = primaryNow.info;
      const prefix = isBoth ? '右 ' : isLeftOnly ? '左 ' : '';
      $('nowNoteName').textContent = prefix + info.label;
      $('nowNoteDetail').textContent = `${info.solfegeLatin} · ${info.solfegeCn} · ${primaryNow.beats} 拍`;
      $('nowLyric').textContent = !isLeftOnly && primaryNow.lyric ? `「${primaryNow.lyric}」` : '';
    } else if (primaryRaw && primaryRaw.isRest) {
      $('nowNoteName').textContent = '休止';
      $('nowNoteDetail').textContent = `空拍 · ${primaryRaw.beats} 拍`;
      $('nowLyric').textContent = '准备进入';
    } else {
      $('nowNoteName').textContent = '已结束';
      $('nowNoteDetail').textContent = '点击重置或重新播放';
      $('nowLyric').textContent = '';
    }

    // Left-hand secondary line in Both mode
    const nowLeftEl = $('nowLeftDetail');
    const nextLeftEl = $('nextLeftDetail');
    if (isBoth) {
      nowLeftEl.hidden = false;
      nextLeftEl.hidden = false;
      if (context.currentLeftPlayable) {
        const lInfo = context.currentLeftPlayable.info;
        nowLeftEl.textContent = `左 ${lInfo.label} · ${lInfo.solfegeLatin} (${context.currentLeftPlayable.beats} 拍)`;
      } else {
        nowLeftEl.textContent = '左 休止';
      }
      if (context.nextLeft) {
        const nlInfo = context.nextLeft.info;
        nextLeftEl.textContent = `左下 ${nlInfo.label} (${nlInfo.solfegeLatin}) · ${formatBeatsRemaining(context.beatsUntilNextLeft)}`;
      } else {
        nextLeftEl.textContent = '左手：终曲';
      }
    } else {
      nowLeftEl.hidden = true;
      nextLeftEl.hidden = true;
    }

    // Direction arrow
    const dirEl = $('cueDirection');
    if (primaryDir === 'up') {
      dirEl.innerHTML = '<span class="arrow-glyph">↗</span><span class="arrow-label">上行</span>';
    } else if (primaryDir === 'down') {
      dirEl.innerHTML = '<span class="arrow-glyph">↘</span><span class="arrow-label">下行</span>';
    } else if (primaryDir === 'same') {
      dirEl.innerHTML = '<span class="arrow-glyph">→</span><span class="arrow-label">同音</span>';
    } else {
      dirEl.innerHTML = '<span class="arrow-glyph">→</span><span class="arrow-label">预告</span>';
    }

    // Next card
    if (primaryNext) {
      const nInfo = primaryNext.info;
      const prefix = isBoth ? '右 ' : isLeftOnly ? '左 ' : '';
      $('nextNoteName').textContent = prefix + nInfo.label;
      const lyricPart = !isLeftOnly && primaryNext.lyric ? ` ·「${primaryNext.lyric}」` : '';
      $('nextNoteDetail').textContent = `${nInfo.solfegeLatin} (${nInfo.solfegeCn})${lyricPart}`;
      $('nextCountdown').textContent = formatBeatsRemaining(primaryBeatsLeft);
    } else {
      $('nextNoteName').textContent = '终曲';
      $('nextNoteDetail').textContent = '已是最后一个音';
      $('nextCountdown').textContent = '结束';
    }

    updateMiniKeyboard(context);
  }

  // ---------------- Playback & Beat Scheduler ----------------
  function resetTriggerPointersForBeat(beat) {
    lastTriggeredMetronomeBeat = Math.floor(beat) - 1;
    lastTriggeredRightIdx = -1;
    for (let i = 0; i < state.song.right.length; i++) {
      if (state.song.right[i].at < beat - 1e-4) lastTriggeredRightIdx = i;
    }
    lastTriggeredLeftIdx = -1;
    for (let i = 0; i < state.song.left.length; i++) {
      if (state.song.left[i].at < beat - 1e-4) lastTriggeredLeftIdx = i;
    }
  }

  function triggerEventsUpToBeat(beat) {
    const song = state.song;
    const secPerBeat = 60 / state.bpm;

    const currentWholeBeat = Math.floor(beat + 1e-6);
    if (currentWholeBeat > lastTriggeredMetronomeBeat && currentWholeBeat < song.totalBeats) {
      const beatInBar = currentWholeBeat % song.beatsPerBar;
      if (state.metronomeEnabled && state.checkedBeats[beatInBar]) {
        audio.playMetronomeClick(beatInBar === 0 ? 'accent' : 'regular');
      }
      lastTriggeredMetronomeBeat = currentWholeBeat;
    }

    if (state.pianoSoundEnabled) {
      const playRight = state.handMode === 'both' || state.handMode === 'right';
      const playLeft = state.handMode === 'both' || state.handMode === 'left';

      if (playRight) {
        for (let i = lastTriggeredRightIdx + 1; i < song.right.length; i++) {
          const ev = song.right[i];
          if (ev.at <= beat + 1e-4) {
            if (!ev.isRest) {
              audio.playNote(ev.info.midi, ev.beats * secPerBeat * 0.92, { volume: 0.9 });
            }
            lastTriggeredRightIdx = i;
          } else {
            break;
          }
        }
      }

      if (playLeft) {
        for (let i = lastTriggeredLeftIdx + 1; i < song.left.length; i++) {
          const ev = song.left[i];
          if (ev.at <= beat + 1e-4) {
            if (!ev.isRest) {
              audio.playNote(ev.info.midi, ev.beats * secPerBeat * 0.9, {
                volume: state.handMode === 'left' ? 0.85 : 0.55
              });
            }
            lastTriggeredLeftIdx = i;
          } else {
            break;
          }
        }
      }
    }
  }

  function tickFrame(nowMs) {
    if (!state.isPlaying) return;

    const deltaSec = Math.min(0.1, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    const deltaBeats = deltaSec * (state.bpm / 60);

    if (state.isCountingIn) {
      state.countInBeat += deltaBeats;
      const whole = Math.floor(state.countInBeat + 1e-6);
      if (whole > lastTriggeredCountInBeat && whole < state.song.beatsPerBar) {
        lastTriggeredCountInBeat = whole;
        const banner = $('countInBanner');
        banner.hidden = false;
        banner.textContent = `预备拍 · ${whole + 1} / ${state.song.beatsPerBar}`;
        audio.playMetronomeClick(whole === 0 ? 'accent' : 'countin');
      }
      if (state.countInBeat >= state.song.beatsPerBar) {
        state.isCountingIn = false;
        $('countInBanner').hidden = true;
        const overflow = state.countInBeat - state.song.beatsPerBar;
        state.currentBeat = Math.min(state.song.totalBeats, state.currentBeat + overflow);
        resetTriggerPointersForBeat(state.currentBeat);
        triggerEventsUpToBeat(state.currentBeat);
      }
      syncVisuals(true);
      rafId = requestAnimationFrame(tickFrame);
      return;
    }

    state.currentBeat += deltaBeats;

    if (state.currentBeat >= state.song.totalBeats) {
      if (state.loopEnabled) {
        state.currentBeat = 0;
        resetTriggerPointersForBeat(0);
        triggerEventsUpToBeat(0);
        syncVisuals(true);
        rafId = requestAnimationFrame(tickFrame);
        return;
      } else {
        state.currentBeat = state.song.totalBeats;
        pausePlayback(true);
        syncVisuals(false);
        return;
      }
    }

    triggerEventsUpToBeat(state.currentBeat);
    syncVisuals(true);
    rafId = requestAnimationFrame(tickFrame);
  }

  function updatePlayButtonUI() {
    const btn = $('playPauseBtn');
    btn.classList.toggle('is-playing', state.isPlaying);
    btn.querySelector('.btn-icon').textContent = state.isPlaying ? '⏸' : '▶';
    btn.querySelector('.btn-text').textContent = state.isPlaying ? '暂停' : '开始跟拍';
  }

  async function requestWakeLock() {
    if (!('wakeLock' in navigator) || wakeLockSentinel) return;
    try {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
    } catch (_) {
      // ignore unsupported wake lock
    }
  }

  function releaseWakeLock() {
    if (!wakeLockSentinel) return;
    try {
      void wakeLockSentinel.release();
    } catch (_) {
      // ignore
    }
    wakeLockSentinel = null;
  }

  function startPlayback() {
    audio.unlock();
    audio.ensureContext();
    void requestWakeLock();
    if (state.currentBeat >= state.song.totalBeats - 0.05) {
      state.currentBeat = 0;
    }
    state.isPlaying = true;
    lastFrameMs = performance.now();

    if (state.countInEnabled && state.currentBeat < 0.01) {
      state.isCountingIn = true;
      state.countInBeat = 0;
      lastTriggeredCountInBeat = -1;
      $('countInBanner').hidden = false;
      $('countInBanner').textContent = `预备拍 · 1 / ${state.song.beatsPerBar}`;
      audio.playMetronomeClick('accent');
      lastTriggeredCountInBeat = 0;
    } else {
      state.isCountingIn = false;
      $('countInBanner').hidden = true;
      resetTriggerPointersForBeat(state.currentBeat);
      triggerEventsUpToBeat(state.currentBeat);
    }

    updatePlayButtonUI();
    syncVisuals(true);
    rafId = requestAnimationFrame(tickFrame);
  }

  function pausePlayback(keepFinishedPos = false) {
    state.isPlaying = false;
    state.isCountingIn = false;
    $('countInBanner').hidden = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    audio.stopAll();
    releaseWakeLock();
    if (!keepFinishedPos && state.currentBeat >= state.song.totalBeats) {
      state.currentBeat = 0;
    }
    updatePlayButtonUI();
    syncVisuals(false);
  }

  function togglePlayPause() {
    if (state.isPlaying) pausePlayback();
    else startPlayback();
  }

  function resetPlayback() {
    pausePlayback();
    state.currentBeat = 0;
    resetTriggerPointersForBeat(0);
    syncVisuals(true);
  }

  function seekToBeat(beatVal, opts = {}) {
    const clamped = Math.max(0, Math.min(state.song.totalBeats - 0.001, beatVal));
    state.currentBeat = clamped;
    state.isCountingIn = false;
    $('countInBanner').hidden = true;
    resetTriggerPointersForBeat(clamped);

    if (state.isPlaying) {
      audio.stopAll();
      triggerEventsUpToBeat(clamped);
    } else if (opts.previewNote && state.pianoSoundEnabled) {
      const ctx = getNoteContextAtBeat(state.song, clamped);
      if ((state.handMode === 'both' || state.handMode === 'right') && ctx.currentPlayable) {
        audio.playNote(ctx.currentPlayable.info.midi, 0.55);
      }
      if ((state.handMode === 'both' || state.handMode === 'left') && ctx.currentLeftPlayable) {
        audio.playNote(ctx.currentLeftPlayable.info.midi, 0.55, { volume: 0.55 });
      }
    }
    syncVisuals(true);
  }

  function stepBeat(delta) {
    const target = Math.floor(state.currentBeat + 1e-4) + delta;
    const clamped = Math.max(0, Math.min(state.song.totalBeats - 1, target));
    seekToBeat(clamped, { previewNote: true });
    if (!state.isPlaying && state.metronomeEnabled) {
      const bi = clamped % state.song.beatsPerBar;
      if (state.checkedBeats[bi]) {
        audio.unlock();
        audio.playMetronomeClick(bi === 0 ? 'accent' : 'regular');
      }
    }
  }

  function setBpm(nextBpm) {
    const clamped = Math.max(48, Math.min(152, Math.round(nextBpm)));
    state.bpm = clamped;
    $('bpmValue').textContent = String(clamped);
    $('bpmSlider').value = String(clamped);
  }

  function loadSong(songId) {
    pausePlayback();
    state.song = getSongById(songId);
    state.currentBeat = 0;
    state.checkedBeats = new Array(state.song.beatsPerBar).fill(true);
    setBpm(state.song.defaultBpm);

    $('catalogCurrent').textContent = state.song.category + ' · ' + state.song.title;

    renderBeatCheckboxes();
    renderCurrentScore();
  }

  // ---------------- Version & Changelog Dialog ----------------
  function initVersionUI() {
    const verText = 'v' + (StavePad.VERSION || '1.1.0');
    const verBtn = $('versionBtn');
    const verBadge = $('dialogVersionNum');
    if (verBtn) verBtn.textContent = verText;
    if (verBadge) verBadge.textContent = verText;

    const listEl = $('changelogList');
    if (listEl && Array.isArray(StavePad.RELEASES)) {
      listEl.innerHTML = StavePad.RELEASES.map(
        (rel) =>
          `<div class="release-block">
            <h3>v${rel.version} <span class="release-date">${rel.date}</span></h3>
            <ul>${rel.highlights.map((item) => `<li>${item}</li>`).join('')}</ul>
          </div>`
      ).join('');
    }

    const dialog = $('versionDialog');
    function refreshDialogStatus() {
      const online = navigator.onLine !== false;
      $('offlineStatusPill').textContent = online ? '当前在线' : '离线模式运行中';
      const standalone =
        global.matchMedia('(display-mode: standalone)').matches || Boolean(navigator.standalone);
      $('pwaModePill').textContent = standalone ? 'iPad 主屏幕全屏模式' : '浏览器模式';
    }

    if (verBtn && dialog) {
      verBtn.addEventListener('click', () => {
        refreshDialogStatus();
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      });
    }

    $('closeVersionBtn')?.addEventListener('click', () => dialog.close());
    dialog?.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });

    $('refreshCacheBtn')?.addEventListener('click', async () => {
      const btn = $('refreshCacheBtn');
      btn.textContent = '正在刷新…';
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.update()));
        }
        if ('caches' in global) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch (_) {
        // ignore
      }
      global.location.reload();
    });
  }

  // ---------------- Wire UI Events ----------------
  function bindEvents() {
    $('playPauseBtn').addEventListener('click', togglePlayPause);
    $('resetBtn').addEventListener('click', resetPlayback);
    $('prevBeatBtn').addEventListener('click', () => stepBeat(-1));
    $('nextBeatBtn').addEventListener('click', () => stepBeat(1));

    $('bpmSlider').addEventListener('input', (e) => setBpm(Number(e.target.value)));
    $('bpmMinusBtn').addEventListener('click', () => setBpm(state.bpm - 4));
    $('bpmPlusBtn').addEventListener('click', () => setBpm(state.bpm + 4));

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.bpm;
        setBpm(val === 'default' ? state.song.defaultBpm : Number(val));
      });
    });

    document.querySelectorAll('#themePicker button[data-theme-pick]').forEach((btn) => {
      btn.addEventListener('click', () => applyTheme(btn.dataset.themePick, true));
    });

    document.querySelectorAll('#handModePicker button[data-hand-mode]').forEach((btn) => {
      btn.addEventListener('click', () => applyHandMode(btn.dataset.handMode, true));
    });

    $('metronomeToggle').addEventListener('change', (e) => {
      state.metronomeEnabled = e.target.checked;
      syncMetronomeUI();
      if (state.metronomeEnabled && !state.isPlaying) {
        audio.unlock();
        audio.playMetronomeClick('accent');
      }
    });

    $('pianoSoundToggle').addEventListener('change', (e) => {
      state.pianoSoundEnabled = e.target.checked;
    });
    $('countInToggle').addEventListener('change', (e) => {
      state.countInEnabled = e.target.checked;
    });
    $('loopToggle').addEventListener('change', (e) => {
      state.loopEnabled = e.target.checked;
    });

    // Display options
    $('solfegeToggle').addEventListener('change', (e) => {
      state.showSolfege = e.target.checked;
      $('labelModeSelect').disabled = !state.showSolfege;
      renderCurrentScore();
    });
    $('labelModeSelect').addEventListener('change', (e) => {
      state.labelMode = e.target.value;
      renderCurrentScore();
    });
    $('noteNameToggle').addEventListener('change', (e) => {
      state.showNoteNames = e.target.checked;
      renderCurrentScore();
    });
    $('lyricsToggle').addEventListener('change', (e) => {
      state.showLyrics = e.target.checked;
      renderCurrentScore();
    });
    $('beatMarkersToggle').addEventListener('change', (e) => {
      state.showBeatMarkers = e.target.checked;
      renderCurrentScore();
    });
    $('keyboardToggle').addEventListener('change', (e) => {
      state.showKeyboard = e.target.checked;
      $('keyboardPanel').hidden = !state.showKeyboard;
    });

    const focusBtn = $('focusModeBtn');
    if (focusBtn) {
      focusBtn.addEventListener('click', () => {
        state.focusMode = !state.focusMode;
        document.body.classList.toggle('is-focus-mode', state.focusMode);
        focusBtn.classList.toggle('is-active', state.focusMode);
        focusBtn.setAttribute('aria-pressed', String(state.focusMode));
        focusBtn.textContent = state.focusMode ? '退出专注' : '专注谱面';
      });
    }

    const unlockOnce = () => audio.unlock();
    document.addEventListener('touchstart', unlockOnce, { once: true, passive: true });
    document.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });

    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, select, textarea')) return;
      if ($('versionDialog')?.open || $('catalog').open || (e.target === $('openCatalog') && e.code === 'Space')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === 'r' || e.key === 'R') {
        resetPlayback();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        stepBeat(1);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        stepBeat(-1);
      } else if (e.key === 'm' || e.key === 'M') {
        state.metronomeEnabled = !state.metronomeEnabled;
        $('metronomeToggle').checked = state.metronomeEnabled;
        syncMetronomeUI();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state.isPlaying) {
        pausePlayback();
      }
    });
  }

  function registerServiceWorker() {
    if (
      'serviceWorker' in navigator &&
      (global.location.protocol === 'https:' ||
        global.location.hostname === 'localhost' ||
        global.location.hostname === '127.0.0.1')
    ) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Offline cache is progressive enhancement
      });
    }
  }

  // ---------------- Bootstrap ----------------
  function init() {
    initSongSelector();
    buildMiniKeyboard();
    initVersionUI();
    bindEvents();
    registerServiceWorker();

    const params = new URLSearchParams(global.location.search);

    // Restore persisted or URL-overridden theme
    const initialTheme = params.get('theme') || safeStorageGet('stavepad-theme') || 'classic';
    applyTheme(initialTheme, false);

    // Restore persisted or URL-overridden hand mode (default: 'both' two-hand grand staff)
    const paramHand = params.get('hand') || (params.get('grand') === '0' ? 'right' : null);
    const initialHand = paramHand || safeStorageGet('stavepad-hand-mode') || 'both';
    state.handMode = ['both', 'right', 'left'].includes(initialHand) ? initialHand : 'both';
    document.querySelectorAll('#handModePicker button[data-hand-mode]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.handMode === state.handMode));
    });

    if (params.get('focus') === '1' && $('focusModeBtn')) {
      $('focusModeBtn').click();
    }

    const initialSong = params.get('song') || SONGS[0].id;
    loadSong(initialSong);

    if (params.get('uncheck')) {
      const idx = Number(params.get('uncheck')) - 1;
      if (idx >= 0 && idx < state.checkedBeats.length) {
        state.checkedBeats[idx] = false;
        syncMetronomeUI();
      }
    }
    if (params.get('beat')) {
      seekToBeat(Number(params.get('beat')));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
