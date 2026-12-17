// @vitest-environment node
// 양식 채우기(W2)의 한글 쪽: 진짜 코어로 양식 모양의 문서를 만들어 내보냈다 다시 연 뒤, fillForm·undoFill 을 부르고 문서를 직접 읽어 본다.
// 고친 뒤에는 늘 "같은 문서를 새로 읽은 모델"과 문단 칸 목록이 같은지 본다(채우기가 문단 칸 목록을 제자리에서 고치므로).
import { describe, expect, it } from 'vitest';
import type { HwpDocument } from '@rhwp/core';
import type { FormField } from '@alldoc/shared';
import { analyzeForm } from '../../forms/analyze';
import { rebaseUndo, type FieldFill, type FillOne, type FillResult, type FillUndo } from '../../forms/fill';
import { HwpModel, type HwpFormat } from './model';
import { loadNodeCore, openSample, openTableSample, type TableSampleSpec } from './testing';

const ROW_HEIGHT = 1700;

interface TableAt {
  host: number;
  control: number;
}

function findTable(d: HwpDocument): TableAt {
  for (let host = 0; host < d.getParagraphCount(0); host++) {
    for (let control = 0; control < 4; control++) {
      try {
        JSON.parse(d.getTableDimensions(0, host, control));
        return { host, control };
      } catch {
        // 표가 아닌 컨트롤
      }
    }
  }
  throw new Error('표를 찾지 못했다');
}

/** 칸 꾸미기: 셀 번호(행 × 열 수 + 열)마다, 문단을 줄로 나누고 글자 모양을 입힌다. */
interface CellDeco {
  /** 칸 글을 이 줄들로 바꾼다(줄마다 한 문단) */
  lines?: string[];
  /** 줄마다 입힐 글자 모양(없으면 두지 않는다) */
  props?: Array<Record<string, unknown> | null>;
  /** 줄마다 입힐 문단 모양(없으면 두지 않는다) */
  paraProps?: Array<Record<string, unknown> | null>;
}

function openTable(spec: TableSampleSpec, deco: Record<number, CellDeco> = {}, format: HwpFormat = 'hwp'): { doc: HwpDocument; model: HwpModel } {
  return openTableSample(spec, format, (d) => {
    const t = findTable(d);
    const count = spec.cells.length * Math.max(...spec.cells.map((r) => r.length));
    for (let cell = 0; cell < count; cell++) {
      const w = (JSON.parse(d.getCellProperties(0, t.host, t.control, cell)) as { width: number }).width;
      d.setCellProperties(0, t.host, t.control, cell, JSON.stringify({ width: w, height: ROW_HEIGHT }));
    }
    for (const [key, c] of Object.entries(deco)) {
      const cell = Number(key);
      const lines = c.lines ?? [];
      lines.forEach((line, i) => {
        if (i > 0) d.splitParagraphInCell(0, t.host, t.control, cell, i - 1, d.getCellParagraphLength(0, t.host, t.control, cell, i - 1));
        const len = d.getCellParagraphLength(0, t.host, t.control, cell, i);
        if (len > 0) d.deleteTextInCell(0, t.host, t.control, cell, i, 0, len);
        if (line) d.insertTextInCell(0, t.host, t.control, cell, i, 0, line);
        const props = c.props?.[i];
        if (props && line) d.applyCharFormatInCell(0, t.host, t.control, cell, i, 0, [...line].length, JSON.stringify(props));
        const pp = c.paraProps?.[i];
        if (pp) d.applyParaFormatInCell(0, t.host, t.control, cell, i, JSON.stringify(pp));
      });
    }
  });
}

const BLUE = { textColor: '#0000ff', italic: true };
const GRAY = { textColor: '#999999' };

function paras(model: HwpModel): Array<{ index: number; text: string; row?: number; col?: number }> {
  return model.formFacts().paragraphs.map((p) => ({ index: p.index, text: p.text, ...(p.cell ? { row: p.cell.row, col: p.cell.col } : {}) }));
}

/** 표 칸 [행, 열](0부터) 의 문단 번호들. 문단 사실의 행·열은 1부터 센다. */
function cellParas(model: HwpModel, row: number, col: number): number[] {
  return paras(model)
    .filter((p) => p.row === row + 1 && p.col === col + 1)
    .map((p) => p.index);
}

function bodyPara(model: HwpModel, text: string): number {
  const p = paras(model).find((x) => x.text === text && x.row === undefined);
  if (!p) throw new Error(`문단을 찾지 못했다: ${text}`);
  return p.index;
}

let seq = 0;
function field(kind: FormField['kind'], paragraphs: number[], current: string, extra: Partial<FormField> = {}): FormField {
  seq++;
  return { id: `f${seq}`, kind, label: '', current, paragraphs, guides: [], ...extra };
}

const fill = (f: FormField, text: string, removeGuide = false): FieldFill => ({ field: f, text, removeGuide });

function ok(r: FillResult): { results: FillOne[]; shifts: Array<{ from: number; delta: number }> } {
  if (!r.ok) throw new Error(`묶음 실패: ${r.message}`);
  return r;
}

