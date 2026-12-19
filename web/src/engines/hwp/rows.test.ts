// @vitest-environment node
// 표의 행 추가(W2 셋째 묶음)의 한글 쪽: 진짜 코어로 표가 든 문서를 만들어 내보냈다 다시 연 뒤, addRow·undoRow 를 부르고 문서를 직접 읽어 본다.
// 넣은 뒤에는 늘 "같은 문서를 새로 읽은 모델"과 문단 칸 목록이 같은지 본다.
import { describe, expect, it } from 'vitest';
import type { HwpDocument } from '@rhwp/core';
import type { FormField } from '@alldoc/shared';
import { analyzeForm } from '../../forms/analyze';
import { rebaseUndo, shiftParagraph, type FillUndo, type RowAddResult, type UndoResult } from '../../forms/fill';
import { HwpModel, type HwpFormat } from './model';
import { loadNodeCore, openTableSample, type TableSampleSpec } from './testing';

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

/** 만들 때 꾸밀 것: 칸 번호(행 × 열 수 + 열, 합치기 전 번호)마다 칸 속성·글자 모양·문단 모양, 그리고 합칠 범위 [시작 행, 시작 열, 끝 행, 끝 열] */
interface Deco {
  cellProps?: Record<number, Record<string, unknown>>;
  charProps?: Record<number, Record<string, unknown>>;
  paraProps?: Record<number, Record<string, unknown>>;
  merges?: Array<[number, number, number, number]>;
}

function openTable(spec: TableSampleSpec, deco: Deco = {}, format: HwpFormat = 'hwp'): { doc: HwpDocument; model: HwpModel } {
  return openTableSample(spec, format, (d) => {
    const t = findTable(d);
    const cols = Math.max(...spec.cells.map((r) => r.length));
    const count = spec.cells.length * cols;
    for (let cell = 0; cell < count; cell++) {
      const w = (
        JSON.parse(d.getCellProperties(0, t.host, t.control, cell)) as {
          width: number;
        }
      ).width;
      d.setCellProperties(0, t.host, t.control, cell, JSON.stringify({ width: w, height: ROW_HEIGHT }));
    }
    for (const [cell, props] of Object.entries(deco.cellProps ?? {})) d.setCellProperties(0, t.host, t.control, Number(cell), JSON.stringify(props));
    for (const [cell, props] of Object.entries(deco.charProps ?? {})) {
      const len = d.getCellParagraphLength(0, t.host, t.control, Number(cell), 0);
      d.applyCharFormatInCell(0, t.host, t.control, Number(cell), 0, 0, len, JSON.stringify(props));
    }
    for (const [cell, props] of Object.entries(deco.paraProps ?? {})) d.applyParaFormatInCell(0, t.host, t.control, Number(cell), 0, JSON.stringify(props));
    for (const m of deco.merges ?? []) d.mergeTableCells(0, t.host, t.control, ...m);
  });
}

interface CellView {
  index: number;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  texts: string[];
  props: Record<string, unknown>;
  para: number;
  char: number;
  align: string;
}

/** 표의 칸들을 코어에서 직접 읽는다 */
function tableView(d: HwpDocument): CellView[] {
  const t = findTable(d);
  const dim = JSON.parse(d.getTableDimensions(0, t.host, t.control)) as {
    cellCount: number;
  };
  const out: CellView[] = [];
  for (let index = 0; index < dim.cellCount; index++) {
    const info = JSON.parse(d.getCellInfo(0, t.host, t.control, index)) as {
      row: number;
      col: number;
      rowSpan: number;
      colSpan: number;
    };
    const texts: string[] = [];
    for (let q = 0; q < d.getCellParagraphCount(0, t.host, t.control, index); q++) {
      texts.push(d.getTextInCell(0, t.host, t.control, index, q, 0, d.getCellParagraphLength(0, t.host, t.control, index, q)));
    }
    const para = JSON.parse(d.getCellParaPropertiesAt(0, t.host, t.control, index, 0)) as { paraShapeId: number; alignment: string };
    const char = JSON.parse(d.getCellCharPropertiesAt(0, t.host, t.control, index, 0, 0)) as { charShapeId: number };
    out.push({
      index,
      row: info.row,
      col: info.col,
      rowSpan: info.rowSpan,
      colSpan: info.colSpan,
      texts,
      props: JSON.parse(d.getCellProperties(0, t.host, t.control, index)) as Record<string, unknown>,
      para: para.paraShapeId,
      char: char.charShapeId,
      align: para.alignment,
    });
  }
  return out;
}

