# Match audio

| File | Use |
| --- | --- |
| `stadium.mp3` | Looping crowd bed |
| `whistle.mp3` | Short referee blast (fouls/restarts via `REFEREE_WHISTLE`, goals, kick-off, half/full time) |

`whistle.mp3` is trimmed from a Fox Forty single-blow sample (silence removed, faded, levelled quiet under the crowd).

The kick-off cue uses the original single blow at a higher level. Half-time and full-time use two and three edits of that sample in `whistle-half.mp3` and `whistle-full.mp3`.

`goal-roar.mp3` is a separate six-second stereo effect. It plays over the continuing stadium loop. Regenerate it from the project root with `node scripts/render-goal-roar.mjs` and ffmpeg.

The attack swell, near-miss gasp, save applause and wordless chant are original stereo effects. Rebuild with `node scripts/render-crowd.mjs` and ffmpeg.

With Goal reaction audio enabled (the default), the game preloads `goal-reaction.mp3` and starts it on the goal event. It combines the supplied small-stadium crowd recording (7.01–15.85 seconds, fading over the last 0.5 seconds) with the existing `goal-roar.mp3`. The stadium loop continues underneath.