function done(one: FillOne | undefined): { paragraphs: number[]; undo: FillUndo } {
  if (!one || !one.ok) throw new Error(`실패: ${one && !one.ok ? `${one.reason} ${one.message}` : '결과 없음'}`);
  return one;
}

/** 글자 하나의 색·기울임·글자 모양 번호 */
function charAt(model: HwpModel, index: number, off: number): { color: string; italic: boolean; id: number } {
  const c = (model as unknown as { charProps(slot: unknown, off: number): { textColor?: string; italic?: boolean; charShapeId: number } }).charProps(
    (model as unknown as { slotList(): unknown[] }).slotList()[index],
    off,
  );
  return { color: (c.textColor ?? '#000000').toLowerCase(), italic: Boolean(c.italic), id: c.charShapeId };
}

/** 같은 문서를 새로 읽은 모델과 문단 칸 목록·글·글자 모양·문단 모양이 같다 */
function expectConsistent(model: HwpModel, doc: HwpDocument, format: HwpFormat = 'hwp'): void {
  const fresh = new HwpModel(doc, format);
  expect(model.shapeDump()).toEqual(fresh.shapeDump());
  expect(model.formFacts().paragraphs.map((p) => [p.index, p.cell?.row, p.cell?.col, p.cell?.table])).toEqual(
    fresh.formFacts().paragraphs.map((p) => [p.index, p.cell?.row, p.cell?.col, p.cell?.table]),
  );
}

/** 저장했다 다시 연 모델 */
function reopen(model: HwpModel, format: HwpFormat): HwpModel {
  const out = model.exportBytes();
  expect(out.lossCount).toBe(0);
  const Doc = loadNodeCore();
  return new HwpModel(new Doc(new Uint8Array(out.bytes)), format);
}

describe('양식 채우기: 빈 칸', () => {
  const spec: TableSampleSpec = { before: ['□ 일반 현황'], cells: [['성명', ''], ['연락처', '']], after: ['끝'] };

  it('빈 칸에 한 줄을 넣으면 그 문단에 검정으로 들어가고 문단 수는 그대로다', () => {
    const { doc, model } = openTable(spec);
    const before = model.shapeDump();
    const [p] = cellParas(model, 0, 1);
    const r = ok(model.fillForm([fill(field('empty', [p as number], ''), '홍길동')]));
    expect(r.shifts).toEqual([]);
    expect(done(r.results[0]).paragraphs).toEqual([p]);
    expect(model.shapeDump()).toHaveLength(before.length);
    expect(paras(model).find((x) => x.index === p)?.text).toBe('홍길동');
    for (let k = 0; k < 3; k++) expect(charAt(model, p as number, k)).toMatchObject({ color: '#000000', italic: false });
    expectConsistent(model, doc);
  });

  it('여러 줄이면 문단을 늘리고, 늘린 문단은 앞 문단의 문단 모양을 잇고, 뒤 번호가 밀린 것을 알린다', () => {
    const { doc, model } = openTable(spec);
    const [p] = cellParas(model, 0, 1);
    const tail = bodyPara(model, '끝');
    const r = ok(model.fillForm([fill(field('empty', [p as number], ''), '첫째\n둘째\r\n셋째')]));
    expect(r.shifts).toEqual([{ from: (p as number) + 1, delta: 2 }]);
    expect(done(r.results[0]).paragraphs).toEqual([p, (p as number) + 1, (p as number) + 2]);
    expect(cellParas(model, 0, 1).map((i) => paras(model).find((x) => x.index === i)?.text)).toEqual(['첫째', '둘째', '셋째']);
    expect(bodyPara(model, '끝')).toBe(tail + 2);
    const dump = model.shapeDump();
    expect(dump[(p as number) + 1]?.para).toBe(dump[p as number]?.para);
    expect(dump[(p as number) + 2]?.chars[0]).toBe(dump[p as number]?.chars[0]);
    expectConsistent(model, doc);
  });

  it('탭은 넣고, 다른 제어 문자가 든 글과 빈 글은 넣지 않는다', () => {
    const { model } = openTable(spec);
    const [a] = cellParas(model, 0, 1);
    const [b] = cellParas(model, 1, 1);
    const r = ok(model.fillForm([fill(field('empty', [a as number], ''), '가\t나'), fill(field('empty', [b as number], ''), '가\u0007나')]));
    expect(done(r.results[0]).paragraphs).toEqual([a]);
    expect(paras(model).find((x) => x.index === a)?.text).toBe('가\t나');
    expect(r.results[1]).toMatchObject({ ok: false, reason: 'unsupported' });
    const blank = ok(model.fillForm([fill(field('empty', [b as number], ''), '  \n ')]));
    expect(blank.results[0]).toMatchObject({ ok: false, reason: 'failed' });
  });

  it('분석할 때와 글이 다르면 stale 이고 문서를 건드리지 않는다', () => {
    const { model } = openTable(spec);
    const [p] = cellParas(model, 0, 1);
    const name = paras(model).find((x) => x.text === '성명')?.index as number;
    const before = model.shapeDump();
    const r = ok(model.fillForm([fill(field('empty', [name], ''), '홍길동'), fill(field('example', [p as number], '예시'), '값')]));
    expect(r.results.map((x) => (x.ok ? 'ok' : x.reason))).toEqual(['stale', 'stale']);
    expect(model.shapeDump()).toEqual(before);
  });

  it('같은 문단을 가리키는 두 곳은 뒤엣것을 실패로 알리고 앞엣것만 넣는다', () => {
    const { model } = openTable(spec);
    const [p] = cellParas(model, 0, 1);
    const r = ok(model.fillForm([fill(field('empty', [p as number], ''), '앞'), fill(field('empty', [p as number], ''), '뒤')]));
    expect(r.results[0]?.ok).toBe(true);
    expect(r.results[1]).toMatchObject({ ok: false, reason: 'failed' });
    expect(paras(model).find((x) => x.index === p)?.text).toBe('앞');
  });

  it('그림 자리는 unsupported', () => {
    const { model } = openTable(spec);
    const [p] = cellParas(model, 0, 1);
    const r = ok(model.fillForm([fill(field('image', [p as number], ''), '값')]));
    expect(r.results.map((x) => (x.ok ? 'ok' : x.reason))).toEqual(['unsupported']);
  });

  it('표가 든 칸 문단에는 넣지 않는다(unsupported)', () => {
    const { model } = openTable({ before: ['제목'], cells: [['이름', '']], nested: { at: [0, 1], cells: [['안', '']] }, after: ['끝'] });
    const outer = paras(model).filter((x) => x.row === 1 && x.col === 2);
    // 바깥 칸의 첫 문단(안쪽 표가 놓인 문단)
    const host = outer[0]?.index as number;
    const r = ok(model.fillForm([fill(field('empty', [host], ''), '값')]));
    expect(r.results[0]).toMatchObject({ ok: false, reason: 'unsupported' });
  });

  it('표 안의 표 칸에도 넣고 되돌린다', () => {
    const { doc, model } = openTable({ before: ['제목'], cells: [['이름', '']], nested: { at: [0, 1], cells: [['안', '']] }, after: ['끝'] });
    const before = model.shapeDump();
    const inner = model.formFacts().paragraphs.find((p) => p.cell?.depth === 2 && p.text === '' && p.cell.col === 2);
    expect(inner).toBeDefined();
    const r = ok(model.fillForm([fill(field('empty', [inner?.index as number], ''), '하나\n둘')]));
    const one = done(r.results[0]);
    expect(one.paragraphs).toHaveLength(2);
    expectConsistent(model, doc);
    expect(model.undoFill(one.undo)).toEqual({ ok: true, shifts: [{ from: (inner?.index as number) + 2, delta: -1 }] });
    expect(model.shapeDump()).toEqual(before);
    expectConsistent(model, doc);
  });
});

