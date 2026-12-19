// 표의 행 추가(docs/WORKFLOW.md "W2 셋째 묶음"): 본문에 놓인 표의 한 행(기준 행) 아래에 같은 모양의 빈 행을 넣고, 넣은 행을 지워 되돌린다.
// 화면과의 약속은 web/src/forms/fill.ts(RowAdd·RowAddResult)에 있다.
//
// 넣는 규칙
// - 본문에 바로 놓인 표만 한다. 여기서 쓰는 코어의 행 넣기·지우기·칸 합치기 함수는 (구역, 문단, 컨트롤 번호)로 본문의 표만 가리킨다.
//   표 안의 표·글상자 안의 표는 unsupported 로 알리고 문서를 건드리지 않는다(코어 0.9.2 에는 경로를 받는 함수 …ByPath 가 생겼지만 아직 쓰지 않는다).
// - 칸 나눔: 기준 행을 지나가는 세로 병합 칸(위에서 내려오든 기준 행에서 시작하든)은 한 행 늘어나고,
//   새 행에는 기준 행에서 시작하는 높이 한 행짜리 칸들만 같은 열·같은 colSpan 으로 생긴다.
//   코어(0.8.6·0.9.2 에서 실험으로 확인): 병합 칸의 안쪽(마지막 행이 아닌 행) 아래에 넣으면 rowSpan 을 늘려 주고 칸 높이는 그대로 두지만,
//   위에서 내려와 기준 행에서 끝나는 칸은 늘리지 않고 그 열에 새 칸을 만든다. 그래서 그 칸과 새 칸을 합친다(합치면 코어가 칸 높이를 합친 칸 높이의 합으로 바꾸므로,
//   코어가 스스로 늘릴 때처럼 원래 높이로 되돌린다). 늘어난 세로 병합 칸은 모두 글·칸 속성(높이 포함)·첫 문단 모양이 넣기 전과 같은지 본다.
//   가로로 합친 칸: 0.8.6 은 새 행에 낱칸들로 만들어서 우리가 합쳤지만, 0.9.2 는 기준 행의 가로 병합을 새 행에 그대로 만든다(위에서 내려와 기준 행에서 끝나는
//   가로·세로 병합 칸 아래에도 같은 colSpan 의 칸을 만든다). 그래서 합치지 않고 칸 구성 검사로만 확인한다.
// - 칸 속성·모양: 코어는 새 칸에 칸 크기만 이어 주고 테두리·배경·글자 모양·문단 모양은 기준 행과 다르게 줄 때가 있다(실제 양식에서 확인).
//   그래서 새 칸마다 기준 행의 같은 열 칸에서 칸 속성(크기·안 여백·세로 정렬·글자 방향 등. 누름틀 이름 fieldName 은 옮기지 않는다)과 테두리·배경 번호,
//   첫 문단의 스타일·문단 모양·글자 모양을 옮겨 입힌다. 테두리 번호는 새 테두리 항목을 만들지 않고 이웃 칸도 건드리지 않는 함수(applyCellBorderFillIds)로 입힌다.
// - 새 칸은 모두 빈 문단 하나다.
// - 전부 되거나 전혀 안 된다: 넣은 뒤 표의 칸 구성이 위 규칙과 다르거나, 합친 칸의 글·속성이 바뀌었거나, 옮겨 입힌 것이 기준 칸과 다르면
//   스냅숏으로 문서를 넣기 전으로 돌리고 실패를 알린다.
// - 넣은 뒤에는 모델의 기억(문단 칸 목록·표 기록)을 버리고 문서에서 다시 만든다(host.reset). 새 문단은 그 표의 칸 문단 사이에 끼므로 shifts 로 알린다.
//
// 되돌리기: undo.paragraphs(새 행 칸들의 첫 문단)로 그 행을 찾는다. 모두 같은 본문 표의 같은 행에서 시작하는 칸이어야 하고, 그 행의 칸 구성(열·colSpan)과
//   그 행을 지나가는 세로 병합 칸의 구성이 넣을 때 적어 둔 것과 같아야 하며(다르면 stale), 칸마다 빈 문단 하나이고 개체가 없어야 한다(글이 있으면 stale).
//   그 행을 지운 뒤 칸 구성이 "그 행을 빼고 지나가던 칸을 한 행 줄인 것"과 다르면 스냅숏으로 되돌리고 실패. undo.data 에 문단 칸 번호는 넣지 않는다.
//   코어 0.9.2 의 deleteTableRow 는 지운 행을 지나가던 세로 병합 칸의 높이를 그 행 높이만큼 줄인다(0.8.6 은 그대로 뒀다. 넣을 때는 두 판 모두 늘리지 않아서
//   넣고 지우면 병합 칸이 처음보다 낮아진다). 그래서 지나가던 칸의 높이를 지우기 전 값으로 되돌리고, 칸 속성이 지우기 전과 같은지 본다.
import type { FillFailure, FillUndo, ParagraphShift, RowAdd, RowAddResult, UndoResult } from '../../forms/fill';
import { inBatch, okOf, restore } from './fill';
import type { CellSlot, FillHost, HwpDocLike, Slot } from './model';

