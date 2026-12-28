import type { CSSProperties } from 'react';
import type { PlantId } from '../game/config';

/**
 * Protectors with an animated sprite sheet. Frames run left to right, top to bottom:
 * the idle loop first, then the wind-up, then the strike. The shot (or mana) comes on the first strike frame.
 * Protectors not listed here keep their single frame from the character atlas.
 */
export interface PlantAnimSheet {
  url: string; portraitUrl: string; frameWidth: number; frameHeight: number;
  idleFrames: number; idleMs: number; windupFrames: number; strikeFrames: number; actionMs: number;
  /** On-screen height in px, and how far below the cell centre the bottom of the frame sits. */
  height: number; footY: number;
  /** Where projectiles leave from, relative to the cell centre. */
  muzzle?: { x: number; y: number };
  /** Play the strike frames when this protector is hit, instead of when it acts. */
  strikeOnHit?: boolean;
  /** Bombs: all frames are spread once over the fuse instead of looping. */
  burnsDown?: boolean;
}
export const PLANT_ANIM: Partial<Record<PlantId, PlantAnimSheet>> = {
  kumarn: { url: './plants/kumarn-anim.webp', portraitUrl: './plants/kumarn.webp', frameWidth: 192, frameHeight: 192, idleFrames: 12, idleMs: 110, windupFrames: 3, strikeFrames: 6, actionMs: 60, height: 88, footY: 36, muzzle: { x: 34, y: -16 } },
  lotus: { url: './plants/lotus-anim.webp', portraitUrl: './plants/lotus.webp', frameWidth: 192, frameHeight: 192, idleFrames: 12, idleMs: 130, windupFrames: 3, strikeFrames: 6, actionMs: 90, height: 94, footY: 37 },
  bindLotus: { url: './plants/bindLotus-anim.webp', portraitUrl: './plants/bindLotus.webp', frameWidth: 192, frameHeight: 192, idleFrames: 12, idleMs: 120, windupFrames: 3, strikeFrames: 6, actionMs: 65, height: 92, footY: 37, muzzle: { x: 34, y: 0 } },
  ward: { url: './plants/ward-anim.webp', portraitUrl: './plants/ward.webp', frameWidth: 192, frameHeight: 192, idleFrames: 12, idleMs: 150, windupFrames: 0, strikeFrames: 6, actionMs: 55, height: 88, footY: 39, strikeOnHit: true },
  fireLotus: { url: './plants/fireLotus-anim.webp', portraitUrl: './plants/fireLotus.webp', frameWidth: 192, frameHeight: 192, idleFrames: 24, idleMs: 125, windupFrames: 0, strikeFrames: 0, actionMs: 125, height: 100, footY: 38, burnsDown: true },
};
export const plantAnimTextureKey = (id: PlantId): string => `plant-anim-${id}`;

/**
 * Frame to show at simulation time `now`. `sinceShot` is the time since the last shot, `untilShot` the time
 * left before the next one; leave either undefined when there is no shot to show.
 */
export function plantFrameAt(sheet: PlantAnimSheet, now: number, sinceShot?: number, untilShot?: number): number {
  if (sinceShot !== undefined && sinceShot < sheet.strikeFrames * sheet.actionMs) {
    return sheet.idleFrames + sheet.windupFrames + Math.floor(sinceShot / sheet.actionMs);
  }
  if (untilShot !== undefined && untilShot <= sheet.windupFrames * sheet.actionMs) {
    return sheet.idleFrames + Math.min(sheet.windupFrames - 1, Math.floor(sheet.windupFrames - untilShot / sheet.actionMs));
  }
  return Math.floor(now / sheet.idleMs) % sheet.idleFrames;
}

/** Frame for a burning bomb: first frame when placed, last frame as it goes off. */
export const fuseFrameAt = (sheet: PlantAnimSheet, leftMs: number, fuseMs: number): number =>
  Math.max(0, Math.min(sheet.idleFrames - 1, Math.floor((1 - leftMs / fuseMs) * sheet.idleFrames)));

export function plantPortraitStyle(sheet: PlantAnimSheet): CSSProperties {
  return { backgroundImage: `url("${sheet.portraitUrl}")`, backgroundSize: 'contain', backgroundPosition: 'center bottom', backgroundRepeat: 'no-repeat' };
}
