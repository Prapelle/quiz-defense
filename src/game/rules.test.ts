import { describe, expect, it } from 'vitest';
import { baseDamageForLeak, isGhostUntargetable, resolvePlantUnlocks, resolveQuizAnswer, resolveWaveProgress, smokeDamage, starsForResult, targetEnemiesForStage, ghostHpForStage } from './rules';

describe('resolveQuizAnswer', () => {
  it('awards energy and points for a correct answer', () => {
    expect(resolveQuizAnswer(true, 0, 25, 3, 10)).toEqual({
      nextStreak: 1, manaReward: 25, bonus: 0, scoreReward: 10,
    });
  });

  it('adds the streak bonus only on every third correct answer', () => {
    expect(resolveQuizAnswer(true, 1, 25, 3, 10).manaReward).toBe(25);
    expect(resolveQuizAnswer(true, 2, 25, 3, 10)).toEqual({
      nextStreak: 3, manaReward: 35, bonus: 10, scoreReward: 10,
    });
  });

  it('resets the streak and grants no reward for a wrong answer', () => {
    expect(resolveQuizAnswer(false, 2, 25, 3, 10)).toEqual({
      nextStreak: 0, manaReward: 0, bonus: 0, scoreReward: 0,
    });
  });

  it('does not award invalid or negative streak bonuses', () => {
    expect(resolveQuizAnswer(true, 2, 25, 0, 10).bonus).toBe(0);
    expect(resolveQuizAnswer(true, 2, 25, 3, -10).bonus).toBe(0);
  });
});

describe('targetEnemiesForStage', () => {
  it('scales enemy counts across all nine campaign stages', () => {
    expect(Array.from({ length: 9 }, (_, index) => targetEnemiesForStage(index + 1, 14))).toEqual([10, 15, 20, 25, 30, 35, 40, 45, 50]);
  });

  it('clamps unsupported stage values and keeps a minimum wave size', () => {
    expect(targetEnemiesForStage(100, 14)).toBe(50);
    expect(targetEnemiesForStage(-2, 14)).toBe(10);
    expect(targetEnemiesForStage(2, 0)).toBe(5);
  });
});

describe('resolvePlantUnlocks', () => {
  it('unlocks only the plants earned by a correct-answer streak', () => {
    expect(resolvePlantUnlocks(1, ['kumarn', 'lotus'])).toEqual({
      unlockedPlants: ['kumarn', 'lotus'],
      newlyUnlocked: [],
    });
    expect(resolvePlantUnlocks(2, ['kumarn', 'lotus'])).toEqual({
      unlockedPlants: ['kumarn', 'lotus', 'bindLotus'],
      newlyUnlocked: ['bindLotus'],
    });
    expect(resolvePlantUnlocks(4, ['kumarn', 'lotus', 'bindLotus', 'ward'])).toEqual({
      unlockedPlants: ['kumarn', 'lotus', 'bindLotus', 'ward', 'fireLotus'],
      newlyUnlocked: ['fireLotus'],
    });
  });

  it('does not announce an already unlocked plant twice', () => {
    expect(resolvePlantUnlocks(4, ['kumarn', 'lotus', 'bindLotus', 'ward', 'fireLotus']).newlyUnlocked).toEqual([]);
  });
});

describe('resolveWaveProgress', () => {
  it('reports the active wave and spawned count', () => {
    expect(resolveWaveProgress([3, 3, 4], 4, false)).toEqual({
      waveIndex: 1, spawnedInWave: 1, totalSpawned: 4, waitingForNextWave: false,
    });
  });

  it('caps progress at the total enemy count', () => {
    expect(resolveWaveProgress([3, 3, 4], 99, false)).toEqual({
      waveIndex: 2, spawnedInWave: 4, totalSpawned: 10, waitingForNextWave: false,
    });
  });

  it('does not mark the final wave as waiting for another wave', () => {
    expect(resolveWaveProgress([2, 2], 4, true).waitingForNextWave).toBe(false);
  });
});

describe('ghost ability rules', () => {
  it('hides camouflaged and vanished ghosts only while the ability is active', () => {
    expect(isGhostUntargetable('camouflage', 2000, 1500)).toBe(true);
    expect(isGhostUntargetable('vanish', 2000, 2500)).toBe(false);
    expect(isGhostUntargetable('smoke', 2000, 1500)).toBe(false);
    expect(isGhostUntargetable(undefined, 2000, 1500)).toBe(false);
  });

  it('reduces damage by 60% in smoke form but never below 1', () => {
    expect(smokeDamage(50, true)).toBe(20);
    expect(smokeDamage(50, false)).toBe(50);
    expect(smokeDamage(1, true)).toBe(1);
  });

  it('costs one base life per ghost and two per boss', () => {
    expect(baseDamageForLeak(false)).toBe(1);
    expect(baseDamageForLeak(true)).toBe(2);
  });

  it('awards stars from the share of base health left', () => {
    expect(starsForResult(true, 5, 5)).toBe(3);
    expect(starsForResult(true, 4, 5)).toBe(3);
    expect(starsForResult(true, 2, 5)).toBe(2);
    expect(starsForResult(true, 1, 5)).toBe(1);
    expect(starsForResult(true, 8, 10)).toBe(3);
    expect(starsForResult(false, 5, 5)).toBe(0);
  });
});

describe('ghost health by stage', () => {
  it('starts at the base value and rises gently', () => {
    expect(ghostHpForStage(260, 1)).toBe(260);
    expect(ghostHpForStage(100, 9)).toBe(116);
  });
});
