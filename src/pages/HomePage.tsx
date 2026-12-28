import type { GameSave } from '../types';
import { STAGES } from '../game/config';
import { bossArtUrl, ghostArtUrl } from '../data/ghostArt';
import { ACHIEVEMENTS } from '../game/progress';
import { Horizon } from '../components/ui';

export type OfflineStatus = 'checking' | 'ready' | 'not-ready';
const OFFLINE_TEXT: Record<OfflineStatus, string> = { ready: 'ออฟไลน์พร้อมใช้', 'not-ready': 'ยังไม่พร้อมออฟไลน์', checking: 'กำลังเตรียมออฟไลน์…' };

interface Props { save: GameSave; offline: OfflineStatus; onPlay: (stage: number) => void; onStages: () => void }
export function HomePage({ save, offline, onPlay, onStages }: Props) {
  const { progress } = save;
  const next = Math.min(progress.unlockedStage, STAGES.length);
  const stars = Object.values(progress.starsByStage).reduce((a, b) => a + b, 0);
  return <main className="m-home">
    <Horizon art="village" />
    <div className="m-cast" aria-hidden="true">
      <img className="c-phrai" src={bossArtUrl('phrai')} alt="" /><img className="c-tanian" src={ghostArtUrl('tanian')} alt="" /><img className="c-krasue" src={ghostArtUrl('krasue')} alt="" />
      <img className="c-ward" src="./heroes/ward.webp" alt="" /><img className="c-kumarn" src="./heroes/kumarn.webp" alt="" /><img className="c-lotus" src="./heroes/lotus.webp" alt="" />
    </div>
    <div className="m-intro">
      <h1>Quiz <em>Defense</em><small>ศึกหมอผีพิทักษ์อาคม</small></h1>
      <p>ตอบคำถามให้ถูก เก็บพลังอาคม แล้ววางผู้พิทักษ์ปกป้องหมู่บ้านจากเหล่าผีไทย</p>
      <button className="m-play" onClick={() => onPlay(next)}><b>▶ {progress.gamesPlayed ? 'เล่นต่อ' : 'เริ่มเล่น'}</b><span>ด่าน {next} · {STAGES[next - 1].name}</span></button>
      <button className="button secondary m-big" onClick={onStages}>เลือกด่านเอง</button>
    </div>
    <footer className="m-tally">
      <span><b>{stars}/{STAGES.length * 3}</b> ดาว</span><span><b>{progress.achievements.length}/{ACHIEVEMENTS.length}</b> เหรียญ</span><span><b>{progress.score.toLocaleString('th-TH')}</b> คะแนน</span>
      <span className={`m-offline ${offline}`} role="status">{OFFLINE_TEXT[offline]}</span>
    </footer>
  </main>;
}
