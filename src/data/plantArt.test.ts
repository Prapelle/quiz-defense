import { describe, expect, it } from 'vitest';
import { PLANT_ANIM, plantFrameAt } from './plantArt';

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
});
