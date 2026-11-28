// The animated preview at the top of the README: title, waveforms, the console
// and the closing card, cut from the finished video on its beat grid.
// Usage: node scripts/teaser/preview.mjs <teaser.mp4> <out.gif> [bpm]
import { execFileSync } from 'node:child_process';
const [, , VIDEO, OUT, bpmArg] = process.argv;
const B = 60 / Number(bpmArg || 143.55);
// the plan's beats, as in assemble.mjs
const beats = [8, 7, 8, 11, 10, 7, 9, 9, 12, 11, 10, 7, 9, 10, 11, 14, 7, 9, 10, 14, 12, 7, 9, 11, 9, 9, 9, 7, 12, 10, 12];
const starts = [0];
let acc = beats[0] * B;
for (const b of beats.slice(1)) { const off = acc - B; starts.push(off); acc = off + b * B; }
// [clip index, from (s into the clip), length (s)]
// Four long shots, not a montage: a taste that points to the video. The third is the teaching mode (3.11).
const PICK = [[0, 0.6, 3.4], [3, 0.6, 3.8], [14, 0.4, 3.2], [30, 0.8, 3.6]];
const parts = PICK.map(([i, from, len], k) => `[0:v]trim=start=${(starts[i] + from).toFixed(3)}:duration=${len},setpts=PTS-STARTPTS,fps=10,scale=760:-1:flags=lanczos[s${k}]`);
// One palette for the whole GIF loses the rare colours: the fuchsia of the teaching mode (3.11) is a few pixels of
// one shot, and came out grey. The palette is the whole GIF's plus the teaching shot's own, merged; one palette, so
// the file stays under GitHub's limit.
const TEACH = 2;
const concat = [
  `${PICK.map((_, k) => (k === TEACH ? `[t${k}]` : `[s${k}]`)).join('')}concat=n=${PICK.length}:v=1:a=0,split=3[a][b][c]`,
  `[s${TEACH}]split[t${TEACH}][tp]`,
  `[a]palettegen=max_colors=96:stats_mode=diff[p1]`,
  `[tp]palettegen=max_colors=64:stats_mode=full[p2]`,
  `[p1][p2]hstack,palettegen=max_colors=160[p]`,
  `[b]null[bb];[c]nullsink`,
  `[bb][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
].join(';');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', VIDEO, '-filter_complex', [...parts, concat].join(';'), '-loop', '0', OUT], { stdio: 'inherit' });
console.log(OUT);
