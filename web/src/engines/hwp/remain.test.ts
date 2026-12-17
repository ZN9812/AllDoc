// @vitest-environment node
// 채우다 만 양식의 다시 분석(forms/remain.ts): 진짜 코어로 양식을 만들고, 채운 뒤 내보냈다 다시 연 문서를 원본과 맞춰 본다.
import { describe, expect, it } from 'vitest';
import type { HwpDocument } from '@rhwp/core';
import type { FormAnalysis, FormField } from '@alldoc/shared';
import { analyzeForm } from '../../forms/analyze';
import { keepRemaining, pairUp, type Analyzed } from '../../forms/remain';
import { HwpModel } from './model';
import { loadNodeCore, openTableSample, type TableSampleSpec } from './testing';

const read = (m: HwpModel): Analyzed => {
  const facts = m.formFacts();
  return { facts, analysis: analyzeForm(facts) };
};

function tableAt(d: HwpDocument): { host: number; control: number } {
  for (let host = 0; host < d.getParagraphCount(0); host++)
    for (let control = 0; control < 4; control++)
      try {
        JSON.parse(d.getTableDimensions(0, host, control));
        return { host, control };
      } catch {
        // 표가 아닌 컨트롤
      }
  throw new Error('표를 찾지 못했다');
}

/** 양식을 만들어 연다. blue 는 파란 예시로 칠할 칸 번호(행 × 열 수 + 열), lines 는 칸에 넣을 여러 문단 */
function openForm(spec: TableSampleSpec, blue: number[] = [], lines: Record<number, string[]> = {}): { doc: HwpDocument; model: HwpModel } {
  const cols = Math.max(...spec.cells.map((r) => r.length));
  return openTableSample(spec, 'hwp', (d) => {
    const t = tableAt(d);
    for (let cell = 0; cell < spec.cells.length * cols; cell++) {
      const w = (JSON.parse(d.getCellProperties(0, t.host, t.control, cell)) as { width: number }).width;
      d.setCellProperties(0, t.host, t.control, cell, JSON.stringify({ width: w, height: 1700 }));
    }
    for (const [cell, list] of Object.entries(lines))
      list.forEach((line, i) => {
        if (i > 0) d.splitParagraphInCell(0, t.host, t.control, Number(cell), i - 1, d.getCellParagraphLength(0, t.host, t.control, Number(cell), i - 1));
        if (line) d.insertTextInCell(0, t.host, t.control, Number(cell), i, 0, line);
      });
    for (const cell of blue) d.applyCharFormatInCell(0, t.host, t.control, cell, 0, 0, d.getCellParagraphLength(0, t.host, t.control, cell, 0), JSON.stringify({ textColor: '#0000ff' }));
  });
}

/** 지금 문서를 내보냈다 다시 열어 읽는다(코어를 직접 고친 뒤에도 쓸 수 있게) */
const reopen = (d: HwpDocument): Analyzed => read(new HwpModel(new (loadNodeCore())(d.exportHwp()), 'hwp'));
const at = (a: FormAnalysis, row: number, col: number): FormField | undefined => a.fields.find((f) => f.cell?.row === row && f.cell.col === col);
const noOrigin = (a: FormAnalysis): unknown => a.fields.map(({ origin: _origin, ...f }) => f);

/** 이름 칸과 빈 칸이 짝인 표 */
const FORM: TableSampleSpec = {
  before: ['1. 일반 현황'],
  cells: [
    ['성명', '', '소속', ''],
    ['연락처', '', '이메일', ''],
    ['주소', '', '직위', ''],
  ],
  after: ['2. 사업 내용'],
};
const fillCells = async (m: HwpModel, a: FormAnalysis, values: Array<[number, number, string]>): Promise<void> => {
  const r = await m.fillForm(values.map(([row, col, text]) => ({ field: at(a, row, col) as FormField, text, removeGuide: false })));
  expect(r.ok && r.results.every((x) => x.ok)).toBe(true);
};

