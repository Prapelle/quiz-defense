import Phaser from 'phaser';
import { GAME_SETTINGS, GHOST_ABILITY, GHOSTS, BOSSES, PLANTS, STAGES, type GhostConfig, type PlantConfig, type PlantId, type GhostId, type BossConfig } from './config';
import { CHARACTER_ATLAS_DATA_URL, CHARACTER_FRAME_SIZE, CHARACTER_FRAMES } from '../data/characterAtlas';
import { BOSS_ANIM, BOSS_ART, bossAnimTextureKey, bossArtUrl, bossTextureKey, castFrameAt, type BossAnimSheet, ghostArtUrl, ghostTextureKey, ghostWalkTextureKey, GHOST_WALK, walkFrameAt, type GhostWalkSheet } from '../data/ghostArt';
import { PLANT_ANIM, plantAnimTextureKey, fuseFrameAt, plantFrameAt, type PlantAnimSheet } from '../data/plantArt';
import { baseDamageForLeak, isGhostUntargetable, resolvePlantUnlocks, resolveQuizAnswer, smokeDamage } from './rules';
import type { GameSettings } from '../types';

export interface GameStats {
  mana: number;
  health: number;
  score: number;
  kills: number;
  spawned: number;
  target: number;
  streak: number;
  wave: number;
  totalWaves: number;
  waveWaiting: boolean;
  unlockedPlants: PlantId[];
  stageName: string;
  status: 'playing' | 'won' | 'lost';
}
interface PlantUnit { config: PlantConfig; row: number; col: number; x: number; y: number; hp: number; sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Graphics; lastAction: number; charmedUntil: number; explodeAt?: number; anim?: PlantAnimSheet; lastShotAt?: number; }
interface GhostUnit { config: GhostConfig; row: number; x: number; y: number; hp: number; sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Text; baseScaleX: number; baseScaleY: number; slowUntil: number; lastAttack: number; boss?: BossConfig; bossAbilityElapsed?: number; tigerForm?: boolean; nextAbilityAt: number; abilityUntil: number; vanishUsed: boolean; walk?: GhostWalkSheet; walkedMs?: number; bossAnim?: BossAnimSheet; castAt?: number; }
interface Projectile { circle: Phaser.GameObjects.Arc; x: number; y: number; target: GhostUnit; speed: number; damage: number; splash: number; slowMs?: number; }

export class GameScene extends Phaser.Scene {
  private plants: PlantUnit[] = [];
  private ghosts: GhostUnit[] = [];
  private projectiles: Projectile[] = [];
  private selectedPlant: PlantId = 'kumarn';
  private stage: number = 1;
  private mana: number = GAME_SETTINGS.startingMana;
  private health: number = GAME_SETTINGS.baseHealth;
  private score: number = 0;
  private kills: number = 0;
  private spawned: number = 0;
  private streak: number = 0;
  private unlockedPlants = new Set<PlantId>(PLANTS.filter((plant) => plant.unlockAtStreak === 0).map((plant) => plant.id));
  private status: GameStats['status'] = 'playing';
  private spawnElapsed = 0;
  private waveBreakElapsed = 0;
  private currentWaveIndex = 0;
  private waveWaiting = false;
  private speedMultiplier: 1 | 2 | 3 = 1;
  private simulationTime = 0;
  private quizElapsed = 0;
  private quizReady = false;
  private quizModalOpen = false;
  private uiTexts = new Map<string, Phaser.GameObjects.Text>();
  private worldGraphics: Phaser.GameObjects.Graphics | null = null;
  private worldDecor: Phaser.GameObjects.GameObject[] = [];
  private gameSettings: GameSettings = { rewardCorrect: GAME_SETTINGS.rewardCorrect, startingMana: GAME_SETTINGS.startingMana, baseHealth: GAME_SETTINGS.baseHealth, questionStreakBonus: GAME_SETTINGS.questionStreakBonus, questionStreakEvery: GAME_SETTINGS.questionStreakEvery, enemySpawnMs: GAME_SETTINGS.enemySpawnMs, maxEnemies: GAME_SETTINGS.maxEnemies, questionCooldownMs: GAME_SETTINGS.questionCooldownMs, soundMuted: false, musicVolume: 0.45, sfxVolume: 0.8 };

  constructor() { super('GameScene'); }

  preload(): void {
    // Inline spritesheet data keeps original character artwork available in offline mode.
    this.load.spritesheet('character-atlas', CHARACTER_ATLAS_DATA_URL, {
      frameWidth: CHARACTER_FRAME_SIZE,
      frameHeight: CHARACTER_FRAME_SIZE,
    });
    for (const ghost of GHOSTS) this.load.image(ghostTextureKey(ghost.id), ghostArtUrl(ghost.id));
    for (const ghost of GHOSTS) {
      const walk = GHOST_WALK[ghost.id];
      if (walk) this.load.spritesheet(ghostWalkTextureKey(ghost.id), walk.url, { frameWidth: walk.frameWidth, frameHeight: walk.frameHeight });
    }
    for (const plant of PLANTS) {
      const anim = PLANT_ANIM[plant.id];
      if (anim) this.load.spritesheet(plantAnimTextureKey(plant.id), anim.url, { frameWidth: anim.frameWidth, frameHeight: anim.frameHeight });
    }
    for (const art of BOSS_ART) {
      this.load.image(bossTextureKey(art), bossArtUrl(art));
      const anim = BOSS_ANIM[art];
      if (anim) this.load.spritesheet(bossAnimTextureKey(art), anim.url, { frameWidth: anim.frameWidth, frameHeight: anim.frameHeight });
    }
  }

