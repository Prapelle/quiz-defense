/** Painted battlefield backdrops, 2560×1240, matching the 1280×620 game world and its 9×5 grid. */
export const SCENE_ART = ['village', 'grove', 'temple'] as const;
export type SceneArt = (typeof SCENE_ART)[number];
export const sceneArtUrl = (art: SceneArt): string => `./scenes/${art}.webp`;
export const sceneTextureKey = (art: SceneArt): string => `scene-${art}`;
/** Stages cycle village → banana grove → abandoned temple, as their names do. */
export const sceneArtFor = (stage: number): SceneArt => SCENE_ART[(stage - 1) % SCENE_ART.length];
