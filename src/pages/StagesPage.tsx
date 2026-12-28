import type { GameSave } from '../types';
import { STAGES } from '../game/config';
import { sceneArtFor } from '../data/sceneArt';
import { stageCast } from '../data/stageArt';
import { playingSet, questionsInSet } from '../storage/questionSets';
import { Horizon, PageHead, Stars } from '../components/ui';

interface Props { save: GameSave; onPlay: (stage: number) => void; onQuestions: () => void }
export function StagesPage({ save, onPlay, onQuestions }: Props) {
  const { progress, settings } = save;
  const set = playingSet(save);
  const count = set ? questionsInSet(save, set.id).length : 0;
  return <main className="m-page m-stages">
    <PageHead title="เลือกด่าน" aside={<button className="m-set-chip" onClick={onQuestions}><small>คำถามที่ใช้เล่น</small><b>{set?.name ?? 'ยังไม่มี'}</b><span>{count} ข้อ ›</span></button>}>
      แตะด่านที่อยากเล่น ฐานมีพลังชีวิต {settings.baseHealth}
    </PageHead>
    <div className="m-stage-grid">{STAGES.map((stage) => {
      const locked = stage.id > progress.unlockedStage;
      const stars = progress.starsByStage[String(stage.id)] ?? 0;
      const [place, time] = stage.name.split(' — ');
      const cast = stageCast(stage.id);
      const upNext = !locked && !stars && stage.id === progress.unlockedStage;
      return <button key={stage.id} className={`stage-tile ${locked ? 'locked' : ''} ${upNext ? 'up-next' : ''}`} disabled={locked} onClick={() => onPlay(stage.id)}
        aria-label={locked ? `ด่าน ${stage.id} ${stage.name} ยังล็อก ต้องชนะด่าน ${stage.id - 1} ก่อน` : `เล่นด่าน ${stage.id} ${stage.name} ระดับ${stage.difficulty} ได้ ${stars} จาก 3 ดาว`}>
        <Horizon art={sceneArtFor(stage.id)} />
        <span className={`m-stage-cast ${cast[0]?.boss ? 'boss' : ''}`}>{cast.map((c) => <img key={c.url} src={c.url} alt="" />)}</span>
        <span className="m-stage-text">
          <span className="m-stage-no">ด่าน {stage.id}{cast[0]?.boss && <i>บอส</i>}</span>
          <strong>{place}</strong>
          {time && <span className="m-stage-time">{time}</span>}
          <small>ผี {stage.enemies} ตัว · {stage.difficulty}</small>
          {locked ? <span className="m-lock">🔒 ชนะด่าน {stage.id - 1} ก่อน</span> : upNext ? <span className="m-go">▶ เล่นเลย</span> : <Stars count={stars} />}
        </span>
      </button>;
    })}</div>
  </main>;
}
