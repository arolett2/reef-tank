# Tools

Run them from the repo root. "Needs dev" means that `npm run dev` must be running (port 5340); those tools open
the real page in Chromium, without a window, on a Mac with WebGPU. Install that browser once with
`npx playwright install chromium`. Results go to `artifacts/`, which is not in git. The options of each tool are
listed at the top of its file.

## Looking at the tank

| Tool | What it answers | How to run it |
| --- | --- | --- |
| `shoot.mjs` | What does it look like from here? How long does a frame take? | Needs dev. `node tools/shoot.mjs --views wide,s3 --q "t=3"` |
| `sheet.mjs` | How do all the lights compare? Or, with files: puts any pictures side by side | Needs ffmpeg, and dev for `--views`. `node tools/sheet.mjs --views wide,s1@30`, with `--tank nano` for another tank, or `node tools/sheet.mjs out.png a.png b.png` |
| `film.mjs` | What do the fish do over time, and how far and fast do they swim? | Needs dev and ffmpeg. `node tools/film.mjs --view wide --feed 4` |
| `follow.mjs` | Does the camera stay on a fish it follows? | Needs dev. `node tools/follow.mjs --spot 11` |
| `fish-shoot.mjs` | How does one fish look and move, on its own test page? | Needs dev. `node tools/fish-shoot.mjs --run close --fish 0` |
| `fish-track.mjs` | Where does the tang spend its time? With `--save`: refresh the reef shape the tests use | Needs dev. `node tools/fish-track.mjs 30000 --save`, with `--tank nano` for another tank |

## Checking it

| Tool | What it answers | How to run it |
| --- | --- | --- |
| `controls.mjs` | Do mouse, wheel, keys and buttons all work? | Needs dev. `node tools/controls.mjs` |
| `gate.mjs` | Is it fast enough during a scripted camera move? Fails if 95% of the frames are not done within 20 ms | Needs dev. `node tools/gate.mjs`, with `--limit 25` for another limit, or with `--headed` in a visible window |
| `soak.mjs` | Does it leak memory, stall or lose fish when left running? | Needs dev. `node tools/soak.mjs --minutes 20` |
| `compare-programs.mjs` | Did a change alter the generated graphics programs? | Serve the old build on port 5348 and the new one on 5346 with `share.mjs`, then `node tools/compare-programs.mjs` |
| `compare-scene.mjs` | Does everything still stand in the same place, with the same shape and light? | Serve both builds in the same way, then `node tools/compare-scene.mjs` |
| `compare-speed.mjs` | Did a change make it slower? | Serve both builds in the same way, then `node tools/compare-speed.mjs` |

## Building and serving

| Tool | What it does | How to run it |
| --- | --- | --- |
| `pack.mjs` | Shrinks the models and pictures of the finished build | Needs ffmpeg. Part of `npm run build` |
| `pack-check.mjs` | Compares the packed models and tables with the originals; fails if a number is too far off | `node tools/pack-check.mjs` |
| `share.mjs` | Serves the finished build on this computer | `node tools/share.mjs 5345 dist` (the folder is relative to the repo root) |
| `fetch.py` | Downloads the source scans and textures and checks them | `python3 tools/fetch.py` |
| `shrink-glb.py` | Scales down the images inside a model, in place | Needs ffmpeg. `python3 -I tools/shrink-glb.py 2048 model.glb` |

`browser.mjs`, `ffmpeg.mjs`, `lights.mjs`, `pack-pictures.mjs` and `packed-format.mjs` are not tools: they hold
what the others share.

## ffmpeg

`pack.mjs` needs an ffmpeg with `libaom-av1`; any version will do for the others. The `.mjs` tools look for it in this order:

1. the environment variable `FFMPEG`
2. the first line of a file `.ffmpeg-path` in the repo root (not in git)
3. `ffmpeg` on the `PATH`

`shrink-glb.py` only knows the first and the last.