describe('양식 채우기: 예시 글·형식', () => {
  it('예시 글을 바꾸면 남는 예시 문단을 지우고, 넣은 글은 검정·기울임 없이 예시의 글꼴(글자 모양)을 잇는다', () => {
    const { doc, model } = openTable({ before: ['제목'], cells: [['소개', '']], after: ['끝'] }, { 1: { lines: ['OO기술 개발', 'OO제품'], props: [BLUE, BLUE] } });
    const ps = cellParas(model, 0, 1);
    expect(ps).toHaveLength(2);
    const r = ok(model.fillForm([fill(field('example', ps, 'OO기술 개발\nOO제품'), '새 기술 개발')]));
    const one = done(r.results[0]);
    expect(r.shifts).toEqual([{ from: (ps[1] as number) + 1, delta: -1 }]);
    expect(cellParas(model, 0, 1)).toEqual([ps[0]]);
    expect(paras(model).find((x) => x.index === ps[0])?.text).toBe('새 기술 개발');
    for (let k = 0; k < 7; k++) expect(charAt(model, ps[0] as number, k)).toMatchObject({ color: '#000000', italic: false });
    expect(one.paragraphs).toEqual([ps[0]]);
    expectConsistent(model, doc);
  });

  it('예시보다 줄이 많으면 늘린다', () => {
    const { doc, model } = openTable({ before: ['제목'], cells: [['소개', '']], after: ['끝'] }, { 1: { lines: ['OO기술'], props: [BLUE] } });
    const ps = cellParas(model, 0, 1);
    const r = ok(model.fillForm([fill(field('example', ps, 'OO기술'), '가\n나\n다')]));
    expect(done(r.results[0]).paragraphs).toHaveLength(3);
    expect(cellParas(model, 0, 1).map((i) => paras(model).find((x) => x.index === i)?.text)).toEqual(['가', '나', '다']);
    for (const i of cellParas(model, 0, 1)) expect(charAt(model, i, 0)).toMatchObject({ color: '#000000', italic: false });
    expectConsistent(model, doc);
  });

  it('"검정 이름 + 회색 값" 줄은 keep 을 남기고 회색 값만 바꾼다', () => {
    const line = '  2. 교부신청액 : 금4,000,000원';
    const { doc, model } = openSample(['□ 신청 내용', line, '끝'], 'hwp', (d) => d.applyCharFormat(0, 1, 13, [...line].length, JSON.stringify(GRAY)));
    const p = bodyPara(model, line);
    const keepId = charAt(model, p, 2).id;
    const r = ok(model.fillForm([fill(field('example', [p], line.trim(), { keep: '2. 교부신청액 : ' }), '금5,000,000원')]));
    done(r.results[0]);
    expect(paras(model).find((x) => x.index === p)?.text).toBe('  2. 교부신청액 : 금5,000,000원');
    expect(charAt(model, p, 2).id).toBe(keepId);
    for (let k = 13; k < 23; k++) expect(charAt(model, p, k)).toMatchObject({ color: '#000000', italic: false });
    expectConsistent(model, doc);
  });

  it('검정으로 바꾸는 글자의 크기가 섞여 있어도 글자마다 크기를 지키고, 앞 공백은 남긴다', () => {
    const line = '  주소 :  (도로명 주소 기재)';
    const { doc, model } = openSample(['제목', line, '끝'], 'hwp', (d) => {
      d.applyCharFormat(0, 1, 0, 9, JSON.stringify({ fontSize: 1500 }));
      d.applyCharFormat(0, 1, 7, 9, JSON.stringify(GRAY));
      d.applyCharFormat(0, 1, 9, [...line].length, JSON.stringify({ ...GRAY, fontSize: 1000 }));
    });
    const p = bodyPara(model, line);
    const size = (k: number): number => (model as unknown as { charProps(s: unknown, o: number): { fontSize: number } }).charProps((model as unknown as { slotList(): unknown[] }).slotList()[p], k).fontSize;
    const sizes = [...line].map((_, k) => size(k));
    ok(model.fillForm([fill(field('format', [p], line.trim()), `${line.trim()} 서울시`)]));
    expect(paras(model).find((x) => x.index === p)?.text).toBe(`${line} 서울시`);
    expect([...line].map((_, k) => size(k))).toEqual(sizes);
    for (let k = 7; k < [...line].length + 4; k++) expect(charAt(model, p, k)).toMatchObject({ color: '#000000', italic: false });
    expect(size([...line].length + 1)).toBe(1000);
    expectConsistent(model, doc);
  });

  it('글머리가 붙은 예시는 글머리를 줄마다 남기고, 글머리까지 검정으로 바꾼다', () => {
    const line = ' ㅇ (예) OO 항목 삭제';
    const { doc, model } = openSample(['□ 주요 변경사항', line, '끝'], 'hwp', (d) => d.applyCharFormat(0, 1, 0, [...line].length, JSON.stringify(BLUE)));
    const f = analyzeForm(model.formFacts()).fields[0] as FormField;
    expect(f).toMatchObject({ kind: 'example', keep: 'ㅇ ' });
    const r = ok(model.fillForm([fill(f, '생년월일 칸 삭제\n쉬운 말로 변경')]));
    const at = done(r.results[0]).paragraphs;
    expect(at.map((i) => paras(model).find((x) => x.index === i)?.text)).toEqual([' ㅇ 생년월일 칸 삭제', ' ㅇ 쉬운 말로 변경']);
    for (const i of at) for (let k = 1; k < 8; k++) expect(charAt(model, i, k)).toMatchObject({ color: '#000000', italic: false });
    expectConsistent(model, doc);
  });

  it('동그라미를 띄어 쓴 이름과 여러 줄 예시에는 글머리를 남기지 않는다', () => {
    const { model } = openTable({ before: ['제목'], cells: [['단체장', ''], ['일정', '']], after: ['끝'] }, { 1: { lines: ['○ ○ ○'], props: [BLUE] }, 3: { lines: ['- OO 조사', '- OO 분석'], props: [BLUE, BLUE] } });
    const fields = analyzeForm(model.formFacts()).fields;
    expect(fields.map((f) => [f.kind, f.keep])).toEqual([['example', undefined], ['example', undefined]]);
  });

  it('늘린 줄은 예시의 앞 공백(들여쓰기)을 잇는다', () => {
    const { doc, model } = openSample(['제목', '   OO기술 개발', '끝'], 'hwp', (d) => d.applyCharFormat(0, 1, 0, 10, JSON.stringify(BLUE)));
    const p = bodyPara(model, '   OO기술 개발');
    const r = ok(model.fillForm([fill(field('example', [p], 'OO기술 개발'), '가\n나')]));
    expect(done(r.results[0]).paragraphs.map((i) => paras(model).find((x) => x.index === i)?.text)).toEqual(['   가', '   나']);
    expectConsistent(model, doc);
  });

  it('keep 이 지금 글의 앞과 다르면 stale', () => {
    const { model } = openSample(['제목', ' ◦ ', '끝']);
    const p = bodyPara(model, ' ◦ ');
    const r = ok(model.fillForm([fill(field('bullet', [p], '◦', { keep: '- ' }), '값')]));
    expect(r.results[0]).toMatchObject({ ok: false, reason: 'stale' });
  });

  it('형식 줄은 바뀌지 않은 앞뒤 글을 건드리지 않는다', () => {
    const { doc, model } = openSample(['제목', '가. 주관기관명: (역할: )', '끝'], 'hwp', (d) => d.applyCharFormat(0, 1, 0, 2, JSON.stringify({ bold: true })));
    const p = bodyPara(model, '가. 주관기관명: (역할: )');
    const bold = charAt(model, p, 0).id;
    const plain = charAt(model, p, 5).id;
    ok(model.fillForm([fill(field('format', [p], '가. 주관기관명: (역할: )'), '가. 주관기관명: 한국대학교 (역할: 주관)')]));
    expect(paras(model).find((x) => x.index === p)?.text).toBe('가. 주관기관명: 한국대학교 (역할: 주관)');
    expect(charAt(model, p, 0).id).toBe(bold);
    expect(charAt(model, p, 10).id).toBe(plain);
    expectConsistent(model, doc);
  });
});

