// Turns the controls of a step into buttons, switches and sliders.
import type { CoralId } from '../coral/species';
import type { Hour } from '../render/reef-light';
import { button, el } from '../util/dom';
import type {
  ChoiceId,
  ChoiceValues,
  Control,
  ControlId,
  LayerControl,
  LayerSwitch,
  SliderControl,
  SliderId,
  SwitchControl,
} from './step';

type AnyChoice = Extract<Control, { kind: 'choice' }>;

/** What the widgets need from the tour. */
export interface ControlHost {
  /** Do what the control with this id does. */
  run(id: ControlId, value?: unknown): void;
  layerIsOn(layer: LayerSwitch): boolean;
  setLayer(layer: LayerSwitch, on: boolean): void;
  /** Look at this coral, if the step offers a choice of corals. */
  showCoral(coral: CoralId): void;
  /** The lamps' present setting, where the choice of lamps starts. */
  hour(): Hour;
}

/**
 * The controls of one step. A choice or a slider can also be moved from outside, by its id. A switch that
 * starts on does its work at once, while it is being built.
 */
export function buildBoard(controls: readonly Control[], host: ControlHost) {
  const element = el('div', 'board');
  const choices = new Map<ChoiceId, ReturnType<typeof buildChoice>>();
  const sliders = new Map<SliderId, ReturnType<typeof buildSlider>>();

  const build = (control: Control): HTMLElement => {
    switch (control.kind) {
      case 'button':
        return button('do', control.label, () => host.run(control.id));
      case 'layer':
      case 'switch':
        return buildSwitch(control, host);
      case 'choice': {
        const choice = buildChoice(control, host);
        choices.set(control.id, choice);
        return choice.box;
      }
      case 'slider': {
        const slider = buildSlider(control, host);
        sliders.set(control.id, slider);
        return slider.box;
      }
    }
  };
  element.append(...controls.map(build));

  return {
    element,
    /** Take this option of a choice, unless the step does not offer it or it is already taken. */
    choose<Id extends ChoiceId>(id: Id, value: ChoiceValues[Id]) {
      choices.get(id)?.change(value);
    },
    /** Move a slider without running its action, and name the place it has reached. */
    moveSlider(id: SliderId, value: number, name: string) {
      sliders.get(id)?.moveTo(value, name);
    },
  };
}
export type Board = ReturnType<typeof buildBoard>;

function buildSwitch(control: LayerControl | SwitchControl, host: ControlHost) {
  let on = control.kind === 'switch' ? control.start : host.layerIsOn(control.layer);
  const toggle = button('sw', '', () => {
    on = !on;
    toggle.setAttribute('aria-checked', String(on));
    if (control.kind === 'switch') host.run(control.id, on);
    else host.setLayer(control.layer, on);
  });
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-checked', String(on));
  const label = el('span', '', control.label);
  if (control.note) label.append(el('small', '', control.note));
  toggle.append(label, el('i'));
  if (control.kind === 'switch' && control.start) host.run(control.id, true);
  return toggle;
}

function buildChoice(control: AnyChoice, host: ControlHost) {
  const { box } = labelledBox(control);
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', control.label);
  const row = el('div', 'row');
  const hint = el('small');
  box.append(row, hint);

  let chosen: string = control.id === 'hour' ? host.hour() : control.start;
  const options = control.options.map(([value, text, note]) => ({
    value: value as string,
    note,
    option: button('', text, () => choose(value)),
  }));
  const show = () => {
    for (const { value, option, note } of options) {
      option.setAttribute('aria-pressed', String(value === chosen));
      if (value === chosen) hint.textContent = note ?? '';
    }
  };
  const choose = (value: string) => {
    chosen = value;
    show();
    host.run(control.id, value);
  };
  row.append(...options.map(({ option }) => option));
  show();
  return {
    box,
    /** As if its button was pressed, but only if this is another option than the present one. */
    change(value: string) {
      if (value !== chosen && options.some((one) => one.value === value)) choose(value);
    },
  };
}

function buildSlider(control: SliderControl, host: ControlHost) {
  const { box, label } = labelledBox(control);
  const bar = el('input');
  bar.type = 'range';
  bar.min = String(control.min);
  bar.max = String(control.max);
  bar.step = control.steps ? String((control.max - control.min) / control.steps) : 'any';
  bar.value = String(control.start);
  bar.id = `back-${control.id}`;
  bar.oninput = () => {
    host.run(control.id, Number(bar.value));
    if (control.coral) host.showCoral(control.coral);
  };
  label.htmlFor = bar.id;
  const stop = el('b', 'stop'); // stays empty for a slider whose places have no names
  label.append(stop);
  const ends = el('div', 'ends');
  ends.append(el('span', '', control.ends[0]), el('span', '', control.ends[1]));
  box.append(bar, ends);
  return {
    box,
    moveTo(value: number, name: string) {
      bar.value = String(value);
      stop.textContent = name;
    },
  };
}

function labelledBox({ kind, label: text }: AnyChoice | SliderControl) {
  const box = el('div', kind);
  const label = el('label', '', text);
  box.append(label);
  return { box, label };
}
