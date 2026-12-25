// The tunes, as notes. How to read them is explained at the top of band.js.
//
// The keys belong together: every arena's tune fits the notes C D E G A, and so does every effect
// with a pitch (the horns, the bells, the stings), so nothing the game throws in sounds wrong.
// A bar that begins with r has room for somebody else to answer.

// A fairground waltz. Organ, a trumpet stop for the middle part, bells, and a big drum on one.
const WALTZ = `e5:2 c5 c5 d5:2 | e5:4 g5:2 | f5:2 d5 d5 e5:2 | f5:4 a5:2 | g5:2 e5 e5 f5:2 | g5:2 a5:2 b5:2 | c6:4 a5:2 | g5:2 f5:2 d5:2`;
const WALTZ_HOME = `e5:2 c5 c5 d5:2 | e5:4 g5:2 | a5:2 f5 f5 g5:2 | a5:4 c6:2 | g5 a5 g5 f5 e5:2 | d5:2 f5:2 b4:2`;
const WALTZ_MIDDLE = `c6:3 a5 c6:2 | c6:4 a5:2 | g5:3 e5 g5:2 | g5:4 e5:2 | f5:3 d5 f5:2 | f#5:2 a5:2 c6:2 | b5:3 g5 b5:2 | d6:2 b5:2 f5:2`;
const WALTZ_SECOND = `g4:4 g4:2 | g4:4 a#4:2 | c5:2 a4:2 a#4:2 | c5:4 d#5:2 | e5:4 c5:2 | b4:2 d5:2 g4:2`;
const title = {
  tempo: 176, beat: 2, bar: 6, room: 1.1, level: -10,
  chords: `C C Dm Dm C/E G7/D Am/C G7/B   C C7/E F F#o7 C/G G7 C C7
    F F#o7 C/G A7 Dm D7 G7 G7/B   C C7/E F F#o7 C/G G7 C G7`,
  parts: [
    { play: 'pipes', level: -2, wet: 0.2, gate: 0.86, notes: `${WALTZ} | ${WALTZ_HOME} | c5:5 r | r:2 g5 a5 a#5 b5 | r:6 *8 | ${WALTZ_HOME} | c5:4 r:2
      | r:2 g4 a4 b4 d5` },
    { play: 'trumpet', level: -2, pan: -0.15, wet: 0.25, gate: 0.92, up: -12, notes: `r:6 *16 | ${WALTZ_MIDDLE} | r:6 *8` },
    { play: 'glock', level: -13, pan: 0.35, wet: 0.35, notes: `r:6 | r:2 g5 c6 e6 c6 | r:6 | r:2 a5 d6 f6 d6 | r:6 *2 | r:2 c6 e6 a6 e6 | r:6 *2
      | r:2 g5 a#5 c6 e6 | r:6 | r:2 a5 c6 d#6 f#6 | r:6 *2 | g5 c6 e6 g6 e6 c6 | r:6 | ${WALTZ_MIDDLE} | ${WALTZ_HOME} | g5 c6 e6 g6 e6 c6 | r:6` },
    { play: 'trumpet', level: -12, pan: 0.3, wet: 0.3, gate: 0.94, notes: `r:6 *8 | ${WALTZ_SECOND} | e4:6 | r:6 *9 | ${WALTZ_SECOND} | e4:2 g4:2 c5:2
      | r:6` },
    { play: 'flute', level: -11, pan: 0.4, wet: 0.3, gate: 0.8, notes: `r:6 *16 | a5 c6 f6 c6 a5 f5 | a5 c6 d#6 c6 a5 f#5 | g5 c6 e6 c6 g5 e5
      | a5 c#6 e6 c#6 a5 g5 | a5 d6 f6 d6 a5 f5 | a5 c6 f#6 c6 a5 f#5 | b5 d6 g6 d6 b5 g5 | b5 d6 f6 d6 b5 g5 | r:6 *8` },
    { play: 'pipes', level: -14, pan: -0.35, wet: 0.2, gate: 0.42, strum: '..x.x.', low: 'g3', high: 'c5' },
    { play: 'tuba', level: 1, wet: 0.08, gate: 0.85, notes: `c3:2 r:4 | g2:2 r:4 | d3:2 r:4 | f3:2 r:4 | e3:2 r:4 | d3:2 r:4 | c3:2 r:4 | b2:2 r:4
      | c3:2 r:4 | e3:2 r:4 | f3:2 r:4 | f#3:2 r:4 | g3:2 r:4 | g2:2 r:4 | c3:2 r:2 g2:2 | c3:2 r:2 c3:2
      | f2:2 r:4 | f#2:2 r:4 | g2:2 r:4 | a2:2 r:4 | d3:2 r:4 | d3:2 r:4 | g2:2 r:4 | b2:2 r:4
      | c3:2 r:4 | e3:2 r:4 | f3:2 r:4 | f#3:2 r:4 | g3:2 r:4 | g2:2 r:4 | c3:2 r:2 g2:2 | g2:2 a2:2 b2:2` },
    { play: 'kick', level: 3, wet: 0.1, beat: 'x.....' },
    { play: 'snare', level: -6, pan: 0.12, wet: 0.15, beat: '..o.o. *7 | ..o.oo | ..o.o. *7 | ..oxxx | ..o.o. *7 | ..o.ox | ..o.o. *7 | ..oxxx' },
    { play: 'tambourine', level: -10, pan: -0.3, wet: 0.1, beat: '...... *16 | x.o.o. *8 | ...... *8' },
    { play: 'triangle', level: -21, pan: 0.5, wet: 0.2, beat: 'x..... | ......' },
    { play: 'crash', level: -12, pan: -0.2, wet: 0.2, beat: 'x..... | ...... *15 | o..... | ...... *7 | x..... | ...... *7' },
  ],
};