describe('양식 채우기: 글머리·서술형', () => {
  it('글머리 줄은 줄마다 글머리를 붙이고, 공백이 없는 글머리 뒤에는 공백을 하나 넣는다', () => {
    const { doc, model } = openSample(['1. 추진 내용', ' ◦ ', '2. 기대 효과', 'ㅇ', '끝']);
    const a = bodyPara(model, ' ◦ ');
    const b = bodyPara(model, 'ㅇ');
    const r = ok(model.fillForm([fill(field('bullet', [a], '◦', { keep: '◦ ' }), '가\n나'), fill(field('bullet', [b], 'ㅇ', { keep: 'ㅇ' }), '다')]));
    expect(done(r.results[0]).paragraphs).toEqual([a, a + 1]);
    expect(done(r.results[1]).paragraphs).toEqual([b + 1]);
    expect(paras(model).map((x) => x.text)).toEqual(['1. 추진 내용', ' ◦ 가', ' ◦ 나', '2. 기대 효과', 'ㅇ 다', '끝']);
    expect(charAt(model, a + 1, 1).id).toBe(charAt(model, a, 1).id);
    expectConsistent(model, doc);
  });

  it('남는 글머리 줄은 그대로 둔다', () => {
    const { model } = openSample(['제목', ' - ', ' - ', '끝']);
    const a = bodyPara(model, ' - ');
    ok(model.fillForm([fill(field('bullet', [a, a + 1], '-\n-', { keep: '- ' }), '하나')]));
    expect(paras(model).map((x) => x.text)).toEqual(['제목', ' - 하나', ' - ', '끝']);
  });

  it('서술형 자리는 빈 문단부터 채우고 모자라면 늘리며, 남는 빈 문단은 둔다', () => {
    const { doc, model } = openSample(['1. 사업 개요', '', '', '2. 추진 계획', '', '']);
    const first = 1;
    const second = 4;
    const r = ok(model.fillForm([fill(field('narrative', [first, first + 1], ''), '가\n나\n다'), fill(field('narrative', [second, second + 1], ''), '라')]));
    expect(done(r.results[0]).paragraphs).toEqual([1, 2, 3]);
    expect(done(r.results[1]).paragraphs).toEqual([5]);
    expect(paras(model).map((x) => x.text)).toEqual(['1. 사업 개요', '가', '나', '다', '2. 추진 계획', '라', '']);
    expectConsistent(model, doc);
  });

  it('구역 설정이 든 첫 본문 문단에는 넣지 않는다', () => {
    const { model } = openSample(['', '끝']);
    const r = ok(model.fillForm([fill(field('narrative', [0], ''), '값')]));
    expect(r.results[0]).toMatchObject({ ok: false, reason: 'unsupported' });
  });
});

