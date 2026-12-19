import type { FormField } from '@alldoc/shared';
import { describe, expect, it } from 'vitest';
import { carryDrafts, cellGuidesOf, fieldKey, initialText, matchField, normalizeFillText, valuePart, writtenText } from './formFill';

const f = (id: string, extra: Partial<FormField> = {}): FormField => ({ id, kind: 'empty', label: id, current: '', paragraphs: [1], guides: [], ...extra });
const cell = (row: number, col = 2, table = 1, depth = 1) => ({ cell: { table, row, col, depth } });

describe('쓴 글 판정', () => {
  it('줄끝을 맞추고 끝의 빈 줄만 뺀다', () => {
    expect(normalizeFillText('가\r\n나\r\n\r\n')).toBe('가\n나');
    expect(normalizeFillText('  가  ')).toBe('  가  ');
  });

  it('앞에 남는 글(keep)은 값 자리에서 뺀다', () => {
    const x = f('a', { kind: 'example', current: '2. 교부신청액 : 금4,000,000원', keep: '2. 교부신청액 : ' });
    expect(valuePart(x)).toBe('금4,000,000원');
    expect(initialText(x)).toBe(''); // 예시 칸은 비워 둔다
    const y = f('b', { kind: 'format', current: '작성일 : YYYY. MM. DD', keep: '작성일 : ' });
    expect(initialText(y)).toBe('YYYY. MM. DD');
  });

  it('공백뿐이거나 형식 칸을 고치지 않았으면 쓴 글이 아니다', () => {
    const y = f('b', { kind: 'format', current: 'YYYY. MM. DD' });
    expect(writtenText(y, undefined)).toBeNull();
    expect(writtenText(y, { text: 'YYYY. MM. DD', removeGuide: false })).toBeNull();
    expect(writtenText(y, { text: '2026. 12. 16\n', removeGuide: false })).toBe('2026. 12. 16');
    expect(writtenText(f('a'), { text: ' \n ', removeGuide: true })).toBeNull();
  });

  it('칸 안 작성요령 번호는 엔진이 알려 줄 때만 있다', () => {
    expect(cellGuidesOf(f('a'))).toEqual([]);
    expect(cellGuidesOf({ ...f('a'), cellGuides: [3] } as FormField)).toEqual([3]);
  });
});

describe('다시 분석할 때 글 이어 주기', () => {
  it('표 칸은 표·행·열·깊이가 같고 양쪽에서 하나뿐일 때만 같은 칸이다', () => {
    const old = [f('a', cell(1)), f('b', cell(2))];
    expect(fieldKey(f('x', cell(1, 2, 1, 2)))).not.toBe(fieldKey(f('x', cell(1))));
    expect(matchField(fieldKey(old[0]!), old, [f('n1', cell(1)), f('n2', cell(5))])?.id).toBe('n1');
    // 새 목록에 같은 칸이 둘이면 정하지 않는다
    expect(matchField(fieldKey(old[0]!), old, [f('n1', cell(1)), f('n2', cell(1))])).toBeNull();
    // 옛 목록에 같은 칸이 둘이어도 정하지 않는다
    expect(matchField(fieldKey(old[0]!), [f('a', cell(1)), f('b', cell(1))], [f('n1', cell(1))])).toBeNull();
  });

  it('본문 칸은 큰 제목·이름·몇 번째가 모두 같아야 하고, 이름이 없으면 열쇠가 없다', () => {
    const a = f('a', { section: '1. 현황', label: '성명' });
    expect(fieldKey(a)).toBe(fieldKey(f('z', { section: '1. 현황', label: '성명' })));
    expect(fieldKey(a)).not.toBe(fieldKey(f('z', { section: '2. 내용', label: '성명' })));
    expect(fieldKey(a)).not.toBe(fieldKey(f('z', { section: '1. 현황', label: '성명', same: { index: 2, count: 2 } })));
    expect(fieldKey(a)).not.toBe(fieldKey(f('z', { section: '1. 현황', label: '성명', kind: 'narrative' })));
    expect(fieldKey(f('q', { label: '  ' }))).toBeNull();
  });

  it('이어 줄 수 있는 글은 새 칸으로, 나머지는 말없이 버리지 않고 orphans 로 돌려준다', () => {
    const olds = [f('a', cell(1)), f('b', cell(2)), f('c', { label: '' }), f('d', cell(4))];
    const news = [f('n1', cell(1)), f('n2', cell(2)), f('n2b', cell(2))];
    const r = carryDrafts(
      olds,
      { a: { text: '가', removeGuide: false }, b: { text: '나', removeGuide: false }, c: { text: '다', removeGuide: false }, d: { text: '라', removeGuide: false } },
      news,
    );
    expect(r.drafts).toEqual({ n1: { text: '가', removeGuide: false } });
    expect(r.orphans.map((o) => o.text)).toEqual(['나', '다', '라']);
  });

  it('고르는 칸은 처음과 다를 때만 쓴 것이고, 칸의 글까지 같을 때만 고른 것을 이어 준다', () => {
    const check = (id: string, current: string, row = 1) => f(id, { kind: 'check', current, ...cell(row) });
    const a = check('a', '□ 예 □ 아니오');
    const d = { text: '■ 예 □ 아니오', removeGuide: false, choices: { 0: '■' } };
    expect(initialText(a)).toBe('□ 예 □ 아니오');
    expect(writtenText(a, { ...d, text: a.current })).toBeNull();
    expect(writtenText(a, d)).toBe('■ 예 □ 아니오');
    expect(carryDrafts([a], { a: d }, [check('n1', '□ 예 □ 아니오')])).toEqual({ drafts: { n1: d }, orphans: [] });
    for (const other of [check('n1', '□ 예 □ 아니요 □ 모름'), f('n1', cell(1))]) {
      const r = carryDrafts([a], { a: d }, [other]);
      expect(r.drafts).toEqual({});
      expect(r.orphans.map((o) => o.text)).toEqual(['■ 예 □ 아니오']);
    }
  });

  it('이미 넣은 칸의 글은 이어 주지 않고, 작성요령 지우기는 새 칸에 작성요령이 있을 때만 이어 준다', () => {
    const olds = [f('a', cell(1)), f('b', cell(2))];
    const news = [f('n1', cell(1)), { ...f('n2', cell(2)), cellGuides: [7] } as FormField];
    const r = carryDrafts(olds, { a: { text: '가', removeGuide: true }, b: { text: '나', removeGuide: true } }, news, new Set(['a']));
    expect(r.drafts).toEqual({ n2: { text: '나', removeGuide: true } });
    expect(r.orphans).toEqual([]);
    const r2 = carryDrafts([f('b', cell(2))], { b: { text: '나', removeGuide: true } }, [f('n2', cell(2))]);
    expect(r2.drafts.n2).toEqual({ text: '나', removeGuide: false });
  });
});

describe('AI 제안이 든 글을 이어 주기(W3)', () => {
  const ai = { text: '홍길동', evidence: [{ materialName: '자료.txt', paragraph: 0, quote: '대표자: 홍길동' }], checks: ['확인'] };
  it('다시 분석해도 제안(근거)이 글과 함께 같은 칸으로 옮겨진다', () => {
    const a = f('a', cell(2));
    const r = carryDrafts([a], { a: { text: '홍길동', removeGuide: false, ai } }, [f('n1', cell(2))]);
    expect(r.drafts.n1?.ai).toEqual(ai);
    expect(r.orphans).toEqual([]);
  });
});
