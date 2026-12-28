import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Phaser from 'phaser';
import { GameCanvas } from './components/GameCanvas';
import { QuestionManager } from './components/QuestionManager';
import { GHOSTS, PLANTS, STAGES, type PlantId } from './game/config';
import { importQuestionPackage, loadSave, normalizeSave, packageQuestions, validateQuestionPackage, writeSave } from './storage/database';
import type { GameSave, PlayerProgress, QuizQuestion } from './types';
import type { GameStats } from './game/GameScene';
import { CHARACTER_ATLAS_ROOT_STYLE, CHARACTER_FRAMES, spriteBackgroundStyle } from './data/characterAtlas';
import { ghostPortraitStyle } from './data/ghostArt';
import { PLANT_ANIM, plantPortraitStyle } from './data/plantArt';
import { pickQuestionForStage } from './game/questionSelection';
import { starsForResult } from './game/rules';
import { ACHIEVEMENTS, applyAnswerProgress, applyBattleProgress, awardAchievements, freshProgress, weakestSubject } from './game/progress';
import { sound, type SfxName } from './audio/sound';
import './styles.css';

type Page = 'home' | 'stages' | 'battle' | 'questions' | 'settings' | 'backup' | 'achievements';
type BattleResult = { won: boolean; stats: GameStats };

