// The before/after line: left of it the tank is finished, right of it only the layers of this step.
import { split } from '../render/stage';
import { el } from '../util/dom';
import { isShortcut } from '../util/gestures';

/** How far one press of an arrow key moves the line, as a share of the width. */
const KEY_STEP = 0.03;
/** The round grip stays at least this many pixels inside the picture. */
const GRIP_MARGIN = 24;
/** Left of this share of the width there is no room for the "Finished" label. */
const LABEL_EDGE = 0.12;

export function buildWipe(canvas: HTMLElement) {
  const line = el('div');
  line.id = 'wipe';
  line.hidden = true;
  line.tabIndex = 0;
  line.setAttribute('role', 'slider');
  line.setAttribute('aria-label', 'Compare with the finished tank');
  line.setAttribute('aria-valuemin', '0');
  line.setAttribute('aria-valuemax', '100');
  line.append(el('span', 'l', 'Finished'), el('span', 'r', 'This step'), el('i'));

  /** Put the line at this share of the width: 0 is the left edge, 1 the right. */
  const moveTo = (share: number) => {
    split.value = Math.min(Math.max(share, 0), 1);
    const width = canvas.clientWidth;
    const x = split.value * width;
    const pushRight = Math.max(GRIP_MARGIN - x, 0);
    const pushLeft = Math.max(x - width + GRIP_MARGIN, 0);
    line.style.left = `${x}px`;
    line.style.setProperty('--grip', `${pushRight - pushLeft}px`);
    line.setAttribute('aria-valuenow', String(Math.round(split.value * 100)));
    line.classList.toggle('edge', split.value < LABEL_EDGE);
  };

  line.onpointerdown = (e) => {
    line.setPointerCapture(e.pointerId);
    e.preventDefault();
    line.focus();
  };
  line.onpointermove = (e) => {
    if (line.hasPointerCapture(e.pointerId)) moveTo(e.clientX / canvas.clientWidth);
  };
  line.onkeydown = (e) => {
    const step = { ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP }[e.key];
    if (step && !isShortcut(e)) {
      moveTo(split.value + step);
      e.preventDefault();
      e.stopPropagation();
    }
  };
  return { line, moveTo };
}
