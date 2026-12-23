# Reef tank

A home reef aquarium that runs live in your browser, drawn with [Three.js](https://threejs.org) and WebGPU.

**[Open the tank](https://arolett2.github.io/reef-tank/)** · **[Take it apart, step by step](https://arolett2.github.io/reef-tank/#behind-the-scenes)** · **[Read how it works](https://arolett2.github.io/reef-tank/explainer/)**

Needs a desktop browser with WebGPU; it is built for and tested in Chrome. The first visit downloads about 41 MB before the first picture and another 94 MB of close-up detail afterwards.

![The whole tank: rock, nine corals and ten fish](docs/explainer/img/wide.jpg)

## What you can do

- **Watch it.** A clownfish pair lives in the torch coral, a yellow tang grazes the rock, and seven chromis school in open water. Each fish decides for itself what to do.
- **Lean in.** Click a coral or a fish, or scroll, and the camera moves up to the glass.
- **Change the light.** Day, evening blue and moonlight. Coral polyps fold away at night.
- **Feed the fish.**
- **Go behind the scenes.** Nine steps take the running tank apart: triangles, paint, light, living coral, fish, water and the finishing steps, with switches and sliders for each.

![The table Acropora up close, covered in tiny cups](docs/explainer/img/cups.jpg)

## Run it yourself

You need Node 22 or newer. The history holds many versions of the 3D models, so a shallow clone is much quicker.

```bash
git clone --depth 1 https://github.com/arolett2/reef-tank.git
cd reef-tank
npm install
npm run dev
```

Then open <http://localhost:5340>.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the tank with the original, unpacked models |
| `npm test` | Tests for the fish, tank, controls and tentacles |
| `npm run check` | Type check and formatting check |
| `npm run build` | Finished site in `dist/`. Needs `ffmpeg` with AV1 support, on your `PATH` or named in `FFMPEG` |

[`tools/`](tools/README.md) holds the scripts that take pictures, time frames and compare builds.

## How it is put together

| Folder | What is in it |
|---|---|
| [`src/render`](src/render) | Light, water, glass, living tissue and the steps that finish the picture |
| [`src/scene`](src/scene) | The rock and coral layout, sand, tank and equipment |
| [`src/coral`](src/coral) | Stony corals, fleshy corals, polyps and the torch coral's moving tentacles |
| [`src/fish`](src/fish) | How the fish think and swim, and how they are drawn |
| [`src/backstage`](src/backstage) | The behind-the-scenes tour |
| [`assets`](assets) | Blender scripts that build every model, with a `SOURCE.md` beside each |
| [`public/assets`](public/assets) | The finished models |
| [`docs`](docs) | [Plan](docs/PLAN.md), [status](docs/STATUS.md), [decisions](docs/DECISIONS.md), research notes and the explainer |

To rearrange the reef, edit the three short lists in [`src/scene/layout.ts`](src/scene/layout.ts). Corals find the height of the rock by themselves. Six of them have feet modelled for the exact rock they stand on, so if you move those, look at them up close.

The Blender scripts were formatted automatically and are dense; they are kept so that every model can be traced and rebuilt.

## What is not perfect

- Beside photographs of real tanks it still loses: the fish, above all the tang, look a little like plastic, and the light is too even.
- It is heavy. The target was 60 frames a second at 2560 × 1440 on an Apple M5 Pro.
- It is not made for phones.

[STATUS.md](docs/STATUS.md) lists what was tested and what was not.

## How it was made

One person directed it and Claude, working in [Claude Code](https://claude.com/claude-code), wrote it, including the Blender scripts. **[PROMPTS.md](PROMPTS.md)** has the prompts.

## Sources and licence

- Six corals and parts of the rock and sand start from 3D scans by the [Smithsonian Institution](https://3d.si.edu), released under CC0.
- Rock and sand surfaces use textures from [Poly Haven](https://polyhaven.com), also CC0.
- The fish, torch coral, zoanthids, mushrooms and equipment were modelled from nothing.
- The exact files are listed in [docs/m0/DOWNLOADS.md](docs/m0/DOWNLOADS.md).

No licence has been chosen for this project's own code and models yet, so the usual copyright applies to them. The CC0 sources stay free for anyone to use.