const layout = (v: CellView[]): string[] => v.map((c) => `${c.row},${c.col} ${c.rowSpan}x${c.colSpan}`);
const at = (v: CellView[], row: number, col: number): CellView => {
  const c = v.find((x) => x.row === row && x.col === col);
  if (!c) throw new Error(`칸이 없다: ${row},${col}`);
  return c;
};
/** 칸 속성에서 누름틀 이름을 뺀 것(새 칸과 기준 칸을 견줄 때) */
const looks = (c: CellView): unknown => {
  const { fieldName: _f, ...rest } = c.props;
  return { ...rest, para: c.para, char: c.char, align: c.align };
};

function added(r: RowAddResult): Extract<RowAddResult, { ok: true }> {
  if (!r.ok) throw new Error(`행 추가 실패: ${r.reason} ${r.message}`);
  return r;
}

function undone(r: UndoResult): Extract<UndoResult, { ok: true }> {
  if (!r.ok) throw new Error(`지우기 실패: ${r.reason} ${r.message}`);
  return r;
}

/** 같은 문서를 새로 읽은 모델과 문단 칸 목록·글·모양·표 기록이 같다 */
function expectConsistent(model: HwpModel, doc: HwpDocument, format: HwpFormat = 'hwp'): void {
  const fresh = new HwpModel(doc, format);
  expect(model.shapeDump()).toEqual(fresh.shapeDump());
  expect(model.formFacts()).toEqual(fresh.formFacts());
}

function reopen(model: HwpModel, format: HwpFormat): { doc: HwpDocument; model: HwpModel } {
  const out = model.exportBytes();
  expect(out.lossCount).toBe(0);
  const Doc = loadNodeCore();
  const doc = new Doc(new Uint8Array(out.bytes));
  return { doc, model: new HwpModel(doc, format) };
}

/** 문단 칸 번호 → 글 */
const textOf = (model: HwpModel, index: number): string | undefined => model.formFacts().paragraphs.find((p) => p.index === index)?.text;

/** 표 칸 [행, 열](1부터)의 첫 문단 번호 */
function cellPara(model: HwpModel, row: number, col: number): number {
  const p = model.formFacts().paragraphs.find((x) => x.cell?.row === row && x.cell.col === col && x.cell.depth === 1);
  if (!p) throw new Error(`칸 문단이 없다: ${row},${col}`);
  return p.index;
}

const spec: TableSampleSpec = {
  before: ['□ 사업비'],
  cells: [
    ['구분', '내용', '금액'],
    ['1', '재료비', '100'],
    ['2', '인건비', '200'],
    ['합계', '', '300'],
  ],
  after: ['끝'],
};