// The organist at the ice rink, and a crowd that claps back.
const RINK = `b4 b4 r d5 b4 g4 r a4 | b4:2 r:6 | c5 c5 r e5 c5 g4 r b4 | c5:2 r:6 | d5 d5 r f#5 d5 a4 r c5 | d5:2 r:6`;
const RINK_WALK = `g2:2 b2:2 d3:2 e3:2 | d3:2 b2:2 g2:2 b2:2 | c3:2 e3:2 g3:2 a3:2 | g3:2 e3:2 c3:2 c#3:2 | d3:2 a2:2 d3:2 f#3:2 | a3:2 g3:2 f#3:2 d3:2`;
const rink = {
  tempo: 144, beat: 2, bar: 8, room: 1.5, level: -9.7,
  chords: `G G C C D7 D7 Em7,A7 D7   G G C C D7 D7 C,D7 G   Em B7/D# G/D A7/C# C G/B Am7 D7`,
  parts: [
    { play: 'rinkOrgan', level: -3, wet: 0.3, gate: 0.62, under: 2, notes: `${RINK} | g5 r f#5 e5 r e5 r c#5 | d5:2 r:6 | ${RINK} | e5 r e5 g5 r f#5 r a5
      | g5:2 r:6 | r:8 *8` },
    { play: 'rinkOrgan', level: -4, wet: 0.35, gate: 0.94, under: 1, notes: `r:8 *16 | e5:3 g5:3 b5:2 | a5:3 f#5:5 | g5:3 d5:3 g5:2 | g5:3 e5:5
      | e5:3 g5:3 c6:2 | d6:3 g5:5 | r:8 *2` },
    { play: 'rinkOrgan', level: -3, wet: 0.3, gate: 0.6, under: 2, notes: `r:8 *22 | a5 a5 r a5 g5 e5 r c5 | c5 r c5 r a4 a4 a4 r` },
    { play: 'pipes', level: -15, pan: -0.4, wet: 0.35, gate: 0.4, strum: `${'..x...x. | ........ | '.repeat(8)}........ *8`, low: 'g3', high: 'c5' },
    { play: 'flute', level: -13, pan: 0.35, wet: 0.35, gate: 0.97, strum: '........ *16 | x------- *6 | ..x...x. | x.x.xxx.', low: 'g3', high: 'c5' },
    { play: 'upright', level: 0, wet: 0.06, gate: 0.85, notes: `${RINK_WALK} | e3:2 g3:2 a2:2 c#3:2 | d3:2 c3:2 b2:2 a2:2 | ${RINK_WALK}
      | c3:2 e3:2 d3:2 f#3:2 | g3:2 d3:2 g2:2 f#3:2
      | e3:3 e3:3 b2:2 | d#3:3 d#3:3 b2:2 | d3:3 d3:3 b2:2 | c#3:3 c#3:3 a2:2 | c3:3 c3:3 g2:2 | b2:3 b2:3 g2:2 | a2:2 c3:2 e3:2 c3:2
      | d3:2 d3:2 d3 d3 d3 r` },
    { play: 'kick', level: 3, wet: 0.1, beat: `${'x...x..x | x....... | '.repeat(8)}x..x..x. *6 | x...x... | x.x.xxx.` },
    { play: 'snare', level: -3, wet: 0.2, beat: `${'..x...x. | ........ | '.repeat(3)}..x...x. | ....ooxx | ${'..x...x. | ........ | '.repeat(3)}..x...x.
      | ....ooxx | ..x...x. *7 | ..oooxxx` },
    { play: 'clap', level: 9, wet: 0.5, pan: -0.25, beat: `${'........ | ..x.xxx. | '.repeat(8)}..x...x. *7 | x.x.xxx.` },
    { play: 'clap', level: 7, wet: 0.5, pan: 0.45, beat: `${'........ | ..x.xxx. | '.repeat(8)}........ *7 | x.x.xxx.` },
    { play: 'hat', level: -10, pan: 0.25, wet: 0.05, beat: 'xoxoxoxo' },
    { play: 'crash', level: -11, pan: 0.2, wet: 0.2, beat: 'x....... | ........ *7 | o....... | ........ *7 | x....... | ........ *7' },
  ],
};

