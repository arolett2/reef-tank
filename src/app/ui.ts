// The row of buttons at the bottom of the screen and the line of text above it.
import type { LeanIn } from '../controls';
import type { Hour } from '../render/reef-light';

const HOURS: [Hour, string][] = [
  ['day', 'Day'],
  ['evening', 'Evening blue'],
  ['moon', 'Moonlight'],
];
const HINT = 'Scroll or pinch to lean in. Drag to move along the glass. Click a coral or a fish.';
/** The buttons fade after this many milliseconds without a move. */
const QUIET_AFTER = 6000;

const CSS = `
  #ui[hidden] { display: none }
  #ui {
    position: fixed; left: 0; right: 0; bottom: max(18px, env(safe-area-inset-bottom));
    display: flex; flex-direction: column; align-items: center; gap: 10px;
    pointer-events: none;
    font: 14px/1.2 ui-sans-serif, system-ui, sans-serif; color: #dfe9f5;
    transition: opacity .8s;
  }
  #ui.quiet { opacity: 0 }
  #ui:focus-within { opacity: 1 }
  #ui .bar {
    display: flex; flex-wrap: wrap; justify-content: center; gap: 4px;
    padding: 5px; border-radius: 14px;
    background: rgba(9, 14, 24, .62);
    backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 1px 0 rgba(255, 255, 255, .07) inset;
    pointer-events: auto;
  }
  #ui button {
    all: unset; cursor: pointer;
    padding: 9px 14px; border-radius: 10px;
    white-space: nowrap; color: #c3d0e0;
  }
  #ui button:hover { background: rgba(255, 255, 255, .08) }
  #ui button:focus-visible { outline: 2px solid #8fc7ff; outline-offset: -2px }
  #ui button[aria-pressed=true] { background: rgba(143, 199, 255, .20); color: #fff }
  #ui i { width: 1px; margin: 7px 4px; background: rgba(255, 255, 255, .14) }
  #ui .say { min-height: 17px; text-shadow: 0 1px 6px #000, 0 0 2px #000 }
  #ui.quiet .bar { pointer-events: none }
  @media (max-width: 560px) { #ui button { padding: 9px 10px; font-size: 13px } }`;

/** Adds the style sheet and the empty panel to the page. */
const buildPanel = () => {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const ui = document.createElement('div');
  ui.id = 'ui';
  const say = document.createElement('div');
  say.className = 'say';
  const bar = document.createElement('div');
  bar.className = 'bar';
  ui.append(say, bar);
  document.body.append(ui);
  return { ui, say, bar };
};

/**
 * Fades the panel when nobody has moved for a while, and takes the hint away with it. Returns the
 * function that brings the panel back.
 */
function fadeWhenQuiet(ui: HTMLElement, say: HTMLElement) {
  let quietTimer = 0;
  const wake = () => {
    ui.classList.remove('quiet');
    clearTimeout(quietTimer);
    quietTimer = window.setTimeout(() => {
      ui.classList.add('quiet');
      if (say.textContent === HINT) say.textContent = '';
    }, QUIET_AFTER);
  };
  for (const event of ['pointermove', 'pointerdown', 'keydown', 'wheel'])
    addEventListener(event, wake, { passive: true });
  wake();
  return wake;
}

/** A few quiet buttons that fade when you just want to watch. */
export function buildUI(options: {
  lean: LeanIn;
  start: Hour;
  setHour(hour: Hour): void;
  feed(): void;
  backstage(): void;
}) {
  const { lean } = options;
  const { ui, say, bar } = buildPanel();
  const button = (label: string, act: () => void, title = '') => {
    const element = document.createElement('button');
    element.textContent = label;
    element.title = title;
    element.type = 'button';
    element.onclick = act;
    bar.append(element);
    return element;
  };

  const hourButtons = HOURS.map(([hour, label]) => button(label, () => setHour(hour)));
  const markHour = (hour: Hour) =>
    hourButtons.forEach((element, i) => element.setAttribute('aria-pressed', String(HOURS[i][0] === hour)));
  const setHour = (hour: Hour) => {
    options.setHour(hour);
    markHour(hour);
  };
  markHour(options.start);
  bar.append(document.createElement('i')); // a thin divider

  button('Feed', () => options.feed(), 'Drop a pinch of food');
  let current = -1; // which spot `Next` last went to
  const next = () => {
    current = (current + 1) % lean.spots.length;
    lean.focus(lean.spots[current]);
  };
  button('Next', next, 'Lean in on the next coral or fish');
  button('Behind the scenes', () => options.backstage(), 'See how the tank is built');
  const back = button('Step back', () => {
    current = -1;
    lean.home();
  });
  back.style.display = 'none';

  say.textContent = HINT;
  lean.onFocus = (name) => {
    say.textContent = name ?? '';
    back.style.display = name ? '' : 'none';
  };

  const wake = fadeWhenQuiet(ui, say);
  return {
    setHour,
    show: (yes: boolean) => {
      ui.hidden = !yes;
      if (yes) wake();
    },
  };
}
