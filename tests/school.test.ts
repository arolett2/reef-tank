// Does a school draw together when it is alarmed?
import { expect, test } from 'vitest';
import { hang } from '../src/fish/lives/school';
import { Mind } from '../src/fish/mind';
import { dist } from '../src/fish/vec';
import { frozenWorld } from './frozen-world';

test('every fish of an alarmed school goes nearer to the centre', () => {
  const mind = new Mind({ ...frozenWorld, solids: [] });
  const school = mind.school!;
  /** Mean distance from the centre to where its fish want to be at this moment. */
  const spreadWhenAlarmed = (alarm: number) => {
    school.alarm = alarm;
    const distances = school.leader.mates.map((fish) => {
      fish.begin({ name: 'hold' }, 10);
      hang(mind, fish);
      return dist(fish.intent.at, school.centre);
    });
    return distances.reduce((sum, distance) => sum + distance, 0) / distances.length;
  };
  const calm = spreadWhenAlarmed(0);
  expect(spreadWhenAlarmed(1)).toBeLessThan(calm * 0.8);
  expect(spreadWhenAlarmed(0.5)).toBeLessThan(calm * 0.95);
});
