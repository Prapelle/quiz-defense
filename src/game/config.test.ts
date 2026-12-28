import { describe, expect, it } from 'vitest';
import { BOSSES, GAME_SETTINGS, GHOST_ABILITY, GHOSTS, PLANTS, STAGES, WATER_SURGE } from './config';

describe('game configuration', () => {
  it('starts with 200 mana and grants 5 mana for each ghost defeated', () => {
    expect(GAME_SETTINGS.startingMana).toBe(200);
    expect(GAME_SETTINGS.killManaReward).toBe(5);
  });

  it('asks a quiz every 15 seconds of real time', () => {
    expect(GAME_SETTINGS.questionIntervalMs).toBe(15000);
  });

  it('sets the lotus to generate 5 mana every three seconds', () => {
    const lotus = PLANTS.find((plant) => plant.id === 'lotus')!;
    expect(lotus.manaEveryMs).toBe(3000);
    expect(lotus.manaGain).toBe(5);
    expect(lotus.description).toContain('+5');
  });

  it('increases ghost attack damage by type', () => {
    expect(GHOSTS.slice(0, 3).map((ghost) => ghost.damage)).toEqual([5, 9, 15]);
  });

  it('contains five distinct player units with positive cost and health', () => {
    expect(PLANTS).toHaveLength(5);
    expect(new Set(PLANTS.map((plant) => plant.id)).size).toBe(5);
    for (const plant of PLANTS) {
      expect(plant.cost).toBeGreaterThan(0);
      expect(plant.hp).toBeGreaterThan(0);
    }
  });

  it('has the required mana, ranged, slowing, defensive and splash roles', () => {
    const lotus = PLANTS.find((plant) => plant.id === 'lotus')!;
    expect(lotus.manaEveryMs).toBeGreaterThan(0);
    expect(lotus.manaGain).toBeGreaterThan(0);
    expect(lotus.attackDamage).toBe(0);
    expect(PLANTS.find((plant) => plant.id === 'kumarn')?.attackRange).toBeGreaterThan(0);
    expect(PLANTS.find((plant) => plant.id === 'bindLotus')?.slowMs).toBeGreaterThan(0);
    expect(PLANTS.find((plant) => plant.id === 'ward')?.hp).toBeGreaterThan(PLANTS.find((plant) => plant.id === 'lotus')!.hp);
    expect(PLANTS.find((plant) => plant.id === 'fireLotus')?.splashRadius).toBeGreaterThan(0);
  });

  it('keeps attack roles distinct and broadly comparable in sustained damage', () => {
    const kumarn = PLANTS.find((plant) => plant.id === 'kumarn')!;
    const bindLotus = PLANTS.find((plant) => plant.id === 'bindLotus')!;
    const fireLotus = PLANTS.find((plant) => plant.id === 'fireLotus')!;
    const dps = (plant: typeof kumarn) => plant.attackDamage * 1000 / plant.attackMs;

    expect(kumarn.attackDamage).toBeGreaterThan(24);
    expect(bindLotus.slowMs).toBeGreaterThan(bindLotus.attackMs);
    expect(dps(bindLotus)).toBeLessThan(dps(kumarn));
    // The bomb guardian is a one-shot area blast rather than a repeating attacker.
    expect(fireLotus.fuseMs).toBe(3000);
    expect(fireLotus.splashRadius).toBe(1);
    expect(fireLotus.attackDamage).toBeGreaterThan(kumarn.attackDamage * 3);
  });

  it('keeps a correct answer worth more than a lotus earns between questions', () => {
    const lotus = PLANTS.find((plant) => plant.id === 'lotus')!;
    const perQuestion = lotus.manaGain! * GAME_SETTINGS.questionIntervalMs / lotus.manaEveryMs!;
    expect(GAME_SETTINGS.rewardCorrect).toBeGreaterThanOrEqual(perQuestion * 2);
  });

  it('keeps the preta slow even counting its lunges', () => {
    const pret = GHOSTS.find((ghost) => ghost.id === 'pret')!;
    const effective = pret.speed + GHOST_ABILITY.lungeDistance * 1000 / GHOST_ABILITY.lungeEveryMs;
    expect(effective).toBeLessThanOrEqual(GHOSTS.find((ghost) => ghost.id === 'tanian')!.speed);
  });

  it('lets every protector survive at least 30 seconds of water surges alone', () => {
    for (const plant of PLANTS) expect(Math.ceil(plant.hp / WATER_SURGE.damage) * WATER_SURGE.everyMs, plant.id).toBeGreaterThanOrEqual(30000);
  });

  it('defines increasing wave difficulty across stages', () => {
    expect(STAGES.map((stage) => stage.waves.reduce((sum, count) => sum + count, 0))).toEqual([10, 15, 20, 25, 30, 35, 40, 45, 50]);
    expect(STAGES[0].waveBreakMs).toBeGreaterThan(STAGES[8].waveBreakMs);
  });

  it('unlocks special plants only after the required correct-answer streak', () => {
    expect(PLANTS.filter((plant) => plant.unlockAtStreak === 0).map((plant) => plant.id)).toEqual(['kumarn', 'lotus']);
    expect(PLANTS.find((plant) => plant.id === 'bindLotus')?.unlockAtStreak).toBe(2);
    expect(PLANTS.find((plant) => plant.id === 'ward')?.unlockAtStreak).toBe(3);
    expect(PLANTS.find((plant) => plant.id === 'fireLotus')?.unlockAtStreak).toBe(4);
  });

  it('has ten distinct enemy types and makes the preta the tankiest and slowest', () => {
    expect(GHOSTS).toHaveLength(10);
    expect(new Set(GHOSTS.map((ghost) => ghost.id)).size).toBe(10);
    expect(GHOSTS.every((ghost) => ghost.emoji && ghost.description && ghost.hp > 0 && ghost.speed > 0 && ghost.damage > 0)).toBe(true);
    const preta = GHOSTS.find((ghost) => ghost.id === 'pret')!;
    expect(preta.hp).toBeGreaterThan(Math.max(...GHOSTS.filter((ghost) => ghost.id !== 'pret').map((ghost) => ghost.hp)));
    expect(preta.speed).toBeLessThan(Math.min(...GHOSTS.filter((ghost) => ghost.id !== 'pret').map((ghost) => ghost.speed)));
    expect(GHOSTS.filter((ghost) => ghost.flying).map((ghost) => ghost.id)).toEqual(['krasue', 'krahang']);
    expect(GHOSTS.filter((ghost) => ghost.flyOverAll).map((ghost) => ghost.id)).toEqual(['krahang']);
  });

  it('gives each ghost the ability from the development plan', () => {
    const abilities = Object.fromEntries(GHOSTS.map((ghost) => [ghost.id, ghost.ability ?? null]));
    expect(abilities).toEqual({
      tanian: 'camouflage', krasue: null, pret: 'lunge', krahang: null, pop: 'lifesteal',
      kongkoi: 'laneHop', phrong: 'vanish', nangram: 'charm', huakhad: 'fear', khomot: 'smoke',
    });
    expect(GHOSTS.map((ghost) => ghost.name)).toEqual(['ผีตานี', 'ผีกระสือ', 'ผีเปรต', 'ผีกระหัง', 'ผีปอบ', 'ผีกองกอย', 'ผีโพรง', 'ผีนางรำ', 'ผีหัวขาด', 'ผีโขมด']);
    expect(GHOSTS.every((ghost) => ghost.abilityLabel)).toBe(true);
    expect(GHOST_ABILITY.smokeDamageReduction).toBe(0.6);
    expect(GHOST_ABILITY.camouflageMs).toBeLessThan(GHOST_ABILITY.camouflageEveryMs);
  });

  it('defines bosses for stages 3, 6 and 9 with the requested mechanics', () => {
    expect(BOSSES.map((boss) => boss.stage)).toEqual([3, 6, 9]);
    expect(BOSSES.map((boss) => boss.ability)).toEqual(['charm', 'waterSurge', 'tigerShift']);
    expect(BOSSES.map((boss) => boss.art)).toEqual(['tai-thang-klom', 'phrai', 'saming']);
    expect(BOSSES[0].name).toBe('ผีตายทั้งกลม');
    expect(BOSSES[1].name).toContain('ผีพราย');
    expect(BOSSES[2].name).toContain('สมิง');
    expect(BOSSES.every((boss) => boss.hp > 0 && boss.damage > 0 && boss.reward > 0)).toBe(true);
  });

  it('keeps five lanes and an increasing nine-stage difficulty curve', () => {
    expect(GAME_SETTINGS.gridRows).toBe(5);
    expect(STAGES).toHaveLength(9);
    expect(STAGES[0].enemies).toBeLessThan(STAGES[1].enemies);
    expect(STAGES[1].enemies).toBeLessThan(STAGES[2].enemies);
    expect(STAGES[0].spawnMs).toBeGreaterThan(STAGES[2].spawnMs);
    expect(STAGES.map((stage) => stage.allowedGhosts.length)).toEqual([2, 4, 6, 8, 10, 10, 10, 10, 10]);
    expect(STAGES[0].enemies).toBe(10);
    expect(STAGES[8].enemies).toBe(50);
    for (let index = 1; index < STAGES.length; index += 1) {
      expect(STAGES[index].enemies - STAGES[index - 1].enemies).toBe(5);
      expect(STAGES[index].allowedGhosts.slice(0, STAGES[index - 1].allowedGhosts.length)).toEqual(STAGES[index - 1].allowedGhosts);
    }
    const knownGhosts = new Set(GHOSTS.map((ghost) => ghost.id));
    for (const stage of STAGES) {
      expect(stage.allowedGhosts.length).toBeGreaterThan(0);
      for (const id of stage.allowedGhosts) expect(knownGhosts.has(id)).toBe(true);
    }
  });
});