// A hot evening on the roof: the bass does the talking, somebody whistles along.
const ROOF_BASS = `a2:3 a2? r:2 a3! r g3:2 e3 r g3? e3 d3? c3 | d3:3 d3? r:2 a3! r f#3:2 d3 r c3? c3 b2? g#2`;
const roof = {
  tempo: 100, beat: 4, bar: 16, swing: 0.17, room: 0.8, level: -8.1,
  chords: `Am7 D9 Am7 D9 Am7 D9 Fmaj7 E7   Dm7 G7 Cmaj7 Fmaj7 Bm7b5 E7 Am7 E7`,
  parts: [
    { play: 'whistle', level: -4, wet: 0.3, pan: 0.1, gate: 0.88, notes: `r:4 a4 c5 r d5 r e5:4 r:3 | r:4 g5 f#5:3 d5 r e5:4 r:2
      | r:4 a4 c5 r d5 r e5:2 g5:2 a5:3 | r:2 a5 g5 f#5:2 e5 d5:3 r:6
      | r:4 a4 c5 r d5 r e5:4 r:3 | r:4 g5 f#5:3 d5 r a5:4 r:2 | r:2 c6:2 a5 g5 e5:2 a5:3 g5 e5 c5:3 | b4:3 d5 r e5:3 g#5:4 r:4
      | r:2 a5:2 f5 e5 d5:2 f5:5 r:3 | b4:2 d5:2 f5:3 e5 d5:4 r:4 | r:2 g5:2 e5 d5 c5:2 e5:5 r:3 | a4:2 c5:2 e5:3 d5 c5:4 r:4
      | r:2 f5:2 d5 c5 b4:2 d5:5 r:3 | g#4:2 b4:2 d5:3 c5 b4:4 r:4 | c5:2 r e5 r a5:3 g5 e5 d5 c5 a4:2 r:2 | b4:2 r:14` },
    { play: 'marimba', level: -9, wet: 0.25, pan: -0.35, notes: `r:16 *8 | r:2 a5:2 f5 e5 d5:2 f5:5 r:3 | b4:2 d5:2 f5:3 e5 d5:4 r:4
      | r:2 g5:2 e5 d5 c5:2 e5:5 r:3 | a4:2 c5:2 e5:3 d5 c5:4 r:4 | r:2 f5:2 d5 c5 b4:2 d5:5 r:3 | g#4:2 b4:2 d5:3 c5 b4:4 r:4 | r:16 *2` },
    { play: 'wowBass', level: -3, wet: 0.05, gate: 0.8, notes: `${ROOF_BASS} | a2:3 a2? r:2 a3! r g3:2 e3 r c3 r c3 c#3
      | d3:3 d3? r:4 a3! r a3 g3 f#3 d3 c3 g#2
      | a2:3 a2? r:2 a3! r g3:2 e3 r g3? e3 d3? c3 | d3:3 d3? r:2 a3! r f#3:2 d3 r c3? c3 d3 e3 | f3:3 f3? r:2 f3! r e3:2 c3 r a2? c3 d3 d#3
      | e3:3 e3? r:2 e3! r d3:2 b2 r g#2? b2 d3 c#3
      | d3:3 d3? r:2 f3:2 a3:2 r a3? g3 f3 d3 r | g2:3 g2? r:2 b2:2 d3:2 r d3? f3 d3 b2 r | c3:3 c3? r:2 e3:2 g3:2 r g3? e3 d3 e3 r
      | f3:3 f3? r:2 e3:2 c3:2 r a2? c3 a2 a#2 r
      | b2:3 b2? r:2 d3:2 f3:2 r f3? d3 c3 d3 r | e3:3 e3? r:2 g#3:2 e3:2 r d3? c3 b2 g#2 r | a2:3 a2? r:2 a3! r g3:2 e3 r c3? d3 e3 g3
      | e3:2 r e3 g3 g#3:2 r b3! r d4:2 b3 g#3 e3 g#2` },
    { play: 'keys', level: -14, pan: -0.25, wet: 0.2, gate: 0.7, strum: `${'...x..x....x..o. | ...x..x...x..... | '.repeat(4)}x-----..x-..o... *7
      | x-..............`, low: 'g3', high: 'c5' },
    { play: 'kick', level: 4, wet: 0.05, beat: `${'x......x..x..... | x......x.ox...o. | '.repeat(4)}x.....x.x....... *7 | x...............` },
    { play: 'snare', level: -5, wet: 0.12, beat: `${'....X..o.o..X..o | '.repeat(15)}............o.xx` },
    { play: 'snap', level: 8, pan: 0.3, wet: 0.35, beat: `${'....x.......x... | '.repeat(15)}................` },
    { play: 'hat', level: -10, pan: 0.3, beat: `${'x.oox.oox.oox.o. | '.repeat(15)}................` },
    { play: 'openHat', level: -21, pan: 0.3, beat: `${'..............x. | '.repeat(15)}................` },
    { play: 'shaker', level: -12, pan: -0.45, beat: `................ *8 | xoxoxoxoxoxoxoxo *7 | ................` },
  ],
};

