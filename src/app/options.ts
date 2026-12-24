// What the address bar can ask for, mostly for screenshots and measurements:
//   tank=home|nano              which tank of src/tanks/index.ts to show
//   light=day|evening|moon      which light of src/render/lights.ts to start with
//   view=<name>                 a fixed camera from the tank's `views`; no buttons, no sway
//   t=<seconds>                 a still moment: time stands at this value
//   sharp                       draw every pixel, also in a very large window; t= does so too
//   off=<a,b,...>               leave parts out; the names are in LEAVE_OUT
//   tone=agx|neutral|aces       how brightness is fitted to the screen
//   ev=<exposure>               how bright the picture is
// An option with a wrong value is ignored, with a warning in the console.
import * as THREE from 'three/webgpu';
import { LIGHTS, type LightId } from '../render/lights';
import { defaultTank, TANKS } from '../tanks';
import type { TankDefinition } from '../tanks/definition';

const TONE_MAPPINGS = {
  agx: THREE.AgXToneMapping,
  neutral: THREE.NeutralToneMapping,
  aces: THREE.ACESFilmicToneMapping,
};

/** Parts of the scene, then steps that finish the picture. */
const LEAVE_OUT = ['mirrors', 'veil', 'fish', 'ao', 'aa', 'dof', 'bloom'] as const;
type LeaveOut = (typeof LEAVE_OUT)[number];

const USUAL_EXPOSURE = 1.35;

export interface Options {
  tank: TankDefinition;
  /** The light to start with. */
  light: LightId;
  /** Name of a fixed camera in the tank's `views`, or null for the opening view. */
  view: string | null;
  /** The moment at which time stands still, in seconds, or null when it runs. */
  stillAt: number | null;
  off: Set<LeaveOut>;
  toneMapping: THREE.ToneMapping;
  exposure: number;
  everyPixel: boolean;
  /** A picture for a tool rather than a visit: the camera keeps still and there are no buttons. */
  posed: boolean;
}

const namesIn = <Name extends string>(list: Record<Name, unknown>) => Object.keys(list) as Name[];

const isOneOf = <Name extends string>(names: readonly Name[], value: string): value is Name =>
  (names as readonly string[]).includes(value);

const warnUnknown = (option: string, value: string, names: readonly string[]) =>
  console.warn(`Ignored ${option}=${value} in the address. Known: ${names.join(', ')}.`);

/** The option's value if it is one of `names`, otherwise `fallback`. */
function readName<Name extends string, Fallback>(
  address: URLSearchParams,
  option: string,
  names: readonly Name[],
  fallback: Fallback,
): Name | Fallback {
  const value = address.get(option);
  if (value === null) return fallback;
  if (isOneOf(names, value)) return value;
  warnUnknown(option, value, names);
  return fallback;
}

/** The option's value if it is a number, otherwise `fallback`. */
function readNumber<Fallback>(address: URLSearchParams, option: string, fallback: Fallback) {
  const text = address.get(option);
  if (text === null) return fallback;
  // Number('') is 0, but an empty value is no number.
  const value = text.trim() === '' ? NaN : Number(text);
  if (Number.isFinite(value)) return value;
  console.warn(`Ignored ${option}=${text} in the address: it is not a number.`);
  return fallback;
}

/** The names in a list separated by commas, without the unknown ones. */
function readLeaveOut(address: URLSearchParams) {
  const off = new Set<LeaveOut>();
  for (const name of (address.get('off') ?? '').split(',')) {
    if (isOneOf(LEAVE_OUT, name)) off.add(name);
    else if (name !== '') warnUnknown('off', name, LEAVE_OUT);
  }
  return off;
}

/** Reads the options from the part of the address that starts with a question mark. */
export function readOptions(search: string): Options {
  const address = new URLSearchParams(search);
  const tank: TankDefinition = TANKS[readName(address, 'tank', namesIn(TANKS), defaultTank)];
  const view = readName(address, 'view', namesIn(tank.views), null);
  const stillAt = readNumber(address, 't', null);
  return {
    tank,
    light: readName(address, 'light', namesIn(LIGHTS), tank.start),
    view,
    stillAt,
    off: readLeaveOut(address),
    toneMapping: TONE_MAPPINGS[readName(address, 'tone', namesIn(TONE_MAPPINGS), 'agx')],
    exposure: readNumber(address, 'ev', USUAL_EXPOSURE),
    everyPixel: address.has('sharp') || stillAt !== null,
    posed: view !== null || stillAt !== null,
  };
}