describe('양식 채우기: 고르는 칸', () => {
  const pick = (f: FormField, choices: Record<number, string>): FieldFill => ({ field: f, text: '', choices, removeGuide: false });
  const texts = (model: HwpModel, row: number): string[] => cellParas(model, row, 1).map((i) => paras(model)[i]?.text ?? '');
  /** 글자마다 모양 번호 */
  const ids = (model: HwpModel, index: number): number[] => [...(paras(model)[index]?.text ?? '')].map((_, k) => charAt(model, index, k).id);

  for (const format of ['hwp', 'hwpx'] as const) {
    it(`${format}: 네모·네모 괄호·둥근 괄호에 표시하고, 저장해도 남고, 되돌리면 처음과 같다`, () => {
      const { doc, model } = openTable(
        { before: ['제목'], cells: [['동의', '□ 동의      □ 동의하지 않음'], ['단계', '기초[  ] 응용[  ]'], ['성숙도', 'x']], after: ['끝'] },
        { 5: { lines: ['착수시점 기준(   )  ', '종료시점 목표(   ) '] } },
        format,
      );
      const original = model.shapeDump();
      const fields = analyzeForm(model.formFacts()).fields;
      expect(fields.map((f) => f.kind)).toEqual(['check', 'check', 'check']);
      const r = ok(model.fillForm([pick(fields[0] as FormField, { 1: '■' }), pick(fields[1] as FormField, { 0: '√', 1: '√' }), pick(fields[2] as FormField, { 1: '7' })]));
      const undos = r.results.map((x) => done(x).undo);
      expect(r.shifts).toEqual([]);
      const again = reopen(model, format);
      expect([0, 1, 2].map((row) => texts(again, row))).toEqual([['□ 동의      ■ 동의하지 않음'], ['기초[√] 응용[√]'], ['착수시점 기준(   )  ', '종료시점 목표(7) ']]);
      expect(again.shapeDump()).toEqual(model.shapeDump());
      expectConsistent(model, doc, format);
      for (const k of [1, 2, 0]) expect(model.undoFill(undos[k] as FillUndo).ok).toBe(true);
      expect(model.shapeDump()).toEqual(original);
      expect(reopen(model, format).shapeDump()).toEqual(original);
    });
  }

  it('표시한 글자는 검정이고, 표시 사이에 있는 글의 모양은 그대로다', () => {
    const { model } = openTable({ cells: [['분야', 'x']] }, { 1: { lines: ['□ 가나 □ 다라 □ 마바'], props: [BLUE] } });
    const [p] = cellParas(model, 0, 1) as [number];
    const before = ids(model, p);
    const f = field('check', [p], '□ 가나 □ 다라 □ 마바');
    done(ok(model.fillForm([pick(f, { 0: '■', 2: '■' })])).results[0]);
    expect(paras(model)[p]?.text).toBe('■ 가나 □ 다라 ■ 마바');
    for (const k of [0, 10]) expect(charAt(model, p, k)).toMatchObject({ color: '#000000', italic: false });
    const after = ids(model, p);
    expect(after.filter((_, k) => k !== 0 && k !== 10)).toEqual(before.filter((_, k) => k !== 0 && k !== 10));
  });

  it('이미 표시된 보기의 표시를 지우고 다른 보기로 옮긴다', () => {
    const { model } = openTable({ cells: [['기간', '□ 1년 ☑ 3년 □ 5년']] });
    const f = analyzeForm(model.formFacts()).fields[0] as FormField;
    expect(f).toMatchObject({ kind: 'check', mark: '☑' });
    done(ok(model.fillForm([pick(f, { 0: '☑', 1: '' })])).results[0]);
    expect(texts(model, 0)).toEqual(['☑ 1년 □ 3년 □ 5년']);
  });

  it('새로 고른 것이 없거나 글이 달라졌거나 여러 줄이면 넣지 않고 문서를 건드리지 않는다', () => {
    const { model } = openTable({ cells: [['동의', '□ 예 □ 아니오 □ 기타(    )']] });
    const before = model.shapeDump();
    const [p] = cellParas(model, 0, 1) as [number];
    const f = field('check', [p], '□ 예 □ 아니오 □ 기타(    )');
    const reason = (x: FieldFill): string => {
      const one = ok(model.fillForm([x])).results[0];
      return !one || one.ok ? 'ok' : one.reason;
    };
    expect(reason(pick(f, {}))).toBe('failed');
    expect(reason(pick(f, { 0: '', 9: '■' }))).toBe('failed');
    expect(reason(pick({ ...f, current: '□ 예 □ 아니요' }, { 0: '■' }))).toBe('stale');
    expect(reason(pick(f, { 3: '가\n나' }))).toBe('unsupported');
    expect(model.shapeDump()).toEqual(before);
  });
});

