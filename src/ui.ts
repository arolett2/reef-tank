import type { LeanIn, Spot } from './controls';

export type Hour = 'day' | 'evening' | 'moon';
/** A few quiet buttons that fade when you just want to watch. */
export function buildUI(o: {
  lean: LeanIn;
  start: Hour;
  setHour(h: Hour): void;
  feed(): void;
  backstage(): void;
  spots(): Spot[];
}) {
  const css = document.createElement('style');
  css.textContent = `
  #ui[hidden]{display:none} #ui{position:fixed;left:0;right:0;bottom:max(18px,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:10px;pointer-events:none;font:14px/1.2 ui-sans-serif,system-ui,sans-serif;color:#dfe9f5;transition:opacity .8s}
  #ui.quiet{opacity:0} #ui:focus-within{opacity:1}
  #ui .bar{display:flex;flex-wrap:wrap;justify-content:center;gap:4px;padding:5px;border-radius:14px;background:rgba(9,14,24,.62);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 1px 0 rgba(255,255,255,.07) inset;pointer-events:auto}
  #ui button{all:unset;cursor:pointer;padding:9px 14px;border-radius:10px;white-space:nowrap;color:#c3d0e0} #ui button:hover{background:rgba(255,255,255,.08)} #ui button:focus-visible{outline:2px solid #8fc7ff;outline-offset:-2px}
  #ui button[aria-pressed=true]{background:rgba(143,199,255,.20);color:#fff} #ui i{width:1px;margin:7px 4px;background:rgba(255,255,255,.14)}
  #ui .say{min-height:17px;text-shadow:0 1px 6px #000,0 0 2px #000} #ui.quiet .bar{pointer-events:none}
  @media (max-width:560px){#ui button{padding:9px 10px;font-size:13px}}`;
  document.head.append(css);
  const ui = document.createElement('div');
  ui.id = 'ui';
  const say = document.createElement('div');
  say.className = 'say';
  const bar = document.createElement('div');
  bar.className = 'bar';
  ui.append(say, bar);
  document.body.append(ui);
  const button = (label: string, act: () => void, title = '') => {
    const b = document.createElement('button');
    b.textContent = label;
    b.title = title;
    b.type = 'button';
    b.onclick = act;
    bar.append(b);
    return b;
  };
  const hours: [Hour, string][] = [
    ['day', 'Day'],
    ['evening', 'Evening blue'],
    ['moon', 'Moonlight'],
  ];
  const hb = hours.map(([h, label]) => button(label, () => pick(h)));
  const pick = (h: Hour) => {
    o.setHour(h);
    hb.forEach((b, i) => b.setAttribute('aria-pressed', String(hours[i][0] === h)));
  };
  hb.forEach((b, i) => b.setAttribute('aria-pressed', String(hours[i][0] === o.start)));
  bar.append(document.createElement('i'));
  button('Feed', () => o.feed(), 'Drop a pinch of food');
  let at = -1;
  button(
    'Next',
    () => {
      const s = o.spots();
      if (s.length) {
        at = (at + 1) % s.length;
        o.lean.focus(s[at]);
      }
    },
    'Lean in on the next coral or fish',
  );
  button('Behind the scenes', () => o.backstage(), 'See how the tank is built');
  const back = button('Step back', () => {
    at = -1;
    o.lean.home();
  });
  back.hidden = true;
  back.style.display = 'none';
  const hint = 'Scroll or pinch to lean in. Drag to move along the glass. Click a coral or a fish.';
  say.textContent = hint;
  o.lean.onFocus = (name) => {
    say.textContent = name ?? '';
    back.style.display = name ? '' : 'none';
  };
  let quiet = 0;
  const wake = () => {
    ui.classList.remove('quiet');
    clearTimeout(quiet);
    quiet = window.setTimeout(() => {
      ui.classList.add('quiet');
      if (say.textContent === hint) say.textContent = '';
    }, 6000);
  };
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel'])
    addEventListener(e, wake, { passive: true });
  wake();
  return {
    setHour: pick,
    show: (yes: boolean) => {
      ui.hidden = !yes;
      if (yes) wake();
    },
  };
}