describe('표의 행 추가: 넣고 저장하고 지우기', () => {
  for (const format of ['hwp', 'hwpx'] as const) {
    it(`${format}: 넣은 행은 빈 칸이고, 저장해 다시 열어도 같고, 지우면 처음과 같다`, () => {
      const { doc, model } = openTable(spec, {}, format);
      const dump0 = model.shapeDump();
      const view0 = tableView(doc);
      const r = added(model.addRow({ table: 1, row: 2 }));
      expect(r.row).toBe(3);
      expect(r.paragraphs).toHaveLength(3);
      for (const p of r.paragraphs) expect(textOf(model, p)).toBe('');
      const view = tableView(doc);
      expect(view.filter((c) => c.row === 2).map((c) => c.texts)).toEqual([[''], [''], ['']]);
      expect(at(view, 3, 1).texts).toEqual(['인건비']);
      expectConsistent(model, doc, format);

      const again = reopen(model, format);
      expect(again.model.shapeDump()).toEqual(model.shapeDump());
      expect(tableView(again.doc)).toEqual(view);

      const u = undone(model.undoRow(r.undo));
      expect(u.shifts).toEqual([{ from: (r.paragraphs[0] as number) + 3, delta: -3 }]);
      expect(model.shapeDump()).toEqual(dump0);
      expect(tableView(doc)).toEqual(view0);
      expectConsistent(model, doc, format);
    });
  }

  it('shifts 로 옮긴 번호의 문단은 넣기 전과 같은 글이다', () => {
    const { model } = openTable(spec);
    const before = model.formFacts().paragraphs.map((p) => [p.index, p.text] as const);
    const r = added(model.addRow({ table: 1, row: 2 }));
    expect(r.shifts).toEqual([{ from: r.paragraphs[0], delta: 3 }]);
    for (const [i, text] of before) {
      const j = shiftParagraph(i, r.shifts);
      expect(j).not.toBeNull();
      expect(textOf(model, j as number)).toBe(text);
    }
    expect(textOf(model, model.formFacts().paragraphs.length - 1)).toBe('끝');
  });
});