describe('양식 채우기: 작성요령 지우기', () => {
  const guideSpec: TableSampleSpec = { before: ['제목'], cells: [['연락처', '']], after: ['끝'] };

  it('빈 문단 앞의 작성요령(칸의 첫 문단)을 지우면 다음 문단이 그 자리로 오고 문단 모양을 지킨다', () => {
    const { doc, model } = openTable(guideSpec, { 1: { lines: ['※ 휴대전화 번호', ''], props: [BLUE, null], paraProps: [null, { alignment: 'right' }] } });
    const [g, p] = cellParas(model, 0, 1) as [number, number];
    const paraShape = model.shapeDump()[p]?.para;
    expect(paraShape).not.toBe(model.shapeDump()[g]?.para);
    const before = model.shapeDump();
    const r = ok(model.fillForm([fill(field('empty', [p], '', { cellGuides: [g] }), '010', true)]));
    const one = done(r.results[0]);
    expect(cellParas(model, 0, 1)).toEqual([g]);
    expect(paras(model).find((x) => x.index === g)?.text).toBe('010');
    expect(model.shapeDump()[g]?.para).toBe(paraShape);
    expect(one.paragraphs).toEqual([g]);
    expectConsistent(model, doc);
    expect(model.undoFill(one.undo).ok).toBe(true);
    expect(model.shapeDump()).toEqual(before);
    expectConsistent(model, doc);
  });

  it('removeGuide 가 아니면 작성요령을 둔다', () => {
    const { model } = openTable(guideSpec, { 1: { lines: ['※ 휴대전화 번호', ''], props: [BLUE, null] } });
    const [g, p] = cellParas(model, 0, 1) as [number, number];
    ok(model.fillForm([fill(field('empty', [p], '', { cellGuides: [g] }), '010')]));
    expect(cellParas(model, 0, 1).map((i) => paras(model).find((x) => x.index === i)?.text)).toEqual(['※ 휴대전화 번호', '010']);
  });

  it('작성요령만 든 칸: 지우라고 하면 그 글을 값으로 바꾸고, 아니면 뒤에 문단을 늘려 넣는다', () => {
    const deco = { 1: { lines: ['※ 번호를 적습니다'], props: [BLUE] } };
    {
      const { doc, model } = openTable(guideSpec, deco);
      const [g] = cellParas(model, 0, 1) as [number];
      const r = ok(model.fillForm([fill(field('empty', [g], '', { cellGuides: [g] }), '010', true)]));
      expect(done(r.results[0]).paragraphs).toEqual([g]);
      expect(paras(model).find((x) => x.index === g)?.text).toBe('010');
      expect(charAt(model, g, 0)).toMatchObject({ color: '#000000', italic: false });
      expectConsistent(model, doc);
    }
    {
      const { doc, model } = openTable(guideSpec, deco);
      const [g] = cellParas(model, 0, 1) as [number];
      const before = model.shapeDump();
      const r = ok(model.fillForm([fill(field('empty', [g], '', { cellGuides: [g] }), '010')]));
      const one = done(r.results[0]);
      expect(one.paragraphs).toEqual([g + 1]);
      expect(cellParas(model, 0, 1).map((i) => paras(model).find((x) => x.index === i)?.text)).toEqual(['※ 번호를 적습니다', '010']);
      expect(charAt(model, g + 1, 0)).toMatchObject({ color: '#000000', italic: false });
      expectConsistent(model, doc);
      expect(model.undoFill(one.undo).ok).toBe(true);
      expect(model.shapeDump()).toEqual(before);
    }
  });
});

