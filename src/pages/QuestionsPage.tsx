import { useEffect, useMemo, useState } from 'react';
import type { Difficulty, GameSave, QuestionSet, QuizQuestion, Subject } from '../types';
import { addSet, deleteSet, importCsv, nameTaken, playingSet, putQuestion, questionsInSet, removeQuestion, renameSet } from '../storage/questionSets';
import { PageHead } from '../components/ui';
import { FileButton } from './BackupPage';

const SUBJECTS: Subject[] = ['คณิตศาสตร์', 'ภาษาอังกฤษ', 'วิทยาศาสตร์', 'ภาษาไทย', 'สังคมศึกษา'];
const DIFFICULTIES: Difficulty[] = ['ง่าย', 'ปานกลาง', 'ยาก'];
const LETTERS = ['A', 'B', 'C', 'D'];
type Draft = Omit<QuizQuestion, 'id'> & { id?: string };
const emptyDraft = (setId: string): Draft => ({ setId, question: '', choices: ['', '', '', ''], answerIndex: 0, explanation: '', subject: 'คณิตศาสตร์', grade: 'ป.2', difficulty: 'ง่าย' });

interface Props { save: GameSave; onChange: (next: GameSave) => void }
export function QuestionsPage({ save, onChange }: Props) {
  const playing = playingSet(save);
  const [viewId, setViewId] = useState(playing?.id ?? '');
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [grade, setGrade] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [naming, setNaming] = useState<{ id?: string; name: string } | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const viewing = viewId === '' ? undefined : save.sets.find((s) => s.id === viewId) ?? playing;
  const grades = useMemo(() => [...new Set(save.questions.map((q) => q.grade))].sort((a, b) => a.localeCompare(b, 'th')), [save.questions]);
  const shown = useMemo(() => save.questions.filter((q) => (!viewing || q.setId === viewing.id)
    && (!subject || q.subject === subject) && (!difficulty || q.difficulty === difficulty) && (!grade || q.grade === grade)
    && `${q.question} ${q.explanation} ${q.choices.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())), [save.questions, viewing, subject, difficulty, grade, query]);
  const filtering = Boolean(query || subject || difficulty || grade);
  const clearFilters = () => { setQuery(''); setSubject(''); setDifficulty(''); setGrade(''); };
  const say = (text: string, ok = true) => setNotice({ ok, text });

  function saveName() {
    if (!naming) return;
    const name = naming.name.trim();
    if (!name) { say('กรุณาตั้งชื่อชุดคำถาม', false); return; }
    if (nameTaken(save, name, naming.id)) { say('มีชุดคำถามชื่อนี้แล้ว', false); return; }
    if (naming.id) { onChange(renameSet(save, naming.id, name)); say('เปลี่ยนชื่อแล้ว'); }
    else { const added = addSet(save, name); onChange(added.save); setViewId(added.id); say(`สร้างชุด “${name}” แล้ว เพิ่มคำถามได้เลย`); }
    setNaming(null);
  }
  function removeSet(set: QuestionSet) {
    const count = questionsInSet(save, set.id).length;
    if (!window.confirm(`ลบชุด “${set.name}” พร้อมคำถาม ${count} ข้อหรือไม่? ลบแล้วเรียกคืนไม่ได้`)) return;
    const next = deleteSet(save, set.id);
    onChange(next); setViewId(playingSet(next)?.id ?? ''); setNaming(null); say(`ลบชุด “${set.name}” แล้ว`);
  }
  async function importFile(file: File) {
    try { const result = importCsv(save, await file.text()); onChange(result.save); setViewId(result.save.activeSetId); clearFilters(); say(`นำเข้าแล้ว ${result.count} ข้อ และตั้งเป็นชุดที่ใช้เล่น`); }
    catch (error) { say(error instanceof Error ? error.message : 'อ่าน CSV ไม่สำเร็จ', false); }
  }

  return <main className="m-page m-questions">
    <PageHead title="คลังคำถาม" aside={<div className="m-row"><FileButton accept=".csv,text/csv" onFile={(f) => void importFile(f)}>นำเข้า CSV</FileButton><button className="button primary" onClick={() => { setNotice(null); setDraft(emptyDraft(viewing?.id ?? playing?.id ?? '')); }}>＋ เพิ่มคำถาม</button></div>}>
      ตอนนี้เกมถามจากชุด <b>{playing?.name}</b>
    </PageHead>
    {notice && <div className={`m-notice ${notice.ok ? '' : 'bad'}`} role="status">{notice.text}</div>}
    <div className="m-bank">
      <aside className="m-panel m-sets"><h2>ชุดคำถาม</h2>
        <button className={`m-set-all ${viewing ? '' : 'on'}`} aria-pressed={!viewing} onClick={() => setViewId('')}>ทุกชุด <span>{save.questions.length} ข้อ</span></button>
        {save.sets.map((set) => {
          const count = questionsInSet(save, set.id).length; const inPlay = set.id === playing?.id; const open = set.id === viewing?.id;
          return <div key={set.id} className={`m-set ${open ? 'on' : ''}`}>
            {naming?.id === set.id ? <NameForm value={naming.name} onChange={(name) => setNaming({ id: set.id, name })} onSave={saveName} onCancel={() => setNaming(null)} /> : <>
              <button className="m-set-name" aria-pressed={open} onClick={() => setViewId(set.id)}><strong>{set.name}</strong><span>{count} ข้อ{inPlay && <b>ใช้เล่นอยู่</b>}</span></button>
              {open && <div className="m-row">
                {!inPlay && <button className="button primary" disabled={!count} onClick={() => { onChange({ ...save, activeSetId: set.id }); say(`เกมจะถามจากชุด “${set.name}” แล้ว`); }}>{count ? 'ใช้ชุดนี้เล่น' : 'ยังไม่มีคำถาม'}</button>}
                <button className="button ghost" onClick={() => setNaming({ id: set.id, name: set.name })}>เปลี่ยนชื่อ</button>
                {save.sets.length > 1 && <button className="button ghost m-del" onClick={() => removeSet(set)}>ลบ</button>}
              </div>}
            </>}
          </div>;
        })}
        {naming && !naming.id ? <NameForm value={naming.name} onChange={(name) => setNaming({ name })} onSave={saveName} onCancel={() => setNaming(null)} /> : <button className="button ghost" onClick={() => setNaming({ name: '' })}>＋ สร้างชุดใหม่</button>}
      </aside>
      <section className="m-panel m-list"><h2>{viewing?.name ?? 'ทุกชุด'} <small>{filtering ? `พบ ${shown.length} ข้อ` : `${shown.length} ข้อ`}</small></h2>
        <div className="m-filters">
          <input type="search" aria-label="ค้นหาคำถาม" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาคำถาม" />
          <select aria-label="กรองตามวิชา" value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">ทุกวิชา</option>{SUBJECTS.map((x) => <option key={x}>{x}</option>)}</select>
          <select aria-label="กรองตามความยาก" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}><option value="">ทุกระดับ</option>{DIFFICULTIES.map((x) => <option key={x}>{x}</option>)}</select>
          <select aria-label="กรองตามชั้นเรียน" value={grade} onChange={(e) => setGrade(e.target.value)}><option value="">ทุกชั้น</option>{grades.map((x) => <option key={x}>{x}</option>)}</select>
        </div>
        <ul>{shown.map((q) => <li key={q.id}>
          <div><p>{q.question}</p><span className="m-answer">✓ {q.choices[q.answerIndex]}</span><small>{q.subject} · {q.grade} · {q.difficulty}</small></div>
          <button className="button ghost" aria-label={`แก้ไข ${q.question}`} onClick={() => { setNotice(null); setDraft({ ...q }); }}>แก้ไข</button>
          <button className="button ghost m-del" aria-label={`ลบ ${q.question}`} onClick={() => { if (window.confirm(`ลบคำถาม “${q.question}” หรือไม่?`)) { onChange(removeQuestion(save, q.id)); say('ลบคำถามแล้ว'); } }}>ลบ</button>
        </li>)}</ul>
        {!shown.length && <div className="m-empty">{filtering ? <>ไม่พบคำถามที่ตรงกับตัวกรอง<button className="button secondary" onClick={clearFilters}>ล้างตัวกรอง</button></> : <>ชุดนี้ยังไม่มีคำถาม<button className="button primary" onClick={() => setDraft(emptyDraft(viewing?.id ?? playing?.id ?? ''))}>＋ เพิ่มคำถามแรก</button></>}</div>}
      </section>
    </div>
    {draft && <QuestionEditor draft={draft} sets={save.sets} onCancel={() => setDraft(null)} onSave={(question, again) => {
      onChange(putQuestion(save, question)); setViewId(question.setId);
      say(draft.id ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มคำถามแล้ว');
      setDraft(again ? { ...emptyDraft(question.setId), subject: question.subject, grade: question.grade, difficulty: question.difficulty } : null);
    }} />}
  </main>;
}

function NameForm({ value, onChange, onSave, onCancel }: { value: string; onChange: (name: string) => void; onSave: () => void; onCancel: () => void }) {
  return <form className="m-name" onSubmit={(e) => { e.preventDefault(); onSave(); }}><input autoFocus aria-label="ชื่อชุดคำถาม" placeholder="ชื่อชุดคำถาม" value={value} onChange={(e) => onChange(e.target.value)} /><div className="m-row"><button className="button primary">บันทึกชื่อ</button><button type="button" className="button ghost" onClick={onCancel}>ยกเลิก</button></div></form>;
}

function QuestionEditor({ draft, sets, onSave, onCancel }: { draft: Draft; sets: QuestionSet[]; onSave: (question: QuizQuestion, again: boolean) => void; onCancel: () => void }) {
  const [form, setForm] = useState(draft);
  const [error, setError] = useState('');
  useEffect(() => { setForm(draft); }, [draft]);
  useEffect(() => setError(''), [form]);
  const dirty = JSON.stringify(form) !== JSON.stringify(draft);
  const cancel = () => { if (!dirty || window.confirm('ยังไม่ได้บันทึก ปิดเลยหรือไม่?')) onCancel(); };
  function submit(again: boolean) {
    const question = form.question.trim(); const choices = form.choices.map((c) => c.trim()) as QuizQuestion['choices'];
    if (!question) { setError('ยังไม่ได้พิมพ์คำถาม'); return; }
    if (choices.some((c) => !c)) { setError('กรอกตัวเลือกให้ครบทั้ง 4 ข้อ'); return; }
    if (new Set(choices).size < 4) { setError('มีตัวเลือกซ้ำกัน'); return; }
    onSave({ ...form, id: form.id ?? `q-${Date.now().toString(36)}`, question, choices, explanation: form.explanation.trim(), grade: form.grade.trim() || 'ไม่ระบุ' }, again);
  }
  return <div className="modal-backdrop"><section className="m-panel m-editor" role="dialog" aria-modal="true" aria-label={form.id ? 'แก้ไขคำถาม' : 'เพิ่มคำถาม'}>
    <h2>{form.id ? 'แก้ไขคำถาม' : 'เพิ่มคำถาม'}</h2>
    <div className="m-editor-body">
      <label className="m-field">คำถาม<textarea rows={2} autoFocus={!form.id} value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} /></label>
      <fieldset><legend>ตัวเลือก แตะตัวอักษรหน้าข้อที่ถูก</legend>{form.choices.map((choice, i) => { const right = form.answerIndex === i; return <div className={`m-choice ${right ? 'right' : ''}`} key={i}>
        <button type="button" aria-pressed={right} aria-label={`ให้ข้อ ${LETTERS[i]} เป็นคำตอบที่ถูก`} onClick={() => setForm({ ...form, answerIndex: i as 0 | 1 | 2 | 3 })}>{right ? '✓' : LETTERS[i]}</button>
        <input aria-label={`ตัวเลือก ${LETTERS[i]}`} placeholder={`ตัวเลือก ${LETTERS[i]}`} value={choice} onChange={(e) => setForm({ ...form, choices: form.choices.map((c, j) => (j === i ? e.target.value : c)) as QuizQuestion['choices'] })} />
      </div>; })}</fieldset>
      <label className="m-field">คำอธิบายเฉลย<textarea rows={2} placeholder="บอกเด็กว่าทำไมข้อนี้จึงถูก" value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} /></label>
      <div className="m-editor-row">
        <label className="m-field">วิชา<select value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value as Subject })}>{SUBJECTS.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="m-field">ความยาก<select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as Difficulty })}>{DIFFICULTIES.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="m-field">ชั้น<input value={form.grade} placeholder="ป.2" onChange={(e) => setForm({ ...form, grade: e.target.value })} /></label>
        <label className="m-field">ชุด<select value={form.setId} onChange={(e) => setForm({ ...form, setId: e.target.value })}>{sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      </div>
    </div>
    {error && <div className="m-notice bad" role="alert">{error}</div>}
    <div className="m-row"><button className="button primary" onClick={() => submit(false)}>{form.id ? 'บันทึก' : 'เพิ่มคำถาม'}</button>{!form.id && <button className="button secondary" onClick={() => submit(true)}>เพิ่มแล้วทำข้อต่อไป</button>}<button className="button ghost" onClick={cancel}>ยกเลิก</button></div>
  </section></div>;
}
