import { describe, expect, it } from 'vitest';
import { GHOST_WALK, walkFrameAt } from './ghostArt';

describe('ghost walk sheets', () => {
  const sheet = GHOST_WALK.pret!;

  it('advances one frame per frameMs and loops back to the first frame', () => {
    expect(walkFrameAt(sheet, 0)).toBe(0);
    expect(walkFrameAt(sheet, sheet.frameMs)).toBe(1);
    expect(walkFrameAt(sheet, sheet.frameMs * (sheet.frames - 1))).toBe(sheet.frames - 1);
    expect(walkFrameAt(sheet, sheet.frameMs * sheet.frames)).toBe(0);
  });
});
