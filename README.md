# Reef tank

A home reef aquarium that runs live in your browser, drawn with [Three.js](https://threejs.org) and WebGPU.

![The whole tank: rock, nine corals and ten fish](docs/pictures/wide.jpg)

**[Open the tank](https://arolett2.github.io/reef-tank/)** · **[Take it apart, step by step](https://arolett2.github.io/reef-tank/#behind-the-scenes)** · **[Read how it works](https://arolett2.github.io/reef-tank/explainer/)**

It needs a desktop browser with WebGPU. It was built for Chrome and tested only there. The first visit downloads 12 MB before the first picture. Another 123 MB of full pictures and close-up detail follow while you watch.

## What you can do

- **Watch it.** A clownfish pair lives in the torch coral, a yellow tang grazes the rock, and seven chromis school in open water. Each fish decides for itself what to do.
- **Lean in.** Click a coral or a fish, or scroll, and the camera moves up to the glass.
- **Change the light.** Day, evening blue and moonlight. At night the zoanthids and mushrooms draw in, the small polyps of the stony corals open wide, and the fish go to bed.
- **Feed the fish.**
- **Go behind the scenes.** Nine steps take the running tank apart: triangles, paint, light, living coral, fish, water and the finishing steps, with switches and sliders for each.

![The table Acropora up close, covered in tiny cups](docs/pictures/cups.jpg)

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
| `npm test` | Tests the fish, corals, tanks, controls, tour and import rules, without a graphics card |
| `npm run check` | Type check and formatting check |
| `npm run build` | Finished site in `dist/`. Needs `ffmpeg` with AV1 support, on your `PATH` or named in `FFMPEG` |

[`tools/`](tools/README.md) holds the scripts that take pictures, time frames and compare builds.

## Make it yours

A tank is a list of rocks, corals, fish and pumps in one file, and every fish and coral has a file of its own. Heights are never typed in: each piece is lowered onto what is below it.

The repository holds two tanks. The second is a small one with a pair of clownfish: <http://localhost:5340/?tank=nano>. Copying its file, [`nano.ts`](src/tanks/nano.ts), is the easiest way to start your own.

- [Add a tank](docs/ARCHITECTURE.md#how-to-add-a-tank)
- [Add a fish](docs/ARCHITECTURE.md#how-to-add-a-fish)
- [Add a coral](docs/ARCHITECTURE.md#how-to-add-a-coral)
- [Add equipment](docs/ARCHITECTURE.md#how-to-add-equipment)
- [Add a light](docs/ARCHITECTURE.md#how-to-add-a-light)
- [Add a step that finishes the picture](docs/ARCHITECTURE.md#how-to-add-a-picture-step)
- [Add a step to the tour](docs/ARCHITECTURE.md#how-to-add-a-tour-step)

## How it is put together

Start with [`src/app/start.ts`](src/app/start.ts), about 50 lines, and [ARCHITECTURE.md](docs/ARCHITECTURE.md).

| Folder | What is in it |
|---|---|
| [`src/tanks`](src/tanks) | The tanks, as data |
| [`src/fish`](src/fish) | How the fish think and swim, one file per species, and how they are drawn |
| [`src/coral`](src/coral) | Stony corals, soft corals and the torch coral, and one file per species |
| [`src/scene`](src/scene) | Rock, sand, glass, mirrors, lamp, room and equipment |
| [`src/render`](src/render) | Light, water, living tissue and the steps that finish the picture |
| [`src/app`](src/app) | Builds a tank from its definition and runs it |
| [`src/backstage`](src/backstage) | The behind-the-scenes tour |
| [`tests`](tests) | The tests |
| [`tools`](tools) | Scripts that take pictures, measure and pack |
| [`public/assets`](public/assets) | The finished models |
| [`assets`](assets) | Blender scripts that build the models, with a `SOURCE.md` beside each |
| [`docs`](docs) | [Architecture](docs/ARCHITECTURE.md), [models](docs/ASSETS.md), [status](docs/STATUS.md), [decisions](docs/DECISIONS.md), the [first plan](docs/PLAN.md), research notes and the explainer |

The Blender scripts are long and dense. They are kept so that every model can be traced and rebuilt.

## What is not perfect

- Beside photographs of real tanks it still loses. The fish, above all the tang, look a little like plastic, and the light is too even.
- It is heavy. It aims at 60 frames a second at 2560 × 1440 on an Apple M5 Pro, the only computer it was tested on.
- It is not made for phones.

[STATUS.md](docs/STATUS.md) lists the other limits, what was measured, and what was never tested.

## How it was made

One person directed it and Claude, working in [Claude Code](https://claude.com/claude-code), wrote it, including the Blender scripts. **[PROMPTS.md](PROMPTS.md)** has the prompts.

## Where the models come from

- Six corals and parts of the rock and sand start from 3D scans by the [Smithsonian Institution](https://3d.si.edu), released under CC0.
- Rock, sand and the stalks of the torch coral use textures from [Poly Haven](https://polyhaven.com), also CC0.
- The fish, zoanthids, mushrooms and equipment were modelled from nothing, and so was the shape of the torch coral.

[ASSETS.md](docs/ASSETS.md#where-each-model-comes-from) lists the origin of every model.

## Licence

[MIT](LICENSE): use, change and share the code, the models and the texts of this project as you like, as long as you keep the copyright notice. The CC0 scans and textures they start from stay free for anyone to use.

The program contains code from three.js, meshoptimizer and a few smaller projects; their licences are in [`public/third-party-licences.txt`](public/third-party-licences.txt), and every build carries a copy.