describe('표의 행 추가: 기준 행의 모양을 따른다', () => {
  it('새 칸의 테두리·배경·안 여백·세로 정렬·글자 모양·문단 정렬이 기준 행의 같은 열 칸과 같다', () => {
    const { doc, model } = openTable(spec, {
      cellProps: {
        4: {
          fillType: 'solid',
          fillColor: '#ffff00',
          paddingLeft: 900,
          verticalAlign: 2,
          borderBottom: { type: 1, width: 5, color: '#0000ff' },
        },
      },
      charProps: {
        3: { bold: true, textColor: '#ff0000', fontSize: 1400 },
        4: { italic: true, fontSize: 1200 },
      },
      paraProps: { 3: { alignment: 'center' }, 5: { alignment: 'right' } },
    });
    const ref = tableView(doc).filter((c) => c.row === 1);
    // 꾸민 것이 정말 다르게 들어갔는지(시험이 헛돌지 않게)
    expect(new Set(ref.map((c) => c.props.borderFillId)).size).toBeGreaterThan(1);
    expect(new Set(ref.map((c) => c.char)).size).toBeGreaterThan(1);
    added(model.addRow({ table: 1, row: 2 }));
    const view = tableView(doc);
    for (const c of ref) expect(looks(at(view, 2, c.col))).toEqual(looks(at(view, 1, c.col)));
    expect(at(view, 2, 1).props.fillColor).toBe('#ffff00');
    expect(at(view, 2, 0).align).toBe('center');
    expect(at(view, 2, 2).align).toBe('right');
    expectConsistent(model, doc);
  });

  it('가로로 합친 칸이 있는 행 아래에는 같은 범위를 합친 행을 넣고, 지우면 처음과 같다', () => {
    const { doc, model } = openTable(spec, { merges: [[1, 0, 1, 1]] });
    const view0 = tableView(doc);
    expect(at(view0, 1, 0).colSpan).toBe(2);
    const r = added(model.addRow({ table: 1, row: 2 }));
    expect(r.paragraphs).toHaveLength(2);
    const view = tableView(doc);
    expect(view.filter((c) => c.row === 2).map((c) => [c.col, c.colSpan])).toEqual([
      [0, 2],
      [2, 1],
    ]);
    expect(looks(at(view, 2, 0))).toEqual(looks(at(view, 1, 0)));
    expectConsistent(model, doc);
    undone(model.undoRow(r.undo));
    expect(tableView(doc)).toEqual(view0);
  });

  const tall: TableSampleSpec = {
    cells: [
      ['구분', '내용', '금액'],
      ['인력', '연구원', '100'],
      ['', '보조원', '200'],
      ['장비', '서버', '300'],
      ['합계', '', '600'],
    ],
    after: ['끝'],
  };

  for (const format of ['hwp', 'hwpx'] as const) {
    it(`${format}: 위에서 내려와 기준 행에서 끝나는 세로 병합 칸은 새 행까지 늘고, 글과 높이는 그대로이며, 지우면 처음과 같다`, () => {
      const { doc, model } = openTable(tall, { merges: [[1, 0, 2, 0]] }, format);
      const view0 = tableView(doc);
      const group0 = at(view0, 1, 0);
      expect(group0.rowSpan).toBe(2);
      const r = added(model.addRow({ table: 1, row: 3 }));
      const view = tableView(doc);
      const group = at(view, 1, 0);
      expect(group.rowSpan).toBe(3);
      expect(group.texts).toEqual(group0.texts);
      expect(group.props).toEqual(group0.props);
      expect(view.filter((c) => c.row === 3).map((c) => c.col)).toEqual([1, 2]);
      expect(r.paragraphs).toHaveLength(2);
      expectConsistent(model, doc, format);
      const again = reopen(model, format);
      expect(tableView(again.doc)).toEqual(view);
      expect(again.model.shapeDump()).toEqual(model.shapeDump());
      undone(model.undoRow(r.undo));
      expect(tableView(doc)).toEqual(view0);
      expectConsistent(model, doc, format);
    });
  }

  it('위에서 내려와 기준 행에서 끝나는, 가로로도 합친 칸은 새 행까지 늘고 높이는 그대로이며, 지우면 처음과 같다', () => {
    // 코어 0.9.2 는 이 칸 아래 새 행에 같은 colSpan 의 칸 하나를 만든다(0.8.6 은 낱칸 둘). 어느 쪽이든 합쳐서 한 칸으로 늘린다.
    const { doc, model } = openTable(tall, { merges: [[1, 0, 2, 1]] });
    const view0 = tableView(doc);
    expect([at(view0, 1, 0).rowSpan, at(view0, 1, 0).colSpan]).toEqual([2, 2]);
    const r = added(model.addRow({ table: 1, row: 3 }));
    const view = tableView(doc);
    expect([at(view, 1, 0).rowSpan, at(view, 1, 0).colSpan]).toEqual([3, 2]);
    expect(at(view, 1, 0).props).toEqual(at(view0, 1, 0).props);
    expect(at(view, 1, 0).texts).toEqual(at(view0, 1, 0).texts);
    expect(view.filter((c) => c.row === 3).map((c) => [c.col, c.colSpan])).toEqual([[2, 1]]);
    expect(r.paragraphs).toHaveLength(1);
    expectConsistent(model, doc);
    undone(model.undoRow(r.undo));
    expect(tableView(doc)).toEqual(view0);
    expectConsistent(model, doc);
  });

  it('기준 행을 지나가는 세로 병합 칸은 한 행 늘고, 지우면 처음과 같다', () => {
    const { doc, model } = openTable(tall, { merges: [[1, 0, 3, 0]] });
    const view0 = tableView(doc);
    const r = added(model.addRow({ table: 1, row: 3 }));
    const view = tableView(doc);
    expect(at(view, 1, 0).rowSpan).toBe(4);
    expect(at(view, 1, 0).props).toEqual(at(view0, 1, 0).props);
    expect(view.filter((c) => c.row === 3).map((c) => c.col)).toEqual([1, 2]);
    expectConsistent(model, doc);
    undone(model.undoRow(r.undo));
    expect(tableView(doc)).toEqual(view0);
  });

  it('기준 행에서 시작하는 세로 병합 칸은 한 행 늘고, 지우면 처음과 같다', () => {
    const { doc, model } = openTable(tall, { merges: [[1, 0, 2, 0]] });
    const view0 = tableView(doc);
    const r = added(model.addRow({ table: 1, row: 2 }));
    const view = tableView(doc);
    expect(at(view, 1, 0).rowSpan).toBe(3);
    expect(at(view, 1, 0).props).toEqual(at(view0, 1, 0).props);
    expect(view.filter((c) => c.row === 2).map((c) => c.col)).toEqual([1, 2]);
    expect(at(view, 3, 1).texts).toEqual(['보조원']);
    expectConsistent(model, doc);
    undone(model.undoRow(r.undo));
    expect(tableView(doc)).toEqual(view0);
  });
});

