import { BOSSES, GHOSTS, STAGES, type GhostId } from '../game/config';
import { bossArtUrl, ghostArtUrl } from './ghostArt';

export interface StageCast { name: string; url: string; boss: boolean }

/** Stages without a boss or a newcomer show two regulars instead. */
const REGULARS: Record<number, GhostId[]> = { 7: ['pret', 'krasue'], 8: ['huakhad', 'nangram'] };

/** Who to picture on a stage card: its boss, otherwise the ghosts met there for the first time. */
export function stageCast(stageId: number): StageCast[] {
  const boss = BOSSES.find((b) => b.stage === stageId);
  if (boss) return [{ name: boss.name, url: bossArtUrl(boss.art), boss: true }];
  const seen = new Set<GhostId>(STAGES.filter((s) => s.id < stageId).flatMap((s) => s.allowedGhosts));
  const newcomers = (STAGES.find((s) => s.id === stageId)?.allowedGhosts ?? []).filter((id) => !seen.has(id));
  const ids = newcomers.length ? newcomers : REGULARS[stageId] ?? [];
  return ids.slice(0, 2).map((id) => ({ name: GHOSTS.find((g) => g.id === id)!.name, url: ghostArtUrl(id), boss: false }));
}
