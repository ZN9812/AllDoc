import type { FormAnalysis, FormField, FormRule } from '@alldoc/shared';
import { describe, expect, it } from 'vitest';
import { clip, fieldPlace, fieldTitle, formCounts, formatWon, groupFields, initialOpenSections, isEmptyAnalysis, kindCounts, kindSummary, OPEN_ALL_LIMIT, sameNote, sectionFieldCount, limitLabel, pagesNote, UNNAMED_FIELD, NO_SECTION } from './formView';

const field = (id: string, extra: Partial<FormField> = {}): FormField => ({ id, kind: 'empty', label: id, current: '', paragraphs: [1], guides: [], ...extra });

describe('양식 목록 묶기', () => {
  it('큰 제목별로 묶고 처음 나온 순서를 지킨다', () => {
    const secs = groupFields([field('a', { section: '1. 문제' }), field('b', { section: '2. 해결' }), field('c', { section: '1. 문제' })]);
    expect(secs.map((s) => s.title)).toEqual(['1. 문제', '2. 해결']);
    expect(secs[0]?.entries).toHaveLength(2);
  });

  it('큰 제목이 없는 칸은 따로 모은다', () => {
    const secs = groupFields([field('a')]);
    expect(secs[0]?.title).toBe(NO_SECTION);
  });

  it('같은 표의 같은 행인 칸이 둘 이상이면 "표 N · M행"으로 묶는다', () => {
    const secs = groupFields([
      field('a', { row: { table: 2, row: 3 } }),
      field('b', { row: { table: 2, row: 3 } }),
      field('c', { row: { table: 2, row: 4 } }),
      field('d'),
    ]);
    const entries = secs[0]?.entries ?? [];
    expect(entries).toHaveLength(3);
    const first = entries[0];
    expect(first?.type === 'row' && first.title).toBe('표 2 · 3행');
    expect(first?.type === 'row' && first.fields.map((f) => f.id)).toEqual(['a', 'b']);
    // 하나뿐인 행은 묶지 않는다
    expect(entries[1]?.type).toBe('field');
    expect(entries[2]?.type).toBe('field');
  });

  it('다른 큰 제목에 걸친 같은 행은 서로 묶지 않는다', () => {
    const secs = groupFields([field('a', { section: 'X', row: { table: 1, row: 1 } }), field('b', { section: 'Y', row: { table: 1, row: 1 } })]);
    expect(secs.every((s) => s.entries.every((e) => e.type === 'field'))).toBe(true);
  });
});

describe('문구', () => {
  it('이름이 없으면 안내 문구를 쓴다', () => {
    expect(fieldTitle(field('a', { label: '  ' }))).toBe(UNNAMED_FIELD);
    expect(fieldTitle(field('a', { label: '사업명' }))).toBe('사업명');
  });

  it('위치: 표 칸, 영역, 본문', () => {
    expect(fieldPlace({ cell: { table: 2, row: 3, col: 1, depth: 1 } })).toBe('표 2 · 3행 1열');
    expect(fieldPlace({ area: { kind: 'header' } })).toBe('머리말');
    expect(fieldPlace({})).toBe('본문');
  });

  it('긴 글은 줄이고 공백을 합친다', () => {
    expect(clip('가\n\n  나')).toBe('가 나');
    expect(clip('가'.repeat(50), 10)).toBe(`${'가'.repeat(10)}…`);
  });

  it('금액', () => {
    expect(formatWon(20000000)).toBe('2,000만 원');
    expect(formatWon(150000000)).toBe('1억 5,000만 원');
    expect(formatWon(3000)).toBe('3,000원');
  });

  it('읽은 기준을 짧게 쓴다', () => {
    expect(limitLabel({ max: 10, unit: 'page' })).toBe('최대 10쪽');
    expect(limitLabel({ min: 5, unit: 'page' })).toBe('최소 5쪽');
    expect(limitLabel({ min: 5, max: 10, unit: 'page' })).toBe('5~10쪽');
    expect(limitLabel({ about: 20000000, unit: 'won' })).toBe('약 2,000만 원');
    expect(limitLabel({ max: 1500, unit: 'char' })).toBe('최대 1,500자');
    expect(limitLabel({ about: 11, unit: 'pt' })).toBe('약 11pt');
    expect(limitLabel({ max: 200, unit: 'percent' })).toBe('최대 200%');
    expect(limitLabel(undefined)).toBeUndefined();
    expect(limitLabel({ unit: 'page' })).toBeUndefined();
  });

  it('쪽수 규격에만 지금 쪽수를 붙이고 판정하지 않는다', () => {
    const rule = (kind: FormRule['kind']) => ({ kind });
    expect(pagesNote(rule('pages'), 12)).toBe('지금 12쪽');
    expect(pagesNote(rule('pages'), undefined)).toBeUndefined();
    expect(pagesNote(rule('chars'), 12)).toBeUndefined();
  });

  it('요약 숫자와 빈 결과', () => {
    const a: FormAnalysis = { fields: [field('a')], guides: [], rules: [], pageCount: 3 };
    expect(formCounts(a)).toEqual({ fields: 1, guides: 0, rules: 0, pages: 3 });
    expect(isEmptyAnalysis(a)).toBe(false);
    expect(isEmptyAnalysis({ fields: [], guides: [], rules: [] })).toBe(true);
  });
});

describe('이름이 같은 칸 표시', () => {
  it('몇 번째인지 짧게 쓰고, 없으면 쓰지 않는다', () => {
    expect(sameNote({ same: { index: 2, count: 3 } })).toBe('2번째 / 3곳');
    expect(sameNote({})).toBeUndefined();
  });
});

describe('갈래별 개수', () => {
  it('있는 갈래만 정해진 순서로 센다', () => {
    const fs = [field('a', { kind: 'narrative' }), field('b'), field('c'), field('d', { kind: 'format' }), field('e', { kind: 'narrative' })];
    expect(kindCounts(fs).map((k) => [k.kind, k.count])).toEqual([['empty', 2], ['format', 1], ['narrative', 2]]);
    expect(kindSummary(fs)).toBe('빈 칸 2 · 형식 칸 1 · 서술형 2');
  });

  it('채울 곳이 없으면 빈 글', () => {
    expect(kindSummary([])).toBe('');
  });
});

describe('큰 제목 접기', () => {
  const many = (sectionCount: number, perSection: number) =>
    groupFields(Array.from({ length: sectionCount * perSection }, (_, i) => field(`f${i}`, { section: `제목${Math.floor(i / perSection)}` })));

  it('채울 곳이 한도 이하이면 모두 펼친다', () => {
    const secs = many(3, OPEN_ALL_LIMIT / 3);
    expect([...initialOpenSections(secs)]).toEqual(['제목0', '제목1', '제목2']);
  });

  it('한도를 넘으면 첫 제목만 펼친다', () => {
    const secs = many(3, OPEN_ALL_LIMIT / 3 + 1);
    expect([...initialOpenSections(secs)]).toEqual(['제목0']);
  });

  it('행 묶음 안의 칸도 센다', () => {
    const secs = groupFields([field('a', { section: 'X', row: { table: 1, row: 1 } }), field('b', { section: 'X', row: { table: 1, row: 1 } }), field('c', { section: 'X' })]);
    expect(sectionFieldCount(secs[0]!)).toBe(3);
  });

  it('채울 곳이 없으면 펼칠 것도 없다', () => {
    expect(initialOpenSections([]).size).toBe(0);
  });
});