describe('양식 채우기 되돌리기', () => {
  const spec: TableSampleSpec = { before: ['제목'], cells: [['가', ''], ['나', ''], ['다', '']], after: ['끝'] };
  const deco = { 3: { lines: ['OO기술', 'OO제품'], props: [BLUE, BLUE] } };

  it('여러 번 나눠 넣은 것을 섞인 순서로 되돌려도(rebaseUndo) 처음과 같아진다', () => {
    const { doc, model } = openTable(spec, deco);
    const original = model.shapeDump();
    const a = cellParas(model, 0, 1);
    const b = cellParas(model, 1, 1);
    const c = cellParas(model, 2, 1);
    let undos: FillUndo[] = [];
    const take = (r: FillResult): void => {
      const x = ok(r);
      undos = undos.map((u) => rebaseUndo(u, x.shifts));
      for (const one of x.results) undos.push(done(one).undo);
    };
    take(model.fillForm([fill(field('empty', c, ''), '셋\n넷')]));
    take(model.fillForm([fill(field('empty', a, ''), '하나\n둘\n셋')]));
    const nowB = cellParas(model, 1, 1);
    take(model.fillForm([fill(field('example', nowB, 'OO기술\nOO제품'), '바꾼 값')]));
    expect(b).toHaveLength(2);
    expectConsistent(model, doc);
    for (const k of [1, 2, 0]) {
      const u = undos[k] as FillUndo;
      const r = model.undoFill(u);
      if (!r.ok) throw new Error(r.message);
      undos = undos.map((x) => rebaseUndo(x, r.shifts));
      expectConsistent(model, doc);
    }
    expect(model.shapeDump()).toEqual(original);
  });

  it('넣은 뒤 그 칸의 글이 바뀌었으면 stale 이고 문서를 건드리지 않는다', () => {
    const { doc, model } = openTable(spec, deco);
    const a = cellParas(model, 0, 1);
    const one = done(ok(model.fillForm([fill(field('empty', a, ''), '하나')])).results[0]);
    const t = findTable(doc);
    doc.insertTextInCell(0, t.host, t.control, 1, 0, 0, '바뀜 ');
    const fresh = new HwpModel(doc, 'hwp');
    const before = fresh.shapeDump();
    expect(fresh.undoFill(one.undo)).toMatchObject({ ok: false, reason: 'stale' });
    expect(fresh.shapeDump()).toEqual(before);
  });

  it('같은 글이 든 이웃 칸을 되돌리지 않는다', () => {
    const { model } = openTable(spec, deco);
    const a = cellParas(model, 0, 1);
    const c = cellParas(model, 2, 1);
    const r = ok(model.fillForm([fill(field('empty', a, ''), '같은 값'), fill(field('empty', c, ''), '같은 값')]));
    const ua = done(r.results[0]).undo;
    const uc = done(r.results[1]).undo;
    const before = model.shapeDump();
    // 칸 [0,1] 의 되돌리기 기록을 칸 [2,1] 의 번호로 잘못 옮긴 경우
    expect(model.undoFill({ ...ua, paragraphs: uc.paragraphs })).toMatchObject({ ok: false, reason: 'stale' });
    expect(model.shapeDump()).toEqual(before);
  });

  it('그 앞에 표가 생겨 자리가 달라졌으면 같은 글이어도 되돌리지 않는다', () => {
    const { doc, model } = openSample(['제목', '', '사이', '', '끝']);
    const one = done(ok(model.fillForm([fill(field('narrative', [3], ''), '값')])).results[0]);
    const other = done(ok(model.fillForm([fill(field('narrative', [1], ''), '값')])).results[0]);
    expect(other.paragraphs).toEqual([1]);
    // 사용자가 "사이" 문단에 표를 넣었다(그 뒤 문단의 컨트롤 문단 수가 달라진다)
    doc.createTable(0, 2, 0, 1, 1);
    const fresh = new HwpModel(doc, 'hwp');
    const before = fresh.shapeDump();
    const moved = fresh.formFacts().paragraphs.find((p) => p.text === '값' && p.index > 1 && !p.cell)?.index as number;
    expect(fresh.undoFill({ ...one.undo, paragraphs: [moved] })).toMatchObject({ ok: false, reason: 'stale' });
    expect(fresh.shapeDump()).toEqual(before);
  });

  it('되돌리기 정보를 읽을 수 없으면 failed', () => {
    const { model } = openTable(spec);
    expect(model.undoFill({ paragraphs: [1], data: { v: 9 } })).toMatchObject({ ok: false, reason: 'failed' });
  });
});

