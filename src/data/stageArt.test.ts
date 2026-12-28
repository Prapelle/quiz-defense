import { describe, expect, it } from 'vitest';
import { STAGES } from '../game/config';
import { stageCast } from './stageArt';

describe('stageCast', () => {
  it('pictures someone on every stage', () => {
    for (const stage of STAGES) expect(stageCast(stage.id).length).toBeGreaterThan(0);
  });
  it('shows the boss on boss stages and newcomers elsewhere', () => {
    expect([3, 6, 9].map((id) => stageCast(id)[0].boss)).toEqual([true, true, true]);
    expect(stageCast(1).map((c) => c.name)).toEqual(['ผีตานี', 'ผีกระสือ']);
    expect(stageCast(2).map((c) => c.name)).toEqual(['ผีเปรต', 'ผีกระหัง']);
  });
});
