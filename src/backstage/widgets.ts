// Turns the controls listed in words.ts into buttons, switches and sliders.
import { button, el } from './dom';
import type { Control } from './words';

type Kind<K extends Control['kind']> = Extract<Control, { kind: K }>;
type LayerName = Kind<'layer'>['layer'];

/** What the widgets need from the tour. */
export interface ControlHost {
  /** Do what the control with this id does. */
  run(id: string, value: any): void;
  layerIsOn(layer: LayerName): boolean;
  setLayer(layer: LayerName, on: boolean): void;
  /** The lamps' present setting, where the choice of lamps starts. */
  hour(): string;
}

/** A switch that starts on does its work at once, while it is being built. */
export function buildControl(control: Control, host: ControlHost): HTMLElement {
  switch (control.kind) {
    case 'button':
      return button('do', control.label, () => host.run(control.id, true));
    case 'layer':
    case 'switch':
      return buildSwitch(control, host);
    case 'choice':
      return buildChoice(control, host);
    case 'slider':
      return buildSlider(control, host);
  }
}

function buildSwitch(control: Kind<'layer'> | Kind<'switch'>, host: ControlHost) {
  const startsOn = control.kind === 'switch' ? control.start : host.layerIsOn(control.layer);
  const toggle = button('sw', '', () => {
    const on = toggle.getAttribute('aria-checked') !== 'true';
    toggle.setAttribute('aria-checked', String(on));
    if (control.kind === 'switch') host.run(control.id, on);
    else host.setLayer(control.layer, on);
  });
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-checked', String(startsOn));
  const label = el('span', '', control.label);
  if (control.note) label.append(el('small', '', control.note));
  toggle.append(label, el('i'));
  if (control.kind === 'switch' && control.start) host.run(control.id, true);
  return toggle;
}

function buildChoice(control: Kind<'choice'>, host: ControlHost) {
  const { box } = labelledBox(control);
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', control.label);
  const row = el('div', 'row');
  const hint = el('small');
  const start = control.id === 'hour' ? host.hour() : control.start;
  for (const [value, text, note] of control.options) {
    const option = button('', text, () => {
      for (const other of row.children) other.setAttribute('aria-pressed', String(other === option));
      if (note !== undefined) hint.textContent = note;
      host.run(control.id, value);
    });
    option.dataset.v = value;
    option.setAttribute('aria-pressed', String(value === start));
    row.append(option);
    if (value === start && note) hint.textContent = note;
  }
  box.append(row, hint);
  return box;
}

function buildSlider(control: Kind<'slider'>, host: ControlHost) {
  const { box, label } = labelledBox(control);
  const bar = el('input');
  bar.type = 'range';
  bar.min = String(control.min);
  bar.max = String(control.max);
  bar.step = control.steps ? String((control.max - control.min) / control.steps) : 'any';
  bar.value = String(control.start);
  bar.id = `back-${control.id}`;
  bar.oninput = () => host.run(control.id, Number(bar.value));
  label.htmlFor = bar.id;
  if (control.id === 'build') label.append(el('b', 'stop')); // names the present stop
  const ends = el('div', 'ends');
  ends.append(el('span', '', control.ends[0]), el('span', '', control.ends[1]));
  box.append(bar, ends);
  return box;
}

/** `data-id` is how the tour finds a control again, to press it or move it. */
function labelledBox(control: Kind<'choice'> | Kind<'slider'>) {
  const box = el('div', control.kind);
  box.dataset.id = control.id;
  const label = el('label', '', control.label);
  box.append(label);
  return { box, label };
}