// All hands on deck: accordion, stamping boots and a bell.
const SHANTY = `d5:2 f5 e5:2 d5 | c5:2 a4 a4:3 | a#4:2 d5 c5:2 a#4 | a4:2 f4 f4:3`;
const SHANTY_HOME = `${SHANTY} | g4:2 a#4 d5:2 a#4 | a4:2 d5 f5:2 d5 | e5:2 f5 e5 d5 c#5`;
const SHANTY_CALL = `a4 c5 f5 a5:3 | g5:2 e5 c5:3 | f5:2 e5 d5:2 a4 | a#4:3 d5:3 | a4 c5 f5 a5:3 | g5:2 a5 a#5:2 g5 | f5:2 d5 a#4:2 d5 | e5:3 c#5:3`;
const SHANTY_BASS = `d3:3 a2:3 | a2:3 e3:3 | a#2:3 f3:3 | f3:3 c3:3`;
const ship = {
  tempo: 116, beat: 3, bar: 6, room: 0.9, level: -7.8,
  chords: `Dm Am Bb F Gm Dm A7 A7   Dm Am Bb F Gm Dm A7 Dm   F C Dm Bb F C7 Bb A7   Dm Am Bb F Gm Dm A7 Dm`,
  parts: [
    { play: 'accordion', level: -3, wet: 0.2, gate: 0.84, notes: `${SHANTY} | g4:2 a#4 a4:2 g4 | f4:2 a4 d5:3 | e5:2 f5 e5:2 c#5 | a4:3 r:3 | ${SHANTY_HOME}
      | d5:3 r:3 | ${SHANTY_CALL} | ${SHANTY_HOME} | d5:3 r:2 a4` },
    { play: 'accordion', level: -10, pan: -0.3, wet: 0.25, gate: 0.9, notes: `r:6 *16 | f4:3 c5:3 | c5:3 g4:3 | a4:3 f4:3 | f4:3 a#4:3 | f4:3 c5:3
      | e5:3 e5:3 | a#4:3 f4:3 | c#5:3 a4:3 | r:6 *8` },
    { play: 'whistle', level: -13, pan: 0.35, wet: 0.35, gate: 0.85, up: 12, notes: `r:6 *24 | ${SHANTY_HOME} | d5:3 r:3` },
    { play: 'glock', level: -17, pan: 0.4, wet: 0.35, notes: `r:6 *7 | r:3 a5 c#6 e6 | r:6 *7 | r:3 d6 c6 a5 | ${SHANTY_CALL} | r:6 *8` },
    { play: 'accordion', level: -14, pan: 0.2, wet: 0.15, gate: 0.6, strum: '..x..x', low: 'f3', high: 'a#4' },
    { play: 'tuba', level: -1, wet: 0.06, gate: 0.75, notes: `${SHANTY_BASS} | g2:3 d3:3 | d3:3 a2:3 | a2:3 e3:3 | a2:3 c#3:3 | ${SHANTY_BASS} | g2:3 a#2:3
      | d3:3 f3:3 | a3:3 a2:3 | d3:3 d3:2 e3
      | f3:3 c3:3 | e3:3 c3:3 | d3:3 a2:3 | a#2:3 f3:3 | f3:3 c3:3 | e3:3 c3:3 | d3:3 a#2:3 | a2:3 c#3:3 | ${SHANTY_BASS} | g2:3 a#2:3 | d3:3 f3:3
      | a3:3 a2:3 | d3:3 a2:3` },
    { play: 'stomp', level: 2, wet: 0.15, beat: 'x..o.. *7 | x..x.o | x..o.. *7 | x..x.o | X..X.. *7 | X..xxx | x..o.. *7 | x..x.o' },
    { play: 'tambourine', level: -9, pan: -0.35, wet: 0.12, beat: '..o..o *16 | x.oxoo *16' },
    { play: 'clap', level: 5, pan: 0.2, wet: 0.4, beat: '...... *16 | ...x.. *7 | ...xxx | ...x.. *8' },
    { play: 'shaker', level: -11, pan: 0.4, beat: 'x.oxoo' },
    { play: 'shipBell', level: -16, pan: -0.5, wet: 0.4, beat: 'x..... | ...... *15 | x.x... | ...... *15' },
  ],
};

