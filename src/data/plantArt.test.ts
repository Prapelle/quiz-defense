import { describe, expect, it } from 'vitest';
import { PLANTS } from '../game/config';
import { PLANT_ANIM, fuseFrameAt, plantFrameAt } from './plantArt';

describe('protector animation frames', () => {
  const sheet = PLANT_ANIM.kumarn!;
  const firstWindup = sheet.idleFrames;
  const firstStrike = sheet.idleFrames + sheet.windupFrames;

  it('loops the idle frames when there is nothing to attack', () => {
    expect(plantFrameAt(sheet, 0)).toBe(0);
    expect(plantFrameAt(sheet, sheet.idleMs * sheet.idleFrames)).toBe(0);
    expect(plantFrameAt(sheet, 5000, 5000, 5000)).toBeLessThan(sheet.idleFrames);
  });

  it('winds up just before a shot and never runs into the strike frames early', () => {
    expect(plantFrameAt(sheet, 0, undefined, sheet.windupFrames * sheet.actionMs)).toBe(firstWindup);
    expect(plantFrameAt(sheet, 0, undefined, 1)).toBe(firstStrike - 1);
    expect(plantFrameAt(sheet, 0, undefined, 0)).toBe(firstStrike - 1);
  });

  it('strikes from the moment of the shot, then returns to idle', () => {
    expect(plantFrameAt(sheet, 0, 0)).toBe(firstStrike);
    expect(plantFrameAt(sheet, 0, sheet.strikeFrames * sheet.actionMs - 1)).toBe(firstStrike + sheet.strikeFrames - 1);
    expect(plantFrameAt(sheet, 0, sheet.strikeFrames * sheet.actionMs)).toBe(0);
  });

  it('has artwork for every protector, and a muzzle for each one that shoots', () => {
    for (const plant of PLANTS) {
      const anim = PLANT_ANIM[plant.id];
      expect(anim, plant.id).toBeDefined();
      if (plant.attackDamage && !plant.fuseMs) expect(anim!.muzzle, plant.id).toBeDefined();
    }
  });

  it('burns a bomb down from the first frame to the last without overrunning', () => {
    const bomb = PLANT_ANIM.fireLotus!;
    expect(fuseFrameAt(bomb, 3000, 3000)).toBe(0);
    expect(fuseFrameAt(bomb, 1500, 3000)).toBe(bomb.idleFrames / 2);
    expect(fuseFrameAt(bomb, 0, 3000)).toBe(bomb.idleFrames - 1);
  });
});
