import type { FormAnalysis, FormField } from '@alldoc/shared';
import { describe, expect, it } from 'vitest';
import { inTableRow, isFillable, rebaseAfterRowAdd, rebaseAfterRowRemove, rebaseAnalysis, rebaseUndo, shiftParagraph, type RowAddedInfo } from './fill';

describe('문단 번호 옮기기', () => {
  it('늘어난 자리 앞은 그대로, 그 자리부터는 밀린다', () => {
    expect([3, 4, 5].map((p) => shiftParagraph(p, [{ from: 4, delta: 2 }]))).toEqual([3, 6, 7]);
  });

  it('줄어든 문단은 null 이고 그 뒤는 당겨진다', () => {
    expect([2, 3, 4, 5].map((p) => shiftParagraph(p, [{ from: 5, delta: -2 }]))).toEqual([2, null, null, 3]);
  });

  it('여러 번 바뀐 것은 일어난 순서대로 따른다', () => {
    expect(shiftParagraph(10, [{ from: 8, delta: 1 }, { from: 2, delta: 3 }])).toBe(14);
    expect(shiftParagraph(4, [{ from: 4, delta: 2 }, { from: 6, delta: -2 }])).toBe(4);
  });

  it('되돌리기와 분석 결과의 번호를 함께 옮긴다', () => {
    const shifts = [{ from: 2, delta: 1 }];
    expect(rebaseUndo({ paragraphs: [1, 2], data: { a: 1 } }, shifts)).toEqual({ paragraphs: [1, 3], data: { a: 1 } });
    const moved = rebaseAnalysis(
      { fields: [{ id: 'f1', kind: 'empty', label: '성명', current: '', paragraphs: [2], guides: [] }], guides: [{ id: 'g1', text: '※', paragraphs: [0] }], rules: [{ id: 'r1', kind: 'other', text: '', paragraphs: [5] }] },
      shifts,
    );
    expect([moved.fields[0]?.paragraphs, moved.guides[0]?.paragraphs, moved.rules[0]?.paragraphs]).toEqual([[3], [0], [6]]);
  });

  it('칸 안 작성요령 문단 번호도 옮기고, 모두 없어지면 필드를 뺀다', () => {
    const field = { id: 'f1', kind: 'empty' as const, label: '성명', current: '', paragraphs: [4], guides: ['g1'], cellGuides: [3] };
    const a = { fields: [field], guides: [], rules: [] };
    expect(rebaseAnalysis(a, [{ from: 2, delta: 1 }]).fields[0]?.cellGuides).toEqual([4]);
    expect(rebaseAnalysis(a, [{ from: 4, delta: -1 }]).fields[0]).not.toHaveProperty('cellGuides');
  });

  it('그림 자리에는 글을 넣지 않는다', () => {
    expect((['empty', 'example', 'bullet', 'format', 'narrative', 'image', 'check'] as const).filter((kind) => !isFillable({ kind }))).toEqual(['image']);
  });
});