const stale = (message: string): FillFailure => ({
  ok: false,
  reason: 'stale',
  message,
});
const unsupported = (message: string): FillFailure => ({
  ok: false,
  reason: 'unsupported',
  message,
});
const failed = (message: string): FillFailure => ({
  ok: false,
  reason: 'failed',
  message,
});

/** 코어 함수가 실패했거나 결과가 기대와 다르다(스냅숏으로 되돌리고 실패로 알린다) */
class RowError extends Error {
  constructor(
    message: string,
    readonly reason: 'unsupported' | 'failed' = 'failed',
  ) {
    super(message);
  }
}

const must = (raw: string, what: string): string => {
  if (!okOf(raw)) throw new RowError(`한글 편집기가 ${what} 못했어요.`);
  return raw;
};

/** 코어가 "그 컨트롤이 없다"고 알리는 오류(fill.ts 와 같다) */
const NO_CONTROL = /범위 초과|out of range/i;

/** 옮겨 입히는 칸 속성. 테두리·배경은 번호(borderFillId)로 따로 입히고, 누름틀 이름(fieldName)은 옮기지 않는다. */
const CELL_KEYS = [
  'width',
  'height',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'paddingBottom',
  'applyInnerMargin',
  'verticalAlign',
  'textDirection',
  'isHeader',
  'cellProtect',
  'editableInForm',
] as const;
/** 새 칸이 기준 칸과 같은지 볼 때 빼는 속성 */
const IGNORED_KEYS = new Set(['fieldName']);

const TABLE_GONE = '문서가 바뀌어 이 표를 찾을 수 없어요. 양식을 다시 분석해 주세요.';
const NESTED = '표 안의 표에는 행을 넣을 수 없어요. 문서에서 직접 넣어 주세요.';
const IN_BOX = '글상자 안의 표에는 행을 넣을 수 없어요. 문서에서 직접 넣어 주세요.';
const MOVED = '그 뒤에 표가 바뀌어서 새 행을 지우지 않았어요. 문서에서 직접 지워 주세요.';
const HAS_TEXT = '새 행에 글이 들어 있어요. 넣은 글을 먼저 되돌리거나 문서에서 지운 뒤 다시 해 주세요.';

// ───────────────────────── 표 읽기 ─────────────────────────

/** 본문에 놓인 표 하나: (구역, 표가 놓인 본문 문단, 그 문단 안 컨트롤 번호) */
interface TableAt {
  sec: number;
  host: number;
  control: number;
}

