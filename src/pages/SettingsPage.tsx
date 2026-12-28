import { useState } from 'react';
import type { GameSave, GameSettings } from '../types';
import { GAME_SETTINGS } from '../game/config';
import { freshProgress } from '../game/progress';
import { sound } from '../audio/sound';
import { PageHead, Stepper } from '../components/ui';

const BALANCE_KEYS = ['rewardCorrect', 'startingMana', 'baseHealth', 'questionStreakBonus', 'questionStreakEvery', 'enemySpawnMs'] as const;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} วิ`;

interface Props { save: GameSave; onChange: (next: GameSave) => void; onBackup: () => void }
export function SettingsPage({ save, onChange, onBackup }: Props) {
  const [soundCheck, setSoundCheck] = useState('');
  const { settings: s, progress: p } = save;
  const set = <K extends keyof GameSettings>(key: K) => (value: GameSettings[K]) => onChange({ ...save, settings: { ...s, [key]: value } });
  const isDefault = BALANCE_KEYS.every((key) => s[key] === GAME_SETTINGS[key]);
  const accuracy = p.answeredQuestions ? Math.round((p.correctAnswers / p.answeredQuestions) * 100) : 0;

  function trySound() {
    if (s.soundMuted) { setSoundCheck('ตอนนี้ปิดเสียงทั้งหมดอยู่'); return; }
    sound.unlock();
    window.setTimeout(() => { sound.play('win'); setSoundCheck(sound.ready ? 'เล่นเสียงแล้ว ถ้าไม่ได้ยิน ลองกดปุ่มเพิ่มเสียงข้างเครื่อง' : 'เครื่องยังไม่ยอมเปิดเสียง ลองแตะอีกครั้ง'); }, 700);
  }

  return <main className="m-page m-settings">
    <PageHead title="ตั้งค่า" />
    <div className="m-two">
      <div className="m-col">
        <section className="m-panel"><h2>เสียง</h2>
          <label className="m-setting"><span><strong>เปิดเสียง</strong><small>ปุ่ม 🔊 มุมขวาบนก็ใช้สลับได้</small></span><input className="m-switch" type="checkbox" role="switch" checked={!s.soundMuted} onChange={(e) => set('soundMuted')(!e.target.checked)} /></label>
          <label className="m-setting"><span><strong>เพลง</strong><small>{Math.round(s.musicVolume * 100)}%</small></span><input type="range" min={0} max={1} step={0.05} value={s.musicVolume} onChange={(e) => set('musicVolume')(Number(e.target.value))} /></label>
          <label className="m-setting"><span><strong>เสียงเอฟเฟกต์</strong><small>{Math.round(s.sfxVolume * 100)}%</small></span><input type="range" min={0} max={1} step={0.05} value={s.sfxVolume} onChange={(e) => set('sfxVolume')(Number(e.target.value))} /></label>
          <div className="m-setting"><span><strong>ลองเสียง</strong><small role="status">{soundCheck || 'แตะเพื่อเช็กว่าเสียงออกจากเครื่องนี้ไหม'}</small></span><button className="button secondary" onClick={trySound}>▶ ลองเสียง</button></div>
        </section>
        <section className="m-panel"><h2>ผู้เล่น</h2>
          <p className="m-note">เล่นไป {p.gamesPlayed} รอบ ชนะ {p.wins} รอบ · ตอบถูก {p.correctAnswers} จาก {p.answeredQuestions} ข้อ{p.answeredQuestions > 0 && ` (${accuracy}%)`}</p>
          <div className="m-row"><button className="button secondary" onClick={onBackup}>สำรองข้อมูล</button><button className="button danger" onClick={() => { if (window.confirm('ล้างคะแนน ดาว เหรียญ และด่านที่ปลดล็อกทั้งหมดหรือไม่? ชุดคำถามจะไม่ถูกลบ')) onChange({ ...save, progress: freshProgress() }); }}>เริ่มเล่นใหม่ทั้งหมด</button></div>
        </section>
      </div>
      <section className="m-panel"><h2>ความยากของเกม</h2><p className="m-note">มีผลเมื่อเริ่มด่านครั้งถัดไป</p>
        <Stepper label="พลังเมื่อตอบถูก" hint="ได้ต่อหนึ่งข้อ" value={s.rewardCorrect} min={5} max={100} step={5} onChange={set('rewardCorrect')} />
        <Stepper label="พลังเริ่มต้น" hint="มีให้ตอนเริ่มด่าน" value={s.startingMana} min={0} max={500} step={25} onChange={set('startingMana')} />
        <Stepper label="พลังชีวิตฐาน" hint="ผีผ่านได้กี่ตัว (บอสนับเป็น 2)" value={s.baseHealth} min={1} max={10} step={1} onChange={set('baseHealth')} />
        <Stepper label="โบนัสตอบถูกติดกัน" hint="พลังที่ได้เพิ่ม" value={s.questionStreakBonus} min={0} max={50} step={5} onChange={set('questionStreakBonus')} />
        <Stepper label="ได้โบนัสทุกกี่ข้อ" hint="นับข้อที่ถูกติดกัน" value={s.questionStreakEvery} min={2} max={10} step={1} onChange={set('questionStreakEvery')} />
        <Stepper label="เวลาระหว่างผีแต่ละตัว" hint="มากขึ้น = ง่ายขึ้น · ด่านหลัง ๆ จะเร็วกว่านี้" value={s.enemySpawnMs} min={2700} max={10200} step={500} format={seconds} onChange={set('enemySpawnMs')} />
        <button className="button ghost" disabled={isDefault} onClick={() => onChange({ ...save, settings: { ...s, ...Object.fromEntries(BALANCE_KEYS.map((key) => [key, GAME_SETTINGS[key]])) } })}>{isDefault ? 'ใช้ค่าเริ่มต้นอยู่' : 'คืนค่าเริ่มต้น'}</button>
      </section>
    </div>
  </main>;
}