describe('행을 넣거나 지운 뒤 분석 결과 고치기', () => {
  const cellField = (id: string, paragraph: number, table: number, row: number, extra: Partial<FormField> = {}): FormField => ({
    id,
    kind: 'empty',
    label: `칸${id}`,
    current: '',
    paragraphs: [paragraph],
    guides: [],
    section: '1. 참여 인력',
    cell: { table, row, col: 2, depth: 1 },
    row: { table, row },
    ...extra,
  });
  const base = (): FormAnalysis => ({
    fields: [cellField('f1', 3, 1, 2), cellField('f2', 4, 1, 2), cellField('f3', 5, 1, 3), cellField('f4', 6, 1, 3), cellField('f5', 9, 2, 3)],
    guides: [{ id: 'g1', text: '※', paragraphs: [10] }],
    rules: [],
  });
  /** 표 1 의 2행 아래에 두 칸짜리 새 행(문단 5, 6)을 넣은 결과 */
  const added = (fields: FormField[] | undefined): RowAddedInfo => ({ table: 1, row: 3, shifts: [{ from: 5, delta: 2 }], fields });
  const newCell = (id: string, paragraph: number, col: number, extra: Partial<FormField> = {}): FormField => ({ id, kind: 'empty', label: '', current: '', paragraphs: [paragraph], guides: [], cell: { table: 1, row: 3, col, depth: 1 }, ...extra });

  it('넣은 뒤: 아래 행은 하나씩 밀리고 문단 번호도 옮겨지며, 새 행의 채울 곳이 문서 순서에 끼워진다', () => {
    const out = rebaseAfterRowAdd(base(), added([newCell('t1', 5, 1), newCell('t2', 6, 2)]));
    expect(out.fields.map((f) => f.paragraphs[0])).toEqual([3, 4, 5, 6, 7, 8, 11]);
    expect(out.fields.map((f) => f.row?.row)).toEqual([2, 2, 3, 3, 4, 4, 3]);
    expect(out.fields.map((f) => f.cell?.row)).toEqual([2, 2, 3, 3, 4, 4, 3]);
    expect(out.guides[0]?.paragraphs).toEqual([12]);
  });

  it('새 채울 곳은 겹치지 않는 id 를 받고, 기존 id 는 그대로이며, 구역은 기준 행을 따른다', () => {
    const out = rebaseAfterRowAdd(base(), added([newCell('f1', 5, 1), newCell('f3', 6, 2, { section: '다른 제목' })]));
    expect(new Set(out.fields.map((f) => f.id)).size).toBe(out.fields.length);
    expect(out.fields.filter((f) => ['f1', 'f2', 'f3', 'f4', 'f5'].includes(f.id)).map((f) => f.paragraphs[0])).toEqual([3, 4, 7, 8, 11]);
    const fresh = out.fields.filter((f) => f.paragraphs[0] === 5 || f.paragraphs[0] === 6);
    expect(fresh.map((f) => f.row)).toEqual([{ table: 1, row: 3 }, { table: 1, row: 3 }]);
    expect(fresh.map((f) => f.section)).toEqual(['1. 참여 인력', '다른 제목']);
  });

  it('표 칸이 아닌 새 채울 곳은 넣지 않고, 새 채울 곳이 없어도(행만 넣음) 아래 행은 밀린다', () => {
    const noCell: FormField = { id: 'x', kind: 'empty', label: '', current: '', paragraphs: [5], guides: [] };
    const out = rebaseAfterRowAdd(base(), added([noCell]));
    expect(out.fields).toHaveLength(5);
    expect(out.fields.map((f) => f.row?.row)).toEqual([2, 2, 4, 4, 3]);
  });

  it('다른 표(표 안의 표 포함)의 행 번호는 바꾸지 않는다', () => {
    const out = rebaseAfterRowAdd(base(), added([newCell('t1', 5, 1)]));
    expect(out.fields.find((f) => f.id === 'f5')).toMatchObject({ cell: { table: 2, row: 3 }, row: { table: 2, row: 3 } });
  });

  describe('새 분석이 내지 않은 새 칸은 기준 행의 채울 곳을 본뜬다', () => {
    const col = (id: string, paragraph: number, table: number, row: number, c: number, label: string): FormField => cellField(id, paragraph, table, row, { label, cell: { table, row, col: c, depth: 1 } });
    // 표 1 의 2행(문단 3·4·5, 열 1·2·3 가운데 3열은 채울 곳이 아님)이 기준 행. 그 아래에 세 칸짜리 새 행(문단 5·6·7)을 넣는다.
    const start = (): FormAnalysis => ({ fields: [col('f1', 3, 1, 2, 1, '이름'), col('f2', 4, 1, 2, 2, '역할'), col('f9', 20, 2, 2, 1, '다른 표')], guides: [], rules: [] });
    const cells = (...cols: number[]): NonNullable<RowAddedInfo['cells']> => cols.map((c, k) => ({ paragraph: 5 + k, cell: { table: 1, row: 3, col: c, depth: 1 } }));
    const info = (extra: Partial<RowAddedInfo>): RowAddedInfo => ({ table: 1, row: 3, shifts: [{ from: 5, delta: 3 }], ...extra });

    it('새 분석이 일부만 냈으면 나머지를 기준 행의 같은 열에서 본뜬다', () => {
      const out = rebaseAfterRowAdd(start(), info({ fields: [newCell('t1', 5, 1, { label: '이름' })], cells: cells(1, 2, 3) }));
      const row3 = out.fields.filter((f) => f.row?.row === 3);
      expect(row3.map((f) => f.paragraphs[0])).toEqual([5, 6]);
      expect(row3[1]).toMatchObject({ kind: 'empty', label: '역할', current: '', paragraphs: [6], cell: { table: 1, row: 3, col: 2, depth: 1 }, row: { table: 1, row: 3 }, section: '1. 참여 인력' });
    });

    it('기준 행에서도 채울 곳이 아니던 열(틀이 없는 열)은 만들지 않는다', () => {
      const out = rebaseAfterRowAdd(start(), info({ fields: [], cells: cells(1, 2, 3) }));
      expect(out.fields.filter((f) => f.row?.row === 3).map((f) => f.cell?.col)).toEqual([1, 2]);
    });

    it('새 분석이 모두 냈으면 중복으로 만들지 않는다', () => {
      const out = rebaseAfterRowAdd(start(), info({ fields: [newCell('t1', 5, 1, { label: '이름' }), newCell('t2', 6, 2, { label: '역할' })], cells: cells(1, 2, 3) }));
      expect(out.fields.filter((f) => f.row?.row === 3)).toHaveLength(2);
    });

    it('만든 채울 곳의 id 는 겹치지 않고 문서 순서에 들어간다', () => {
      const out = rebaseAfterRowAdd(start(), info({ fields: [newCell('t2', 6, 2, { label: '역할' })], cells: cells(1, 2) }));
      expect(new Set(out.fields.map((f) => f.id)).size).toBe(out.fields.length);
      expect(out.fields.map((f) => f.paragraphs[0])).toEqual([3, 4, 5, 6, 23]);
      expect(out.fields.map((f) => f.id).slice(0, 2)).toEqual(['f1', 'f2']);
    });

    it('새 분석이 낸 칸도 이름은 기준 행의 같은 열을 따르고, 틀이 없는 열은 새 분석의 이름을 쓴다', () => {
      // 위 행들을 채운 뒤에는 새 분석이 채운 값("홍길동")을 칸 이름으로 읽는다
      const out = rebaseAfterRowAdd(start(), info({ fields: [newCell('t1', 5, 1, { label: '홍길동' }), newCell('t3', 7, 3, { label: '비고' })], cells: cells(1, 2, 3) }));
      expect(out.fields.filter((f) => f.row?.row === 3).map((f) => f.label)).toEqual(['이름', '역할', '비고']);
    });

    it('다른 표의 칸이나 새 행이 아닌 칸은 본뜨지 않는다', () => {
      const wrong = [{ paragraph: 5, cell: { table: 2, row: 3, col: 1, depth: 1 } }, { paragraph: 6, cell: { table: 1, row: 4, col: 2, depth: 1 } }];
      expect(rebaseAfterRowAdd(start(), info({ cells: wrong })).fields).toHaveLength(3);
    });
  });

  it('지운 뒤: 그 행의 채울 곳을 빼고 아래 행을 당기며 문단 번호를 옮긴다', () => {
    const out = rebaseAfterRowRemove(base(), 1, 2, [{ from: 5, delta: -2 }]);
    expect(out.fields.map((f) => f.id)).toEqual(['f3', 'f4', 'f5']);
    expect(out.fields.map((f) => f.row?.row)).toEqual([2, 2, 3]);
    expect(out.fields.map((f) => f.cell?.row)).toEqual([2, 2, 3]);
    expect(out.fields.map((f) => f.paragraphs[0])).toEqual([3, 4, 7]);
    expect(out.guides[0]?.paragraphs).toEqual([8]);
  });

  it('넣은 뒤 지우면 처음 목록과 같다(id 만 빼고 비교)', () => {
    const start = base();
    const grown = rebaseAfterRowAdd(start, added([newCell('t1', 5, 1), newCell('t2', 6, 2)]));
    const back = rebaseAfterRowRemove(grown, 1, 3, [{ from: 7, delta: -2 }]);
    expect(back).toEqual(start);
  });

  it('inTableRow 는 칸 위치나 행 묶음 어느 쪽이든 그 행이면 참이다', () => {
    expect(inTableRow({ cell: { table: 1, row: 2, col: 1, depth: 1 } }, 1, 2)).toBe(true);
    expect(inTableRow({ row: { table: 1, row: 2 } }, 1, 2)).toBe(true);
    expect(inTableRow({ cell: { table: 1, row: 2, col: 1, depth: 1 } }, 2, 2)).toBe(false);
  });
});