// Dinner is served: plucked strings chase each other round the plates, a woodblock answers back.
const TABLE_BASS = `g2:3 r:3 d3:2 g3:3 r d3:2 r:2 | e3:3 r:3 b2:2 e3:3 r b2:2 r:2`;
const table = {
  tempo: 110, beat: 4, bar: 16, swing: 0.08, room: 1, level: -6.5,
  chords: `Gadd9 Em7 Cmaj7 Dsus4,D Gadd9 Em7 Am7 D   Cmaj7 D Bm7 Em7 Am7 D7sus Gadd9 D`,
  parts: [
    { play: 'zither', level: 4, wet: 0.28, gate: 1, notes: `d5:2 g5:2 r g5 a5:2 b5:3 a5 g5:2 r:2 | e5:2 g5:2 r e5 d5:2 b4:4 r:4
      | e5:2 g5:2 r g5 a5:2 g5:3 e5 d5:2 r:2 | a4:2 d5:2 r b4 a4:2 d5:4 r:4
      | d5:2 g5:2 r g5 a5:2 b5:3 d6 b5:2 r:2 | b5:2 g5:2 r e5 d5:2 e5:4 r:4 | a5 g5 e5:2 r g5 e5 d5 e5:3 d5 a4:2 r:2 | d5:2 e5:2 r d5 b4:2 a4:4 r:4
      | e5:4 g5:4 b5:6 r:2 | a5:6 g5:2 a5:4 d5:2 r:2 | b5:4 a5:4 d5:6 r:2 | g5:6 e5:2 b4:4 r:4 | e5:4 g5:4 a5:6 r:2 | g5:4 a5:4 d6:6 r:2
      | b5:2 a5:2 g5:2 d5:2 e5:3 d5 b4:2 r:2 | a4:2 b4:2 d5:2 e5:2 a5:4 r:4` },
    { play: 'marimba', level: -8, pan: -0.4, wet: 0.2, notes: `r:16 *8 | c5 e5 g5 b5 g5 e5 c5 e5 g5 b5 g5 e5 c5 e5 g5 e5
      | d5 f#5 a5 d5 f#5 a5 d5 f#5 a5 d5 f#5 a5 f#5 d5 a4 d5
      | b4 d5 f#5 a5 f#5 d5 b4 d5 f#5 a5 f#5 d5 b4 d5 f#5 d5 | e5 g5 b5 e5 g5 b5 e5 g5 b5 e5 g5 b5 g5 e5 b4 e5
      | a4 c5 e5 g5 e5 c5 a4 c5 e5 g5 e5 c5 a4 c5 e5 c5 | d5 g5 a5 d5 g5 a5 d5 g5 a5 c6 a5 g5 d5 g5 a5 g5 | r:16 *2` },
    { play: 'pizzicato', level: -7, pan: 0.35, wet: 0.2, gate: 0.6, strum: '....x.....x..... | ....x.....x...o. ', low: 'g3', high: 'c5' },
    { play: 'upright', level: -3, wet: 0.06, gate: 0.85, notes: `${TABLE_BASS} | c3:3 r:3 g2:2 c3:3 r e3:2 r:2 | d3:3 r:3 a2:2 d3:3 r f#2:2 r:2
      | ${TABLE_BASS} | a2:3 r:3 e3:2 a3:3 r e3:2 r:2 | d3:3 r:3 a2:2 d3:3 r b2:2 r:2
      | c3:3 r:3 g2:2 c3:4 r:2 e3:2 | d3:3 r:3 a2:2 d3:4 r:2 c3:2 | b2:3 r:3 f#3:2 b2:4 r:2 d3:2 | e3:3 r:3 b2:2 e3:4 r:2 g2:2 | a2:3 r:3 e3:2 a2:4 r:2 c3:2
      | d3:3 r:3 a2:2 d3:4 r:2 f#3:2 | g3:3 r:3 d3:2 g2:3 r d3:2 r:2 | d3:3 r:3 a2:2 d3:2 a2:2 f#2:2 r:2` },
    { play: 'block', pitch: 1046, level: -3, pan: 0.45, wet: 0.25, beat: '....x..x....x.x. | ....x..x....x.xx | ....x..x....x.x. | ....x..x....xxxx' },
    { play: 'block', pitch: 784, level: -3, pan: -0.2, wet: 0.25, beat: 'x.....x...x..... | x.....x...x..x..' },
    { play: 'shaker', level: -10, pan: -0.5, beat: 'x.o.x.o.x.o.x.oo' },
    { play: 'kick', level: -1, wet: 0.05, beat: 'x.......x....... *7 | x.......x...x... | x.....x.x....... *7 | x.......x...x.x.' },
    { play: 'snap', level: 5, wet: 0.35, pan: 0.1, beat: '................ *8 | ....x.......x... *7 | ....x.......x.xx' },
    { play: 'triangle', level: -22, pan: 0.5, wet: 0.3, beat: 'x............... | ................ *3' },
  ],
};

