import { describe, expect, it } from 'vitest';
import { BOSSES, GHOSTS } from '../game/config';
import { BOSS_ANIM, castFrameAt, GHOST_WALK, walkFrameAt } from './ghostArt';

describe('ghost walk sheets', () => {
  const sheet = GHOST_WALK.pret!;

  it('advances one frame per frameMs and loops back to the first frame', () => {
    expect(walkFrameAt(sheet, 0)).toBe(0);
    expect(walkFrameAt(sheet, sheet.frameMs)).toBe(1);
    expect(walkFrameAt(sheet, sheet.frameMs * (sheet.frames - 1))).toBe(sheet.frames - 1);
    expect(walkFrameAt(sheet, sheet.frameMs * sheet.frames)).toBe(0);
  });
});

describe('boss sheets', () => {
  it('animates every ghost and every boss, including the tiger form', () => {
    for (const ghost of GHOSTS) expect(GHOST_WALK[ghost.id], ghost.id).toBeDefined();
    for (const art of [...BOSSES.map((boss) => boss.art), 'saming-tiger']) expect(BOSS_ANIM[art], art).toBeDefined();
  });

  it('plays the cast frames once after the walk frames, then ends', () => {
    const sheet = BOSS_ANIM.phrai!;
    expect(castFrameAt(sheet, 0)).toBe(sheet.frames);
    expect(castFrameAt(sheet, sheet.castFrames * sheet.castMs - 1)).toBe(sheet.frames + sheet.castFrames - 1);
    expect(castFrameAt(sheet, sheet.castFrames * sheet.castMs)).toBeUndefined();
  });
});
