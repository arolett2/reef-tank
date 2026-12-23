// The list of tanks. To add one, write its file and add it here; ?tank=<name> opens it.
import type { TankDefinition } from './definition';
import { homeReef } from './home-reef';
import { nano } from './nano';

export const TANKS = { home: homeReef, nano } satisfies Record<string, TankDefinition>;

/** Name of a tank in the list, as it stands in the address. */
export type TankId = keyof typeof TANKS;

/** The tank you see when the address names none. */
export const defaultTank: TankId = 'home';