function downloadFile(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function App() {
  const [page, setPage] = useState<Page>('home');
  const [save, setSave] = useState<GameSave | null>(null);
  const [loadingError, setLoadingError] = useState('');
  const [saving, setSaving] = useState(false);
  const [game, setGame] = useState<Phaser.Game | null>(null);
  const [selectedStage, setSelectedStage] = useState(1);
  const [selectedPlant, setSelectedPlant] = useState<PlantId>('kumarn');
  const [gameSpeed, setGameSpeed] = useState<1 | 2 | 3>(1);
  const [stats, setStats] = useState<GameStats>({ mana: 200, health: 5, score: 0, kills: 0, spawned: 0, target: 10, streak: 0, unlockedPlants: ['kumarn', 'lotus'], wave: 1, totalWaves: 3, waveWaiting: false, stageName: STAGES[0].name, status: 'playing' });
  const [currentQuestion, setCurrentQuestion] = useState<QuizQuestion | null>(null);
  const [questionAnswer, setQuestionAnswer] = useState<number | null>(null);
  const [questionModal, setQuestionModal] = useState(false);
  const [battleResult, setBattleResult] = useState<BattleResult | null>(null);
  // What is open while the battle is paused; null means it is running.
  const [pauseView, setPauseView] = useState<'menu' | 'ghosts' | null>(null);
  const paused = pauseView !== null;
  const [soundCheck, setSoundCheck] = useState('');
  const [toast, setToast] = useState('');
  const [offlineStatus, setOfflineStatus] = useState<'checking' | 'ready' | 'not-ready'>('checking');
  const [backupNotice, setBackupNotice] = useState('');
  const [newAchievements, setNewAchievements] = useState<string[]>([]);
  // Part of the GameCanvas key so replaying the same stage remounts a fresh Phaser game.
  const [battleRunId, setBattleRunId] = useState(0);
  const usedQuestions = useRef(new Set<string>());
  const saveRef = useRef<GameSave | null>(null);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => { saveRef.current = save; }, [save]);
  useEffect(() => {
    let mounted = true;
    loadSave().then((data) => { if (mounted) { setSave(data); setLoadingError(''); } }).catch((error: unknown) => {
      if (mounted) setLoadingError(error instanceof Error ? error.message : 'เปิดฐานข้อมูลในเครื่องไม่สำเร็จ');
    });
    return () => { mounted = false; if (toastTimer.current) window.clearTimeout(toastTimer.current); };
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) { setOfflineStatus('not-ready'); return; }
    navigator.serviceWorker.register('./sw.js').then(async (registration) => {
      await navigator.serviceWorker.ready;
      if (navigator.onLine) setOfflineStatus('ready');
      else setOfflineStatus(registration.active ? 'ready' : 'not-ready');
    }).catch(() => setOfflineStatus('not-ready'));
    const onOnline = () => setOfflineStatus('ready');
    const onOffline = () => setOfflineStatus('ready'); // app shell is local after service-worker control
    window.addEventListener('online', onOnline); window.addEventListener('offline', onOffline);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  const commit = useCallback(async (next: GameSave) => {
    const normalized = { ...next, updatedAt: new Date().toISOString() };
    setSave(normalized); saveRef.current = normalized; setSaving(true);
    try { await writeSave(normalized); setLoadingError(''); }
    catch (error) { setLoadingError(error instanceof Error ? error.message : 'บันทึกข้อมูลในเครื่องไม่สำเร็จ'); }
    finally { setSaving(false); }
  }, []);

  const goPage = (next: Page) => {
    if (next !== 'battle') setGame(null);
    setPage(next); setToast('');
    if (next !== 'battle') { setQuestionModal(false); setBattleResult(null); setPauseView(null); }
  };

  // iOS only lets audio start at the end of a tap, so unlock on release (not on press); buttons click on press.
  useEffect(() => {
    const unlock = () => sound.unlock();
    const onPress = (event: PointerEvent) => { if ((event.target as HTMLElement | null)?.closest('button, .file-button')) sound.play('click'); };
    const onVisible = () => sound.setVisible(!document.hidden);
    const gestures = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    // Capture phase: the game canvas stops some touch events from bubbling.
    for (const name of gestures) document.addEventListener(name, unlock, true);
    document.addEventListener('pointerdown', onPress);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      for (const name of gestures) document.removeEventListener(name, unlock, true);
      document.removeEventListener('pointerdown', onPress);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  useEffect(() => {
    if (save) sound.configure({ muted: save.settings.soundMuted, musicVolume: save.settings.musicVolume, sfxVolume: save.settings.sfxVolume });
  }, [save?.settings.soundMuted, save?.settings.musicVolume, save?.settings.sfxVolume]);
  useEffect(() => { sound.music(page !== 'battle' ? 'music-map' : paused ? null : 'music-battle'); }, [page, paused]);

  const activeSet = useMemo(() => save?.sets.find((s) => s.id === save.activeSetId) ?? save?.sets[0], [save]);
  function showToast(message: string) {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  }

  useEffect(() => {
    if (!game) return;
    const onStats = (next: GameStats) => setStats(next);
    const onToast = (message: string) => showToast(message);
    const onQuiz = () => {
      const current = saveRef.current;
      if (!current) return;
      const set = current.sets.find((s) => s.id === current.activeSetId) ?? current.sets[0];
      const qs = current.questions.filter((q) => q.setId === set?.id);
      const pool = qs.length ? qs : current.questions;
      const question = pickQuestionForStage(pool, usedQuestions.current, selectedStage);
      if (!question) { game.scene.getScene('GameScene').events.emit('quiz-unavailable'); showToast('ยังไม่มีคำถามในชุดนี้ ไปที่จัดการคำถามเพื่อเพิ่มคำถามก่อน'); return; }
      const scene = game.scene.getScene('GameScene');
      scene.scene.pause();
      sound.play('quiz');
      setCurrentQuestion(question); setQuestionAnswer(null); setQuestionModal(true);
    };
    const onEnd = (result: BattleResult) => {
      setBattleResult(result); setQuestionModal(false);
      const current = saveRef.current;
      if (!current) return;
      const stars = starsForResult(result.won, result.stats.health, current.settings.baseHealth);
      const afterBattle: PlayerProgress = applyBattleProgress(current.progress, { stage: selectedStage, won: result.won, score: result.stats.score, kills: result.stats.kills, health: result.stats.health, stars, totalStages: STAGES.length });
      const { progress, unlocked } = awardAchievements(afterBattle);
      setNewAchievements(unlocked.map((a) => `${a.icon} ${a.name}`));
      sound.play(result.won ? 'win' : 'lose');
      if (unlocked.length) window.setTimeout(() => sound.play('unlock'), 700);
      void commit({ ...current, progress });
    };
    game.events.on('stats-changed', onStats);
    const onSfx = (name: SfxName) => sound.play(name);
    game.events.on('sfx', onSfx);
    game.events.on('toast', onToast);
    game.events.on('quiz-requested', onQuiz);
    game.events.on('game-ended', onEnd);
    return () => {
      game.events.off('stats-changed', onStats); game.events.off('toast', onToast); game.events.off('sfx', onSfx); game.events.off('quiz-requested', onQuiz); game.events.off('game-ended', onEnd);
    };
  }, [game, commit, selectedStage]);

  // Only battle-balance settings restart a battle; sound settings change mid-game without a reset.
  const s = save?.settings;
  const battleSettingsKey = s ? [s.rewardCorrect, s.startingMana, s.baseHealth, s.questionStreakBonus, s.questionStreakEvery, s.enemySpawnMs, s.maxEnemies, s.questionCooldownMs].join('|') : '';
  useEffect(() => {
    const save = saveRef.current;
    if (!game || page !== 'battle' || !save) return;
    const scene = game.scene.getScene('GameScene');
    scene.events.emit('set-game-settings', save.settings);
    scene.events.emit('reset-game', selectedStage);
    scene.events.emit('set-speed', 1);
    setSelectedPlant('kumarn'); setGameSpeed(1);
    usedQuestions.current.clear(); setBattleResult(null); setCurrentQuestion(null); setQuestionAnswer(null); setQuestionModal(false); setPauseView(null);
  }, [game, selectedStage, page, battleSettingsKey]);

  function startStage(stage: number) {
    setSelectedStage(stage); setPage('battle'); setGame(null); setQuestionModal(false); setBattleResult(null); setPauseView(null); usedQuestions.current.clear();
    setBattleRunId((id) => id + 1); setNewAchievements([]);
  }

  // Pausing the scene freezes ghosts, spawns, abilities and the question timer together.
  const canPause = Boolean(game) && stats.status === 'playing' && !questionModal && !battleResult;
  function pauseGame(view: 'menu' | 'ghosts' = 'menu') {
    if (!canPause) return;
    game?.scene.getScene('GameScene').scene.pause();
    setPauseView(view);
  }
  function resumeGame() {
    game?.scene.getScene('GameScene').scene.resume();
    setPauseView(null);
  }

  // Switching apps or locking the iPad pauses the battle instead of letting it run on when the player returns.
  const pauseRef = useRef(pauseGame);
  pauseRef.current = pauseGame;
  useEffect(() => {
    const onHide = () => { if (document.hidden) pauseRef.current(); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  function changeGameSpeed(speed: 1 | 2 | 3) {
    setGameSpeed(speed);
    game?.scene.getScene('GameScene').events.emit('set-speed', speed);
  }

  function answerQuestion(index: number) {
    if (!save || !currentQuestion || questionAnswer !== null) return;
    setQuestionAnswer(index);
    const correct = index === currentQuestion.answerIndex;
    const { progress: nextProgress, unlocked } = awardAchievements(applyAnswerProgress(save.progress, currentQuestion.subject, correct, correct ? stats.streak + 1 : 0));
    sound.play(correct ? 'correct' : 'wrong');
    if (unlocked.length) window.setTimeout(() => sound.play('unlock'), 450);
    if (unlocked.length) showToast(`ปลดล็อกความสำเร็จ: ${unlocked.map((a) => `${a.icon} ${a.name}`).join(', ')}`);
    void commit({ ...save, progress: nextProgress });
    if (game) {
      const scene = game.scene.getScene('GameScene');
      scene.events.emit('answer-question', { correct, reward: save.settings.rewardCorrect, streakEvery: save.settings.questionStreakEvery, streakBonus: save.settings.questionStreakBonus });
    }
  }

  function updateSetting<K extends keyof GameSave['settings']>(key: K, value: GameSave['settings'][K]) {
    if (!save) return;
    void commit({ ...save, settings: { ...save.settings, [key]: value } });
  }

  async function exportQuestionsJson() {
    if (!save || !activeSet) return;
    const questions = save.questions.filter((q) => q.setId === activeSet.id);
    const pkg = packageQuestions([{ ...activeSet, questionIds: questions.map((q) => q.id) }], questions);
    downloadFile('quiz-defense-questions.json', JSON.stringify(pkg, null, 2), 'application/json;charset=utf-8');
  }

  async function importJson(file?: File, mode: 'add' | 'replace' = 'add') {
    if (!file || !save) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (parsed && typeof parsed === 'object' && (parsed as { app?: string }).app === 'quiz-defense') {
        const pkg = validateQuestionPackage(parsed);
        if (mode === 'replace' && !window.confirm('การแทนที่ชุดคำถามจะลบชุดคำถามทั้งหมดที่มีอยู่ในเครื่อง ยืนยันหรือไม่?')) return;
        const next = importQuestionPackage(save, pkg, mode);
        await commit(next); setBackupNotice(`นำเข้าชุดคำถามสำเร็จ ${pkg.questions.length} ข้อ`);
      } else if (parsed && typeof parsed === 'object' && (parsed as { app?: string }).app === 'quiz-defense-backup') {
        const pack = parsed as { version?: number; save?: GameSave };
        if (pack.version !== 1 || !pack.save || !Array.isArray(pack.save.questions) || !Array.isArray(pack.save.sets) || !pack.save.progress || !pack.save.settings) throw new Error('ไฟล์สำรองไม่ครบถ้วนหรือไม่ใช่เวอร์ชันที่รองรับ');
        if (!window.confirm('การกู้คืนไฟล์สำรองจะแทนที่ข้อมูลคำถาม คะแนน และการตั้งค่าปัจจุบัน ดำเนินการหรือไม่?')) return;
        await commit(normalizeSave(pack.save)); setBackupNotice('กู้คืนข้อมูลสำรองเรียบร้อย');
      } else throw new Error('ไฟล์ไม่ใช่ชุดคำถาม Quiz Defense หรือไฟล์สำรองที่รองรับ');
    } catch (error) { setBackupNotice(error instanceof Error ? error.message : 'อ่านไฟล์ไม่สำเร็จ'); }
  }

  if (loadingError && !save) return <main className="loading-screen"><div className="logo-mark">☯</div><h1>Quiz Defense</h1><p>เปิดฐานข้อมูลในเครื่องไม่สำเร็จ</p><p className="error-text">{loadingError}</p><button className="button primary" onClick={() => window.location.reload()}>ลองอีกครั้ง</button></main>;
  if (!save) return <main className="loading-screen"><div className="spirit-orb">🪬</div><h1>Quiz Defense</h1><p>กำลังเตรียมคลังคำถามในเครื่อง…</p></main>;

  return <div className={`app-shell ${page === 'battle' ? 'in-battle' : ''}`} style={CHARACTER_ATLAS_ROOT_STYLE}>
    <header className="topbar">
      <button className="brand" onClick={() => goPage('home')} aria-label="กลับหน้าหลัก"><span className="brand-icon">🧿</span><span><strong>QUIZ <em>DEFENSE</em></strong><small>ศึกหมอผีพิทักษ์อาคม</small></span></button>
      <nav className="main-nav" aria-label="เมนูหลัก">
        <button className={page === 'home' ? 'active' : ''} onClick={() => goPage('home')}>หน้าแรก</button>
        <button className={page === 'stages' ? 'active' : ''} onClick={() => goPage('stages')}>เลือกด่าน</button>
        <button className={page === 'questions' ? 'active' : ''} onClick={() => goPage('questions')}>คลังคำถาม</button>
        <button className={page === 'achievements' ? 'active' : ''} onClick={() => goPage('achievements')}>ความสำเร็จ</button>
        <button className={page === 'backup' ? 'active' : ''} onClick={() => goPage('backup')}>ข้อมูลสำรอง</button>
      </nav>
      <div className="top-status"><span className={`status-dot ${offlineStatus === 'ready' ? 'online' : 'warning'}`} />{offlineStatus === 'ready' ? 'ออฟไลน์พร้อมใช้' : offlineStatus === 'not-ready' ? 'ยังไม่พร้อมออฟไลน์' : 'กำลังตรวจสอบ'}<span className="save-indicator">{saving ? 'กำลังบันทึก…' : '● บันทึกในเครื่อง'}</span><button className="sound-toggle" aria-pressed={!save.settings.soundMuted} aria-label={save.settings.soundMuted ? 'เปิดเสียง' : 'ปิดเสียง'} onClick={() => updateSetting('soundMuted', !save.settings.soundMuted)}>{save.settings.soundMuted ? '🔇' : '🔊'}</button></div>
    </header>

    {loadingError && <div className="global-warning">⚠ {loadingError}</div>}

    {page === 'home' && <main className="home-screen">
      <div className="home-art"><div className="mist mist-one" /><div className="mist mist-two" /><div className="moon-art">☾</div><div className="floating-spirit spirit-one">🔥</div><div className="floating-spirit spirit-two">👻</div><div className="shrine">⛩️</div><div className="grass-row">🌿　🌱　🍃　🌾　🌿　🌱　🍃</div><div className="hero-ghost">👻</div><div className="hero-kumarn">🧙🏻‍♂️</div><div className="hero-stamp">ยันต์<br />อาคม</div></div>
      <div className="home-copy"><p className="eyebrow">LEARN · PLANT · DEFEND</p><h1><span>Quiz</span><strong>Defense</strong></h1><h2>ศึกหมอผีพิทักษ์อาคม</h2><p className="home-description">ตอบคำถามให้ถูก สะสมพลังอาคม แล้ววางผู้พิทักษ์เพื่อปกป้องหมู่บ้านจากเหล่าผีไทย</p>
        <div className="home-cta"><button className="button play-button" onClick={() => goPage('stages')}>▶ เริ่มการผจญภัย</button><button className="button secondary" onClick={() => goPage('questions')}>✦ จัดการคำถาม</button><button className="button ghost" onClick={() => goPage('settings')}>⚙ ตั้งค่าเกม</button></div>
        <div className="stats-strip"><div><strong>{save.progress.score.toLocaleString('th-TH')}</strong><span>คะแนนสะสม</span></div><div><strong>{Object.values(save.progress.starsByStage).reduce((a, b) => a + b, 0)} ⭐</strong><span>ดาวที่ได้รับ</span></div><div><strong>{save.questions.length}</strong><span>คำถามในเครื่อง</span></div></div>
      </div>
      <div className="home-bottom"><span>☀ ตอบถูกเพื่อรับพลังอาคม</span><i /><span>🪷 เลือกผู้พิทักษ์ให้เหมาะกับผี</span><i /><span>🛡️ ข้อมูลเก็บไว้ในเครื่อง</span></div>
    </main>}

    {page === 'stages' && <main className="stage-page">
      <div className="page-heading"><div><p className="eyebrow">SPIRIT WORLD · MAP</p><h1>เลือกด่านผจญภัย</h1><p>ผ่านด่านเพื่อปลดล็อกเส้นทางใหม่ของหมู่บ้านวิญญาณ</p></div><div className="score-chip">🏆 คะแนนสะสม <strong>{save.progress.score.toLocaleString('th-TH')}</strong></div></div>
      <div className="stage-grid">{STAGES.map((stage, i) => { const unlocked = stage.id <= save.progress.unlockedStage; const stars = save.progress.starsByStage[String(stage.id)] ?? 0; return <article key={stage.id} className={`stage-card stage-${stage.id} ${unlocked ? '' : 'locked'}`}><div className="stage-visual"><span className="stage-number">ด่าน {stage.id}</span><span className="stage-art">{['🏡','🎋','🛕'][i % 3]}</span><span className="stage-spirits">{['✨ 👻 ✨','🔮 👻 🌿','👹 🔥 👻'][i % 3]}</span>{!unlocked && <span className="lock-overlay">🔒</span>}</div><div className="stage-details"><div className="stage-level-row"><span className={`difficulty ${stage.difficulty}`}>{stage.difficulty}</span><span className="stars">{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</span></div><h2>{stage.name}</h2><p>{stage.subtitle}</p><div className="stage-meta"><span>👻 {stage.enemies} ตัว</span><span>🛡️ 5 ชีวิต</span></div><button disabled={!unlocked} className={`button ${unlocked ? 'primary' : 'muted'}`} onClick={() => startStage(stage.id)}>{unlocked ? 'เข้าสู่ด่าน →' : 'ยังไม่ปลดล็อก'}</button></div></article>; })}</div>
      <div className="info-panel"><span className="info-icon">💡</span><p><strong>เคล็ดลับหมอผี:</strong> วางดอกบัวอาคมเพื่อสร้างพลังอาคม และใช้กุมารวิญญาณโจมตีจากด้านหลัง อย่าลืมตอบคำถามเพื่อเติมพลัง!</p></div>
    </main>}

    {page === 'battle' && <main className="battle-page">
      <header className="battle-hud">
        <div className="hud-title"><small>ด่าน {selectedStage} · รอบ {stats.wave}/{stats.totalWaves}</small><h1>{STAGES.find((s) => s.id === selectedStage)?.name}</h1></div>
        <div className="hud-stats">
          <span className="hud-mana" aria-label={`พลังอาคม ${stats.mana}`}>☀ <b>{stats.mana}</b></span>
          <span className="hud-health" aria-label={`พลังชีวิต ${stats.health} จาก ${save.settings.baseHealth}`}>❤ <b>{stats.health}/{save.settings.baseHealth}</b></span>
          <span aria-label={`ผีออกมาแล้ว ${stats.spawned} จาก ${stats.target}`}>👻 <b>{stats.spawned}/{stats.target}</b></span>
          <span className="hud-score" aria-label={`คะแนน ${stats.score}`}>★ <b>{stats.score}</b></span>
        </div>
        <div className="hud-controls">
          <div className="hud-speed" role="group" aria-label="ความเร็วเกม">{([1, 2, 3] as const).map((speed) => <button key={speed} aria-pressed={gameSpeed === speed} className={gameSpeed === speed ? 'on' : ''} onClick={() => changeGameSpeed(speed)}>×{speed}</button>)}</div>
          <button className="hud-button" disabled={!canPause || paused} onClick={() => pauseGame('ghosts')}>📖 ผี</button>
          <button className="hud-button icon" aria-pressed={!save.settings.soundMuted} aria-label={save.settings.soundMuted ? 'เปิดเสียง' : 'ปิดเสียง'} onClick={() => updateSetting('soundMuted', !save.settings.soundMuted)}>{save.settings.soundMuted ? '🔇' : '🔊'}</button>
          <button className="hud-button pause-button" disabled={!canPause || paused} onClick={() => pauseGame()}>⏸ หยุด</button>
        </div>
      </header>
      <div className="battle-stage"><GameCanvas key={`game-${selectedStage}-${battleRunId}`} stage={selectedStage} onReady={setGame} /></div>
      <section className="battle-dock" aria-label="เลือกผู้พิทักษ์">
        {PLANTS.map((plant) => {
          const unlocked = stats.unlockedPlants.includes(plant.id);
          const anim = PLANT_ANIM[plant.id];
          return <button key={plant.id} disabled={!unlocked} aria-pressed={selectedPlant === plant.id} aria-label={unlocked ? `${plant.name} ${plant.role} ราคา ${plant.cost} พลังอาคม` : `${plant.name} ยังล็อกอยู่ ต้องตอบถูกต่อเนื่อง ${plant.unlockAtStreak} ข้อ`} className={`dock-card ${selectedPlant === plant.id ? 'chosen' : ''} ${stats.mana < plant.cost ? 'unaffordable' : ''} ${!unlocked ? 'locked' : ''}`} onClick={() => { if (!unlocked) return; setSelectedPlant(plant.id); if (game) game.scene.getScene('GameScene').events.emit('selected-plant', plant.id); }}>
            <span className="dock-portrait" style={anim ? plantPortraitStyle(anim) : spriteBackgroundStyle(CHARACTER_FRAMES[plant.id as keyof typeof CHARACTER_FRAMES], 56)} aria-hidden="true" />
            <span className="dock-text"><strong>{plant.name}</strong><small>{unlocked ? plant.role : `ตอบถูกติดกัน ${plant.unlockAtStreak} ข้อ`}</small><b className="dock-cost">{unlocked ? `☀ ${plant.cost}` : '🔒'}</b></span>
          </button>;
        })}
        <button className="dock-quiz" disabled={!game || stats.status !== 'playing' || paused} onClick={() => game?.scene.getScene('GameScene').events.emit('request-question')}><strong>❔ ตอบคำถาม</strong><small>ถูกได้ ☀ +{save.settings.rewardCorrect}</small><small className="dock-streak">{stats.streak > 0 ? `🔥 ถูกติดกัน ${stats.streak} ข้อ` : 'ถูกติดกันมีโบนัส'}</small></button>
      </section>
      {questionModal && currentQuestion && <div className="modal-backdrop"><section className="quiz-modal" role="dialog" aria-modal="true" aria-label="ตอบคำถาม"><div className="quiz-modal-top"><span className="quiz-sigil">✦</span><div><p className="eyebrow">คำท้าทายจากตำราอาคม</p><h2>ตอบให้ถูกเพื่อรับพลัง!</h2></div><button className="close-modal" disabled={questionAnswer === null} onClick={() => { setQuestionModal(false); game?.scene.getScene('GameScene').scene.resume(); }}>×</button></div><div className="quiz-meta"><span>{currentQuestion.subject}</span><span>{currentQuestion.grade}</span><span>{currentQuestion.difficulty}</span></div><p className="quiz-question-text">{currentQuestion.question}</p><div className="quiz-options">{currentQuestion.choices.map((choice, i) => { const answered = questionAnswer !== null; const isCorrect = i === currentQuestion.answerIndex; return <button key={i} disabled={answered} className={`quiz-option ${answered && isCorrect ? 'correct' : ''} ${answered && questionAnswer === i && !isCorrect ? 'wrong' : ''}`} onClick={() => answerQuestion(i)}><span>{String.fromCharCode(65 + i)}</span>{choice}{answered && isCorrect && <b>✓</b>}</button>; })}</div>{questionAnswer !== null && <div className={`explanation-box ${questionAnswer === currentQuestion.answerIndex ? 'good' : 'try-again'}`}><strong>{questionAnswer === currentQuestion.answerIndex ? '✨ เยี่ยมมาก ตอบถูก!' : '🌱 ไม่เป็นไร ลองเรียนรู้จากเฉลยนะ'}</strong><p>{currentQuestion.explanation || `คำตอบที่ถูกคือ ${currentQuestion.choices[currentQuestion.answerIndex]}`}</p><button className="button primary" onClick={() => { setQuestionModal(false); game?.scene.getScene('GameScene').scene.resume(); }}>กลับไปป้องกันหมู่บ้าน</button></div>}</section></div>}
      {pauseView === 'menu' && <div className="modal-backdrop"><section className="result-modal pause-modal" role="dialog" aria-modal="true" aria-labelledby="pause-title"><div className="result-emblem">⏸</div><h2 id="pause-title">หยุดเกมชั่วคราว</h2><p>ผีหยุดรออยู่ พร้อมเมื่อไหร่ก็เล่นต่อได้เลย</p><div className="pause-actions"><button className="button primary" autoFocus onClick={resumeGame}>▶ เล่นต่อ</button><button className="button secondary" onClick={() => setPauseView('ghosts')}>📖 สารานุกรมผี</button><button className="button secondary" onClick={() => startStage(selectedStage)}>↻ เริ่มด่านใหม่</button><button className="button ghost" onClick={() => goPage('stages')}>ออกจากด่าน</button></div></section></div>}
      {pauseView === 'ghosts' && <div className="modal-backdrop"><section className="result-modal ghosts-modal" role="dialog" aria-modal="true" aria-labelledby="ghosts-title"><div className="ghosts-head"><h2 id="ghosts-title">📖 สารานุกรมผี</h2><button className="button primary" autoFocus onClick={resumeGame}>▶ เล่นต่อ</button></div><div className="ghosts-grid">{GHOSTS.map((ghost) => <article key={ghost.id}><span className="ghost-portrait" style={ghostPortraitStyle(ghost.id)} role="img" aria-label={ghost.name} /><div><strong>{ghost.name}</strong>{ghost.abilityLabel ? <b className="ghost-ability">{ghost.abilityLabel}</b> : null}<p>{ghost.description}</p><em>❤ {ghost.hp} · ⚔ {ghost.damage}</em></div></article>)}</div></section></div>}
      {battleResult && <div className="modal-backdrop"><section className="result-modal" role="dialog" aria-modal="true"><div className={`result-emblem ${battleResult.won ? 'victory' : 'defeat'}`}>{battleResult.won ? '🏆' : '🧿'}</div><p className="eyebrow">{battleResult.won ? 'VILLAGE PROTECTED' : 'KEEP PRACTICING'}</p><h2>{battleResult.won ? 'ปกป้องหมู่บ้านสำเร็จ!' : 'พลังอาคมหมดลง…'}</h2><p>{battleResult.won ? 'เหล่าผีถอยกลับไปแล้ว หมู่บ้านปลอดภัยอีกครั้ง' : 'ลองวางผู้พิทักษ์และตอบคำถามให้มากขึ้น แล้วกลับมาสู้อีกครั้ง'}</p>{battleResult.won && <div className="result-stars">{'★'.repeat(starsForResult(true, battleResult.stats.health, save.settings.baseHealth))}{'☆'.repeat(3 - starsForResult(true, battleResult.stats.health, save.settings.baseHealth))}</div>}{newAchievements.length > 0 && <div className="result-achievements" role="status"><strong>ปลดล็อกความสำเร็จใหม่!</strong>{newAchievements.map((a) => <span key={a}>{a}</span>)}</div>}<div className="result-numbers"><div><strong>{battleResult.stats.score}</strong><span>คะแนน</span></div><div><strong>{battleResult.stats.kills}</strong><span>กำจัดผี</span></div><div><strong>{battleResult.stats.health}/{save.settings.baseHealth}</strong><span>พลังฐานเหลือ</span></div></div><div className="result-actions"><button className="button primary" onClick={() => { setBattleResult(null); startStage(selectedStage); }}>↻ เล่นอีกครั้ง</button>{battleResult.won && selectedStage < STAGES.length && selectedStage < save.progress.unlockedStage + 1 && <button className="button secondary" onClick={() => startStage(selectedStage + 1)}>ด่านถัดไป →</button>}<button className="button ghost" onClick={() => goPage('stages')}>กลับหน้าเลือกด่าน</button></div></section></div>}
    </main>}

    {page === 'questions' && <QuestionManager save={save} onChange={commit} />}

    {page === 'settings' && <main className="settings-page"><div className="page-heading"><div><p className="eyebrow">GAME BALANCE</p><h1>ตั้งค่าเกม</h1><p>ปรับสมดุลได้จากข้อมูลที่บันทึกไว้ในเครื่อง</p></div></div><div className="settings-grid"><section className="panel settings-card"><h2>🔊 เสียง</h2><p className="muted">เพลงและเสียงเอฟเฟกต์เล่นได้แม้ออฟไลน์ เล่นแบบปิดเสียงได้ทั้งหมด</p><label className="setting-row"><span><strong>ปิดเสียงทั้งหมด</strong><small>ปุ่ม 🔊 มุมขวาบนก็ใช้สลับได้</small></span><input type="checkbox" checked={save.settings.soundMuted} onChange={(e) => updateSetting('soundMuted', e.target.checked)} /></label><label className="setting-row"><span><strong>ความดังเพลง</strong><small>{Math.round(save.settings.musicVolume * 100)}%</small></span><input type="range" min={0} max={1} step={0.05} value={save.settings.musicVolume} onChange={(e) => updateSetting('musicVolume', Number(e.target.value))} /></label><label className="setting-row"><span><strong>ความดังเอฟเฟกต์</strong><small>{Math.round(save.settings.sfxVolume * 100)}%</small></span><input type="range" min={0} max={1} step={0.05} value={save.settings.sfxVolume} onChange={(e) => updateSetting('sfxVolume', Number(e.target.value))} /></label><div className="setting-row"><span><strong>ลองเสียง</strong><small role="status">{soundCheck || 'แตะเพื่อเช็กว่าเสียงออกจากเครื่องนี้ไหม'}</small></span><button className="button secondary" onClick={() => { if (save.settings.soundMuted) { setSoundCheck('ตอนนี้ปิดเสียงทั้งหมดอยู่'); return; } sound.unlock(); window.setTimeout(() => { sound.play('win'); setSoundCheck(sound.ready ? 'เล่นเสียงแล้ว ถ้าไม่ได้ยิน ลองกดปุ่มเพิ่มเสียงข้างเครื่อง' : 'เครื่องยังไม่ยอมเปิดเสียง ลองแตะอีกครั้ง'); }, 700); }}>▶ ลองเสียง</button></div></section><section className="panel settings-card"><h2>⚖️ สมดุลการเล่น</h2><p className="muted">การเปลี่ยนค่าจะมีผลเมื่อเริ่มด่านใหม่</p><label className="setting-row"><span><strong>พลังอาคมเมื่อตอบถูก</strong><small>พลังที่ได้รับต่อหนึ่งคำตอบถูก</small></span><input type="number" min={5} max={100} step={5} value={save.settings.rewardCorrect} onChange={(e) => updateSetting('rewardCorrect', Math.max(5, Math.min(100, Number(e.target.value) || 5)))} /></label><label className="setting-row"><span><strong>พลังอาคมเริ่มต้น</strong><small>พลังที่มีเมื่อเริ่มด่าน</small></span><input type="number" min={0} max={500} step={25} value={save.settings.startingMana} onChange={(e) => updateSetting('startingMana', Math.max(0, Math.min(500, Number(e.target.value) || 0)))} /></label><label className="setting-row"><span><strong>พลังชีวิตฐาน</strong><small>จำนวนครั้งที่ผีผ่านฐานได้</small></span><input type="number" min={1} max={10} value={save.settings.baseHealth} onChange={(e) => updateSetting('baseHealth', Math.max(1, Math.min(10, Number(e.target.value) || 1)))} /></label><label className="setting-row"><span><strong>โบนัสตอบต่อเนื่อง</strong><small>จำนวนพลังพิเศษเมื่อทำสตรีคครบ</small></span><input type="number" min={0} max={50} step={5} value={save.settings.questionStreakBonus} onChange={(e) => updateSetting('questionStreakBonus', Math.max(0, Math.min(50, Number(e.target.value) || 0)))} /></label><label className="setting-row"><span><strong>จำนวนข้อก่อนรับโบนัส</strong><small>ตอบถูกติดต่อกันกี่ข้อ</small></span><input type="number" min={2} max={10} value={save.settings.questionStreakEvery} onChange={(e) => updateSetting('questionStreakEvery', Math.max(2, Math.min(10, Number(e.target.value) || 2)))} /></label><label className="setting-row"><span><strong>เวลาระหว่างผีเกิด (ms)</strong><small>ปรับความเร็วการบุก</small></span><input type="number" min={2500} max={10000} step={500} value={save.settings.enemySpawnMs} onChange={(e) => updateSetting('enemySpawnMs', Math.max(2500, Math.min(10000, Number(e.target.value) || 2500)))} /></label><label className="setting-row"><span><strong>จำนวนผีพื้นฐานต่อด่าน</strong><small>จำนวนเพิ่มขึ้นตามระดับด่าน</small></span><input type="number" min={5} max={30} value={save.settings.maxEnemies} onChange={(e) => updateSetting('maxEnemies', Math.max(5, Math.min(30, Number(e.target.value) || 5)))} /></label></section><section className="panel settings-card"><h2>📊 ความคืบหน้าผู้เล่น</h2><div className="progress-summary"><div><strong>{save.progress.gamesPlayed}</strong><span>ด่านที่เล่นจบ</span></div><div><strong>{save.progress.answeredQuestions}</strong><span>จำนวนคำตอบ</span></div><div><strong>{save.progress.correctAnswers}</strong><span>ตอบถูก</span></div></div><div className="accuracy-track"><span style={{ width: `${save.progress.answeredQuestions ? save.progress.correctAnswers / save.progress.answeredQuestions * 100 : 0}%` }} /></div><p className="muted">อัตราตอบถูก {save.progress.answeredQuestions ? Math.round(save.progress.correctAnswers / save.progress.answeredQuestions * 100) : 0}%</p><button className="button secondary" onClick={() => goPage('backup')}>จัดการไฟล์สำรองข้อมูล</button><button className="button danger" onClick={() => { if (!window.confirm('ล้างคะแนนและความคืบหน้าทั้งหมดหรือไม่? ชุดคำถามจะไม่ถูกลบ')) return; void commit({ ...save, progress: freshProgress() }); }}>รีเซ็ตความคืบหน้า</button></section></div></main>}

    {page === 'achievements' && (() => {
      const p = save.progress;
      const weak = weakestSubject(p);
      const subjects = ['คณิตศาสตร์', 'ภาษาไทย', 'ภาษาอังกฤษ', 'วิทยาศาสตร์', 'สังคมศึกษา'] as const;
      const totalStars = Object.values(p.starsByStage).reduce((a, b) => a + b, 0);
      return <main className="achievements-page">
        <div className="page-heading"><div><p className="eyebrow">SPIRIT ARCHIVE</p><h1>บันทึกความสำเร็จ</h1><p>ดูคะแนนความรู้ สถิติที่ดีที่สุด และวิชาที่ควรฝึกเพิ่ม</p></div></div>
        <div className="achievement-summary">
          <div><strong>{p.knowledgeScore.toLocaleString('th-TH')}</strong><span>คะแนนความรู้</span></div>
          <div><strong>{p.bestStreak}</strong><span>ตอบถูกต่อเนื่องสูงสุด</span></div>
          <div><strong>{totalStars}/{STAGES.length * 3} ⭐</strong><span>ดาวทั้งหมด</span></div>
          <div><strong>{p.achievements.length}/{ACHIEVEMENTS.length}</strong><span>ความสำเร็จ</span></div>
        </div>
        <div className="achievement-grid">
          <section className="panel"><h2>📊 ความแม่นยำรายวิชา</h2>
            {subjects.map((subject) => { const st = p.subjectStats[subject]; const pct = st && st.answered ? Math.round(st.correct / st.answered * 100) : 0; return <div key={subject} className={`subject-row ${weak === subject ? 'weak' : ''}`}><span>{subject}{weak === subject && <b> · ควรฝึกเพิ่ม</b>}</span><div className="accuracy-track"><span style={{ width: `${pct}%` }} /></div><em>{st ? `${st.correct}/${st.answered} (${pct}%)` : 'ยังไม่ได้ตอบ'}</em></div>; })}
          </section>
          <section className="panel"><h2>🏆 สถิติดีที่สุดรายด่าน</h2>
            <table className="best-table"><thead><tr><th>ด่าน</th><th>ดาว</th><th>คะแนนสูงสุด</th><th>กำจัดผีสูงสุด</th><th>ชนะ/เล่น</th></tr></thead><tbody>
              {STAGES.map((stage) => { const b = p.bestByStage[String(stage.id)]; const stars = p.starsByStage[String(stage.id)] ?? 0; return <tr key={stage.id} className={b ? '' : 'unplayed'}><td>{stage.id}</td><td>{'★'.repeat(stars)}{'☆'.repeat(3 - stars)}</td><td>{b?.bestScore ?? '–'}</td><td>{b?.bestKills ?? '–'}</td><td>{b ? `${b.wins}/${b.plays}` : '–'}</td></tr>; })}
            </tbody></table>
          </section>
        </div>
        <section className="panel"><h2>🎖️ เหรียญความสำเร็จ</h2><div className="badge-grid">
          {ACHIEVEMENTS.map((a) => { const owned = p.achievements.includes(a.id); return <div key={a.id} className={`badge ${owned ? 'owned' : 'locked'}`}><span className="badge-icon">{owned ? a.icon : '🔒'}</span><strong>{a.name}</strong><small>{a.description}</small></div>; })}
        </div></section>
      </main>;
    })()}

    {page === 'backup' && <main className="backup-page"><div className="page-heading"><div><p className="eyebrow">LOCAL DATA · NO CLOUD API</p><h1>นำเข้า / ส่งออกข้อมูล</h1><p>ย้ายชุดคำถามระหว่างคอมพิวเตอร์และ iPad ด้วยไฟล์ JSON หรือ CSV</p></div></div><div className="backup-grid"><section className="panel backup-card"><div className="backup-icon">📚</div><h2>ชุดคำถาม</h2><p>ส่งออกเฉพาะชุดคำถามที่เลือก หรือดาวน์โหลดไฟล์ตัวอย่างไปแก้ไขในโปรแกรมตารางคำนวณ</p><label className="field-label">ชุดคำถาม<select value={save.activeSetId} onChange={(e) => void commit({ ...save, activeSetId: e.target.value })}>{save.sets.map((s) => <option key={s.id} value={s.id}>{s.name} · {save.questions.filter((q) => q.setId === s.id).length} ข้อ</option>)}</select></label><div className="button-stack"><button className="button primary" onClick={() => void exportQuestionsJson()}>↓ ส่งออก JSON</button><button className="button secondary" onClick={() => { if (!activeSet) return; const qs = save.questions.filter((q) => q.setId === activeSet.id); downloadFile('quiz-defense-questions.csv', csvExportForSet(activeSet.name, qs), 'text/csv;charset=utf-8'); }}>↓ ส่งออก CSV</button><label className="button ghost file-button">↑ นำเข้า JSON<input type="file" accept=".json,application/json" onChange={(e) => { void importJson(e.target.files?.[0], 'add'); e.currentTarget.value = ''; }} /></label><label className="button ghost file-button">แทนที่ชุดคำถาม JSON<input type="file" accept=".json,application/json" onChange={(e) => { void importJson(e.target.files?.[0], 'replace'); e.currentTarget.value = ''; }} /></label><label className="button ghost file-button">↑ นำเข้า CSV<input type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { try { const { csvToQuestions } = await import('./utils/csv'); const parsed = csvToQuestions(await file.text()); const suffix = Date.now().toString(36); const sets = parsed.sets.map((s, i) => ({ ...s, id: `${s.id}-${suffix}-${i}`, questionIds: [] as string[] })); const map = new Map(parsed.sets.map((s, i) => [s.id, sets[i].id])); const questions = parsed.questions.map((q, i) => ({ ...q, id: `${q.id}-${suffix}-${i}`, setId: map.get(q.setId)! })); sets.forEach((s) => { s.questionIds = questions.filter((q) => q.setId === s.id).map((q) => q.id); }); await commit({ ...save, sets: [...save.sets, ...sets], questions: [...save.questions, ...questions], activeSetId: sets[0]?.id ?? save.activeSetId }); setBackupNotice(`นำเข้า CSV สำเร็จ ${questions.length} ข้อ`); } catch (error) { setBackupNotice(error instanceof Error ? error.message : 'อ่าน CSV ไม่สำเร็จ'); } } e.currentTarget.value = ''; }} /></label></div></section><section className="panel backup-card"><div className="backup-icon">💾</div><h2>สำรองข้อมูลทั้งหมด</h2><p>เก็บชุดคำถาม คะแนน ดาว ด่านที่ปลดล็อก และการตั้งค่าทั้งหมดในไฟล์เดียว</p><div className="backup-includes">{['ชุดคำถามและคำถามทั้งหมด', 'คะแนนและจำนวนดาว', 'ด่านที่ปลดล็อก', 'การตั้งค่าเกม'].map((item) => <div key={item}>✓ {item}</div>)}</div><button className="button primary" onClick={() => downloadFile('quiz-defense-backup.json', JSON.stringify({ app: 'quiz-defense-backup', version: 1, exportedAt: new Date().toISOString(), save }, null, 2), 'application/json;charset=utf-8')}>↓ ส่งออกข้อมูลสำรอง</button><label className="button secondary file-button">↑ กู้คืนข้อมูลสำรอง<input type="file" accept=".json,application/json" onChange={(e) => { void importJson(e.target.files?.[0], 'replace'); e.currentTarget.value = ''; }} /></label><p className="warning-text">การกู้คืนจะเขียนทับข้อมูลปัจจุบัน ควรส่งออกสำรองข้อมูลก่อนทุกครั้ง</p></section></div>{backupNotice && <div className="notice backup-notice" role="status">{backupNotice}</div>}<section className="panel data-location-panel"><span className="data-shield">🛡️</span><div><h3>ข้อมูลเป็นของคุณ อยู่ในเครื่องนี้</h3><p>Quiz Defense ใช้ IndexedDB ในเบราว์เซอร์ ไม่ส่งคำถามหรือคะแนนไปที่เซิร์ฟเวอร์ การล้างข้อมูลเว็บไซต์หรือถอนข้อมูล Safari อาจทำให้ข้อมูลในเครื่องหายได้ ควรสำรองข้อมูลเป็นระยะ</p></div></section></main>}

    {toast && <div className="toast" role="status">✨ {toast}</div>}
    <footer className="app-footer"><span>QUIZ DEFENSE · ศึกหมอผีพิทักษ์อาคม</span><span>☯ เล่นออฟไลน์ได้หลังเตรียมข้อมูลครบ · ข้อมูลเก็บในเครื่อง</span><button onClick={() => goPage('settings')}>ตั้งค่า</button></footer>
  </div>;
}

function csvExportForSet(name: string, questions: QuizQuestion[]) {
  const headers = ['setName', 'question', 'choiceA', 'choiceB', 'choiceC', 'choiceD', 'answerIndex', 'explanation', 'subject', 'grade', 'difficulty'];
  const quote = (v: string) => /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  return '\uFEFF' + [headers, ...questions.map((q) => [name, q.question, ...q.choices, String(q.answerIndex), q.explanation, q.subject, q.grade, q.difficulty])].map((row) => row.map(quote).join(',')).join('\r\n');
}
