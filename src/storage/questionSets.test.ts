import { describe, expect, it } from 'vitest';
import { normalizeSave } from './database';
import { addSet, deleteSet, importCsv, nameTaken, playingSet, putQuestion, questionsInSet, removeQuestion } from './questionSets';
import { questionsToCsv } from '../utils/csv';
import { GRADE2_SET_ID } from '../data/grade2Questions';

const fresh = () => normalizeSave({});

describe('question sets', () => {
  it('creating a set does not change the set being played', () => {
    const { save, id } = addSet(fresh(), 'ชุดใหม่');
    expect(save.activeSetId).toBe(GRADE2_SET_ID);
    expect(questionsInSet(save, id)).toHaveLength(0);
    expect(nameTaken(save, ' ชุดใหม่ ')).toBe(true);
    expect(nameTaken(save, 'ชุดใหม่', id)).toBe(false);
  });

  it('moving a question lists it in its new set only', () => {
    const { save, id } = addSet(fresh(), 'ชุดใหม่');
    const question = questionsInSet(save, GRADE2_SET_ID)[0];
    const moved = putQuestion(save, { ...question, setId: id });
    expect(moved.questions).toHaveLength(save.questions.length);
    expect(moved.sets.filter((s) => s.questionIds.includes(question.id)).map((s) => s.id)).toEqual([id]);
    expect(removeQuestion(moved, question.id).sets.some((s) => s.questionIds.includes(question.id))).toBe(false);
  });

  it('deleting the played set removes its questions and plays another set that has questions', () => {
    const { save } = addSet(fresh(), 'ว่าง');
    const next = deleteSet({ ...save, sets: [...save.sets].reverse() }, GRADE2_SET_ID);
    expect(questionsInSet(next, GRADE2_SET_ID)).toHaveLength(0);
    expect(questionsInSet(next, playingSet(next)!.id).length).toBeGreaterThan(0);
  });

  it('keeps the last set', () => {
    const only = fresh();
    const one = { ...only, sets: only.sets.slice(0, 1) };
    expect(deleteSet(one, one.sets[0].id)).toBe(one);
  });

  it('imports a CSV it exported, as a new set that is then played', () => {
    const save = fresh();
    const questions = questionsInSet(save, GRADE2_SET_ID);
    const result = importCsv(save, questionsToCsv(save.sets, questions));
    expect(result.count).toBe(questions.length);
    expect(result.save.activeSetId).not.toBe(GRADE2_SET_ID);
    expect(questionsInSet(result.save, result.save.activeSetId)).toHaveLength(questions.length);
  });

  it('falls back to the first set when the stored choice is gone', () => {
    const save = { ...fresh(), activeSetId: 'missing' };
    expect(playingSet(save)).toBe(save.sets[0]);
  });
});