describe('양식 채우기: 저장하고 다시 열기', () => {
  for (const format of ['hwp', 'hwpx'] as const) {
    it(`${format}: 넣은 글·색·글자 모양이 다시 연 문서에 남고, 되돌린 문서는 처음과 같다`, () => {
      const { doc, model } = openTable(
        { before: ['제목', ' ◦ '], cells: [['성명', ''], ['소개', '']], after: ['끝'] },
        { 3: { lines: ['OO기술', 'OO제품'], props: [BLUE, BLUE] } },
        format,
      );
      const original = model.shapeDump();
      const bullet = bodyPara(model, ' ◦ ');
      const r = ok(
        model.fillForm([
          fill(field('bullet', [bullet], '◦', { keep: '◦ ' }), '첫째\n둘째'),
          fill(field('empty', cellParas(model, 0, 1), ''), '홍길동\n김철수'),
          fill(field('example', cellParas(model, 1, 1), 'OO기술\nOO제품'), '새 값'),
        ]),
      );
      expect(r.results.every((x) => x.ok)).toBe(true);
      expectConsistent(model, doc, format);
      const again = reopen(model, format);
      expect(again.shapeDump()).toEqual(model.shapeDump());
      const texts = paras(again).map((x) => x.text);
      expect(texts).toEqual(expect.arrayContaining([' ◦ 첫째', ' ◦ 둘째', '홍길동', '김철수', '새 값']));
      const valueAt = paras(again).find((x) => x.text === '새 값')?.index as number;
      expect(charAt(again, valueAt, 0)).toMatchObject({ color: '#000000', italic: false });
      let undos = r.results.map((x) => done(x).undo);
      for (const k of [0, 2, 1]) {
        const back = model.undoFill(undos[k] as FillUndo);
        if (!back.ok) throw new Error(back.message);
        undos = undos.map((u) => rebaseUndo(u, back.shifts));
      }
      expect(model.shapeDump()).toEqual(original);
      expect(reopen(model, format).shapeDump()).toEqual(original);
    });
  }
});

describe('양식 채우기: 양식 분석 결과로', () => {
  it('분석한 칸에 넣고 되돌린다(글머리의 keep 과 같은 칸 작성요령)', () => {
    const { doc, model } = openSample(['1. 추진 내용', ' ◦ ', '끝']);
    const a = analyzeForm(model.formFacts());
    const f = a.fields.find((x) => x.kind === 'bullet');
    expect(f?.keep).toBe('◦ ');
    const before = model.shapeDump();
    const r = ok(model.fillForm([fill(f as FormField, '가\n나')]));
    expect(paras(model).map((x) => x.text)).toEqual(['1. 추진 내용', ' ◦ 가', ' ◦ 나', '끝']);
    expect(model.undoFill(done(r.results[0]).undo).ok).toBe(true);
    expect(model.shapeDump()).toEqual(before);
    expectConsistent(model, doc);
  });

  it('같은 칸 안의 작성요령 문단 번호(cellGuides)를 알려 주고, 그것을 지우며 넣는다', () => {
    const { doc, model } = openTable(
      { before: ['□ 신청인 정보'], cells: [['연락처', '']], after: ['끝'] },
      { 1: { lines: ['※ 휴대전화 번호를 적습니다', ''], props: [BLUE, null] } },
    );
    const a = analyzeForm(model.formFacts());
    const [g, p] = cellParas(model, 0, 1) as [number, number];
    const f = a.fields.find((x) => x.paragraphs.includes(p));
    expect(f?.cellGuides).toEqual([g]);
    expect(a.fields.filter((x) => x.cellGuides).length).toBe(1);
    const r = ok(model.fillForm([fill(f as FormField, '010-0000-0000', true)]));
    done(r.results[0]);
    expect(cellParas(model, 0, 1).map((i) => paras(model).find((x) => x.index === i)?.text)).toEqual(['010-0000-0000']);
    expectConsistent(model, doc);
  });
});
