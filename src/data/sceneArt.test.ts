import { describe, expect, it } from 'vitest';
import { STAGES } from '../game/config';
import { sceneArtFor } from './sceneArt';

describe('stage backdrops', () => {
  it('matches each stage name to its painted scene', () => {
    const words = { village: 'หมู่บ้าน', grove: 'ป่ากล้วย', temple: 'วัดร้าง' } as const;
    for (const stage of STAGES) expect(stage.name).toContain(words[sceneArtFor(stage.id)]);
  });
});
