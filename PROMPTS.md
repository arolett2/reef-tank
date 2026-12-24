# The prompts

This project was made by talking to Claude in [Claude Code](https://claude.com/claude-code). These are the prompts that shaped it, in order. Spelling is tidied; the wording is otherwise unchanged. Messages about running things on a particular computer are left out.

## 1. The idea

> Let's make a plan to deliver a Three.js hyper-realistic coral reef aquarium.

> Help me refine the requirements for you. I'm not sure what we want to build.

Claude answered with four questions:

| Question | Answer |
|---|---|
| When it is finished and on your screen, what are you mostly doing with it? | Watch it, lean in |
| What should the scene be? | Home reef tank |
| Where may the corals, fish and rock come from? | Free scans plus Blender |
| If only one thing can be truly outstanding, which should it be? | Coral up close |

The result was [docs/PLAN.md](docs/PLAN.md), with milestones M0 to M5.

## 2. Building it

> /goal Deliver M0 to M5

`/goal` tells Claude Code to keep working until the goal is met. Claude asked for four decisions before going on:

| Question | Answer |
|---|---|
| May I download these 17 free (CC0) files, 805 MB in total? | Yes, all 17 files |
| May I save private copies of up to 5 photos to compare with our renders? | Yes, private copies |
| What should the tank's normal daytime light look like? | Crisp white-blue |
| Which look should the main torch coral have? | Pale with green tips |

> Please make your best decisions.

Most of the tank was built overnight on that sentence. Each choice Claude made is in [docs/DECISIONS.md](docs/DECISIONS.md), marked "Lead".

## 3. Learning from it

> Build an HTML explainer of what we built, with architecture and code walkthrough, as an artifact. I'm a newbie here, get me to expert.

This became [the explainer](https://arolett2.github.io/reef-tank/explainer/).

> Any way we can compress this without making quality suffer? It's like hundreds of MB, not loading.

The download before the first picture went from 275 MB to 41 MB.

> Can you make a behind-the-scenes view so we can see how it's built, 3D graphics, and learn?

This became the tour behind the "Behind the scenes" button.

> Where is this aquarium hard-coded if we wanted to generate different versions and layouts? How hard is that with the current code?

## 4. Publishing it

> Create a GitHub repo and publish this for me.

> Make sure the code is clean and respectable, and the prompt is shared too.

> Make sure it's safe to share publicly.

> Make sure this is a great clean reference implementation that is extensible before we publish it.

> Not an ad hoc mess: you will be judged on code quality, architecture, extensibility and realism.

The code was reorganised so that a tank is data and every fish and coral has a file of its own; a second, small tank shows that it works. Fresh agents reviewed it twice, and their findings were repaired.

> Show me the before and after pictures when ready.

Every change to the picture was judged on such pairs. Some were kept, such as specks in the water and sand that meets the reef. Others looked worse and were undone; [docs/DECISIONS.md](docs/DECISIONS.md) names both, from number 59 on.

## What the short prompts leave out

The prompts are short because the working habits were already agreed:

- Plan first, in milestones that each end in something you can open.
- Ask only about decisions that belong to the person. Write down every other one with its reason.
- Give independent parts to separate agents working side by side, and have fresh agents try to prove the result wrong.
- Judge looks beside real photographs, with reviewers who have not seen the work. Stop after three rounds.
- Say plainly what was not tested.