  create(): void {
    this.drawWorld();
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => this.handleBoardTap(pointer.x, pointer.y));
    this.events.on('selected-plant', (id: PlantId) => { this.selectedPlant = id; this.refreshUi(); });
    this.events.on('reset-game', (stage: number) => this.resetGame(stage));
    this.events.on('set-game-settings', (settings: GameSettings) => { this.gameSettings = { ...this.gameSettings, ...settings }; });
    this.events.on('set-speed', (speed: 1 | 2 | 3) => { this.speedMultiplier = speed; });
    this.events.on('answer-question', (data: { correct: boolean; reward: number; streakEvery: number; streakBonus: number }) => this.applyAnswer(data));
    this.events.on('request-question', () => this.requestQuiz());
    this.events.on('quiz-unavailable', () => {
      this.quizModalOpen = false;
      this.quizReady = false;
      this.quizElapsed = 0;
    });
    this.events.on('scene-ready', () => this.pushStats());
    this.resetGame(1);
    // Artwork loads before create(), so the game's 'ready' event fires too early to receive
    // the chosen stage. Tell the React side only once the scene can actually take commands.
    this.game.events.emit('scene-created');
  }

  update(_time: number, delta: number): void {
    if (this.status !== 'playing' || this.quizModalOpen) return;
    const realDelta = delta;
    const scaledDelta = realDelta * this.speedMultiplier;
    this.simulationTime += scaledDelta;
    // Quiz cooldown is wall-clock time, independent of accelerated battle speed.
    this.quizElapsed += realDelta;
    if (this.quizElapsed >= GAME_SETTINGS.questionIntervalMs && !this.quizModalOpen) {
      this.quizElapsed = 0;
      this.quizReady = true;
      this.requestQuiz();
    }
    delta = scaledDelta;
    this.spawnElapsed += delta;
    const stageConfig = STAGES.find((s) => s.id === this.stage) ?? STAGES[0];
    const waves: number[] = stageConfig.waves ?? [stageConfig.enemies];
    const targetEnemies = this.targetEnemies();
    const waveStart = waves.slice(0, this.currentWaveIndex).reduce((sum, count) => sum + count, 0);
    const waveTarget = waves[this.currentWaveIndex] ?? 0;
    const spawnedInWave = Math.max(0, this.spawned - waveStart);
    const waveComplete = spawnedInWave >= waveTarget;
    if (waveComplete && this.currentWaveIndex < waves.length - 1 && this.ghosts.length === 0) {
      this.waveWaiting = true;
      this.waveBreakElapsed += delta;
      if (this.waveBreakElapsed >= stageConfig.waveBreakMs) {
        this.waveBreakElapsed = 0;
        this.waveWaiting = false;
        this.currentWaveIndex += 1;
        this.spawnElapsed = 0;
        this.sfx('wave');
        this.game.events.emit('toast', `Wave ${this.currentWaveIndex + 1} กำลังมา!`);
      }
    } else if (!waveComplete && !this.waveWaiting) {
      const spawnInterval = Math.max(2200, Math.round(this.gameSettings.enemySpawnMs * stageConfig.spawnMs / GAME_SETTINGS.enemySpawnMs));
      if (this.spawned < targetEnemies && this.spawnElapsed >= spawnInterval) {
        this.spawnElapsed = 0;
        if (this.spawned === targetEnemies - 1 && BOSSES.some((boss) => boss.stage === this.stage)) this.spawnBoss(BOSSES.find((boss) => boss.stage === this.stage)!);
        else this.spawnGhost(stageConfig.allowedGhosts[this.spawned % stageConfig.allowedGhosts.length]);
      }
    }
    const now = this.simulationTime;
    for (const plant of [...this.plants]) this.updatePlant(plant, now);
    for (const ghost of [...this.ghosts]) this.updateGhost(ghost, now, delta);
    this.updateProjectiles(delta);
    if (this.health <= 0) this.endGame(false);
    else if (this.spawned >= targetEnemies && this.ghosts.length === 0) this.endGame(true);
  }

  private drawWorld(): void {
    this.worldGraphics?.destroy();
    this.worldDecor.forEach((item) => item.destroy());
    this.worldDecor = [];

    const stageConfig = STAGES.find((item) => item.id === this.stage) ?? STAGES[0];
    const mapVariant = ((this.stage - 1) % 3) + 1;
    const theme = mapVariant === 1
      ? { skyA: 0x0d1731, skyB: 0x152648, skyC: 0x172a42, skyD: 0x0a1728, field: 0x1b3a35, tileA: 0x527a51, tileB: 0x466d49, tileLine: 0xa8d38c, border: 0x7c5b3b, gate: 0x2b2540, trim: 0xe3b966 }
      : mapVariant === 2
        ? { skyA: 0x09261f, skyB: 0x174b38, skyC: 0x22563a, skyD: 0x071b19, field: 0x173d2e, tileA: 0x47774a, tileB: 0x315e3c, tileLine: 0x9acb76, border: 0x37533a, gate: 0x173a2e, trim: 0xb6d875 }
        : { skyA: 0x17192f, skyB: 0x343052, skyC: 0x3d3245, skyD: 0x0e1425, field: 0x333744, tileA: 0x5b6260, tileB: 0x464d54, tileLine: 0xb3b9a1, border: 0x5b493d, gate: 0x28233b, trim: 0xe0b879 };

    const bg = this.add.graphics().setDepth(-10);
    this.worldGraphics = bg;
    bg.fillGradientStyle(theme.skyA, theme.skyB, theme.skyC, theme.skyD, 1);
    bg.fillRect(0, 0, GAME_SETTINGS.canvasWidth, GAME_SETTINGS.canvasHeight);

    // Each stage has its own landmark silhouette and atmosphere.
    if (mapVariant === 1) {
      bg.fillStyle(0xc6e5ff, 0.9); bg.fillCircle(1070, 55, 31);
      bg.fillStyle(0x0b1730, 0.4); bg.fillCircle(1082, 46, 31);
      bg.fillStyle(0x0a1327, 0.95);
      for (let i = 0; i < 8; i += 1) {
        const x = 350 + i * 110;
        bg.fillTriangle(x - 34, 115, x, 73 - (i % 3) * 8, x + 34, 115);
        bg.fillRect(x - 26, 115, 52, 27);
        bg.fillStyle(0xffcf6b, 0.18); bg.fillCircle(x, 127, 3); bg.fillStyle(0x0a1327, 0.95);
      }
    } else if (mapVariant === 2) {
      bg.fillStyle(0x071c16, 0.95);
      for (let i = 0; i < 10; i += 1) {
        const x = 230 + i * 108;
        bg.fillRoundedRect(x, 24 + (i % 3) * 10, 13, 112, 5);
        bg.fillRoundedRect(x + 17, 43 + (i % 2) * 8, 7, 83, 3);
        bg.fillStyle(0x5e9b57, 0.72);
        bg.fillTriangle(x - 25, 53 + (i % 3) * 6, x + 8, 31 + (i % 2) * 8, x + 38, 58 + (i % 2) * 5);
        bg.fillTriangle(x - 16, 76, x + 9, 56, x + 32, 84);
        bg.fillStyle(0x071c16, 0.95);
      }
      bg.fillStyle(0xa6d46a, 0.75); bg.fillCircle(1070, 55, 23);
      bg.fillStyle(theme.skyB, 1); bg.fillCircle(1080, 47, 23);
    } else {
      bg.fillStyle(0x171627, 0.98);
      for (let i = 0; i < 5; i += 1) {
        const x = 390 + i * 155;
        bg.fillTriangle(x - 60, 113, x, 60 - (i % 2) * 12, x + 60, 113);
        bg.fillRect(x - 42, 108, 84, 20);
        bg.fillStyle(0xe1b56b, 0.18); bg.fillRect(x - 24, 112, 7, 20); bg.fillRect(x + 17, 112, 7, 20);
        bg.fillStyle(0x171627, 0.98);
      }
      bg.fillStyle(0x80718a, 0.85); bg.fillCircle(1070, 55, 27);
      bg.fillStyle(theme.skyB, 1); bg.fillCircle(1080, 47, 27);
    }

    bg.fillStyle(theme.field, 1); bg.fillRect(0, 119, 1280, 430);
    for (let row = 0; row < GAME_SETTINGS.gridRows; row += 1) {
      for (let col = 0; col < GAME_SETTINGS.gridCols; col += 1) {
        const x = 158 + col * 104;
        const y = 116 + row * 83;
        const colour = (row + col) % 2 === 0 ? theme.tileA : theme.tileB;
        bg.fillStyle(colour, 0.93); bg.fillRoundedRect(x, y, 100, 79, 8);
        bg.lineStyle(1, theme.tileLine, 0.22); bg.strokeRoundedRect(x, y, 100, 79, 8);
        if (mapVariant === 2) {
          bg.fillStyle(0xb9d987, 0.13);
          bg.fillTriangle(x + 12, y + 62, x + 24, y + 44, x + 27, y + 64);
        } else if (mapVariant === 3) {
          bg.lineStyle(2, 0x161c2b, 0.16);
          bg.lineBetween(x + 15, y + 17, x + 42, y + 17);
          bg.lineBetween(x + 60, y + 55, x + 88, y + 55);
        } else {
          bg.fillStyle(0xc1dc82, 0.13); bg.fillCircle(x + 16 + ((row * 3 + col * 2) % 65), y + 17 + ((row + col) % 36), 2);
        }
      }
    }
    bg.fillStyle(theme.border, 1); bg.fillRoundedRect(20, 111, 120, 445, 12);
    bg.fillStyle(theme.gate, 1); bg.fillRoundedRect(37, 133, 86, 398, 8);
    bg.lineStyle(3, theme.trim, 0.9); bg.strokeRoundedRect(36, 132, 88, 400, 8);
    bg.fillStyle(mapVariant === 3 ? 0xc18a6e : mapVariant === 2 ? 0x90c75d : 0xffae42, 0.35); bg.fillCircle(78, 149, 35);
    bg.fillStyle(theme.trim, 1); bg.fillCircle(78, 149, 10);
    bg.fillStyle(0x101a2a, 1); bg.fillRoundedRect(23, 550, 112, 45, 10);
    bg.lineStyle(2, theme.trim, 0.8); bg.strokeRoundedRect(23, 550, 112, 45, 10);

    const baseLabels = ['หมู่บ้าน', 'ป่ากล้วย', 'วัดร้าง'];
    const baseLabel = this.add.text(79, 571, baseLabels[mapVariant - 1] ?? 'ฐานป้องกัน', {
      fontFamily: 'Tahoma, Arial, sans-serif', fontSize: '17px', color: '#fff0c7', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(10);
    const stageTitle = this.add.text(640, 22, stageConfig.name, {
      fontFamily: 'Tahoma, Arial, sans-serif', fontSize: '20px', color: '#f7e3b4',
      fontStyle: 'bold', stroke: '#18213a', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(20);
    const instructions = this.add.text(640, 50, 'แตะช่องว่างเพื่อวางตัวละคร · ตอบคำถามเพื่อรับพลังอาคม', {
      fontFamily: 'Tahoma, Arial, sans-serif', fontSize: '14px', color: '#d7e6f5',
      stroke: '#18213a', strokeThickness: 3,
    }).setOrigin(0.5).setDepth(20);
    this.worldDecor.push(baseLabel, stageTitle, instructions);

    if (!this.uiTexts.has('mana')) this.makeUiText('mana', 176, 25, `☀ ${this.gameSettings.startingMana}`, '#ffdc79', '22px');
    if (!this.uiTexts.has('health')) this.makeUiText('health', 1050, 25, `❤ ${this.health}/${this.gameSettings.baseHealth}`, '#ff8292', '22px');
    if (!this.uiTexts.has('score')) this.makeUiText('score', 1150, 25, '★ 0', '#fff0b4', '18px');
    if (!this.uiTexts.has('wave')) this.makeUiText('wave', 1150, 54, 'ผี 0/10', '#deefff', '14px');
  }

  private makeUiText(key: string, x: number, y: number, value: string, color: string, fontSize: string): void {
    const text = this.add.text(x, y, value, { fontFamily: 'Tahoma, Arial, sans-serif', fontSize, color, fontStyle: 'bold', stroke: '#101a2e', strokeThickness: 4 }).setOrigin(0.5);
    text.setDepth(30);
    this.uiTexts.set(key, text);
  }

  private handleBoardTap(x: number, y: number): void {
    if (this.status !== 'playing' || x < 150 || x > 1090 || y < 116 || y > 531) return;
    const col = Math.floor((x - 158) / 104);
    const row = Math.floor((y - 116) / 83);
    if (row < 0 || row >= 5 || col < 0 || col >= 9) return;
    if (this.plants.some((p) => p.row === row && p.col === col)) {
      this.game.events.emit('toast', 'ช่องนี้มีผู้พิทักษ์อยู่แล้ว');
      return;
    }
    if (!this.unlockedPlants.has(this.selectedPlant)) {
      this.game.events.emit('toast', 'ตอบคำถามให้ถูกต่อเนื่องเพื่อปลดล็อกผู้พิทักษ์นี้');
      return;
    }
    const config = PLANTS.find((p) => p.id === this.selectedPlant)!;
    if (this.mana < config.cost) {
      this.game.events.emit('toast', `พลังอาคมไม่พอ ต้องใช้ ${config.cost}`);
      return;
    }
    this.mana -= config.cost;
    const px = 208 + col * 104;
    const py = 154 + row * 83;
    const hasPlantFrame = Object.prototype.hasOwnProperty.call(CHARACTER_FRAMES, config.id);
    const plantFrame = hasPlantFrame ? CHARACTER_FRAMES[config.id] : 0;
    const anim = this.textures.exists(plantAnimTextureKey(config.id)) ? PLANT_ANIM[config.id] : undefined;
    const sprite: Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Graphics = anim
      ? this.add.image(px, py, plantAnimTextureKey(config.id), 0).setScale(anim.height / anim.frameHeight).setOrigin(0.5, 1 - anim.footY / anim.height).setDepth(5)
      : config.fuseMs
      ? this.drawBombPot(px, py)
      : this.textures.exists('character-atlas') && hasPlantFrame
        ? this.add.image(px, py, 'character-atlas', plantFrame).setDisplaySize(config.id === 'ward' ? 60 : 56, 56).setDepth(5)
        : this.add.text(px, py, config.emoji, { fontFamily: 'Apple Color Emoji, Segoe UI Emoji, sans-serif', fontSize: config.id === 'ward' ? '48px' : '42px', stroke: '#112236', strokeThickness: 2 }).setOrigin(0.5).setDepth(5);
    const ring = this.add.graphics().lineStyle(2, 0xf9d983, 0.7).strokeCircle(px, py + 6, 29).setDepth(4);
    const hpBar = this.add.graphics().setDepth(7);
    // Keep the placement ring and HP bar attached to the protector sprite.
    sprite.setData('ring', ring);
    sprite.setData('hpBar', hpBar);
    if (!config.fuseMs && !anim) this.tweens.add({ targets: sprite, angle: { from: -2, to: 2 }, duration: 720, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.plants.push({ config, row, col, x: px, y: py, hp: config.hp, sprite, lastAction: this.simulationTime, charmedUntil: 0, explodeAt: config.fuseMs ? this.simulationTime + config.fuseMs : undefined, anim });
    this.sfx('place');
    if (config.fuseMs) this.game.events.emit('toast', `วางระเบิดอาคมแล้ว! จะระเบิดใน ${Math.round(config.fuseMs / 1000)} วินาที`);
    this.pushStats();
  }

  /** Earthen pot bomb with a tied red cloth, drawn locally so it works offline. */
  private drawBombPot(px: number, py: number): Phaser.GameObjects.Graphics {
    const pot = this.add.graphics().setDepth(5);
    pot.fillStyle(0x7a3927, 1); pot.fillEllipse(px, py + 7, 42, 44);
    pot.fillStyle(0xb66a43, 1); pot.fillEllipse(px, py + 2, 34, 34);
    pot.fillStyle(0x5a2b22, 1); pot.fillRoundedRect(px - 13, py - 20, 26, 9, 3);
    pot.fillStyle(0xc93038, 1); pot.fillRoundedRect(px - 17, py - 25, 34, 8, 3);
    pot.fillTriangle(px + 9, py - 23, px + 25, py - 31, px + 19, py - 17);
    pot.fillTriangle(px - 8, py - 23, px - 24, py - 31, px - 18, py - 17);
    pot.lineStyle(2, 0xe9a16c, 0.9); pot.strokeEllipse(px, py + 7, 42, 44);
    return pot;
  }

  private explodeBomb(bomb: PlantUnit): void {
    if (!this.plants.includes(bomb)) return;
    const blast = this.add.circle(bomb.x, bomb.y, 18, 0xffa23a, 0.9).setStrokeStyle(4, 0xffe7a3).setDepth(12);
    this.tweens.add({ targets: blast, radius: 92, alpha: 0, duration: 360, onComplete: () => blast.destroy() });
    const reach = bomb.config.splashRadius ?? 1;
    for (const ghost of [...this.ghosts]) {
      const ghostCol = Math.floor((ghost.x - 158) / 104);
      if (Math.abs(ghost.row - bomb.row) <= reach && Math.abs(ghostCol - bomb.col) <= reach) this.damageGhost(ghost, bomb.config.attackDamage);
    }
    this.removePlant(bomb);
    this.sfx('bomb');
    this.cameras.main.shake(180, 0.004);
    this.game.events.emit('toast', 'ระเบิดอาคมทำงานแล้ว!');
  }

  /** Display height in px for a ghost sprite on the 83px lane grid. */
  private static readonly GHOST_HEIGHT = 80;
  private static readonly BOSS_HEIGHT = 124;

  private makeArtSprite(key: string, x: number, y: number, height: number, fallbackEmoji: string, fallbackSize: number, depth: number): Phaser.GameObjects.Image | Phaser.GameObjects.Text {
    if (this.textures.exists(key)) {
      const image = this.add.image(x, y, key).setDepth(depth);
      image.setScale(height / image.height);
      return image;
    }
    return this.add.text(x, y, fallbackEmoji, { fontFamily: 'Apple Color Emoji, Segoe UI Emoji, sans-serif', fontSize: `${fallbackSize}px`, stroke: '#1c1831', strokeThickness: 3 }).setOrigin(0.5).setDepth(depth);
  }

  private spawnGhost(id: GhostId): void {
    const config = GHOSTS.find((ghost) => ghost.id === id) ?? GHOSTS[0];
    const row = Math.floor(Math.random() * GAME_SETTINGS.gridRows);
    const x = 1150;
    const y = 154 + row * 83;
    // Use the walk sheet when it loaded; otherwise fall back to the single painted image.
    const walk = this.textures.exists(ghostWalkTextureKey(id)) ? GHOST_WALK[id] : undefined;
    const sprite = this.makeArtSprite(walk ? ghostWalkTextureKey(id) : ghostTextureKey(id), x, y, walk?.height ?? GameScene.GHOST_HEIGHT, config.emoji, config.size, 6);
    // Taller ghosts grow upwards: keep the feet where a normal-height ghost stands.
    if (walk) sprite.setOrigin(0.5, 1 - GameScene.GHOST_HEIGHT / 2 / walk.height);
    sprite.setData('hpBar', this.add.graphics().setDepth(7));
    if (!walk) this.tweens.add({ targets: sprite, angle: { from: -3, to: 3 }, duration: 520 + Math.round(Math.random() * 260), yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    const now = this.simulationTime;
    this.ghosts.push({ config, row, x, y, hp: config.hp, sprite, baseScaleX: sprite.scaleX, baseScaleY: sprite.scaleY, slowUntil: 0, lastAttack: 0, nextAbilityAt: now + this.firstAbilityDelay(config), abilityUntil: 0, vanishUsed: false, walk, walkedMs: 0 });
    this.sfx('ghost-spawn');
    this.spawned += 1;
    this.pushStats();
  }

  /** The animated sheet for a boss artwork, if it loaded; otherwise the painted still is used. */
  private bossAnimFor(art: string): BossAnimSheet | undefined {
    return this.textures.exists(bossAnimTextureKey(art)) ? BOSS_ANIM[art] : undefined;
  }

  /** Boss artwork at `scale` of full boss size, standing where the painted still would. */
  private makeBossSprite(art: string, x: number, y: number, scale: number, emoji: string, emojiSize: number, depth: number): Phaser.GameObjects.Image | Phaser.GameObjects.Text {
    const anim = this.bossAnimFor(art);
    const sprite = this.makeArtSprite(anim ? bossAnimTextureKey(art) : bossTextureKey(art), x, y, (anim?.height ?? GameScene.BOSS_HEIGHT) * scale, emoji, emojiSize, depth);
    if (anim) sprite.setOrigin(0.5, 1 - anim.footY / anim.height);
    return sprite;
  }

  private spawnBoss(boss: BossConfig): void {
    const row = Math.floor(Math.random() * GAME_SETTINGS.gridRows);
    const x = 1150;
    const y = 154 + row * 83;
    const sprite = this.makeBossSprite(boss.art, x, y, 1, boss.emoji, 58, 10);
    const bossAnim = this.bossAnimFor(boss.art);
    sprite.setData('hpBar', this.add.graphics().setDepth(11));
    if (!bossAnim) this.tweens.add({ targets: sprite, angle: { from: -4, to: 4 }, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    sprite.setData('bossName', this.add.text(x, y - 49, boss.name, { fontFamily: 'Tahoma, Arial, sans-serif', fontSize: '15px', color: '#ffe7a3', fontStyle: 'bold', stroke: '#20132c', strokeThickness: 4 }).setOrigin(0.5).setDepth(12));
    const config: GhostConfig = { id: 'pret', name: boss.name, emoji: boss.emoji, hp: boss.hp, speed: boss.speed, damage: boss.damage, reward: boss.reward, description: boss.description, size: 58 };
    this.ghosts.push({ config, row, x, y, hp: boss.hp, sprite, baseScaleX: sprite.scaleX, baseScaleY: sprite.scaleY, slowUntil: 0, lastAttack: 0, boss, bossAbilityElapsed: 0, tigerForm: false, nextAbilityAt: Number.POSITIVE_INFINITY, abilityUntil: 0, vanishUsed: false, walk: bossAnim, bossAnim });
    this.spawned += 1;
    this.sfx('boss');
    this.game.events.emit('toast', `⚠ บอสปรากฏตัว: ${boss.name}!`);
    this.cameras.main.shake(350, 0.006);
    this.pushStats();
  }

  private updatePlant(plant: PlantUnit, now: number): void {
    if (plant.explodeAt !== undefined) {
      if (now >= plant.explodeAt) this.explodeBomb(plant);
      else if (plant.anim?.burnsDown && plant.sprite instanceof Phaser.GameObjects.Image) plant.sprite.setFrame(fuseFrameAt(plant.anim, plant.explodeAt - now, plant.config.fuseMs ?? 1));
      return;
    }
    const charmed = plant.charmedUntil > now;
    if (plant.sprite instanceof Phaser.GameObjects.Image) {
      if (charmed) plant.sprite.setTint(0xff9be6); else plant.sprite.clearTint();
    }

    const hpBar = plant.sprite.getData('hpBar') as Phaser.GameObjects.Graphics | undefined;
    if (hpBar) {
      const ratio = Math.max(0, Math.min(1, plant.hp / plant.config.hp));
      const colour = ratio > 0.55 ? 0x69da9d : ratio > 0.25 ? 0xffcf65 : 0xf27683;
      hpBar.clear();
      const barY = plant.y - (plant.anim ? 46 : 34);
      hpBar.fillStyle(0x17202c, 0.95).fillRoundedRect(plant.x - 20, barY, 40, 5, 2);
      hpBar.fillStyle(colour, 1).fillRoundedRect(plant.x - 20, barY, 40 * ratio, 5, 2);
    }
    if (plant.config.manaEveryMs && now - plant.lastAction >= plant.config.manaEveryMs) {
      plant.lastAction = now; plant.lastShotAt = now;
      const manaGain = plant.config.manaGain ?? 0;
      this.mana += manaGain;
      this.game.events.emit('toast', `${plant.config.name}สร้างพลังอาคม +${manaGain}`);
      this.pushStats();
    }
    if (charmed) return;
    if (!plant.config.attackDamage) {
      this.animatePlant(plant, now, plant.config.manaEveryMs ? plant.config.manaEveryMs - (now - plant.lastAction) : undefined);
      return;
    }
    // Headless ghost (fear): protectors nearby attack at half speed.
    const afraid = this.ghosts.some((g) => g.config.ability === 'fear' && Math.hypot(g.x - plant.x, g.y - plant.y) <= GHOST_ABILITY.fearRadius);
    const attackMs = plant.config.attackMs * (afraid ? GHOST_ABILITY.fearAttackSlowdown : 1);
    const untilShot = attackMs - (now - plant.lastAction);
    // Look for a target slightly early so the wind-up plays only when a shot is really coming.
    if (untilShot > (plant.anim ? plant.anim.windupFrames * plant.anim.actionMs : 0)) { this.animatePlant(plant, now); return; }
    const target = this.ghosts.find((g) => g.row === plant.row && g.x < plant.x + plant.config.attackRange && g.x > plant.x + 15 && !isGhostUntargetable(g.config.ability, g.abilityUntil, now));
    if (!target || untilShot > 0) { this.animatePlant(plant, now, target ? untilShot : undefined); return; }
    plant.lastAction = now; plant.lastShotAt = now;
    this.animatePlant(plant, now);
    const muzzle = plant.anim?.muzzle ?? { x: 22, y: -7 };
    const circle = this.add.circle(plant.x + muzzle.x, plant.y + muzzle.y, 6, afraid ? 0xb7a9d6 : 0x9aebff).setStrokeStyle(2, 0xe7fcff).setDepth(8);
    this.sfx('shoot');
    this.projectiles.push({ circle, x: plant.x + muzzle.x, y: plant.y + muzzle.y, target, speed: 420, damage: plant.config.attackDamage, splash: plant.config.splashRadius ?? 0, slowMs: plant.config.slowMs });
  }

  private animatePlant(plant: PlantUnit, now: number, untilShot?: number): void {
    if (!plant.anim || !(plant.sprite instanceof Phaser.GameObjects.Image)) return;
    plant.sprite.setFrame(plantFrameAt(plant.anim, now, plant.lastShotAt === undefined ? undefined : now - plant.lastShotAt, untilShot));
  }

  private firstAbilityDelay(config: GhostConfig): number {
    switch (config.ability) {
      case 'camouflage': return 3000;
      case 'lunge': return GHOST_ABILITY.lungeEveryMs;
      case 'laneHop': return GHOST_ABILITY.laneHopEveryMs;
      case 'charm': return 2500;
      case 'smoke': return 2500;
      default: return Number.POSITIVE_INFINITY;
    }
  }

  private nearestPlantAhead(ghost: GhostUnit): PlantUnit | undefined {
    return this.plants
      .filter((p) => p.row === ghost.row && p.x < ghost.x)
      .sort((a, b) => b.x - a.x)[0];
  }

  /** Abilities from the development plan. Untargetable states are checked by plants and projectiles. */
  private updateGhostAbility(ghost: GhostUnit, now: number): void {
    const ability = ghost.config.ability;
    if (!ability) return;
    // Phrong's vanish is triggered from damageGhost; only the visual state is updated here.
    if (ability !== 'vanish' && now >= ghost.nextAbilityAt) {
      if (ability === 'camouflage') {
        ghost.abilityUntil = now + GHOST_ABILITY.camouflageMs;
        ghost.nextAbilityAt = now + GHOST_ABILITY.camouflageEveryMs;
        this.floatLabel(ghost, 'อำพราง', '#b9e48a');
      } else if (ability === 'smoke') {
        ghost.abilityUntil = now + GHOST_ABILITY.smokeMs;
        ghost.nextAbilityAt = now + GHOST_ABILITY.smokeEveryMs;
        this.floatLabel(ghost, 'ร่างควัน', '#9fc3ff');
      } else if (ability === 'lunge') {
        ghost.nextAbilityAt = now + GHOST_ABILITY.lungeEveryMs;
        const ahead = this.nearestPlantAhead(ghost);
        const limit = ahead ? ahead.x + 30 : -Infinity;
        const targetX = Math.max(limit, ghost.x - GHOST_ABILITY.lungeDistance);
        if (targetX < ghost.x - 4) {
          ghost.x = targetX;
          this.tweens.add({ targets: ghost.sprite, x: targetX, duration: 220, ease: 'Quad.out' });
          this.floatLabel(ghost, 'ก้าวยาว!', '#ffd38a');
        }
      } else if (ability === 'laneHop') {
        const lowHealth = ghost.hp <= ghost.config.hp * 0.5;
        ghost.nextAbilityAt = now + (lowHealth ? GHOST_ABILITY.laneHopLowHpEveryMs : GHOST_ABILITY.laneHopEveryMs);
        const rows = [ghost.row - 1, ghost.row + 1].filter((row) => row >= 0 && row < GAME_SETTINGS.gridRows);
        if (rows.length) {
          ghost.row = rows[Math.floor(Math.random() * rows.length)];
          ghost.y = 154 + ghost.row * 83;
          ghost.sprite.setY(ghost.y);
          this.floatLabel(ghost, '↟', '#ffe5b0');
        }
      } else if (ability === 'charm') {
        const victims = this.plants.filter((p) => p.row === ghost.row && p.x < ghost.x && ghost.x - p.x <= GHOST_ABILITY.charmRange);
        if (victims.length) {
          ghost.nextAbilityAt = now + GHOST_ABILITY.charmEveryMs;
          for (const plant of victims) plant.charmedUntil = Math.max(plant.charmedUntil, now + GHOST_ABILITY.charmMs);
          this.floatLabel(ghost, 'ร่ายรำสะกด!', '#ffb3ec');
        } else ghost.nextAbilityAt = now + 500;
      }
    }
    const hidden = isGhostUntargetable(ability, ghost.abilityUntil, now);
    const smoking = ability === 'smoke' && ghost.abilityUntil > now;
    ghost.sprite.setAlpha(hidden ? 0.22 : smoking ? 0.55 : 1);
  }

  private floatLabel(ghost: GhostUnit, text: string, color: string): void {
    const label = this.add.text(ghost.x, ghost.y - (ghost.walk ? Math.round(ghost.sprite.displayHeight * ghost.sprite.originY) + 14 : 46), text, { fontFamily: 'Tahoma, Arial, sans-serif', fontSize: '14px', color, fontStyle: 'bold', stroke: '#1b1426', strokeThickness: 3 }).setOrigin(0.5).setDepth(14);
    this.tweens.add({ targets: label, y: label.y - 22, alpha: 0, duration: 700, onComplete: () => label.destroy() });
  }

  private updateGhost(ghost: GhostUnit, now: number, delta: number): void {
    if (ghost.boss) this.updateBossAbility(ghost, delta, now);
    else this.updateGhostAbility(ghost, now);
    if (!this.ghosts.includes(ghost)) return;
    // Krasue floats over the ward pillar only; Krahang flies over every protector.
    const blocker = ghost.config.flyOverAll ? undefined : this.plants.find((p) => p.row === ghost.row && Math.abs(p.x - ghost.x) < 30 && (!ghost.config.flying || p.config.id !== 'ward'));
    const slowFactor = ghost.slowUntil > now ? 0.43 : 1;
    // Driven by simulation time, so the walk follows game speed, slows and pauses. Walkers also stop at a blocker.
    if (ghost.walk && (!blocker || ghost.walk.floats) && ghost.sprite instanceof Phaser.GameObjects.Image) {
      ghost.walkedMs = (ghost.walkedMs ?? 0) + slowFactor * delta;
      ghost.sprite.setFrame(walkFrameAt(ghost.walk, ghost.walkedMs));
    }
    if (ghost.bossAnim && ghost.castAt !== undefined && ghost.sprite instanceof Phaser.GameObjects.Image) {
      const castFrame = castFrameAt(ghost.bossAnim, now - ghost.castAt);
      ghost.sprite.setFrame(castFrame ?? walkFrameAt(ghost.bossAnim, ghost.walkedMs ?? 0));
      if (castFrame === undefined) ghost.castAt = undefined;
    }
    if (blocker) {
      if (now - ghost.lastAttack > 920) {
        ghost.lastAttack = now;
        if (ghost.bossAnim?.castOnAttack) ghost.castAt = now;
        // Lunge forward briefly as the attack animation.
        this.tweens.add({ targets: ghost.sprite, x: ghost.x - 10, duration: 110, yoyo: true, ease: 'Quad.out' });
        const damage = Math.min(blocker.hp, ghost.config.damage);
        this.damagePlant(blocker, ghost.config.damage);
        if (ghost.config.ability === 'lifesteal' && damage > 0) {
          ghost.hp = Math.min(ghost.config.hp, ghost.hp + damage);
          this.floatLabel(ghost, `+${damage}`, '#8df2a8');
        }
      }
    } else {
      ghost.x -= ghost.config.speed * slowFactor * delta / 1000;
      ghost.sprite.setX(ghost.x);
      if (ghost.x < 80) {
        this.health -= baseDamageForLeak(Boolean(ghost.boss));
        this.health = Math.max(0, this.health);
        this.destroyGhostSprite(ghost);
        this.ghosts = this.ghosts.filter((g) => g !== ghost);
        this.sfx('base-hit');
        this.game.events.emit('toast', `ผีผ่านฐาน! พลังชีวิตเหลือ ${this.health}`);
        this.pushStats();
        return;
      }
    }
    const hpBar = ghost.sprite.getData('hpBar') as Phaser.GameObjects.Graphics | undefined;
    if (hpBar) { const width = ghost.boss ? 110 : 40; const height = ghost.boss ? 9 : 5; const barY = ghost.y - (ghost.boss ? GameScene.BOSS_HEIGHT / 2 : Math.round(ghost.sprite.displayHeight * ghost.sprite.originY)) - 6; hpBar.clear(); hpBar.fillStyle(0x2a2030).fillRoundedRect(ghost.x - width / 2, barY, width, height, 3); hpBar.fillStyle(ghost.boss ? 0xffbd55 : 0xf27683).fillRoundedRect(ghost.x - width / 2, barY, width * Math.max(0, ghost.hp) / ghost.config.hp, height, 3); }
    (ghost.sprite.getData('bossName') as Phaser.GameObjects.Text | undefined)?.setPosition(ghost.x, ghost.y - GameScene.BOSS_HEIGHT / 2 - 20);
  }

  private updateBossAbility(ghost: GhostUnit, delta: number, now: number): void {
    ghost.bossAbilityElapsed = (ghost.bossAbilityElapsed ?? 0) + delta;
    if (ghost.boss?.ability === 'charm' && ghost.bossAbilityElapsed >= 6000) {
      ghost.bossAbilityElapsed = 0;
      ghost.castAt = now;
      const victims = this.plants.filter((p) => p.row === ghost.row);
      for (const plant of victims) plant.charmedUntil = Math.max(plant.charmedUntil, now + 3000);
      const ring = this.add.circle(ghost.x, ghost.y, 30, 0xff9be6, 0.16).setStrokeStyle(4, 0xffc4f0, 0.9).setDepth(15);
      this.tweens.add({ targets: ring, scaleX: 14, scaleY: 1.4, alpha: 0, duration: 700, onComplete: () => ring.destroy() });
      this.game.events.emit('toast', '👻 ผีตายทั้งกลมคร่ำครวญ! ผู้พิทักษ์ในเลนถูกสะกด หยุดโจมตี 3 วินาที');
    }
    if (ghost.boss?.ability === 'waterSurge' && ghost.bossAbilityElapsed >= 3200) {
      ghost.bossAbilityElapsed = 0;
      ghost.castAt = now;
      const pulse = this.add.circle(640, 330, 30, 0x45c9ff, 0.18).setStrokeStyle(5, 0x8ce8ff, 0.85).setDepth(15);
      this.tweens.add({ targets: pulse, scaleX: 19, scaleY: 8, alpha: 0, duration: 650, onComplete: () => pulse.destroy() });
      for (const plant of [...this.plants]) this.damagePlant(plant, 14);
      this.game.events.emit('toast', '🌊 ผีพรายปล่อยคลื่นน้ำโจมตีผู้พิทักษ์ทั่วแผนที่!');
    }

  }

  private damagePlant(plant: PlantUnit, damage: number): void {
    if (!this.plants.includes(plant)) return;
    plant.hp -= damage;
    if (plant.anim?.strikeOnHit) plant.lastShotAt = this.simulationTime;
    plant.sprite.setAlpha(0.62);
    this.time.delayedCall(100, () => { if (plant.sprite.active) plant.sprite.setAlpha(1); });
    if (plant.hp <= 0) this.removePlant(plant);
  }

  private removePlant(plant: PlantUnit): void {
    const ring = plant.sprite.getData('ring') as Phaser.GameObjects.Graphics | undefined;
    const hpBar = plant.sprite.getData('hpBar') as Phaser.GameObjects.Graphics | undefined;
    ring?.destroy(); hpBar?.destroy(); plant.sprite.destroy();
    this.plants = this.plants.filter((item) => item !== plant);
  }

  private updateProjectiles(delta: number): void {
    for (const bullet of [...this.projectiles]) {
      if (!bullet.target.sprite.active || !this.ghosts.includes(bullet.target) || isGhostUntargetable(bullet.target.config.ability, bullet.target.abilityUntil, this.simulationTime)) {
        bullet.circle.destroy(); this.projectiles = this.projectiles.filter((p) => p !== bullet); continue;
      }
      const dx = bullet.target.x - bullet.x; const dy = bullet.target.y - bullet.y;
      const distance = Math.hypot(dx, dy); const step = bullet.speed * delta / 1000;
      if (distance <= step + 14) {
        if (bullet.splash > 0) {
          for (const target of [...this.ghosts]) if (target.row === bullet.target.row && Math.abs(target.x - bullet.target.x) < bullet.splash) this.damageGhost(target, bullet.damage);
        } else this.damageGhost(bullet.target, bullet.damage);
        if (bullet.slowMs) bullet.target.slowUntil = this.simulationTime + bullet.slowMs;
        bullet.circle.destroy(); this.projectiles = this.projectiles.filter((p) => p !== bullet);
      } else {
        bullet.x += dx / distance * step; bullet.y += dy / distance * step; bullet.circle.setPosition(bullet.x, bullet.y);
      }
    }
  }

  private damageGhost(ghost: GhostUnit, damage: number): void {
    if (!this.ghosts.includes(ghost)) return;
    const now = this.simulationTime;
    if (isGhostUntargetable(ghost.config.ability, ghost.abilityUntil, now)) return;
    ghost.hp -= smokeDamage(damage, ghost.config.ability === 'smoke' && ghost.abilityUntil > now);
    // Phrong vanishes the moment it drops to half health, so later hits in the same frame miss.
    if (ghost.config.ability === 'vanish' && !ghost.vanishUsed && ghost.hp > 0 && ghost.hp <= ghost.config.hp * GHOST_ABILITY.vanishBelowHpRatio) {
      ghost.vanishUsed = true;
      ghost.abilityUntil = now + GHOST_ABILITY.vanishMs;
      ghost.sprite.setAlpha(0.22);
      this.floatLabel(ghost, 'หายตัว!', '#c9b6ff');
    }
    ghost.sprite.setScale(ghost.baseScaleX * 1.12, ghost.baseScaleY * 1.12); this.time.delayedCall(80, () => { if (ghost.sprite.active) ghost.sprite.setScale(ghost.baseScaleX, ghost.baseScaleY); });
    if (ghost.hp <= 0 && ghost.boss?.ability === 'tigerShift' && !ghost.tigerForm) {
      ghost.tigerForm = true;
      ghost.hp = Math.round((ghost.boss.hp || 2200) * 0.75);
      ghost.config.hp = ghost.hp;
      ghost.config.speed = 18;
      ghost.config.damage = 42;
      if (ghost.sprite instanceof Phaser.GameObjects.Image && this.textures.exists(bossTextureKey('saming-tiger'))) {
        const tiger = this.bossAnimFor('saming-tiger');
        ghost.sprite.setTexture(tiger ? bossAnimTextureKey('saming-tiger') : bossTextureKey('saming-tiger'), tiger ? 0 : undefined);
        ghost.sprite.setScale((tiger?.height ?? GameScene.BOSS_HEIGHT) / ghost.sprite.height);
        ghost.sprite.setOrigin(0.5, tiger ? 1 - tiger.footY / tiger.height : 0.5);
        ghost.walk = tiger; ghost.bossAnim = tiger; ghost.castAt = undefined;
      } else if (ghost.sprite instanceof Phaser.GameObjects.Text) {
        ghost.sprite.setText('🐅').setFontSize('68px');
      }
      ghost.baseScaleX = ghost.sprite.scaleX; ghost.baseScaleY = ghost.sprite.scaleY;
      this.cameras.main.shake(500, 0.009);
      this.game.events.emit('toast', '🐅 ผีสมิงฟื้นคืนชีพเป็นร่างเสือ! กำจัดร่างเสือเพื่อชนะบอส');
      for (let i = 0; i < 2; i += 1) {
        const row = (ghost.row + i + 1) % GAME_SETTINGS.gridRows;
        const x = Math.min(1125, ghost.x + 35 + i * 24);
        const y = 154 + row * 83;
        const minionSprite = this.makeBossSprite('saming-tiger', x, y, 64 / GameScene.BOSS_HEIGHT, '🐅', 30, 6);
        const minionAnim = this.bossAnimFor('saming-tiger');
        minionSprite.setData('hpBar', this.add.graphics().setDepth(7));
        const minionConfig: GhostConfig = { id: 'kongkoi', name: 'เสือบริวาร', emoji: '🐅', hp: 95, speed: 23, damage: 9, reward: 0, description: 'เสือบริวารที่ผีสมิงเรียกมา', size: 30 };
        this.ghosts.push({ config: minionConfig, row, x, y, hp: minionConfig.hp, sprite: minionSprite, baseScaleX: minionSprite.scaleX, baseScaleY: minionSprite.scaleY, slowUntil: 0, lastAttack: 0, nextAbilityAt: Number.POSITIVE_INFINITY, abilityUntil: 0, vanishUsed: false, walk: minionAnim, bossAnim: minionAnim });
      }
      return;
    }
    if (ghost.hp <= 0) {
      this.kills += 1; this.score += ghost.config.reward;
      this.mana += GAME_SETTINGS.killManaReward;
      this.game.events.emit('toast', `กำจัดผีได้ +${GAME_SETTINGS.killManaReward} พลังอาคม`);
      this.ghosts = this.ghosts.filter((g) => g !== ghost);
      this.sfx('ghost-die');
      this.destroyGhostSprite(ghost, true);
      this.pushStats();
    }
  }

  /** Removes a ghost's sprite and attachments; `dying` plays a short fade-and-sink death animation. */
  private destroyGhostSprite(ghost: GhostUnit, dying = false): void {
    (ghost.sprite.getData('hpBar') as Phaser.GameObjects.Graphics | undefined)?.destroy();
    (ghost.sprite.getData('bossName') as Phaser.GameObjects.Text | undefined)?.destroy();
    if (!dying) { ghost.sprite.destroy(); return; }
    this.tweens.killTweensOf(ghost.sprite);
    this.tweens.add({ targets: ghost.sprite, alpha: 0, y: ghost.y + 14, scaleX: ghost.baseScaleX * 0.7, scaleY: ghost.baseScaleY * 0.7, duration: 320, onComplete: () => ghost.sprite.destroy() });
  }

  /** Sound effects are played by the React app so muting and volume live in one place. */
  private sfx(name: string): void {
    this.game.events.emit('sfx', name);
  }

  private requestQuiz(): void {
    if (this.status !== 'playing' || this.quizModalOpen) return;
    if (!this.quizReady) {
      this.game.events.emit('toast', `คำถามถัดไปจะมาใน ${Math.max(1, Math.ceil((GAME_SETTINGS.questionIntervalMs - this.quizElapsed) / 1000))} วินาที`);
      return;
    }
    this.quizModalOpen = true;
    this.game.events.emit('quiz-requested');
  }

  private applyAnswer(data: { correct: boolean; reward: number; streakEvery: number; streakBonus: number }): void {
    if (this.status !== 'playing') return;
    this.quizReady = false;
    this.quizModalOpen = false;
    this.quizElapsed = 0;
    const resolution = resolveQuizAnswer(data.correct, this.streak, data.reward, data.streakEvery, data.streakBonus);
    this.streak = resolution.nextStreak;
    if (data.correct) {
      const unlocks = resolvePlantUnlocks(this.streak, [...this.unlockedPlants]);
      this.unlockedPlants = new Set(unlocks.unlockedPlants);
      if (unlocks.newlyUnlocked.length) {
        const names = unlocks.newlyUnlocked.map((id) => PLANTS.find((plant) => plant.id === id)?.name ?? id);
        this.game.events.emit('toast', `ปลดล็อกแล้ว: ${names.join('、')}!`);
      }
      this.mana += resolution.manaReward;
      this.score += resolution.scoreReward;
      this.game.events.emit('toast', `ตอบถูก! +${resolution.manaReward} พลังอาคม${resolution.bonus ? ' (โบนัสตอบต่อเนื่อง)' : ''}`);
    } else {
      this.game.events.emit('toast', 'ยังไม่ถูกนะ ลองอ่านเฉลยแล้วสู้ต่อได้เลย');
    }
    this.pushStats();
  }

  private resetGame(stage: number): void {
    for (const p of this.plants) { const ring = p.sprite.getData('ring') as Phaser.GameObjects.Graphics | undefined; const hpBar = p.sprite.getData('hpBar') as Phaser.GameObjects.Graphics | undefined; ring?.destroy(); hpBar?.destroy(); p.sprite.destroy(); }
    for (const g of this.ghosts) { g.sprite.destroy(); (g.sprite.getData('hpBar') as Phaser.GameObjects.Graphics | undefined)?.destroy(); (g.sprite.getData('bossName') as Phaser.GameObjects.Text | undefined)?.destroy(); }
    for (const p of this.projectiles) p.circle.destroy();
    this.plants = []; this.ghosts = []; this.projectiles = [];
    this.stage = Math.max(1, Math.min(STAGES.length, Math.floor(stage)));
    this.drawWorld();
    this.mana = this.gameSettings.startingMana; this.health = this.gameSettings.baseHealth; this.score = 0; this.kills = 0; this.spawned = 0; this.streak = 0;
    this.spawnElapsed = 0; this.waveBreakElapsed = 0; this.currentWaveIndex = 0; this.waveWaiting = false; this.status = 'playing'; this.selectedPlant = 'kumarn';
    this.speedMultiplier = 1; this.simulationTime = 0; this.quizElapsed = 0; this.quizReady = false; this.quizModalOpen = false;
    this.unlockedPlants = new Set(PLANTS.filter((plant) => plant.unlockAtStreak === 0).map((plant) => plant.id));
    this.pushStats();
  }

  private endGame(won: boolean): void {
    if (this.status !== 'playing') return;
    this.status = won ? 'won' : 'lost';
    const stats = this.getStats();
    this.game.events.emit('game-ended', { won, stats });
    this.pushStats();
  }

  private waveIndex(): number {
    return this.currentWaveIndex;
  }

  private targetEnemies(): number {
    const stageConfig = STAGES.find((item) => item.id === this.stage) ?? STAGES[0];
    return stageConfig.enemies;
  }

  private getStats(): GameStats {
    const config = STAGES.find((s) => s.id === this.stage) ?? STAGES[0];
    return { mana: this.mana, health: this.health, score: this.score, kills: this.kills, spawned: this.spawned, target: this.targetEnemies(), streak: this.streak, wave: this.waveIndex() + 1, totalWaves: (STAGES.find((s) => s.id === this.stage)?.waves ?? [this.targetEnemies()]).length, waveWaiting: this.waveWaiting, unlockedPlants: [...this.unlockedPlants], stageName: config.name, status: this.status };
  }

  private pushStats(): void {
    const stats = this.getStats();
    this.uiTexts.get('mana')?.setText(`☀ ${stats.mana}`);
    this.uiTexts.get('health')?.setText(`❤ ${stats.health}/${this.gameSettings.baseHealth}`);
    this.uiTexts.get('score')?.setText(`★ ${stats.score}`);
    this.uiTexts.get('wave')?.setText(`ผี ${stats.spawned}/${stats.target}`);
    this.game.events.emit('stats-changed', stats);
  }

  private refreshUi(): void {
    this.game.events.emit('plant-selected', this.selectedPlant);
  }
}

export function createGame(parent: HTMLElement): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: GAME_SETTINGS.canvasWidth,
    height: GAME_SETTINGS.canvasHeight,
    backgroundColor: '#0d1731',
    render: { antialias: true, pixelArt: false, roundPixels: true },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH, width: GAME_SETTINGS.canvasWidth, height: GAME_SETTINGS.canvasHeight },
    input: { activePointers: 3, touch: { capture: true } },
    scene: [GameScene],
  });
}
