/**
 * StavePad — Score library & pitch/timeline helpers
 * Works both via file:// and HTTP without any build step.
 */
(function (global) {
  'use strict';

  const StavePad = (global.StavePad = global.StavePad || {});

  const LETTER_SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const LETTER_DIATONIC = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
  const SOLFEGE_CN = { C: '哆', D: '来', E: '咪', F: '发', G: '嗦', A: '拉', B: '西' };
  const SOLFEGE_LATIN = { C: 'do', D: 're', E: 'mi', F: 'fa', G: 'sol', A: 'la', B: 'si' };
  const JIANPU = { C: '1', D: '2', E: '3', F: '4', G: '5', A: '6', B: '7' };

  /**
   * Parse a pitch like "C4", "F#4", "Bb3", or null/"R" for rest.
   */
  function parsePitch(pitch) {
    if (!pitch || pitch === 'R') return null;
    const match = /^([A-G])([#b]?)(-?\d)$/.exec(pitch);
    if (!match) throw new Error('Invalid pitch: ' + pitch);
    const letter = match[1];
    const accidental = match[2] || '';
    const octave = Number(match[3]);
    const accOffset = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
    const midi = (octave + 1) * 12 + LETTER_SEMITONE[letter] + accOffset;
    // Diatonic index relative to C4 = 0
    const diatonic = (octave - 4) * 7 + LETTER_DIATONIC[letter];
    const octaveDots =
      octave > 4 ? "'".repeat(octave - 4) : octave < 4 ? ','.repeat(4 - octave) : '';
    const accDisplay = accidental === '#' ? '♯' : accidental === 'b' ? '♭' : '';
    return {
      pitch,
      letter,
      accidental,
      accDisplay,
      octave,
      midi,
      diatonic,
      solfegeCn: SOLFEGE_CN[letter] + accDisplay,
      solfegeLatin: SOLFEGE_LATIN[letter] + accDisplay,
      jianpu: JIANPU[letter] + accDisplay + octaveDots,
      label: letter + accDisplay + octave
    };
  }

  /**
   * Helper to turn compact measure arrays into flattened timed events.
   * Each entry in a measure is [pitchOrRest, beats, lyric?]
   */
  function compileHand(measures, beatsPerBar, hand) {
    const events = [];
    let barIndex = 0;
    let idCounter = 0;
    for (const measure of measures) {
      let beatInBar = 0;
      for (const item of measure) {
        const [rawPitch, beats, lyric = ''] = item;
        const at = barIndex * beatsPerBar + beatInBar;
        const end = at + beats;
        const parsed = parsePitch(rawPitch);
        events.push({
          id: hand + '-' + idCounter++,
          hand,
          bar: barIndex,
          beatInBar,
          at,
          end,
          beats,
          isRest: !parsed,
          pitch: parsed ? parsed.pitch : null,
          info: parsed,
          lyric
        });
        beatInBar = Math.round((beatInBar + beats) * 1000) / 1000;
      }
      if (Math.abs(beatInBar - beatsPerBar) > 1e-4) {
        throw new Error(
          `Measure ${barIndex + 1} (${hand}) sums to ${beatInBar} beats, expected ${beatsPerBar}`
        );
      }
      barIndex++;
    }
    return events;
  }

  function buildSong(def) {
    const beatsPerBar = def.timeSignature[0];
    const beatUnit = def.timeSignature[1];
    const right = compileHand(def.rightMeasures, beatsPerBar, 'right');
    const left = def.leftMeasures ? compileHand(def.leftMeasures, beatsPerBar, 'left') : [];
    const totalBars = def.rightMeasures.length;
    const totalBeats = totalBars * beatsPerBar;
    const playableRight = right.filter((e) => !e.isRest);
    const playableLeft = left.filter((e) => !e.isRest);
    return {
      ...def,
      beatsPerBar,
      beatUnit,
      totalBars,
      totalBeats,
      right,
      left,
      playableRight,
      playableLeft
    };
  }

  const RAW_SONGS = [
    {
      id: 'two-tigers',
      title: '两只老虎',
      subtitle: '雅克兄弟 · 完整 8 小节',
      category: '入门童谣',
      difficulty: '入门',
      key: 'C 大调',
      timeSignature: [4, 4],
      defaultBpm: 96,
      barsPerSystem: 4,
      description: '完整八小节《两只老虎》，第 5–6 小节加入轻快的八分音符，最后两小节下行到低音嗦再回中央 C。',
      rightMeasures: [
        [['C4', 1, '两'], ['D4', 1, '只'], ['E4', 1, '老'], ['C4', 1, '虎']],
        [['C4', 1, '两'], ['D4', 1, '只'], ['E4', 1, '老'], ['C4', 1, '虎']],
        [['E4', 1, '跑'], ['F4', 1, '得'], ['G4', 2, '快']],
        [['E4', 1, '跑'], ['F4', 1, '得'], ['G4', 2, '快']],
        [['G4', 0.5, '一'], ['A4', 0.5, '只'], ['G4', 0.5, '没'], ['F4', 0.5, '有'], ['E4', 1, '眼'], ['C4', 1, '睛']],
        [['G4', 0.5, '一'], ['A4', 0.5, '只'], ['G4', 0.5, '没'], ['F4', 0.5, '有'], ['E4', 1, '尾'], ['C4', 1, '巴']],
        [['C4', 1, '真'], ['G3', 1, '奇'], ['C4', 2, '怪']],
        [['C4', 1, '真'], ['G3', 1, '奇'], ['C4', 2, '怪']]
      ],
      leftMeasures: [
        [['C3', 4]],
        [['C3', 4]],
        [['C3', 4]],
        [['G2', 4]],
        [['C3', 4]],
        [['C3', 4]],
        [['C3', 2], ['G2', 2]],
        [['C3', 4]]
      ]
    },
    {
      id: 'merry-christmas',
      title: 'We Wish You a Merry Christmas',
      subtitle: '祝你圣诞快乐 · 完整 17 小节（3/4 拍）',
      category: '节日经典',
      difficulty: '初级',
      key: 'C 大调（全白键）',
      timeSignature: [3, 4],
      defaultBpm: 108,
      barsPerSystem: 4,
      description: '三拍子圆舞曲律动（强-弱-弱），C 大调全白键编配。第 1 小节前两拍休止，第 3 拍弱起进入旋律。',
      rightMeasures: [
        [['R', 1], ['R', 1], ['G4', 1, 'We']],
        [['C5', 1, 'wish'], ['C5', 0.5, 'you'], ['D5', 0.5, 'a'], ['C5', 0.5, 'mer-'], ['B4', 0.5, 'ry']],
        [['A4', 1, 'Christ-'], ['A4', 1, 'mas,'], ['A4', 1, 'we']],
        [['D5', 1, 'wish'], ['D5', 0.5, 'you'], ['E5', 0.5, 'a'], ['D5', 0.5, 'mer-'], ['C5', 0.5, 'ry']],
        [['B4', 1, 'Christ-'], ['G4', 1, 'mas,'], ['G4', 1, 'we']],
        [['E5', 1, 'wish'], ['E5', 0.5, 'you'], ['F5', 0.5, 'a'], ['E5', 0.5, 'mer-'], ['D5', 0.5, 'ry']],
        [['C5', 1, 'Christ-'], ['A4', 1, 'mas'], ['G4', 0.5, 'and'], ['G4', 0.5, 'a']],
        [['A4', 1, 'hap-'], ['D5', 1, 'py'], ['B4', 1, 'New']],
        [['C5', 2, 'Year!'], ['G4', 1, 'Good']],
        [['C5', 1, 'ti-'], ['C5', 1, 'dings'], ['C5', 1, 'we']],
        [['B4', 2, 'bring'], ['B4', 1, 'to']],
        [['C5', 1, 'you'], ['B4', 1, 'and'], ['A4', 1, 'your']],
        [['G4', 2, 'kin.'], ['D5', 1, 'Good']],
        [['E5', 1, 'ti-'], ['D5', 1, 'dings'], ['C5', 1, 'for']],
        [['G5', 1, 'Christ-'], ['G4', 1, 'mas'], ['G4', 0.5, 'and'], ['G4', 0.5, 'a']],
        [['A4', 1, 'hap-'], ['D5', 1, 'py'], ['B4', 1, 'New']],
        [['C5', 3, 'Year!']]
      ],
      leftMeasures: [
        [['R', 3]],
        [['C3', 3]],
        [['F3', 3]],
        [['D3', 3]],
        [['G2', 3]],
        [['E3', 3]],
        [['A2', 3]],
        [['F3', 1], ['D3', 1], ['G2', 1]],
        [['C3', 3]],
        [['C3', 3]],
        [['G2', 3]],
        [['A2', 3]],
        [['G2', 3]],
        [['C3', 3]],
        [['G2', 3]],
        [['F3', 1], ['D3', 1], ['G2', 1]],
        [['C3', 3]]
      ]
    },
    {
      id: 'twinkle-star',
      title: '小星星',
      subtitle: 'Twinkle Twinkle Little Star · 完整 12 小节',
      category: '入门童谣',
      difficulty: '入门',
      key: 'C 大调',
      timeSignature: [4, 4],
      defaultBpm: 92,
      barsPerSystem: 4,
      description: '经典的 A–B–A 三段式完整旋律，全部由四分音符与二分音符组成，非常适合熟悉稳拍与音高跳进。',
      rightMeasures: [
        [['C4', 1, '一'], ['C4', 1, '闪'], ['G4', 1, '一'], ['G4', 1, '闪']],
        [['A4', 1, '亮'], ['A4', 1, '晶'], ['G4', 2, '晶']],
        [['F4', 1, '满'], ['F4', 1, '天'], ['E4', 1, '都'], ['E4', 1, '是']],
        [['D4', 1, '小'], ['D4', 1, '星'], ['C4', 2, '星']],
        [['G4', 1, '挂'], ['G4', 1, '在'], ['F4', 1, '天'], ['F4', 1, '空']],
        [['E4', 1, '放'], ['E4', 1, '光'], ['D4', 2, '明']],
        [['G4', 1, '好'], ['G4', 1, '像'], ['F4', 1, '许'], ['F4', 1, '多']],
        [['E4', 1, '小'], ['E4', 1, '眼'], ['D4', 2, '睛']],
        [['C4', 1, '一'], ['C4', 1, '闪'], ['G4', 1, '一'], ['G4', 1, '闪']],
        [['A4', 1, '亮'], ['A4', 1, '晶'], ['G4', 2, '晶']],
        [['F4', 1, '满'], ['F4', 1, '天'], ['E4', 1, '都'], ['E4', 1, '是']],
        [['D4', 1, '小'], ['D4', 1, '星'], ['C4', 2, '星']]
      ],
      leftMeasures: [
        [['C3', 2], ['E3', 2]],
        [['F3', 2], ['C3', 2]],
        [['F3', 2], ['C3', 2]],
        [['G2', 2], ['C3', 2]],
        [['C3', 2], ['F3', 2]],
        [['C3', 2], ['G2', 2]],
        [['C3', 2], ['F3', 2]],
        [['C3', 2], ['G2', 2]],
        [['C3', 2], ['E3', 2]],
        [['F3', 2], ['C3', 2]],
        [['F3', 2], ['C3', 2]],
        [['G2', 2], ['C3', 2]]
      ]
    },
    {
      id: 'jingle-bells',
      title: '铃儿响叮当',
      subtitle: 'Jingle Bells · 完整 16 小节副歌',
      category: '节日经典',
      difficulty: '初级',
      key: 'C 大调',
      timeSignature: [4, 4],
      defaultBpm: 112,
      barsPerSystem: 4,
      description: '从 Piano Playground 的 4 小节扩展为完整 16 小节副歌，包含附点四分音符与欢快的连续同音节奏。',
      rightMeasures: [
        [['E4', 1, 'Jin-'], ['E4', 1, 'gle'], ['E4', 2, 'bells,']],
        [['E4', 1, 'jin-'], ['E4', 1, 'gle'], ['E4', 2, 'bells,']],
        [['E4', 1, 'jin-'], ['G4', 1, 'gle'], ['C4', 1.5, 'all'], ['D4', 0.5, 'the']],
        [['E4', 4, 'way!']],
        [['F4', 1, 'Oh,'], ['F4', 1, 'what'], ['F4', 1.5, 'fun'], ['F4', 0.5, 'it']],
        [['F4', 1, 'is'], ['E4', 1, 'to'], ['E4', 1, 'ride'], ['E4', 0.5, 'in'], ['E4', 0.5, 'a']],
        [['E4', 1, 'one-'], ['D4', 1, 'horse'], ['D4', 1, 'o-'], ['E4', 1, 'pen']],
        [['D4', 2, 'sleigh,'], ['G4', 2, 'hey!']],
        [['E4', 1, 'Jin-'], ['E4', 1, 'gle'], ['E4', 2, 'bells,']],
        [['E4', 1, 'jin-'], ['E4', 1, 'gle'], ['E4', 2, 'bells,']],
        [['E4', 1, 'jin-'], ['G4', 1, 'gle'], ['C4', 1.5, 'all'], ['D4', 0.5, 'the']],
        [['E4', 4, 'way!']],
        [['F4', 1, 'Oh,'], ['F4', 1, 'what'], ['F4', 1.5, 'fun'], ['F4', 0.5, 'it']],
        [['F4', 1, 'is'], ['E4', 1, 'to'], ['E4', 1, 'ride'], ['E4', 0.5, 'in'], ['E4', 0.5, 'a']],
        [['G4', 1, 'one-'], ['G4', 1, 'horse'], ['F4', 1, 'o-'], ['D4', 1, 'pen']],
        [['C4', 4, 'sleigh!']]
      ],
      leftMeasures: [
        [['C3', 4]],
        [['C3', 4]],
        [['C3', 4]],
        [['C3', 4]],
        [['F3', 4]],
        [['C3', 4]],
        [['D3', 4]],
        [['G2', 4]],
        [['C3', 4]],
        [['C3', 4]],
        [['C3', 4]],
        [['C3', 4]],
        [['F3', 4]],
        [['C3', 4]],
        [['G2', 4]],
        [['C3', 4]]
      ]
    },
    {
      id: 'ode-to-joy',
      title: '欢乐颂',
      subtitle: '贝多芬第九交响曲主题 · 完整 16 小节',
      category: '古典入门',
      difficulty: '初级',
      key: 'C 大调',
      timeSignature: [4, 4],
      defaultBpm: 100,
      barsPerSystem: 4,
      description: '从 8 小节补全为完整 16 小节（A–A\'–B–A\'），留意句尾一拍半附点与中段轻巧的八分音符。',
      rightMeasures: [
        [['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1]],
        [['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1]],
        [['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1]],
        [['E4', 1.5], ['D4', 0.5], ['D4', 2]],
        [['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1]],
        [['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1]],
        [['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1]],
        [['D4', 1.5], ['C4', 0.5], ['C4', 2]],
        [['D4', 1], ['D4', 1], ['E4', 1], ['C4', 1]],
        [['D4', 1], ['E4', 0.5], ['F4', 0.5], ['E4', 1], ['C4', 1]],
        [['D4', 1], ['E4', 0.5], ['F4', 0.5], ['E4', 1], ['D4', 1]],
        [['C4', 1], ['D4', 1], ['G3', 2]],
        [['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1]],
        [['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1]],
        [['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1]],
        [['D4', 1.5], ['C4', 0.5], ['C4', 2]]
      ],
      leftMeasures: [
        [['C3', 4]],
        [['G2', 4]],
        [['C3', 4]],
        [['G2', 4]],
        [['C3', 4]],
        [['G2', 4]],
        [['C3', 2], ['G2', 2]],
        [['C3', 4]],
        [['G2', 4]],
        [['G2', 4]],
        [['G2', 4]],
        [['C3', 2], ['G2', 2]],
        [['C3', 4]],
        [['G2', 4]],
        [['C3', 2], ['G2', 2]],
        [['C3', 4]]
      ]
    },
    {
      id: 'mary-lamb',
      title: '玛丽有只小羊羔',
      subtitle: 'Mary Had a Little Lamb · 完整 8 小节',
      category: '入门童谣',
      difficulty: '入门',
      key: 'C 大调',
      timeSignature: [4, 4],
      defaultBpm: 96,
      barsPerSystem: 4,
      description: '仅使用 C–D–E–G 四个白键，节奏平稳清晰，适合初学者边看五线谱边跟节拍器弹奏。',
      rightMeasures: [
        [['E4', 1, 'Ma-'], ['D4', 1, 'ry'], ['C4', 1, 'had'], ['D4', 1, 'a']],
        [['E4', 1, 'lit-'], ['E4', 1, 'tle'], ['E4', 2, 'lamb,']],
        [['D4', 1, 'lit-'], ['D4', 1, 'tle'], ['D4', 2, 'lamb,']],
        [['E4', 1, 'lit-'], ['G4', 1, 'tle'], ['G4', 2, 'lamb.']],
        [['E4', 1, 'Ma-'], ['D4', 1, 'ry'], ['C4', 1, 'had'], ['D4', 1, 'a']],
        [['E4', 1, 'lit-'], ['E4', 1, 'tle'], ['E4', 1, 'lamb,'], ['E4', 1, 'its']],
        [['D4', 1, 'fleece'], ['D4', 1, 'was'], ['E4', 1, 'white'], ['D4', 1, 'as']],
        [['C4', 4, 'snow.']]
      ],
      leftMeasures: [
        [['C3', 4]],
        [['C3', 4]],
        [['G2', 4]],
        [['C3', 4]],
        [['C3', 4]],
        [['C3', 4]],
        [['G2', 4]],
        [['C3', 4]]
      ]
    },
    {
      id: 'canon-duet',
      title: '卡农 · 入门双手版',
      subtitle: '帕赫贝尔 D 大调卡农（C 大调简化 · 8 小节）',
      category: '古典双手',
      difficulty: '初级',
      key: 'C 大调',
      timeSignature: [4, 4],
      defaultBpm: 76,
      barsPerSystem: 4,
      description: '经典的 C–G–Am–Em–F–C–F–G 低音进行，前四小节左右手同步二分音符热身，后四小节右手流动四分音符配合左手二拍低音。',
      rightMeasures: [
        [['E5', 2], ['D5', 2]],
        [['C5', 2], ['B4', 2]],
        [['A4', 2], ['G4', 2]],
        [['A4', 2], ['B4', 2]],
        [['C5', 1], ['E5', 1], ['D5', 1], ['B4', 1]],
        [['C5', 1], ['A4', 1], ['B4', 1], ['G4', 1]],
        [['A4', 1], ['F4', 1], ['G4', 1], ['E4', 1]],
        [['A4', 1], ['B4', 1], ['C5', 2]]
      ],
      leftMeasures: [
        [['C3', 2], ['G2', 2]],
        [['A2', 2], ['E3', 2]],
        [['F3', 2], ['C3', 2]],
        [['F3', 2], ['G2', 2]],
        [['C3', 2], ['G2', 2]],
        [['A2', 2], ['E3', 2]],
        [['F3', 2], ['C3', 2]],
        [['F3', 1], ['G2', 1], ['C3', 2]]
      ]
    },
    {
      // Piano Playground · always-with-me · chongchong-36bar-v2
      id: 'always-with-me',
      title: '与你同在',
      subtitle: '千与千寻 · Always With Me',
      category: '动漫与流行',
      difficulty: '进阶',
      key: 'F 大调',
      timeSignature: [3, 4],
      defaultBpm: 90,
      barsPerSystem: 4,
      description: '《千与千寻》片尾曲，双手版共 36 小节。前奏第一拍左手先弹，第二拍右手加入。建议从 60 BPM 练起，熟练后加到 90 BPM。',
      rightMeasures: [
        [['R', 1], ['F4', 1], ['A4', 1]],
        [['R', 1], ['F4', 1], ['A4', 1]],
        [['R', 1], ['F4', 1], ['A4', 1]],
        [['F4', 2], ['F4', 0.5], ['G4', 0.5]],
        [['A4', 0.5], ['F4', 0.5], ['C5', 1], ['A4', 1]],
        [['G4', 1], ['C5', 1], ['G4', 1]],
        [['F4', 0.5], ['D4', 0.5], ['A4', 1], ['F4', 1]],
        [['E4', 2], ['F4', 0.5], ['E4', 0.5]],
        [['D4', 1], ['E4', 1], ['F4', 0.5], ['G4', 0.5]],
        [['C4', 1], ['F4', 1], ['G4', 0.5], ['A4', 0.5]],
        [['Bb4', 1], ['Bb4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4', 0.5]],
        [['G4', 2], ['F4', 0.5], ['G4', 0.5]],
        [['A4', 0.5], ['F4', 0.5], ['C5', 1], ['A4', 1]],
        [['G4', 1], ['C5', 1], ['G4', 1]],
        [['F4', 0.5], ['D4', 0.5], ['D4', 1], ['E4', 0.5], ['F4', 0.5]],
        [['C4', 2], ['C4', 1]],
        [['D4', 1], ['E4', 1], ['F4', 0.5], ['G4', 0.5]],
        [['C4', 1], ['F4', 1], ['G4', 0.5], ['A4', 0.5]],
        [['Bb4', 1], ['Bb4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4', 0.5]],
        [['F4', 2], ['A4', 0.5], ['Bb4', 0.5]],
        [['C5', 1], ['C5', 1], ['C5', 1]],
        [['C5', 1], ['C5', 0.5], ['D5', 0.5], ['C5', 0.5], ['Bb4', 0.5]],
        [['A4', 1], ['A4', 1], ['A4', 1]],
        [['A4', 1], ['A4', 0.5], ['Bb4', 0.5], ['A4', 0.5], ['G4', 0.5]],
        [['F4', 1], ['F4', 1], ['F4', 0.5], ['E4', 0.5]],
        [['D4', 1], ['E4', 1], ['F4', 1]],
        [['G4', 1], ['G4', 0.5], ['A4', 0.5], ['G4', 0.5], ['A4', 0.5]],
        [['G4', 2], ['A4', 0.5], ['Bb4', 0.5]],
        [['C5', 1], ['C5', 1], ['C5', 1]],
        [['C5', 1], ['C5', 0.5], ['D5', 0.5], ['C5', 0.5], ['Bb4', 0.5]],
        [['A4', 1], ['A4', 1], ['A4', 1]],
        [['A4', 0.5], ['Bb4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4', 0.5], ['E4', 0.5]],
        [['D4', 1], ['E4', 1], ['F4', 0.5], ['G4', 0.5]],
        [['C4', 1], ['F4', 1], ['G4', 0.5], ['A4', 0.5]],
        [['G4', 2], ['G4', 0.5], ['F4', 0.5]],
        [['F4', 3]]
      ],
      leftMeasures: [
        [['F3', 1], ['C4', 1], ['R', 1]],
        [['F3', 1], ['C4', 1], ['R', 1]],
        [['F3', 1], ['C4', 1], ['R', 1]],
        [['F3', 3]],
        [['F3', 3]],
        [['E3', 3]],
        [['D3', 3]],
        [['C3', 3]],
        [['D3', 3]],
        [['E3', 3]],
        [['D3', 3]],
        [['C3', 3]],
        [['F3', 3]],
        [['E3', 3]],
        [['D3', 3]],
        [['E3', 3]],
        [['D3', 3]],
        [['E3', 3]],
        [['C3', 3]],
        [['F3', 3]],
        [['F3', 3]],
        [['E3', 3]],
        [['D3', 3]],
        [['C3', 3]],
        [['D3', 3]],
        [['F3', 3]],
        [['G3', 3]],
        [['C3', 3]],
        [['F3', 3]],
        [['E3', 3]],
        [['D3', 3]],
        [['C3', 3]],
        [['D3', 3]],
        [['E3', 3]],
        [['C3', 3]],
        [['F3', 3]]
      ]
    }
  ];

  const SONGS = RAW_SONGS.map(buildSong);

  /**
   * Find the current active note and the upcoming next playable note at a given beat.
   */
  function getNoteContextAtBeat(song, beat) {
    const clampedBeat = Math.max(0, Math.min(beat, song.totalBeats));
    const currentRight =
      song.right.find((e) => e.at <= clampedBeat + 1e-6 && clampedBeat < e.end - 1e-6) || null;
    const currentLeft =
      song.left.find((e) => e.at <= clampedBeat + 1e-6 && clampedBeat < e.end - 1e-6) || null;

    // Next playable right-hand note strictly after currentRight's onset (or after clampedBeat if in a rest)
    const refBeatRight = currentRight && !currentRight.isRest ? currentRight.at : clampedBeat - 1e-6;
    const nextRight = song.playableRight.find((e) => e.at > refBeatRight + 1e-6) || null;

    // Next playable left-hand note strictly after currentLeft's onset (or after clampedBeat if in a rest)
    const refBeatLeft = currentLeft && !currentLeft.isRest ? currentLeft.at : clampedBeat - 1e-6;
    const nextLeft = song.playableLeft.find((e) => e.at > refBeatLeft + 1e-6) || null;

    const currentPlayable = currentRight && !currentRight.isRest ? currentRight : null;
    const currentLeftPlayable = currentLeft && !currentLeft.isRest ? currentLeft : null;

    let direction = null;
    if (currentPlayable && nextRight) {
      const diff = nextRight.info.midi - currentPlayable.info.midi;
      direction = diff > 0 ? 'up' : diff < 0 ? 'down' : 'same';
    }

    let leftDirection = null;
    if (currentLeftPlayable && nextLeft) {
      const diff = nextLeft.info.midi - currentLeftPlayable.info.midi;
      leftDirection = diff > 0 ? 'up' : diff < 0 ? 'down' : 'same';
    }

    const barIndex = Math.min(song.totalBars - 1, Math.floor(clampedBeat / song.beatsPerBar));
    const beatInBar = clampedBeat - barIndex * song.beatsPerBar;
    const beatNumber = Math.floor(beatInBar) + 1;

    return {
      beat: clampedBeat,
      barIndex,
      beatInBar,
      beatNumber,
      currentRight,
      currentPlayable,
      currentLeft,
      currentLeftPlayable,
      nextRight,
      nextLeft,
      beatsUntilNext: nextRight ? Math.max(0, nextRight.at - clampedBeat) : null,
      beatsUntilNextLeft: nextLeft ? Math.max(0, nextLeft.at - clampedBeat) : null,
      direction,
      leftDirection
    };
  }

  StavePad.parsePitch = parsePitch;
  StavePad.SONGS = SONGS;
  StavePad.getSongById = (id) => SONGS.find((s) => s.id === id) || SONGS[0];
  StavePad.getNoteContextAtBeat = getNoteContextAtBeat;
})(typeof window !== 'undefined' ? window : globalThis);
