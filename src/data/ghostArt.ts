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

export function ghostPortraitStyle(id: GhostId): CSSProperties {
  return {
    backgroundImage: `url("${ghostArtUrl(id)}")`,
    backgroundSize: 'contain',
    backgroundPosition: 'center bottom',
    backgroundRepeat: 'no-repeat',
  };
}
