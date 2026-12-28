import type { PlayerProgress } from '../types';
import { STAGES } from '../game/config';
import { ACHIEVEMENTS, weakestSubject } from '../game/progress';
import { PageHead, Stars } from '../components/ui';

const SUBJECTS = ['คณิตศาสตร์', 'ภาษาไทย', 'ภาษาอังกฤษ', 'วิทยาศาสตร์', 'สังคมศึกษา'] as const;

export function AchievementsPage({ progress: p }: { progress: PlayerProgress }) {
  const weak = weakestSubject(p);
  const totalStars = Object.values(p.starsByStage).reduce((a, b) => a + b, 0);
  const facts: [string, string][] = [
    [p.knowledgeScore.toLocaleString('th-TH'), 'คะแนนความรู้'], [String(p.bestStreak), 'ถูกติดกันมากสุด'],
    [`${totalStars}/${STAGES.length * 3}`, 'ดาว'], [`${p.achievements.length}/${ACHIEVEMENTS.length}`, 'เหรียญ'],
  ];
  return <main className="m-page m-achievements">
    <PageHead title="ความสำเร็จ" aside={<dl className="m-facts">{facts.map(([value, label]) => <div key={label}><dd>{value}</dd><dt>{label}</dt></div>)}</dl>} />
    <div className="m-ach-grid">
      <section className="m-panel m-medals"><h2>เหรียญ</h2><div className="m-medal-grid">
        {ACHIEVEMENTS.map((a) => { const owned = p.achievements.includes(a.id); return <div key={a.id} className={`m-medal ${owned ? 'owned' : ''}`}><span aria-hidden="true">{a.icon}</span><strong>{a.name}</strong><small>{a.description}</small><em>{owned ? 'ได้แล้ว' : 'ยังไม่ได้'}</em></div>; })}
      </div></section>
      <section className="m-panel m-subjects"><h2>ตอบถูกแค่ไหนในแต่ละวิชา</h2>
        {SUBJECTS.map((subject) => { const st = p.subjectStats[subject]; const pct = st?.answered ? Math.round((st.correct / st.answered) * 100) : 0; return <div key={subject} className={weak === subject ? 'weak' : ''}><span>{subject}{weak === subject && <b>ฝึกเพิ่มอีกนิด</b>}</span><i><u style={{ width: `${pct}%` }} /></i><em>{st?.answered ? `${st.correct}/${st.answered}` : 'ยังไม่ได้ตอบ'}</em></div>; })}
      </section>
      <section className="m-panel m-best"><h2>สถิติดีที่สุดรายด่าน</h2>
        <table><thead><tr><th>ด่าน</th><th>ดาว</th><th>คะแนน</th><th>ปราบผี</th><th>ชนะ/เล่น</th></tr></thead><tbody>
          {STAGES.map((stage) => { const b = p.bestByStage[String(stage.id)]; return <tr key={stage.id} className={b ? '' : 'unplayed'}><td>{stage.id}</td><td><Stars count={p.starsByStage[String(stage.id)] ?? 0} /></td><td>{b ? b.bestScore.toLocaleString('th-TH') : '–'}</td><td>{b?.bestKills ?? '–'}</td><td>{b ? `${b.wins}/${b.plays}` : '–'}</td></tr>; })}
        </tbody></table>
      </section>
    </div>
  </main>;
}