describe('표의 행 추가: 하지 않는 곳과 stale', () => {
  it('표 안의 표에는 넣지 않고(unsupported) 문서는 그대로다', () => {
    const { model } = openTable({
      cells: [
        ['구분', ''],
        ['내용', ''],
      ],
      nested: {
        at: [1, 1],
        cells: [
          ['가', '나'],
          ['', ''],
          ['', ''],
        ],
      },
      after: ['끝'],
    });
    const nested = model.formFacts().tables.find((t) => t.depth === 2);
    expect(nested).toBeDefined();
    const dump = model.shapeDump();
    const r = model.addRow({ table: nested?.number as number, row: 2 });
    expect(r).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(r.ok ? '' : r.message).toContain('표 안의 표');
    expect(model.shapeDump()).toEqual(dump);
  });

  it('없는 표·행은 stale', () => {
    const { model } = openTable(spec);
    expect(model.addRow({ table: 9, row: 1 })).toMatchObject({
      ok: false,
      reason: 'stale',
    });
    expect(model.addRow({ table: 1, row: 5 })).toMatchObject({
      ok: false,
      reason: 'stale',
    });
    expect(model.addRow({ table: 1, row: 0 })).toMatchObject({
      ok: false,
      reason: 'stale',
    });
  });

  it('새 행을 채운 뒤에는 지우지 않고(stale), 채운 것을 되돌리면 지운다', () => {
    const { doc, model } = openTable(spec);
    const view0 = tableView(doc);
    const r = added(model.addRow({ table: 1, row: 2 }));
    const target = r.paragraphs[1] as number;
    const field: FormField = {
      id: 'x',
      kind: 'empty',
      label: '',
      current: '',
      paragraphs: [target],
      guides: [],
    };
    const filled = model.fillForm([{ field, text: '장비비\n둘째 줄', removeGuide: false }]);
    if (!filled.ok) throw new Error(filled.message);
    const one = filled.results[0];
    if (!one?.ok) throw new Error('채우지 못했다');
    const undo = rebaseUndo(r.undo, filled.shifts);
    const dump = model.shapeDump();
    const refused = model.undoRow(undo);
    expect(refused).toMatchObject({ ok: false, reason: 'stale' });
    expect(refused.ok ? '' : refused.message).toContain('새 행에 글이 들어 있어요');
    expect(model.shapeDump()).toEqual(dump);
    const back = model.undoFill(one.undo);
    if (!back.ok) throw new Error(back.message);
    undone(model.undoRow(rebaseUndo(undo, back.shifts)));
    expect(tableView(doc)).toEqual(view0);
    expectConsistent(model, doc);
  });

  it('표가 바뀌었으면(그 행을 문서에서 지움) stale 이고 문서는 그대로다', () => {
    const { doc, model } = openTable(spec);
    const r = added(model.addRow({ table: 1, row: 2 }));
    const t = findTable(doc);
    doc.deleteTableRow(0, t.host, t.control, 2);
    const fresh = new HwpModel(doc, 'hwp');
    const dump = fresh.shapeDump();
    const res = fresh.undoRow(r.undo);
    expect(res.ok).toBe(false);
    expect(fresh.shapeDump()).toEqual(dump);
  });

  it('행의 칸 구성이나 지나가는 병합 칸이 적어 둔 것과 다르면 stale 이고 문서는 그대로다', () => {
    const { model } = openTable(spec, { merges: [[1, 0, 2, 0]] });
    const r = added(model.addRow({ table: 1, row: 2 }));
    const data = r.undo.data as {
      cells: Array<[number, number]>;
      crossing: Array<[number, number]>;
    };
    expect(data.crossing).toEqual([[0, 1]]);
    const dump = model.shapeDump();
    expect(
      model.undoRow({
        ...r.undo,
        data: {
          ...data,
          cells: [
            [1, 1],
            [2, 2],
          ],
        },
      }),
    ).toMatchObject({ ok: false, reason: 'stale' });
    expect(model.undoRow({ ...r.undo, data: { ...data, crossing: [] } })).toMatchObject({ ok: false, reason: 'stale' });
    expect(model.undoRow({ ...r.undo, paragraphs: r.undo.paragraphs.slice(1) })).toMatchObject({ ok: false });
    expect(model.shapeDump()).toEqual(dump);
  });

  it('채우기 되돌리기 정보는 받지 않는다', () => {
    const { model } = openTable(spec);
    const bogus: FillUndo = { paragraphs: [3], data: { v: 1, sec: 0 } };
    expect(model.undoRow(bogus)).toMatchObject({ ok: false, reason: 'failed' });
  });
});