describe('채우다 만 양식의 다시 분석', () => {
  it('고치지 않은 문서에서는 분석 결과가 그대로다(원본 번호만 붙는다)', () => {
    const base = read(openForm(FORM).model);
    const kept = keepRemaining(base, base);
    expect(noOrigin(kept)).toEqual(noOrigin(base.analysis));
    expect(kept.fields.map((f) => f.origin)).toEqual(base.analysis.fields.map((f) => f.id));
  });

  it('많이 채운 표에서도 남은 빈 칸을 같은 이름으로 남긴다', async () => {
    const { doc, model } = openForm(FORM);
    const base = read(model);
    expect(base.analysis.fields).toHaveLength(6);
    await fillCells(model, base.analysis, [[1, 2, '홍길동'], [1, 4, '가나다 연구소'], [2, 2, '010-1234-5678'], [2, 4, 'a@example.com'], [3, 2, '서울시 중구']]);
    const now = reopen(doc);
    // 지금 문서만 보면 채운 자료 표라서 남은 칸이 빠진다(이 시험이 가르는 조건)
    expect(at(now.analysis, 3, 4)).toBeUndefined();
    const kept = keepRemaining(base, now);
    expect(kept.fields).toHaveLength(1);
    expect(kept.fields[0]).toMatchObject({ label: '직위', origin: at(base.analysis, 3, 4)?.id, cell: { row: 3, col: 4 } });
  });

  it('여러 줄을 넣어 뒤 문단이 밀려도 남은 칸의 문단 번호가 지금 문서의 번호다', async () => {
    const { doc, model } = openForm(FORM);
    const base = read(model);
    await fillCells(model, base.analysis, [[1, 2, '첫째\n둘째\n셋째']]);
    const now = reopen(doc);
    const left = at(keepRemaining(base, now), 3, 4);
    expect(left?.paragraphs).toEqual([(at(base.analysis, 3, 4)?.paragraphs[0] as number) + 2]);
    expect(now.facts.paragraphs[left?.paragraphs[0] as number]?.cell).toMatchObject({ row: 3, col: 4 });
  });

  it('위에 문단과 표 행을 더해도 남은 칸을 잇는다', async () => {
    const { doc, model } = openForm(FORM);
    const base = read(model);
    await fillCells(model, base.analysis, [[1, 2, '홍길동'], [1, 4, '가나다 연구소'], [2, 2, '010-1234-5678'], [2, 4, 'a@example.com']]);
    const t = tableAt(doc);
    doc.insertTableRow(0, t.host, t.control, 1, true);
    doc.splitParagraph(0, 0, 0);
    doc.insertText(0, 0, 0, '새로 쓴 머리글');
    const kept = keepRemaining(base, reopen(doc));
    expect(at(kept, 4, 4)).toMatchObject({ label: '직위', origin: at(base.analysis, 3, 4)?.id });
    expect(at(kept, 4, 2)).toMatchObject({ label: '주소', origin: at(base.analysis, 3, 2)?.id });
  });

  it('넣은 값이 예시처럼 보여도 채울 곳으로 다시 세지 않는다', async () => {
    const { doc, model } = openForm({ ...FORM, cells: [['성명', '', '소속', 'OO기업'], ['연락처', '', '이메일', '']] }, [3]);
    const base = read(model);
    expect(at(base.analysis, 1, 4)?.kind).toBe('example');
    await fillCells(model, base.analysis, [[1, 4, 'OO대학교']]);
    const now = reopen(doc);
    expect(at(now.analysis, 1, 4)).toBeDefined(); // 이 시험이 가르는 조건
    expect(at(keepRemaining(base, now), 1, 4)).toBeUndefined();
  });

  const GUIDED: TableSampleSpec = { ...FORM, cells: [['성명', '', '소속', ''], ['사업 개요', '', '이메일', '']] };

  it('작성요령이 든 칸에 직접 글을 쓰면 빈 줄이 남아 있어도 빈 칸으로 보지 않는다', () => {
    const { doc, model } = openForm(GUIDED, [], { 5: ['※ 사업의 목적을 기재', ''] });
    const base = read(model);
    expect(at(base.analysis, 2, 2)?.cellGuides).toHaveLength(1);
    const t = tableAt(doc);
    // 작성요령 줄 끝에서 줄을 바꿔 글을 쓴다. 양식에 있던 빈 줄은 그 아래에 남는다.
    doc.splitParagraphInCell(0, t.host, t.control, 5, 0, doc.getCellParagraphLength(0, t.host, t.control, 5, 0));
    doc.insertTextInCell(0, t.host, t.control, 5, 1, 0, '지역 문제를 푸는 사업이다');
    expect(at(keepRemaining(base, reopen(doc)), 2, 2)).toBeUndefined();
  });

  it('칸 안 작성요령의 문단 번호도 지금 문서의 번호다', async () => {
    const { doc, model } = openForm(GUIDED, [], { 5: ['※ 사업의 목적을 기재', ''] });
    const base = read(model);
    await fillCells(model, base.analysis, [[1, 2, '첫째\n둘째']]);
    const now = reopen(doc);
    const guides = at(keepRemaining(base, now), 2, 2)?.cellGuides;
    expect(guides?.map((p) => now.facts.paragraphs[p]?.text)).toEqual(['※ 사업의 목적을 기재']);
  });

  it('원본과 닮은 곳이 없으면 지금 문서의 분석만 쓴다', () => {
    const base = read(openForm(FORM).model);
    const now = read(openForm({ before: ['다른 문서'], cells: [['제목', ''], ['날짜', '']] }).model);
    const kept = keepRemaining(base, now);
    expect(noOrigin(kept)).toEqual(noOrigin(now.analysis));
    expect(kept.fields.every((f) => f.origin === undefined)).toBe(true);
  });
});

describe('순서대로 짝짓기', () => {
  const pair = (a: string, b: string): string => pairUp(a.length, b.length, (i, j) => a[i] === b[j]).map(([i, j]) => `${i}${j}`).join(' ');

  it('같은 것을 순서를 지키며 가장 많이 짝짓는다', () => {
    expect(pair('abcd', 'abcd')).toBe('00 11 22 33');
    expect(pair('abcd', 'axbxcd')).toBe('00 12 24 35');
    expect(pair('abc', 'xyz')).toBe('');
    expect(pair('xaby', 'zbaw').length).toBe(2);
    expect(pair('', 'a')).toBe('');
  });
});
