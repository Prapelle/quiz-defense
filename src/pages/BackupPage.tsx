import { useState } from 'react';
import type { GameSave } from '../types';
import { importQuestionPackage, normalizeSave, packageQuestions, validateQuestionPackage } from '../storage/database';
import { importCsv, playingSet, questionsInSet } from '../storage/questionSets';
import { questionsToCsv } from '../utils/csv';
import { PageHead } from '../components/ui';

function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** A button that opens the file picker; choosing the same file twice in a row works. */
export function FileButton({ children, accept, className = 'secondary', onFile }: { children: string; accept: string; className?: string; onFile: (file: File) => void }) {
  return <label className={`button ${className} file-button`}>{children}<input type="file" accept={accept} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onFile(file); }} /></label>;
}

const isBackup = (value: unknown): value is { version?: number; save?: GameSave } => (value as { app?: string } | null)?.app === 'quiz-defense-backup';

interface Props { save: GameSave; onChange: (next: GameSave) => Promise<void> | void }
export function BackupPage({ save, onChange }: Props) {
  // Which set to export; separate from the set the game plays from.
  const [exportId, setExportId] = useState(playingSet(save)?.id ?? '');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const exportSet = save.sets.find((s) => s.id === exportId) ?? playingSet(save);

  async function run(work: () => Promise<string | null>) {
    try { const text = await work(); if (text) setNotice({ ok: true, text }); }
    catch (error) { setNotice({ ok: false, text: error instanceof SyntaxError ? 'ไฟล์นี้ไม่ใช่ JSON ที่อ่านได้' : error instanceof Error ? error.message : 'อ่านไฟล์ไม่สำเร็จ' }); }
  }

  const importSets = (file: File, mode: 'add' | 'replace') => run(async () => {
    const text = await file.text();
    if (/\.csv$/i.test(file.name)) {
      const result = importCsv(save, text);
      await onChange(result.save);
      return `นำเข้าแล้ว ${result.count} ข้อ และตั้งเป็นชุดที่ใช้เล่น`;
    }
    const parsed = JSON.parse(text) as unknown;
    if (isBackup(parsed)) throw new Error('ไฟล์นี้เป็นไฟล์สำรองทั้งหมด ให้ใช้ปุ่ม “กู้คืนจากไฟล์สำรอง”');
    const pkg = validateQuestionPackage(parsed);
    if (mode === 'replace' && !window.confirm(`ลบชุดคำถามทั้ง ${save.sets.length} ชุดในเครื่อง แล้วใช้ชุดจากไฟล์นี้แทนหรือไม่?`)) return null;
    await onChange(importQuestionPackage(save, pkg, mode));
    return `นำเข้าแล้ว ${pkg.questions.length} ข้อ และตั้งเป็นชุดที่ใช้เล่น`;
  });

  const restore = (file: File) => run(async () => {
    const parsed = JSON.parse(await file.text()) as unknown;
    if (!isBackup(parsed)) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองทั้งหมด ถ้าเป็นชุดคำถาม ให้ใช้ปุ่ม “นำเข้าไฟล์คำถาม”');
    const s = parsed.save;
    if (parsed.version !== 1 || !s || !Array.isArray(s.questions) || !Array.isArray(s.sets) || !s.sets.length || !s.progress || !s.settings) throw new Error('ไฟล์สำรองไม่ครบถ้วนหรือไม่ใช่เวอร์ชันที่รองรับ');
    if (!window.confirm('แทนที่คำถาม คะแนน และการตั้งค่าในเครื่องนี้ด้วยข้อมูลจากไฟล์หรือไม่?')) return null;
    await onChange(normalizeSave(s));
    return 'กู้คืนข้อมูลเรียบร้อย';
  });

  function exportJson() {
    if (!exportSet) return;
    const questions = questionsInSet(save, exportSet.id);
    downloadFile('quiz-defense-questions.json', JSON.stringify(packageQuestions([{ ...exportSet, questionIds: questions.map((q) => q.id) }], questions), null, 2), 'application/json;charset=utf-8');
  }

  return <main className="m-page m-backup">
    <PageHead title="สำรองและย้ายข้อมูล">ทุกอย่างเก็บอยู่ในเครื่องนี้เท่านั้น ถ้าล้างข้อมูลเว็บของ Safari จะหายไปด้วย จึงควรสำรองไว้เป็นระยะ</PageHead>
    {notice && <div className={`m-notice ${notice.ok ? '' : 'bad'}`} role="status">{notice.text}</div>}
    <div className="m-two even">
      <section className="m-panel"><h2>ข้อมูลทั้งหมดในเครื่อง</h2>
        <p className="m-note">ไฟล์เดียวครบทั้งคำถาม คะแนน ดาว เหรียญ ด่านที่ปลดล็อก และการตั้งค่า ใช้ย้ายไปเล่นต่ออีกเครื่องได้</p>
        <button className="button primary m-big" onClick={() => downloadFile('quiz-defense-backup.json', JSON.stringify({ app: 'quiz-defense-backup', version: 1, exportedAt: new Date().toISOString(), save }, null, 2), 'application/json;charset=utf-8')}>สำรองข้อมูลเป็นไฟล์</button>
        <FileButton className="secondary m-big" accept=".json,application/json" onFile={(f) => void restore(f)}>กู้คืนจากไฟล์สำรอง</FileButton>
        <p className="m-note warn">การกู้คืนจะเขียนทับข้อมูลที่มีอยู่ในเครื่องนี้</p>
      </section>
      <section className="m-panel"><h2>เฉพาะชุดคำถาม</h2>
        <label className="m-field">ชุดที่จะส่งออก<select value={exportSet?.id ?? ''} onChange={(e) => setExportId(e.target.value)}>{save.sets.map((s) => <option key={s.id} value={s.id}>{s.name} ({questionsInSet(save, s.id).length} ข้อ)</option>)}</select></label>
        <div className="m-row"><button className="button secondary" onClick={exportJson}>ส่งออก JSON</button><button className="button secondary" onClick={() => { if (exportSet) downloadFile('quiz-defense-questions.csv', questionsToCsv([exportSet], questionsInSet(save, exportSet.id)), 'text/csv;charset=utf-8'); }}>ส่งออก CSV</button></div>
        <hr />
        <FileButton className="secondary m-big" accept=".json,.csv,application/json,text/csv" onFile={(f) => void importSets(f, 'add')}>นำเข้าไฟล์คำถาม (JSON หรือ CSV)</FileButton>
        <div className="m-row"><a className="button ghost" href="./samples/questions.csv" download="quiz-defense-sample.csv">ไฟล์ CSV ตัวอย่าง</a><FileButton className="ghost" accept=".json,application/json" onFile={(f) => void importSets(f, 'replace')}>แทนที่ทุกชุดด้วย JSON</FileButton></div>
      </section>
    </div>
  </main>;
}
