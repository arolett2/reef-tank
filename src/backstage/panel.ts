// The panel beside the tank: steps along the top, the text of one step, and buttons to move on.
import { button, el } from '../util/dom';
import type { ChoiceId, ChoiceValues, SliderId, Step } from './step';
import { STEPS } from './words';

export interface PanelActions {
  close(): void;
  go(step: number): void;
  previous(): void;
  next(): void;
}

/** `data-id` marks each choice and slider; widgets.ts puts it there. */
export function buildPanel(actions: PanelActions) {
  const root = el('aside');
  root.id = 'back';
  root.hidden = true;
  root.setAttribute('aria-label', 'Behind the scenes');

  const header = el('header');
  header.append(
    el('strong', '', 'Behind the scenes'),
    button('shut', 'Back to the tank', () => actions.close()),
  );

  const nav = el('nav');
  nav.setAttribute('aria-label', 'Steps');
  const tabs = STEPS.map((step, i) => button('', step.name, () => actions.go(i)));
  nav.append(...tabs);

  const body = el('div', 'body');
  body.tabIndex = 0;
  body.setAttribute('role', 'group');
  body.setAttribute('aria-label', 'This step');

  const stats = el('p', 'stats');
  const footer = el('footer');
  const previous = button('', 'Back', () => actions.previous());
  const next = button('main', 'Next', () => actions.next());
  footer.append(previous, next);
  root.append(header, nav, body, stats, footer);

  /** Show the text of a step. Returns the empty board its controls belong on. */
  const showStep = (index: number) => {
    const isLast = index === STEPS.length - 1;
    tabs.forEach((tab, i) => tab.setAttribute('aria-current', i === index ? 'step' : 'false'));
    tabs[index].scrollIntoView({ block: 'nearest', inline: 'center' });
    const board = el('div', 'board');
    body.replaceChildren(...stepContent(STEPS[index], board));
    body.scrollTop = 0;
    if (isLast) body.append(explainerLink());
    previous.disabled = index === 0;
    next.textContent = isLast ? 'Finish' : `Next: ${STEPS[index + 1].name}`;
    return board;
  };
  /** Press an option of a choice in this step, unless it is missing or already pressed. */
  const press = <Id extends ChoiceId>(id: Id, value: ChoiceValues[Id]) => {
    const option = `[data-id="${id}"] [data-v="${value}"][aria-pressed=false]`;
    body.querySelector<HTMLButtonElement>(option)?.click();
  };
  /** Move a slider of this step without running its action. */
  const moveSlider = (id: SliderId, value: number) => {
    const bar = body.querySelector<HTMLInputElement>(`[data-id="${id}"] input`);
    if (bar) bar.value = String(value);
  };
  /** Name the stop that the slider of the last step has reached. */
  const nameStop = (name: string) => {
    const label = body.querySelector('.stop');
    if (label) label.textContent = name;
  };
  return { root, stats, next, showStep, press, moveSlider, nameStop };
}

/** The texts in words.ts are our own and may hold <b>, so they go in as HTML. */
const paragraph = (html: string) => {
  const p = el('p');
  p.innerHTML = html;
  return p;
};

function stepContent(step: Step, board: HTMLElement) {
  const tryIt = paragraph(`<b>Try this.</b> ${step.look}`);
  tryIt.className = 'try';
  const code = el('ul', 'code');
  for (const [file, what] of step.code) {
    const item = el('li');
    item.append(el('code', '', file), ` ${what}`);
    code.append(item);
  }
  return [
    el('h2', '', step.title),
    ...step.text.map(paragraph),
    board,
    tryIt,
    el('h3', '', 'In the code'),
    code,
  ];
}

function explainerLink() {
  const p = el('p');
  p.append('For the full story, with code walked through line by line, read ');
  const link = el('a', '', 'How the reef tank works');
  link.href = 'explainer/'; // the build places the explainer beside the tank
  link.target = '_blank';
  link.rel = 'noopener';
  p.append(link, '.');
  return p;
}

/** Hides the tank while its graphics programs are built again, and says so. */
export function buildCover() {
  const cover = el('div');
  cover.id = 'cover';
  cover.hidden = true;
  cover.setAttribute('role', 'status');
  return {
    root: cover,
    show(text: string) {
      cover.textContent = text;
      cover.hidden = false;
    },
    hide() {
      cover.hidden = true;
    },
  };
}

export type Panel = ReturnType<typeof buildPanel>;