// Sitting in the grass afterwards, everybody friends again.
const PORCH = `c5:3 a4 c5:2 f5:2 | e5:3 d5 a4:4 | a#4:3 g4 a#4:2 d5:2 | d5:3 c5 g4:4 | c5:3 a4 c5:2 g5:2 | f5:3 e5 d5:4 | a#4:2 d5:2 e5:3 g5 | f5:6 r:2`;
const PORCH_UP = `d5:3 f5:3 a5:2 | g5:3 f5 c#5:4 | c5:3 f5:3 a5:2 | a5:3 f#5 c5:4 | a#4:3 d5:3 g5:2 | e5:3 d5 c5:4 | a4:3 c5:3 f5:2 | f5:2 d5:2 c5:2 a#4:2`;
const results = {
  tempo: 102, beat: 2, bar: 8, swing: 0.28, room: 1, level: -7,
  chords: `Fmaj7 Dm7 Gm7 C7 Am7 Dm7 Gm7,C7 F6   Bbmaj7 Bbm6 F/C D7 Gm7/Bb C7 F6 C7sus`,
  parts: [
    { play: 'flute', level: -4, wet: 0.3, gate: 0.92, notes: `${PORCH} | ${PORCH_UP}` },
    { play: 'glock', level: -12, pan: 0.3, wet: 0.35, up: 12, notes: `r:8 *7 | r:2 c5 f5 a5:4 | ${PORCH_UP}` },
    { play: 'accordion', level: -17, pan: -0.35, wet: 0.3, gate: 0.98, strum: '........ *8 | x------- *8', low: 'f3', high: 'a#4' },
    { play: 'ukulele', level: -5, pan: 0.3, wet: 0.15, gate: 0.9, roll: 0.011, strum: 'o.xo.oxo', low: 'c4', high: 'd5', voices: 4 },
    { play: 'upright', level: -2, wet: 0.06, gate: 0.88, notes: `f2:4 c3:3 c#3 | d3:4 a2:3 f#2 | g2:4 d3:3 b2 | c3:4 g2:3 g#2 | a2:4 e3:3 c#3
      | d3:4 a2:3 f#2 | g2:4 c3:3 e3 | f3:4 c3:2 a2:2
      | a#2:4 f3:4 | a#2:4 c#3:4 | c3:4 a2:4 | d3:4 c3:4 | a#2:4 g2:4 | c3:4 g2:3 e3 | f3:4 c3:4 | c3:4 g2:2 e2:2` },
    { play: 'kick', level: -1, wet: 0.05, beat: 'x...x..o' },
    { play: 'snap', level: 8, pan: -0.2, wet: 0.35, beat: '..x...x.' },
    { play: 'shaker', level: -10, pan: 0.4, beat: 'xoxoxoxo' },
    { play: 'triangle', level: -23, pan: -0.5, wet: 0.3, beat: '........ *7 | ....x...' },
  ],
};

