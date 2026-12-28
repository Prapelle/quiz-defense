import type { CSSProperties } from 'react';
import type { GhostId } from '../game/config';

// Painted ghost and boss artwork lives in public/ as separate WebP files so the JS bundle
// stays small and the service worker can precache each image for offline play.
export const ghostArtUrl = (id: GhostId): string => `./ghosts/${id}.webp`;
export const bossArtUrl = (art: string): string => `./bosses/${art}.webp`;

export const ghostTextureKey = (id: GhostId): string => `ghost-${id}`;
export const bossTextureKey = (art: string): string => `boss-${art}`;

/** All boss artwork files, including the Saming tiger form used after its first defeat. */
export const BOSS_ART = ['tai-thang-klom', 'phrai', 'saming', 'saming-tiger'] as const;

/**
 * Ghosts with a walk-cycle sprite sheet (frames in one row, facing left).
 * Any ghost not listed here keeps its single painted image.
 */
export interface GhostWalkSheet { url: string; frameWidth: number; frameHeight: number; frames: number; frameMs: number; /** On-screen height in px. */ height: number; /** Floating ghosts keep animating while blocked; walkers stop. */ floats?: boolean; }
export const GHOST_WALK: Partial<Record<GhostId, GhostWalkSheet>> = {
  tanian: { url: './ghosts/tanian-walk.webp', frameWidth: 128, frameHeight: 192, frames: 12, frameMs: 110, height: 86 },
  pop: { url: './ghosts/pop-walk.webp', frameWidth: 144, frameHeight: 192, frames: 12, frameMs: 100, height: 90 },
  kongkoi: { url: './ghosts/kongkoi-walk.webp', frameWidth: 176, frameHeight: 192, frames: 12, frameMs: 75, height: 104 },
  phrong: { url: './ghosts/phrong-walk.webp', frameWidth: 192, frameHeight: 192, frames: 12, frameMs: 110, height: 90 },
  nangram: { url: './ghosts/nangram-walk.webp', frameWidth: 184, frameHeight: 192, frames: 12, frameMs: 115, height: 96 },
  huakhad: { url: './ghosts/huakhad-walk.webp', frameWidth: 160, frameHeight: 192, frames: 12, frameMs: 105, height: 94 },
  khomot: { url: './ghosts/khomot-walk.webp', frameWidth: 160, frameHeight: 192, frames: 12, frameMs: 120, height: 92, floats: true },
  pret: { url: './ghosts/pret-walk.webp', frameWidth: 114, frameHeight: 192, frames: 12, frameMs: 95, height: 112 },
  krasue: { url: './ghosts/krasue-walk.webp', frameWidth: 128, frameHeight: 192, frames: 12, frameMs: 120, height: 86, floats: true },
  krahang: { url: './ghosts/krahang-walk.webp', frameWidth: 160, frameHeight: 192, frames: 12, frameMs: 70, height: 92, floats: true },
};
export const ghostWalkTextureKey = (id: GhostId): string => `ghost-walk-${id}`;

/** Walk frame to show after `walkedMs` of actual walking time. */
export const walkFrameAt = (sheet: GhostWalkSheet, walkedMs: number): number => Math.floor(walkedMs / sheet.frameMs) % sheet.frames;

/** Boss sheets: the walk loop first, then a cast pose played when the boss uses its power (or bites). */
export interface BossAnimSheet extends GhostWalkSheet {
  castFrames: number; castMs: number;
  /** Play the cast pose on every bite, for bosses whose power is not a timed spell. */
  castOnAttack?: boolean;
  /** How far below the lane centre the bottom of the frame sits, at full height. */
  footY: number;
}
export const BOSS_ANIM: Partial<Record<string, BossAnimSheet>> = {
  'tai-thang-klom': { url: './bosses/tai-thang-klom-anim.webp', frameWidth: 176, frameHeight: 256, frames: 12, frameMs: 130, height: 140, footY: 66, floats: true, castFrames: 8, castMs: 110 },
  phrai: { url: './bosses/phrai-anim.webp', frameWidth: 176, frameHeight: 256, frames: 12, frameMs: 120, height: 140, footY: 66, floats: true, castFrames: 8, castMs: 100 },
  saming: { url: './bosses/saming-anim.webp', frameWidth: 240, frameHeight: 256, frames: 12, frameMs: 105, height: 140, footY: 66, castFrames: 8, castMs: 65, castOnAttack: true },
  'saming-tiger': { url: './bosses/saming-tiger-anim.webp', frameWidth: 216, frameHeight: 256, frames: 12, frameMs: 80, height: 140, footY: 66, castFrames: 8, castMs: 60, castOnAttack: true },
};
export const bossAnimTextureKey = (art: string): string => `boss-anim-${art}`;

/** Cast frame `sinceCast` ms after the cast began, or undefined once the pose is over. */
export const castFrameAt = (sheet: BossAnimSheet, sinceCast: number): number | undefined =>
  sinceCast >= 0 && sinceCast < sheet.castFrames * sheet.castMs ? sheet.frames + Math.floor(sinceCast / sheet.castMs) : undefined;

export function ghostPortraitStyle(id: GhostId): CSSProperties {
  return {
    backgroundImage: `url("${ghostArtUrl(id)}")`,
    backgroundSize: 'contain',
    backgroundPosition: 'center bottom',
    backgroundRepeat: 'no-repeat',
  };
}
