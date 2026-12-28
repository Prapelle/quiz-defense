import type { GameSave, QuestionSet, QuizQuestion } from '../types';
import { importQuestionPackage, packageQuestions } from './database';
import { csvToQuestions } from '../utils/csv';

export const questionsInSet = (save: GameSave, setId: string): QuizQuestion[] => save.questions.filter((q) => q.setId === setId);

/** The set the game asks from. Falls back to the first set if the stored choice no longer exists. */
export const playingSet = (save: GameSave): QuestionSet | undefined => save.sets.find((s) => s.id === save.activeSetId) ?? save.sets[0];

/** Keeps every set's `questionIds` in step with the `setId` written on the questions themselves. */
function reindex(sets: QuestionSet[], questions: QuizQuestion[]): QuestionSet[] {
  return sets.map((set) => ({ ...set, questionIds: questions.filter((q) => q.setId === set.id).map((q) => q.id) }));
}

/** Adds an empty set without changing which set the game plays from. */
export function addSet(save: GameSave, name: string): { save: GameSave; id: string } {
  const id = `set-${Date.now().toString(36)}`;
  const set: QuestionSet = { id, name, description: 'ชุดคำถามที่สร้างในเครื่อง', subject: 'หลายวิชา', updatedAt: new Date().toISOString(), questionIds: [] };
  return { save: { ...save, sets: [...save.sets, set] }, id };
}

export const nameTaken = (save: GameSave, name: string, exceptId?: string): boolean =>
  save.sets.some((s) => s.id !== exceptId && s.name.trim().toLowerCase() === name.trim().toLowerCase());

export function renameSet(save: GameSave, setId: string, name: string): GameSave {
  return { ...save, sets: save.sets.map((s) => (s.id === setId ? { ...s, name, updatedAt: new Date().toISOString() } : s)) };
}

/** Removes a set with its questions. The last remaining set cannot be removed, so the game always has one. */
export function deleteSet(save: GameSave, setId: string): GameSave {
  const sets = save.sets.filter((s) => s.id !== setId);
  if (!sets.length) return save;
  const questions = save.questions.filter((q) => q.setId !== setId);
  const activeSetId = sets.some((s) => s.id === save.activeSetId) ? save.activeSetId : (sets.find((s) => questions.some((q) => q.setId === s.id)) ?? sets[0]).id;
  return { ...save, sets, questions, activeSetId };
}

/** Adds a question or replaces the one with the same id, moving it between sets when its `setId` changed. */
export function putQuestion(save: GameSave, question: QuizQuestion): GameSave {
  const exists = save.questions.some((q) => q.id === question.id);
  const questions = exists ? save.questions.map((q) => (q.id === question.id ? question : q)) : [...save.questions, question];
  return { ...save, questions, sets: reindex(save.sets, questions) };
}

export function removeQuestion(save: GameSave, id: string): GameSave {
  const questions = save.questions.filter((q) => q.id !== id);
  return { ...save, questions, sets: reindex(save.sets, questions) };
}

/** Adds the sets in a CSV file and makes the first of them the one being played. */
export function importCsv(save: GameSave, text: string): { save: GameSave; count: number } {
  const { sets, questions } = csvToQuestions(text);
  return { save: importQuestionPackage(save, packageQuestions(sets, questions), 'add'), count: questions.length };
}