export const SONGS = { title, rink, roof, ship, table, results };

// One more pair of hands on every arena's tune for the last twenty seconds. Two bars of the same
// tempo, so they fit the tune wherever they come in.
const rush = (tune, level, parts) => ({ ...tune, chords: 'C C', level, parts });

export const RUSH = {
  rink: rush(rink, -8.2, [
    { play: 'cowbell', level: -3, pan: 0.15, wet: 0.25, beat: 'x.x.x.x. | x.x.x.xx' },
    { play: 'tambourine', level: -3, pan: -0.3, wet: 0.2, beat: '.xoxoxox' },
    { play: 'snare', level: -6, wet: 0.2, beat: 'o.ooo.oo | o.ooxxxX' },
  ]),
  roof: rush(roof, -7.5, [
    { play: 'cowbell', level: -6, pan: 0.35, wet: 0.2, beat: 'x..x..x...x.x...' },
    { play: 'block', pitch: 440, level: 0, pan: -0.35, wet: 0.2, beat: '..x..x.x..x..x.x | ..x..x.x..xxx.xx' },
    { play: 'block', pitch: 330, level: 0, pan: -0.2, wet: 0.2, beat: 'x..x....x..x..x. | x..x....x....x..' },
    { play: 'openHat', level: -9, pan: 0.2, beat: '..x...x...x...x.' },
  ]),
  ship: rush(ship, -9.8, [
    { play: 'stomp', level: 0, wet: 0.15, beat: 'x..x.. | x..x.x' },
    { play: 'rim', level: -2, pan: 0.3, wet: 0.2, beat: 'x.xx.x | x.xxxx' },
    { play: 'tambourine', level: -2, pan: -0.35, wet: 0.15, beat: '.ox.ox' },
    { play: 'clap', level: 6, pan: 0.1, wet: 0.4, beat: '...x.. | ...x.x' },
  ]),
  table: rush(table, -8, [
    { play: 'block', pitch: 1175, level: -2, pan: 0.4, wet: 0.25, beat: 'x.xx.xx.x.xx.xx. | x.xx.xx.xxxxxxxx' },
    { play: 'rim', level: -4, pan: -0.35, wet: 0.2, beat: '..x...x...x...x. | ..x...x...x.x.x.' },
    { play: 'kick', level: 0, wet: 0.05, beat: 'x...x...x...x...' },
    { play: 'tambourine', level: -4, pan: -0.1, wet: 0.2, beat: '....x.......x...' },
  ]),
};
