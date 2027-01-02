import { useCallback, useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { GameCanvas } from './components/GameCanvas';
import { HomePage, type OfflineStatus } from './pages/HomePage';
import { StagesPage } from './pages/StagesPage';
import { QuestionsPage } from './pages/QuestionsPage';
import { AchievementsPage } from './pages/AchievementsPage';
import { BackupPage } from './pages/BackupPage';
import { SettingsPage } from './pages/SettingsPage';
import { GHOSTS, PLANTS, STAGES, type PlantId } from './game/config';
import { loadSave, writeSave } from './storage/database';
import { playingSet, questionsInSet } from './storage/questionSets';
import type { GameSave, PlayerProgress, QuizQuestion } from './types';
import type { GameStats } from './game/GameScene';
import { CHARACTER_ATLAS_ROOT_STYLE, CHARACTER_FRAMES, spriteBackgroundStyle } from './data/characterAtlas';
import { ghostPortraitStyle } from './data/ghostArt';
import { PLANT_ANIM, plantPortraitStyle } from './data/plantArt';
import { pickQuestionForStage } from './game/questionSelection';
import { starsForResult } from './game/rules';
import { applyAnswerProgress, applyBattleProgress, awardAchievements } from './game/progress';
import { sound, type SfxName } from './audio/sound';
import './styles.css';
import './menu.css';

type Page = 'home' | 'stages' | 'battle' | 'questions' | 'settings' | 'backup' | 'achievements';
const NAV: [Page, string][] = [['home', 'หน้าแรก'], ['stages', 'เลือกด่าน'], ['achievements', 'ความสำเร็จ'], ['questions', 'คลังคำถาม'], ['backup', 'สำรองข้อมูล'], ['settings', 'ตั้งค่า']];
type BattleResult = { won: boolean; stats: GameStats };

export default function App() {
  const [page, setPage] = useState<Page>('home');
  const [save, setSave] = useState<GameSave | null>(null);
  const [loadingError, setLoadingError] = useState('');
  const [game, setGame] = useState<Phaser.Game | null>(null);
  const [selectedStage, setSelectedStage] = useState(1);
  const [selectedPlant, setSelectedPlant] = useState<PlantId>('kumarn');
  const [gameSpeed, setGameSpeed] = useState<1 | 2 | 3>(1);
  const [stats, setStats] = useState<GameStats>({ mana: 200, health: 5, score: 0, kills: 0, spawned: 0, target: 10, streak: 0, unlockedPlants: ['kumarn', 'lotus'], wave: 1, totalWaves: 3, waveWaiting: false, stageName: STAGES[0].name, status: 'playing' });
  const [currentQuestion, setCurrentQuestion] = useState<QuizQuestion | null>(null);
  const [questionAnswer, setQuestionAnswer] = useState<number | null>(null);
  // Seconds until the next forced question, and medals earned by the answer on screen.
  const [quizCountdown, setQuizCountdown] = useState(15);
  const [answerMedals, setAnswerMedals] = useState<string[]>([]);
  const [questionModal, setQuestionModal] = useState(false);
  const [battleResult, setBattleResult] = useState<BattleResult | null>(null);
  // What is open while the battle is paused; null means it is running.
  const [pauseView, setPauseView] = useState<'menu' | 'ghosts' | null>(null);
  const paused = pauseView !== null;
  const [toast, setToast] = useState('');
  const [offlineStatus, setOfflineStatus] = useState<OfflineStatus>('checking');
  const [newAchievements, setNewAchievements] = useState<string[]>([]);
  // Part of the GameCanvas key so replaying the same stage remounts a fresh Phaser game.
  const [battleRunId, setBattleRunId] = useState(0);
  const usedQuestions = useRef(new Set<string>());
  const saveRef = useRef<GameSave | null>(null);
  const quizOpenedAt = useRef(0);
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
    // `ready` resolves once the worker is active, which is after every file has been cached.
    navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => setOfflineStatus('ready'))
      .catch(() => setOfflineStatus(navigator.serviceWorker.controller ? 'ready' : 'not-ready'));
  }, []);

  const commit = useCallback(async (next: GameSave) => {
    const normalized = { ...next, updatedAt: new Date().toISOString() };
    setSave(normalized); saveRef.current = normalized;
    try { await writeSave(normalized); setLoadingError(''); }
    catch (error) { setLoadingError(error instanceof Error ? error.message : 'บันทึกข้อมูลในเครื่องไม่สำเร็จ'); }
  }, []);

  const goPage = (next: Page) => {
    if (next !== 'battle') setGame(null);
    setPage(next); setToast(''); window.scrollTo(0, 0);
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
      const set = playingSet(current);
      const qs = set ? questionsInSet(current, set.id) : [];
      const pool = qs.length ? qs : current.questions;
      const question = pickQuestionForStage(pool, usedQuestions.current, selectedStage);
      if (!question) { game.scene.getScene('GameScene').events.emit('quiz-unavailable'); showToast('ยังไม่มีคำถามในชุดนี้ เพิ่มได้ที่หน้าคลังคำถาม'); return; }
      const scene = game.scene.getScene('GameScene');
      scene.scene.pause();
      sound.play('quiz');
      setCurrentQuestion(question); setQuestionAnswer(null); setAnswerMedals([]); setQuestionModal(true);
      quizOpenedAt.current = performance.now();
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
    game.events.on('quiz-countdown', setQuizCountdown);
    game.events.on('quiz-requested', onQuiz);
    game.events.on('game-ended', onEnd);
    return () => {
      game.events.off('stats-changed', onStats); game.events.off('toast', onToast); game.events.off('quiz-countdown', setQuizCountdown); game.events.off('sfx', onSfx); game.events.off('quiz-requested', onQuiz); game.events.off('game-ended', onEnd);
    };
  }, [game, commit, selectedStage]);

  // Only battle-balance settings restart a battle; sound settings change mid-game without a reset.
  const s = save?.settings;
  const battleSettingsKey = s ? [s.rewardCorrect, s.startingMana, s.baseHealth, s.questionStreakBonus, s.questionStreakEvery, s.enemySpawnMs].join('|') : '';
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
    // The question appears by itself, often mid-tap: a tap meant for the board must not count as an answer.
    if (performance.now() - quizOpenedAt.current < 500) return;
    setQuestionAnswer(index);
    const correct = index === currentQuestion.answerIndex;
    const { progress: nextProgress, unlocked } = awardAchievements(applyAnswerProgress(save.progress, currentQuestion.subject, correct, correct ? stats.streak + 1 : 0));
    sound.play(correct ? 'correct' : 'wrong');
    if (unlocked.length) window.setTimeout(() => sound.play('unlock'), 450);
    setAnswerMedals(unlocked.map((a) => `${a.icon} ${a.name}`));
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

  if (loadingError && !save) return <main className="loading-screen"><div className="logo-mark">☯</div><h1>Quiz Defense</h1><p>เปิดฐานข้อมูลในเครื่องไม่สำเร็จ</p><p className="error-text">{loadingError}</p><button className="button primary" onClick={() => window.location.reload()}>ลองอีกครั้ง</button></main>;
  if (!save) return <main className="loading-screen"><div className="spirit-orb">🪬</div><h1>Quiz Defense</h1><p>กำลังเตรียมคลังคำถามในเครื่อง…</p></main>;

  return <div className={`app-shell ${page === 'battle' ? 'in-battle' : ''}`} style={CHARACTER_ATLAS_ROOT_STYLE}>
    {page !== 'battle' && <header className="m-bar">
      <button className="m-brand" onClick={() => goPage('home')} aria-label="กลับหน้าแรก">Quiz <em>Defense</em></button>
      <nav className="main-nav" aria-label="เมนูหลัก">
        {NAV.map(([id, label], i) => <button key={id} className={`${page === id ? 'active' : ''} ${i === 3 ? 'grown-up' : ''}`} aria-current={page === id ? 'page' : undefined} onClick={() => goPage(id)}>{label}</button>)}
      </nav>
      <button className="m-sound" aria-pressed={!save.settings.soundMuted} aria-label={save.settings.soundMuted ? 'เปิดเสียง' : 'ปิดเสียง'} onClick={() => updateSetting('soundMuted', !save.settings.soundMuted)}>{save.settings.soundMuted ? '🔇' : '🔊'}</button>
    </header>}

    {loadingError && <div className="global-warning" role="alert">บันทึกในเครื่องไม่สำเร็จ: {loadingError}</div>}

    {page === 'home' && <HomePage save={save} offline={offlineStatus} onPlay={startStage} onStages={() => goPage('stages')} />}
    {page === 'stages' && <StagesPage save={save} onPlay={startStage} onQuestions={() => goPage('questions')} />}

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
        <div className="dock-quiz"><strong>❔ คำถามใน {quizCountdown} วิ</strong><small>ถูกได้ ☀ +{save.settings.rewardCorrect}</small><small className="dock-streak">{stats.streak > 0 ? `🔥 ถูกติดกัน ${stats.streak} ข้อ` : 'ถูกติดกันมีโบนัส'}</small></div>
      </section>
      {questionModal && currentQuestion && <div className="modal-backdrop"><section className="quiz-modal" role="dialog" aria-modal="true" aria-label="ตอบคำถาม"><div className="quiz-modal-top"><span className="quiz-sigil">✦</span><div><p className="eyebrow">คำท้าทายจากตำราอาคม</p><h2>ตอบให้ถูกเพื่อรับพลัง!</h2></div><button className="close-modal" disabled={questionAnswer === null} onClick={() => { setQuestionModal(false); game?.scene.getScene('GameScene').scene.resume(); }}>×</button></div><div className="quiz-meta"><span>{currentQuestion.subject}</span><span>{currentQuestion.grade}</span><span>{currentQuestion.difficulty}</span></div><p className="quiz-question-text">{currentQuestion.question}</p><div className="quiz-options">{currentQuestion.choices.map((choice, i) => { const answered = questionAnswer !== null; const isCorrect = i === currentQuestion.answerIndex; return <button key={i} disabled={answered} className={`quiz-option ${answered && isCorrect ? 'correct' : ''} ${answered && questionAnswer === i && !isCorrect ? 'wrong' : ''}`} onClick={() => answerQuestion(i)}><span>{String.fromCharCode(65 + i)}</span>{choice}{answered && isCorrect && <b>✓</b>}</button>; })}</div>{questionAnswer !== null && <div className={`explanation-box ${questionAnswer === currentQuestion.answerIndex ? 'good' : 'try-again'}`}><strong>{questionAnswer === currentQuestion.answerIndex ? '✨ เยี่ยมมาก ตอบถูก!' : '🌱 ไม่เป็นไร ลองเรียนรู้จากเฉลยนะ'}</strong><p>{currentQuestion.explanation || `คำตอบที่ถูกคือ ${currentQuestion.choices[currentQuestion.answerIndex]}`}</p>{answerMedals.length > 0 && <div className="result-achievements" role="status"><strong>ได้เหรียญใหม่!</strong>{answerMedals.map((a) => <span key={a}>{a}</span>)}</div>}<button className="button primary" onClick={() => { setQuestionModal(false); game?.scene.getScene('GameScene').scene.resume(); }}>กลับไปป้องกันหมู่บ้าน</button></div>}</section></div>}
      {pauseView === 'menu' && <div className="modal-backdrop"><section className="result-modal pause-modal" role="dialog" aria-modal="true" aria-labelledby="pause-title"><div className="result-emblem">⏸</div><h2 id="pause-title">หยุดเกมชั่วคราว</h2><p>ผีหยุดรออยู่ พร้อมเมื่อไหร่ก็เล่นต่อได้เลย</p><div className="pause-actions"><button className="button primary" autoFocus onClick={resumeGame}>▶ เล่นต่อ</button><button className="button secondary" onClick={() => setPauseView('ghosts')}>📖 สารานุกรมผี</button><button className="button secondary" onClick={() => startStage(selectedStage)}>↻ เริ่มด่านใหม่</button><button className="button ghost" onClick={() => goPage('stages')}>ออกจากด่าน</button></div></section></div>}
      {pauseView === 'ghosts' && <div className="modal-backdrop"><section className="result-modal ghosts-modal" role="dialog" aria-modal="true" aria-labelledby="ghosts-title"><div className="ghosts-head"><h2 id="ghosts-title">📖 สารานุกรมผี</h2><button className="button primary" autoFocus onClick={resumeGame}>▶ เล่นต่อ</button></div><div className="ghosts-grid">{GHOSTS.map((ghost) => <article key={ghost.id}><span className="ghost-portrait" style={ghostPortraitStyle(ghost.id)} role="img" aria-label={ghost.name} /><div><strong>{ghost.name}</strong>{ghost.abilityLabel ? <b className="ghost-ability">{ghost.abilityLabel}</b> : null}<p>{ghost.description}</p><em>❤ {ghost.hp} · ⚔ {ghost.damage}</em></div></article>)}</div></section></div>}
      {battleResult && <div className="modal-backdrop"><section className="result-modal" role="dialog" aria-modal="true"><div className={`result-emblem ${battleResult.won ? 'victory' : 'defeat'}`}>{battleResult.won ? '🏆' : '🧿'}</div><h2>{battleResult.won ? 'ปกป้องหมู่บ้านสำเร็จ!' : 'ผีบุกเข้าหมู่บ้านแล้ว…'}</h2><p>{battleResult.won ? 'เหล่าผีถอยกลับไปแล้ว หมู่บ้านปลอดภัยอีกครั้ง' : 'ลองวางผู้พิทักษ์และตอบคำถามให้มากขึ้น แล้วกลับมาสู้อีกครั้ง'}</p>{battleResult.won && <div className="result-stars">{'★'.repeat(starsForResult(true, battleResult.stats.health, save.settings.baseHealth))}{'☆'.repeat(3 - starsForResult(true, battleResult.stats.health, save.settings.baseHealth))}</div>}{newAchievements.length > 0 && <div className="result-achievements" role="status"><strong>ปลดล็อกความสำเร็จใหม่!</strong>{newAchievements.map((a) => <span key={a}>{a}</span>)}</div>}<div className="result-numbers"><div><strong>{battleResult.stats.score}</strong><span>คะแนน</span></div><div><strong>{battleResult.stats.kills}</strong><span>กำจัดผี</span></div><div><strong>{battleResult.stats.health}/{save.settings.baseHealth}</strong><span>พลังฐานเหลือ</span></div></div><div className="result-actions"><button className="button primary" onClick={() => { setBattleResult(null); startStage(selectedStage); }}>↻ เล่นอีกครั้ง</button>{battleResult.won && selectedStage < STAGES.length && selectedStage < save.progress.unlockedStage + 1 && <button className="button secondary" onClick={() => startStage(selectedStage + 1)}>ด่านถัดไป →</button>}<button className="button ghost" onClick={() => goPage('stages')}>กลับหน้าเลือกด่าน</button></div></section></div>}
    </main>}

    {page === 'questions' && <QuestionsPage save={save} onChange={commit} />}
    {page === 'settings' && <SettingsPage save={save} onChange={commit} onBackup={() => goPage('backup')} />}
    {page === 'achievements' && <AchievementsPage progress={save.progress} />}
    {page === 'backup' && <BackupPage save={save} onChange={commit} />}

    {toast && <div className="toast" role="status">✨ {toast}</div>}
  </div>;
}
