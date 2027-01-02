import { GAME_SETTINGS, GHOST_ABILITY, PLANTS, type GhostAbility, type PlantId } from './config';

export interface PlantUnlockResolution {
  unlockedPlants: PlantId[];
  newlyUnlocked: PlantId[];
}

/** Unlock plants once the player reaches the required correct-answer streak. */
export function resolvePlantUnlocks(streak: number, alreadyUnlocked: PlantId[]): PlantUnlockResolution {
  const unlocked = new Set(alreadyUnlocked);
  const newlyUnlocked = PLANTS
    .filter((plant) => plant.unlockAtStreak > 0 && plant.unlockAtStreak <= Math.max(0, Math.floor(streak)) && !unlocked.has(plant.id))
    .map((plant) => plant.id);
  newlyUnlocked.forEach((id) => unlocked.add(id));
  return { unlockedPlants: [...unlocked], newlyUnlocked };
}

export interface AnswerResolution {
  nextStreak: number;
  manaReward: number;
  bonus: number;
  scoreReward: number;
}

/** Pure rules for quiz rewards, shared by gameplay and automated tests. */
export function resolveQuizAnswer(
  correct: boolean,
  currentStreak: number,
  rewardCorrect: number,
  streakEvery: number,
  streakBonus: number,
): AnswerResolution {
  if (!correct) return { nextStreak: 0, manaReward: 0, bonus: 0, scoreReward: 0 };
  const nextStreak = Math.max(0, Math.floor(currentStreak)) + 1;
  const validInterval = Number.isFinite(streakEvery) && streakEvery > 0;
  const bonus = validInterval && nextStreak % streakEvery === 0 ? Math.max(0, streakBonus) : 0;
  return {
    nextStreak,
    manaReward: Math.max(0, rewardCorrect) + bonus,
    bonus,
    scoreReward: 10,
  };
}

/** Ghost health on a given stage; stage 1 uses the base value. Bosses have their own fixed health. */
export function ghostHpForStage(baseHp: number, stage: number): number {
  return Math.round(baseHp * (1 + GAME_SETTINGS.ghostHpPerStage * Math.max(0, stage - 1)));
}

/** Camouflaged Tanian and vanished Phrong cannot be targeted or damaged. */
export function isGhostUntargetable(ability: GhostAbility | undefined, abilityUntil: number, now: number): boolean {
  return (ability === 'camouflage' || ability === 'vanish') && abilityUntil > now;
}

/** The closest ghost strictly between `from` and `to`, so shots never fly through one ghost to hit another. */
export function nearestTarget<T extends { x: number }>(ghosts: T[], from: number, to: number): T | undefined {
  return ghosts.reduce<T | undefined>((best, g) => (g.x > from && g.x < to && (!best || g.x < best.x) ? g : best), undefined);
}

/** Damage after Khomot's smoke form reduction (always at least 1). */
export function smokeDamage(damage: number, smoking: boolean): number {
  const reduction = smoking ? GHOST_ABILITY.smokeDamageReduction : 0;
  return Math.max(1, Math.round(damage * (1 - reduction)));
}

/** A ghost that reaches the base costs one life (two for a boss), matching "times a ghost may pass the base". */
export function baseDamageForLeak(isBoss: boolean): number {
  return isBoss ? 2 : 1;
}

/** Stars from the share of base health left: ≥80% → 3, ≥40% → 2, otherwise 1 (0 when lost). */
export function starsForResult(won: boolean, health: number, baseHealth: number): number {
  if (!won) return 0;
  const ratio = baseHealth > 0 ? health / baseHealth : 0;
  return ratio >= 0.8 ? 3 : ratio >= 0.4 ? 2 : 1;
}