interface Cell {
  index: number;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

const parse = <T>(raw: string): T => JSON.parse(raw) as T;

function readCells(doc: HwpDocLike, t: TableAt): Cell[] {
  const dim = parse<{ cellCount?: number }>(doc.getTableDimensions(t.sec, t.host, t.control));
  const out: Cell[] = [];
  for (let index = 0; index < (dim.cellCount ?? 0); index++) {
    const c = parse<{
      row: number;
      col: number;
      rowSpan?: number;
      colSpan?: number;
    }>(doc.getCellInfo(t.sec, t.host, t.control, index));
    out.push({
      index,
      row: c.row,
      col: c.col,
      rowSpan: c.rowSpan ?? 1,
      colSpan: c.colSpan ?? 1,
    });
  }
  return out;
}

/** 칸 구성을 견줄 수 있는 글로(칸 번호는 빼고 자리 순서로) */
const layoutKey = (cells: ReadonlyArray<Omit<Cell, 'index'>>): string =>
  cells
    .map((c) => [c.row, c.col, c.rowSpan, c.colSpan])
    .sort((a, b) => (a[0] as number) - (b[0] as number) || (a[1] as number) - (b[1] as number))
    .map((x) => x.join(','))
    .join(';');

/** 행 r 에서 시작하는 칸(열 순서) */
const startingAt = (cells: readonly Cell[], r: number): Cell[] => cells.filter((c) => c.row === r).sort((a, b) => a.col - b.col);
/** 행 r 을 지나가는 칸(그 행보다 위에서 시작해 그 행까지 덮는 칸. 열 순서) */
const crossing = (cells: readonly Cell[], r: number): Cell[] => cells.filter((c) => c.row < r && c.row + c.rowSpan - 1 >= r).sort((a, b) => a.col - b.col);
const pairs = (cells: readonly Cell[]): Array<[number, number]> => cells.map((c) => [c.col, c.colSpan]);
const samePairs = (a: ReadonlyArray<readonly [number, number]>, b: ReadonlyArray<readonly [number, number]>): boolean =>
  a.length === b.length && a.every((x, i) => x[0] === b[i]?.[0] && x[1] === b[i]?.[1]);

type Props = Record<string, unknown>;

function cellProps(doc: HwpDocLike, t: TableAt, cell: number): Props {
  return parse<Props>(doc.getCellProperties(t.sec, t.host, t.control, cell));
}

/** 칸 첫 문단의 스타일·문단 모양·글자 모양 번호(읽지 못한 것은 null) */
interface Shapes {
  style: number | null;
  para: number | null;
  char: number | null;
}

function cellShapes(doc: HwpDocLike, t: TableAt, cell: number): Shapes {
  const read = (f: () => string, key: string): number | null => {
    try {
      const v = (JSON.parse(f()) as Record<string, unknown>)[key];
      return typeof v === 'number' ? v : null;
    } catch {
      return null;
    }
  };
  return {
    style: read(() => doc.getCellStyleAt(t.sec, t.host, t.control, cell, 0), 'id'),
    para: read(() => doc.getCellParaPropertiesAt(t.sec, t.host, t.control, cell, 0), 'paraShapeId'),
    char: read(() => doc.getCellCharPropertiesAt(t.sec, t.host, t.control, cell, 0, 0), 'charShapeId'),
  };
}

/** 칸의 문단들의 글 */
function cellTexts(doc: HwpDocLike, t: TableAt, cell: number): string[] {
  const out: string[] = [];
  const n = doc.getCellParagraphCount(t.sec, t.host, t.control, cell);
  for (let q = 0; q < n; q++) {
    const len = doc.getCellParagraphLength(t.sec, t.host, t.control, cell, q);
    out.push(len > 0 ? doc.getTextInCell(t.sec, t.host, t.control, cell, q, 0, len) : '');
  }
  return out;
}

/** 칸 첫 문단에 컨트롤(표·그림·누름틀 등)이 들었는가. 첫 컨트롤을 표로 읽어 보고 "범위 초과"면 없다(fill.ts 와 같은 방법). */
function cellHasControls(doc: HwpDocLike, t: TableAt, cell: number): boolean {
  const probe = [
    { controlIndex: t.control, cellIndex: cell, cellParaIndex: 0 },
    { controlIndex: 0, cellIndex: 0, cellParaIndex: 0 },
  ];
  try {
    doc.getTableDimensionsByPath(t.sec, t.host, JSON.stringify(probe));
    return true;
  } catch (e) {
    return !NO_CONTROL.test(e instanceof Error ? e.message : String(e));
  }
}

/** 본문 문단 host 앞에 컨트롤이 든 본문 문단이 몇 개인가(표를 다시 찾을 때 같은 표인지 보는 값. 채우기는 컨트롤이 든 문단을 늘리거나 지우지 않는다) */
const anchorOf = (h: FillHost, t: TableAt): number => h.bodyControls(t.sec).slice(0, t.host).filter(Boolean).length;

/** 표 t 의 칸 cells 의 첫 문단이 든 문단 칸 번호(문서 순서). 하나라도 없으면 null */
function slotsOf(slots: readonly Slot[], t: TableAt, cells: ReadonlySet<number>): number[] | null {
  const out: number[] = [];
  slots.forEach((s, i) => {
    if (s.kind !== 'cell' || s.sec !== t.sec || s.host !== t.host || s.path.length !== 1) return;
    const step = s.path[0];
    if (step && step.controlIndex === t.control && step.cellParaIndex === 0 && cells.has(step.cellIndex)) out.push(i);
  });
  return out.length === cells.size ? out : null;
}

/** 문단 칸 번호들(오름차순)에 새 문단이 하나씩 생겼다: 일어난 순서의 shifts */
function insertedShifts(at: readonly number[]): ParagraphShift[] {
  const out: ParagraphShift[] = [];
  for (const p of at) {
    const prev = out[out.length - 1];
    if (prev && prev.from + prev.delta === p) prev.delta++;
    else out.push({ from: p, delta: 1 });
  }
  return out;
}

/** 문단 칸 번호들(오름차순)의 문단이 없어졌다: 뒤에서부터 지운 순서의 shifts(이어진 번호면 하나로) */
function removedShifts(at: readonly number[]): ParagraphShift[] {
  const first = at[0] as number;
  if (at.every((p, i) => p === first + i)) return [{ from: first + at.length, delta: -at.length }];
  return [...at].reverse().map((p) => ({ from: p + 1, delta: -1 }));
}

// ───────────────────────── 되돌리기 기록 ─────────────────────────

/** undo.data 의 모양(JSON 으로 담을 수 있는 값만. 문단 칸 번호는 없다) */
interface RowUndoData {
  v: 1;
  kind: 'row';
  sec: number;
  /** 표가 놓인 본문 문단 앞의, 컨트롤이 든 본문 문단 수 */
  anchor: number;
  control: number;
  /** 새 행에서 시작하는 칸들의 [열, colSpan] */
  cells: Array<[number, number]>;
  /** 새 행을 지나가는 세로 병합 칸들의 [열, colSpan] */
  crossing: Array<[number, number]>;
}

const isPairList = (x: unknown): x is Array<[number, number]> =>
  Array.isArray(x) && x.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number');

function readUndo(data: unknown): RowUndoData | null {
  const d = data as Partial<RowUndoData> | null;
  if (!d || d.v !== 1 || d.kind !== 'row' || typeof d.sec !== 'number' || typeof d.anchor !== 'number' || typeof d.control !== 'number') return null;
  if (!isPairList(d.cells) || !isPairList(d.crossing) || d.cells.length === 0) return null;
  return d as RowUndoData;
}

// ───────────────────────── 넣기 ─────────────────────────

/** 기준 칸에서 옮겨 입힐 것 */
interface Source {
  col: number;
  colSpan: number;
  props: Props;
  shapes: Shapes;
}

/** 새 칸 하나에 기준 칸의 칸 속성·테두리·스타일·문단 모양·글자 모양을 입힌다 */
function dress(doc: HwpDocLike, t: TableAt, cell: number, src: Source): void {
  const now = cellProps(doc, t, cell);
  const sub: Props = {};
  for (const key of CELL_KEYS) if (key in src.props && JSON.stringify(now[key]) !== JSON.stringify(src.props[key])) sub[key] = src.props[key];
  if (Object.keys(sub).length > 0) must(doc.setCellProperties(t.sec, t.host, t.control, cell, JSON.stringify(sub)), '칸 속성을 입히지');
  const bf = src.props.borderFillId;
  if (typeof bf === 'number' && cellProps(doc, t, cell).borderFillId !== bf) {
    must(doc.applyCellBorderFillIds(t.sec, t.host, t.control, JSON.stringify({ cells: [{ cellIdx: cell, id: bf }], zones: [] })), '칸 테두리를 입히지');
  }
  const { style, para, char } = src.shapes;
  let mine = cellShapes(doc, t, cell);
  if (style !== null && mine.style !== style) {
    must(doc.applyCellStyle(t.sec, t.host, t.control, cell, 0, style), '문단 스타일을 입히지');
    mine = cellShapes(doc, t, cell);
  }
  if (para !== null && mine.para !== para) must(doc.setCellParaShapeId(t.sec, t.host, t.control, cell, 0, para), '문단 모양을 입히지');
  if (char !== null && mine.char !== char) {
    // 빈 문단에는 글자 모양을 바로 입힐 수 없어서, 임시 글자를 넣어 모양을 입힌 뒤 지운다(fill.ts 의 Writer.emptyShape 와 같다).
    must(doc.insertTextInCell(t.sec, t.host, t.control, cell, 0, 0, ' '), '글을 넣지');
    must(doc.setCharShapeIdInCell(t.sec, t.host, t.control, cell, 0, 0, 1, char), '글자 모양을 입히지');
    must(doc.deleteTextInCell(t.sec, t.host, t.control, cell, 0, 0, 1), '글을 지우지');
  }
  // 입힌 것이 기준 칸과 같은가
  const got = cellProps(doc, t, cell);
  const diff = Object.keys(src.props).filter((k) => !IGNORED_KEYS.has(k) && JSON.stringify(got[k]) !== JSON.stringify(src.props[k]));
  if (diff.length > 0) throw new RowError(`새 칸의 속성(${diff.join(', ')})을 기준 행과 같게 맞추지 못했어요.`);
  const after = cellShapes(doc, t, cell);
  if ((style !== null && after.style !== style) || (para !== null && after.para !== para) || (char !== null && after.char !== char)) {
    throw new RowError('새 칸의 글자·문단 모양을 기준 행과 같게 맞추지 못했어요.');
  }
}

/** 기준 행 r0(0부터) 아래에 넣은 뒤 기대하는 칸 구성 */
function expectedAfterInsert(cells: readonly Cell[], r0: number): Array<Omit<Cell, 'index'>> {
  const out: Array<Omit<Cell, 'index'>> = [];
  for (const c of cells) {
    if (c.row > r0) out.push({ ...c, row: c.row + 1 });
    else if (c.row + c.rowSpan - 1 >= r0 && !(c.row === r0 && c.rowSpan === 1)) out.push({ ...c, rowSpan: c.rowSpan + 1 });
    else out.push(c);
    if (c.row === r0 && c.rowSpan === 1) out.push({ row: r0 + 1, col: c.col, rowSpan: 1, colSpan: c.colSpan });
  }
  return out;
}

/** 행 n(0부터)을 지운 뒤 기대하는 칸 구성 */
function expectedAfterDelete(cells: readonly Cell[], n: number): Array<Omit<Cell, 'index'>> {
  const out: Array<Omit<Cell, 'index'>> = [];
  for (const c of cells) {
    if (c.row === n) continue;
    if (c.row > n) out.push({ ...c, row: c.row - 1 });
    else if (c.row + c.rowSpan - 1 >= n) out.push({ ...c, rowSpan: c.rowSpan - 1 });
    else out.push(c);
  }
  return out;
}

export function addTableRow(host: FillHost, at: RowAdd): RowAddResult {
  const doc = host.doc;
  const before = host.slots();
  const record = host.tables().find((x) => x.number === at.table);
  if (!record) return stale(TABLE_GONE);
  if (record.inBox) return unsupported(IN_BOX);
  if (record.depth !== 1 || record.tablePath.length !== 1) return unsupported(NESTED);
  const t: TableAt = {
    sec: record.sec,
    host: record.host,
    control: (record.tablePath[0] as { controlIndex: number }).controlIndex,
  };

  let cells: Cell[];
  try {
    cells = readCells(doc, t);
  } catch {
    return stale(TABLE_GONE);
  }
  const rows = cells.reduce((m, c) => Math.max(m, c.row + c.rowSpan), 0);
  const r0 = at.row - 1;
  if (!Number.isInteger(at.row) || r0 < 0 || r0 >= rows) return stale('문서가 바뀌어 이 행을 찾을 수 없어요. 양식을 다시 분석해 주세요.');
  const refCells = startingAt(cells, r0).filter((c) => c.rowSpan === 1);
  if (refCells.length === 0) return unsupported('이 행은 모든 칸이 위아래 칸과 합쳐져 있어서 아래에 행을 넣을 수 없어요. 문서에서 직접 넣어 주세요.');

  // 기준 칸에서 옮겨 입힐 것과, 새 행까지 늘어날 세로 병합 칸(기준 행을 덮는 높이 두 행 이상의 칸)의 지금 모습
  let sources: Source[];
  let spans: Array<{
    cell: Cell;
    props: Props;
    texts: string[];
    shapes: Shapes;
  }>;
  try {
    sources = refCells.map((c) => ({
      col: c.col,
      colSpan: c.colSpan,
      props: cellProps(doc, t, c.index),
      shapes: cellShapes(doc, t, c.index),
    }));
    spans = cells
      .filter((c) => c.rowSpan > 1 && c.row <= r0 && c.row + c.rowSpan - 1 >= r0)
      .map((c) => ({
        cell: c,
        props: cellProps(doc, t, c.index),
        texts: cellTexts(doc, t, c.index),
        shapes: cellShapes(doc, t, c.index),
      }));
  } catch (e) {
    return failed(`표를 읽지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
  }
  const anchor = anchorOf(host, t);
  const expected = layoutKey(expectedAfterInsert(cells, r0));
  const n = r0 + 1;

  return inBatch(doc, (snapshot): RowAddResult => {
    const fail = (e: unknown): FillFailure => {
      const message = e instanceof RowError ? e.message : `한글 편집기에서 행을 넣지 못했어요: ${e instanceof Error ? e.message : String(e)}`;
      const reason = e instanceof RowError ? e.reason : 'failed';
      return restore(host, snapshot) ? { ok: false, reason, message } : failed(`${message} 문서를 원래대로 돌리지 못했어요. 문서를 다시 열어 주세요.`);
    };
    try {
      must(doc.insertTableRow(t.sec, t.host, t.control, r0, true), '행을 넣지');
      // 위에서 내려와 기준 행에서 끝나는 칸은 새 행까지 늘린다(새 행에 생긴 칸과 합친다).
      for (const x of spans) {
        const c = x.cell;
        if (c.row + c.rowSpan - 1 !== r0) continue;
        must(doc.mergeTableCells(t.sec, t.host, t.control, c.row, c.col, n, c.col + c.colSpan - 1), '칸을 합치지');
      }

      const now = readCells(doc, t);
      if (layoutKey(now) !== expected) throw new RowError('넣은 행의 칸 나눔이 기준 행과 달라서 넣지 않았어요. 문서에서 직접 넣어 주세요.', 'unsupported');
      // 늘어난 세로 병합 칸은 높이를 넣기 전 값으로 두고(합치면 코어가 높이를 합으로 바꾼다), 글·칸 속성·첫 문단 모양이 넣기 전과 같은지 본다.
      for (const x of spans) {
        const grown = now.find((y) => y.row === x.cell.row && y.col === x.cell.col);
        if (!grown) throw new RowError('합친 칸을 찾지 못했어요.');
        if (cellProps(doc, t, grown.index).height !== x.props.height) {
          must(doc.setCellProperties(t.sec, t.host, t.control, grown.index, JSON.stringify({ height: x.props.height })), '칸 높이를 되돌리지');
        }
        const props = cellProps(doc, t, grown.index);
        const changed = Object.keys(x.props).some((k) => JSON.stringify(props[k]) !== JSON.stringify(x.props[k]));
        const texts = cellTexts(doc, t, grown.index);
        const shapes = cellShapes(doc, t, grown.index);
        if (changed || texts.join('\n') !== x.texts.join('\n') || texts.length !== x.texts.length || JSON.stringify(shapes) !== JSON.stringify(x.shapes)) {
          throw new RowError('위아래로 합쳐진 칸을 새 행까지 늘리면 그 칸의 글이나 모양이 바뀌어서 행을 넣지 않았어요. 문서에서 직접 넣어 주세요.', 'unsupported');
        }
      }
      const fresh = startingAt(now, n);
      for (const c of fresh) {
        const src = sources.find((s) => s.col === c.col);
        if (!src) throw new RowError('새 칸의 기준 칸을 찾지 못했어요.');
        const texts = cellTexts(doc, t, c.index);
        if (texts.length !== 1 || texts[0] !== '' || cellHasControls(doc, t, c.index)) throw new RowError('새 칸이 빈 문단 하나가 아니에요.');
        dress(doc, t, c.index, src);
      }

      // 모델의 기억을 버리고 문서에서 다시 만든다.
      const oldCount = before.length;
      host.reset();
      const slots = host.slots();
      const paragraphs = slotsOf(slots, t, new Set(fresh.map((c) => c.index)));
      if (!paragraphs || slots.length !== oldCount + fresh.length) throw new RowError('새 행의 문단을 찾지 못했어요.');
      const data: RowUndoData = {
        v: 1,
        kind: 'row',
        sec: t.sec,
        anchor,
        control: t.control,
        cells: pairs(fresh),
        crossing: pairs(crossing(now, n)),
      };
      const undo: FillUndo = { paragraphs, data };
      return {
        ok: true,
        table: at.table,
        row: n + 1,
        paragraphs,
        shifts: insertedShifts(paragraphs),
        undo,
      };
    } catch (e) {
      return fail(e);
    }
  });
}

// ───────────────────────── 되돌리기 ─────────────────────────

export function undoTableRow(host: FillHost, undo: FillUndo): UndoResult {
  const data = readUndo(undo.data);
  if (!data) return failed('되돌리기 정보를 읽지 못했어요.');
  const doc = host.doc;
  const slots = host.slots();
  const list = undo.paragraphs.map((i) => (Number.isInteger(i) && i >= 0 && i < slots.length ? slots[i] : undefined));
  if (list.length !== data.cells.length || list.some((s) => !s || s.kind !== 'cell' || s.path.length !== 1)) return stale(MOVED);
  const cellSlots = list as CellSlot[];
  const first = cellSlots[0] as CellSlot;
  const step0 = first.path[0] as { controlIndex: number };
  const t: TableAt = {
    sec: first.sec,
    host: first.host,
    control: step0.controlIndex,
  };
  if (t.sec !== data.sec || t.control !== data.control) return stale(MOVED);
  if (cellSlots.some((s) => s.sec !== t.sec || s.host !== t.host || s.path[0]?.controlIndex !== t.control || s.path[0]?.cellParaIndex !== 0 || s.place.row !== first.place.row)) {
    return stale(MOVED);
  }
  if (anchorOf(host, t) !== data.anchor) return stale(MOVED);

  let cells: Cell[];
  try {
    cells = readCells(doc, t);
  } catch {
    return stale(MOVED);
  }
  const mine = new Set(cellSlots.map((s) => s.path[0]?.cellIndex as number));
  const own = cells.filter((c) => mine.has(c.index));
  const n = own[0]?.row;
  if (n === undefined || own.length !== mine.size || own.some((c) => c.row !== n)) return stale(MOVED);
  const row = startingAt(cells, n);
  if (
    row.length !== own.length ||
    row.some((c) => !mine.has(c.index) || c.rowSpan !== 1) ||
    !samePairs(pairs(row), data.cells) ||
    !samePairs(pairs(crossing(cells, n)), data.crossing)
  ) {
    return stale(MOVED);
  }
  try {
    for (const c of row) {
      const texts = cellTexts(doc, t, c.index);
      if (texts.length !== 1 || texts[0] !== '' || cellHasControls(doc, t, c.index)) return stale(HAS_TEXT);
    }
  } catch {
    return stale(MOVED);
  }

  // 지울 행을 지나가는 세로 병합 칸의 지금 속성(지운 뒤 높이를 되돌리고 견준다)
  let spans: Array<{ cell: Cell; props: Props }>;
  try {
    spans = crossing(cells, n).map((cell) => ({ cell, props: cellProps(doc, t, cell.index) }));
  } catch {
    return stale(MOVED);
  }
  const expected = layoutKey(expectedAfterDelete(cells, n));
  const sorted = [...undo.paragraphs].sort((a, b) => a - b);
  const oldCount = slots.length;
  return inBatch(doc, (snapshot): UndoResult => {
    try {
      must(doc.deleteTableRow(t.sec, t.host, t.control, n), '행을 지우지');
      const now = readCells(doc, t);
      if (layoutKey(now) !== expected) throw new RowError('지운 뒤 표의 칸 구성이 넣기 전과 달라요.');
      for (const x of spans) {
        const shrunk = now.find((y) => y.row === x.cell.row && y.col === x.cell.col);
        if (!shrunk) throw new RowError('지운 뒤 합쳐진 칸을 찾지 못했어요.');
        if (cellProps(doc, t, shrunk.index).height !== x.props.height) {
          must(doc.setCellProperties(t.sec, t.host, t.control, shrunk.index, JSON.stringify({ height: x.props.height })), '칸 높이를 되돌리지');
        }
        const props = cellProps(doc, t, shrunk.index);
        if (Object.keys(x.props).some((k) => JSON.stringify(props[k]) !== JSON.stringify(x.props[k]))) throw new RowError('지운 뒤 합쳐진 칸의 속성이 넣기 전과 달라요.');
      }
      host.reset();
      if (host.slots().length !== oldCount - sorted.length) throw new RowError('지운 뒤 문단 수가 맞지 않아요.');
      return { ok: true, shifts: removedShifts(sorted) };
    } catch (e) {
      const message = e instanceof RowError ? e.message : `한글 편집기에서 행을 지우지 못했어요: ${e instanceof Error ? e.message : String(e)}`;
      return restore(host, snapshot) ? failed(message) : failed(`${message} 문서를 원래대로 돌리지 못했어요. 문서를 다시 열어 주세요.`);
    }
  });
}