describe('표의 행 추가: 여러 번', () => {
  it('같은 표에 두 번 넣고 rebaseUndo 로 옮겨 섞인 순서로 지우면 처음과 같다', () => {
    const { doc, model } = openTable(spec);
    const view0 = tableView(doc);
    const dump0 = model.shapeDump();
    const a = added(model.addRow({ table: 1, row: 3 }));
    const b = added(model.addRow({ table: 1, row: 2 }));
    // a 는 b 보다 뒤에 있어서 b 를 넣으며 번호가 밀렸다.
    const aUndo = rebaseUndo(a.undo, b.shifts);
    expect(aUndo.paragraphs).toEqual(a.paragraphs.map((p) => p + 3));
    const c = added(model.addRow({ table: 1, row: 1 }));
    let aNow = rebaseUndo(aUndo, c.shifts);
    let cNow = c.undo;
    const bNow = rebaseUndo(b.undo, c.shifts);
    // b(가운데) → c(맨 위) → a(맨 아래)
    const ub = undone(model.undoRow(bNow));
    aNow = rebaseUndo(aNow, ub.shifts);
    cNow = rebaseUndo(cNow, ub.shifts);
    expectConsistent(model, doc);
    const uc = undone(model.undoRow(cNow));
    aNow = rebaseUndo(aNow, uc.shifts);
    undone(model.undoRow(aNow));
    expect(tableView(doc)).toEqual(view0);
    expect(model.shapeDump()).toEqual(dump0);
  });

  it('넣은 행 아래에 또 넣고 위엣것부터 지워도 된다(세로 병합이 걸친 표)', () => {
    const tall: TableSampleSpec = {
      cells: [
        ['구분', '내용', '금액'],
        ['인력', '연구원', '100'],
        ['', '보조원', '200'],
        ['합계', '', '300'],
      ],
      after: ['끝'],
    };
    const { doc, model } = openTable(tall, { merges: [[1, 0, 2, 0]] });
    const view0 = tableView(doc);
    const a = added(model.addRow({ table: 1, row: 3 }));
    const b = added(model.addRow({ table: 1, row: a.row }));
    expect(at(tableView(doc), 1, 0).rowSpan).toBe(4);
    const ua = undone(model.undoRow(rebaseUndo(a.undo, b.shifts)));
    undone(model.undoRow(rebaseUndo(b.undo, ua.shifts)));
    expect(tableView(doc)).toEqual(view0);
    expectConsistent(model, doc);
  });
});

describe('표의 행 추가: 양식 분석', () => {
  it('넣은 뒤 다시 분석하면 새 행의 칸을 채울 곳(되풀이 행)으로 찾는다', () => {
    const form: TableSampleSpec = {
      before: ['□ 참여 인력'],
      cells: [
        ['성명', '소속', '역할'],
        ['', '', ''],
        ['', '', ''],
      ],
      after: ['끝'],
    };
    const { model } = openTable(form);
    const before = analyzeForm(model.formFacts());
    expect(before.fields.filter((f) => f.row?.table === 1).length).toBeGreaterThan(0);
    const r = added(model.addRow({ table: 1, row: 3 }));
    const after = analyzeForm(model.formFacts());
    const found = new Set(after.fields.flatMap((f) => f.paragraphs));
    for (const p of r.paragraphs) expect(found.has(p)).toBe(true);
    expect(after.fields.filter((f) => f.paragraphs.some((p) => r.paragraphs.includes(p))).every((f) => f.row?.row === r.row)).toBe(true);
    expect(cellPara(model, 4, 1)).toBe(r.paragraphs[0]);
  });
});
