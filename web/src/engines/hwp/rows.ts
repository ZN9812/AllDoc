// 표의 행 추가(docs/WORKFLOW.md "W2 셋째 묶음"): 표의 한 행(기준 행) 아래에 같은 모양의 빈 행을 넣고, 넣은 행을 지워 되돌린다.
// 화면과의 약속은 web/src/forms/fill.ts(RowAdd·RowAddResult)에 있다.
//
// 넣는 규칙
// - 본문에 놓인 표와 표 안의 표(깊이 제한 없음)를 같은 코드로 한다. 코어 0.9.2 의 경로판 함수(…ByPath)로 표를 가리킨다
//   (본문 표는 경로 [{controlIndex}] 한 단계. 경로판은 본문 표용 함수와 같은 결과를 냈다: 병합 다섯 가지, 지울 때 높이 줄이기, 테두리 값과 이웃 칸).
//   글상자 안의 표(글상자 안 표 안의 표 포함)는 unsupported 로 알리고 문서를 건드리지 않는다. 코어 함수는 그곳에서도 되지만(실험으로 확인),
//   그 칸 문단은 모델에서 글상자 칸(표의 행·열이 없는 자리)이라 화면이 새 칸을 행 묶음에 넣지 못한다.
// - 경로 모양(코어 0.9.2 에서 확인): 표를 가리키는 함수(크기·행 넣기/지우기·합치기·칸 속성 쓰기·테두리 번호)는 마지막 단계에 controlIndex 만 주고,
//   칸 속성 읽기(getCellPropertiesByPath)는 칸 번호를 따로 받지만 마지막 단계에도 cellIndex·cellParaIndex 가 있어야 해서 그 칸을 가리키는 경로를 준다.
//   칸 정보·문단 읽기/쓰기(…AtByPath·…InCellByPath)는 칸 번호를 경로 마지막 단계의 cellIndex 로 받는다.
// - 칸 나눔: 기준 행을 지나가는 세로 병합 칸(위에서 내려오든 기준 행에서 시작하든)은 한 행 늘어나고,
//   새 행에는 기준 행에서 시작하는 높이 한 행짜리 칸들만 같은 열·같은 colSpan 으로 생긴다.
//   코어(0.8.6·0.9.2 에서 실험으로 확인): 병합 칸의 안쪽(마지막 행이 아닌 행) 아래에 넣으면 rowSpan 을 늘려 주고 칸 높이는 그대로 두지만,
//   위에서 내려와 기준 행에서 끝나는 칸은 늘리지 않고 그 열에 새 칸을 만든다. 그래서 그 칸과 새 칸을 합친다(합치면 코어가 칸 높이를 합친 칸 높이의 합으로 바꾸므로,
//   코어가 스스로 늘릴 때처럼 원래 높이로 되돌린다). 늘어난 세로 병합 칸은 모두 글·칸 속성(높이 포함)·첫 문단 모양이 넣기 전과 같은지 본다.
//   가로로 합친 칸: 0.8.6 은 새 행에 낱칸들로 만들어서 우리가 합쳤지만, 0.9.2 는 기준 행의 가로 병합을 새 행에 그대로 만든다(위에서 내려와 기준 행에서 끝나는
//   가로·세로 병합 칸 아래에도 같은 colSpan 의 칸을 만든다). 그래서 합치지 않고 칸 구성 검사로만 확인한다.
// - 칸 속성·모양: 코어는 새 칸에 칸 크기만 이어 주고 테두리·배경·글자 모양·문단 모양은 기준 행과 다르게 줄 때가 있고, 문단 스타일은 늘 바탕글(0)로 준다(실제 양식에서 확인).
//   그래서 새 칸마다 기준 행의 같은 열 칸에서 칸 속성(크기·안 여백·세로 정렬·글자 방향 등. 누름틀 이름 fieldName 은 옮기지 않는다)과 테두리·배경 번호,
//   첫 문단의 문단 모양·글자 모양을 옮겨 입힌다. 테두리 번호는 새 테두리 항목을 만들지 않고 이웃 칸도 건드리지 않는 함수(applyCellBorderFillIds…)로 입힌다.
//   문단 스타일은 본문 표에서만 읽고 입힌다(코어에 표 안의 표 칸 문단의 스타일을 읽거나 입히는 함수가 없다). 표 안의 표의 새 칸은 문단 모양·글자 모양 번호가
//   기준 칸과 같은지만 보고, 스타일은 바탕글로 남는다(받은 양식의 표 안의 표 되풀이 행 105개 가운데 53개의 기준 칸이 바탕글이 아닌 스타일이었다. 보이는 모양은 같다).
// - 새 칸은 모두 빈 문단 하나다.
// - 전부 되거나 전혀 안 된다: 넣은 뒤 표의 칸 구성이 위 규칙과 다르거나, 합친 칸의 글·속성이 바뀌었거나, 옮겨 입힌 것이 기준 칸과 다르면
//   스냅숏으로 문서를 넣기 전으로 돌리고 실패를 알린다.
// - 넣은 뒤에는 모델의 기억(문단 칸 목록·표 기록)을 버리고 문서에서 다시 만든다(host.reset). 새 문단은 그 표의 칸 문단 사이에 끼므로 shifts 로 알린다.
//   표 안의 표에 넣어도 본문 문단 수는 그대로이고 문단 칸만 는다.
//
// 되돌리기: undo.paragraphs(새 행 칸들의 첫 문단)로 그 행을 찾는다. 모두 같은 표의 같은 행에서 시작하는 칸이어야 하고, 그 행의 칸 구성(열·colSpan)과
//   그 행을 지나가는 세로 병합 칸의 구성이 넣을 때 적어 둔 것과 같아야 하며(다르면 stale), 칸마다 빈 문단 하나이고 개체가 없어야 한다(글이 있으면 stale).
//   표가 같은 표인지는 경로 단계마다의 컨트롤 번호와, 단계마다 "그 문단 앞에 컨트롤이 든 문단 수"(fill.ts 의 anchors 와 같은 값. 채우기는 컨트롤이 든 문단을
//   늘리거나 지우지 않으므로 글을 넣고 되돌려도 그대로다)로 본다. 칸 안 문단 번호(cellParaIndex)는 바깥 칸을 채우면 밀리므로 견주지 않는다.
//   그 행을 지운 뒤 칸 구성이 "그 행을 빼고 지나가던 칸을 한 행 줄인 것"과 다르면 스냅숏으로 되돌리고 실패. undo.data 에 문단 칸 번호는 넣지 않는다.
//   코어 0.9.2 의 행 지우기는 지운 행을 지나가던 세로 병합 칸의 높이를 그 행 높이만큼 줄인다(0.8.6 은 그대로 뒀다. 넣을 때는 두 판 모두 늘리지 않아서
//   넣고 지우면 병합 칸이 처음보다 낮아진다). 그래서 지나가던 칸의 높이를 지우기 전 값으로 되돌리고, 칸 속성이 지우기 전과 같은지 본다.
import type { FillFailure, FillUndo, ParagraphShift, RowAdd, RowAddResult, UndoResult } from '../../forms/fill';
import { inBatch, okOf, restore } from './fill';
import type { CellSlot, CellStep, FillHost, HwpDocLike, Slot } from './model';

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
const IN_BOX = '글상자 안의 표에는 행을 넣을 수 없어요. 문서에서 직접 넣어 주세요.';
const MOVED = '그 뒤에 표가 바뀌어서 새 행을 지우지 않았어요. 문서에서 직접 지워 주세요.';
const HAS_TEXT = '새 행에 글이 들어 있어요. 넣은 글을 먼저 되돌리거나 문서에서 지운 뒤 다시 해 주세요.';

// ───────────────────────── 표 읽기 ─────────────────────────

interface Cell {
  index: number;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
}

const parse = <T>(raw: string): T => JSON.parse(raw) as T;

type Props = Record<string, unknown>;

/** 칸 첫 문단의 스타일·문단 모양·글자 모양 번호(읽지 못한 것과, 표 안의 표의 스타일은 null) */
interface Shapes {
  style: number | null;
  para: number | null;
  char: number | null;
}

/**
 * 행을 넣고 지울 표 하나: 구역, 가장 바깥 표가 놓인 본문 문단(host), 그 표에 이르는 앞 단계들(outer. 본문 표면 빈 목록)과 표의 컨트롤 번호.
 * 본문 표와 표 안의 표를 같은 경로판 함수로 다루고, 문단 스타일만 본문 표에서 평평한 함수로 읽고 입힌다.
 */
class TableAt {
  private readonly tableJson: string;

  constructor(
    private readonly doc: HwpDocLike,
    readonly sec: number,
    readonly host: number,
    readonly outer: readonly CellStep[],
    readonly control: number,
  ) {
    this.tableJson = JSON.stringify([...outer, { controlIndex: control }]);
  }

  /** 본문에 바로 놓인 표인가(문단 스타일을 읽고 입힐 수 있다) */
  get flat(): boolean {
    return this.outer.length === 0;
  }

  /** 경로 단계마다의 컨트롤 번호(본문 표면 [컨트롤 번호]) */
  controls(): number[] {
    return [...this.outer.map((s) => s.controlIndex), this.control];
  }

  /** 칸 cell 의 문단 q 를 가리키는 경로 */
  private cellJson(cell: number, q = 0): string {
    return JSON.stringify([...this.outer, { controlIndex: this.control, cellIndex: cell, cellParaIndex: q }]);
  }

  cells(): Cell[] {
    const dim = parse<{ cellCount?: number }>(this.doc.getTableDimensionsByPath(this.sec, this.host, this.tableJson));
    const out: Cell[] = [];
    for (let index = 0; index < (dim.cellCount ?? 0); index++) {
      const c = parse<{ row: number; col: number; rowSpan?: number; colSpan?: number }>(this.doc.getCellInfoByPath(this.sec, this.host, this.cellJson(index)));
      out.push({ index, row: c.row, col: c.col, rowSpan: c.rowSpan ?? 1, colSpan: c.colSpan ?? 1 });
    }
    return out;
  }

  props(cell: number): Props {
    return parse<Props>(this.doc.getCellPropertiesByPath(this.sec, this.host, this.cellJson(cell), cell));
  }

  setProps(cell: number, props: Props): void {
    must(this.doc.setCellPropertiesByPath(this.sec, this.host, this.tableJson, cell, JSON.stringify(props)), '칸 속성을 입히지');
  }

  setBorderFill(cell: number, id: number): void {
    must(this.doc.applyCellBorderFillIdsByPath(this.sec, this.host, this.tableJson, JSON.stringify({ cells: [{ cellIdx: cell, id }], zones: [] })), '칸 테두리를 입히지');
  }

  insertRowBelow(row: number): void {
    must(this.doc.insertTableRowByPath(this.sec, this.host, this.tableJson, row, true), '행을 넣지');
  }

  deleteRow(row: number): void {
    must(this.doc.deleteTableRowByPath(this.sec, this.host, this.tableJson, row), '행을 지우지');
  }

  merge(r1: number, c1: number, r2: number, c2: number): void {
    must(this.doc.mergeTableCellsByPath(this.sec, this.host, this.tableJson, r1, c1, r2, c2), '칸을 합치지');
  }

  shapes(cell: number): Shapes {
    const read = (f: () => string, key: string): number | null => {
      try {
        const v = (JSON.parse(f()) as Record<string, unknown>)[key];
        return typeof v === 'number' ? v : null;
      } catch {
        return null;
      }
    };
    const path = this.cellJson(cell);
    return {
      style: this.flat ? read(() => this.doc.getCellStyleAt(this.sec, this.host, this.control, cell, 0), 'id') : null,
      para: read(() => this.doc.getCellParaPropertiesAtByPath(this.sec, this.host, path), 'paraShapeId'),
      char: read(() => this.doc.getCellCharPropertiesAtByPath(this.sec, this.host, path, 0), 'charShapeId'),
    };
  }

  /** 본문 표에서만 부른다(dress 가 flat 일 때만 스타일을 읽어 둔다) */
  applyStyle(cell: number, style: number): void {
    must(this.doc.applyCellStyle(this.sec, this.host, this.control, cell, 0, style), '문단 스타일을 입히지');
  }

  setParaShape(cell: number, id: number): void {
    must(this.doc.setCellParaShapeIdByPath(this.sec, this.host, this.cellJson(cell), id), '문단 모양을 입히지');
  }

  /** 빈 첫 문단에 글자 모양을 입힌다. 빈 문단에는 바로 입힐 수 없어서, 임시 글자를 넣어 모양을 입힌 뒤 지운다(fill.ts 의 Writer.emptyShape 와 같다). */
  setEmptyCharShape(cell: number, id: number): void {
    const path = this.cellJson(cell);
    must(this.doc.insertTextInCellByPath(this.sec, this.host, path, 0, ' '), '글을 넣지');
    must(this.doc.setCharShapeIdInCellByPath(this.sec, this.host, path, 0, 1, id), '글자 모양을 입히지');
    must(this.doc.deleteTextInCellByPath(this.sec, this.host, path, 0, 1), '글을 지우지');
  }

  /** 칸의 문단들의 글 */
  texts(cell: number): string[] {
    const out: string[] = [];
    const n = this.doc.getCellParagraphCountByPath(this.sec, this.host, this.cellJson(cell));
    for (let q = 0; q < n; q++) {
      const path = this.cellJson(cell, q);
      const len = this.doc.getCellParagraphLengthByPath(this.sec, this.host, path);
      out.push(len > 0 ? this.doc.getTextInCellByPath(this.sec, this.host, path, 0, len) : '');
    }
    return out;
  }

  /** 칸 첫 문단에 컨트롤(표·그림·누름틀 등)이 들었는가 */
  hasControls(cell: number): boolean {
    return pathHasControls(this.doc, this.sec, this.host, [...this.outer, { controlIndex: this.control, cellIndex: cell, cellParaIndex: 0 }]);
  }
}

/** 경로가 가리키는 문단에 컨트롤이 들었는가. 첫 컨트롤을 표로 읽어 보고 "범위 초과"면 없다(fill.ts 와 같은 방법). */
function pathHasControls(doc: HwpDocLike, sec: number, host: number, paragraph: readonly CellStep[]): boolean {
  try {
    doc.getTableDimensionsByPath(sec, host, JSON.stringify([...paragraph, { controlIndex: 0, cellIndex: 0, cellParaIndex: 0 }]));
    return true;
  } catch (e) {
    return !NO_CONTROL.test(e instanceof Error ? e.message : String(e));
  }
}

/**
 * 표가 놓인 자리의 확인 값: [표가 놓인 본문 문단 앞의 컨트롤이 든 본문 문단 수, 앞 단계마다 그 칸에서 그 단계 문단 앞의 컨트롤이 든 문단 수…].
 * 채우기는 컨트롤이 든 문단을 늘리거나 지우지 않으므로, 다른 곳을 채우거나 되돌려도 그대로다(fill.ts 의 anchors 와 같은 값).
 */
function anchorsOf(h: FillHost, t: TableAt): number[] {
  const out = [h.bodyControls(t.sec).slice(0, t.host).filter(Boolean).length];
  t.outer.forEach((step, i) => {
    let n = 0;
    for (let k = 0; k < step.cellParaIndex; k++) {
      if (pathHasControls(h.doc, t.sec, t.host, [...t.outer.slice(0, i), { ...step, cellParaIndex: k }])) n++;
    }
    out.push(n);
  });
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
const sameNumbers = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const sameStep = (a: CellStep, b: CellStep): boolean => a.controlIndex === b.controlIndex && a.cellIndex === b.cellIndex && a.cellParaIndex === b.cellParaIndex;

/** 문단 칸 s 가 표 t 의 칸 첫 문단이면 그 칸 번호 */
function cellOfSlot(s: Slot, t: TableAt): number | null {
  if (s.kind !== 'cell' || s.sec !== t.sec || s.host !== t.host || s.path.length !== t.outer.length + 1) return null;
  if (!t.outer.every((step, i) => sameStep(step, s.path[i] as CellStep))) return null;
  const end = s.path[t.outer.length] as CellStep;
  return end.controlIndex === t.control && end.cellParaIndex === 0 ? end.cellIndex : null;
}

/** 표 t 의 칸 cells 의 첫 문단이 든 문단 칸 번호(문서 순서). 하나라도 없으면 null */
function slotsOf(slots: readonly Slot[], t: TableAt, cells: ReadonlySet<number>): number[] | null {
  const out: number[] = [];
  slots.forEach((s, i) => {
    const cell = cellOfSlot(s, t);
    if (cell !== null && cells.has(cell)) out.push(i);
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

/**
 * undo.data 의 모양(JSON 으로 담을 수 있는 값만. 문단 칸 번호는 없다).
 * 2판: 표 안의 표를 가리키려고 컨트롤 번호 하나(control)와 본문 자리 값 하나(anchor) 대신 경로 단계마다의 값(controls·anchors)을 담는다.
 * 1판은 받지 않는다(되돌리기 기록은 화면을 떠나면 사라져서 1판이 남아 있을 일이 없다).
 */
interface RowUndoData {
  v: 2;
  kind: 'row';
  sec: number;
  /** anchorsOf 의 값 */
  anchors: number[];
  /** 경로 단계마다의 컨트롤 번호(마지막이 그 표) */
  controls: number[];
  /** 새 행에서 시작하는 칸들의 [열, colSpan] */
  cells: Array<[number, number]>;
  /** 새 행을 지나가는 세로 병합 칸들의 [열, colSpan] */
  crossing: Array<[number, number]>;
}

const isPairList = (x: unknown): x is Array<[number, number]> =>
  Array.isArray(x) && x.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number');
const isNumberList = (x: unknown): x is number[] => Array.isArray(x) && x.every((n) => typeof n === 'number');

function readUndo(data: unknown): RowUndoData | null {
  const d = data as Partial<RowUndoData> | null;
  if (!d || d.v !== 2 || d.kind !== 'row' || typeof d.sec !== 'number') return null;
  if (!isNumberList(d.anchors) || !isNumberList(d.controls) || d.controls.length === 0 || d.anchors.length !== d.controls.length) return null;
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

/** 새 칸 하나에 기준 칸의 칸 속성·테두리·스타일(본문 표만)·문단 모양·글자 모양을 입힌다 */
function dress(t: TableAt, cell: number, src: Source): void {
  const now = t.props(cell);
  const sub: Props = {};
  for (const key of CELL_KEYS) if (key in src.props && JSON.stringify(now[key]) !== JSON.stringify(src.props[key])) sub[key] = src.props[key];
  if (Object.keys(sub).length > 0) t.setProps(cell, sub);
  const bf = src.props.borderFillId;
  if (typeof bf === 'number' && t.props(cell).borderFillId !== bf) t.setBorderFill(cell, bf);
  const { style, para, char } = src.shapes;
  let mine = t.shapes(cell);
  if (style !== null && mine.style !== style) {
    t.applyStyle(cell, style);
    mine = t.shapes(cell);
  }
  if (para !== null && mine.para !== para) t.setParaShape(cell, para);
  if (char !== null && mine.char !== char) t.setEmptyCharShape(cell, char);
  // 입힌 것이 기준 칸과 같은가
  const got = t.props(cell);
  const diff = Object.keys(src.props).filter((k) => !IGNORED_KEYS.has(k) && JSON.stringify(got[k]) !== JSON.stringify(src.props[k]));
  if (diff.length > 0) throw new RowError(`새 칸의 속성(${diff.join(', ')})을 기준 행과 같게 맞추지 못했어요.`);
  const after = t.shapes(cell);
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
  const last = record.tablePath[record.tablePath.length - 1];
  if (!last) return stale(TABLE_GONE);
  const t = new TableAt(doc, record.sec, record.host, record.tablePath.slice(0, -1), last.controlIndex);

  let cells: Cell[];
  try {
    cells = t.cells();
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
  let anchors: number[];
  try {
    sources = refCells.map((c) => ({
      col: c.col,
      colSpan: c.colSpan,
      props: t.props(c.index),
      shapes: t.shapes(c.index),
    }));
    spans = cells
      .filter((c) => c.rowSpan > 1 && c.row <= r0 && c.row + c.rowSpan - 1 >= r0)
      .map((c) => ({
        cell: c,
        props: t.props(c.index),
        texts: t.texts(c.index),
        shapes: t.shapes(c.index),
      }));
    anchors = anchorsOf(host, t);
  } catch (e) {
    return failed(`표를 읽지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
  }
  const expected = layoutKey(expectedAfterInsert(cells, r0));
  const n = r0 + 1;

  return inBatch(doc, (snapshot): RowAddResult => {
    const fail = (e: unknown): FillFailure => {
      const message = e instanceof RowError ? e.message : `한글 편집기에서 행을 넣지 못했어요: ${e instanceof Error ? e.message : String(e)}`;
      const reason = e instanceof RowError ? e.reason : 'failed';
      return restore(host, snapshot) ? { ok: false, reason, message } : failed(`${message} 문서를 원래대로 돌리지 못했어요. 문서를 다시 열어 주세요.`);
    };
    try {
      t.insertRowBelow(r0);
      // 위에서 내려와 기준 행에서 끝나는 칸은 새 행까지 늘린다(새 행에 생긴 칸과 합친다).
      for (const x of spans) {
        const c = x.cell;
        if (c.row + c.rowSpan - 1 !== r0) continue;
        t.merge(c.row, c.col, n, c.col + c.colSpan - 1);
      }

      const now = t.cells();
      if (layoutKey(now) !== expected) throw new RowError('넣은 행의 칸 나눔이 기준 행과 달라서 넣지 않았어요. 문서에서 직접 넣어 주세요.', 'unsupported');
      // 늘어난 세로 병합 칸은 높이를 넣기 전 값으로 두고(합치면 코어가 높이를 합으로 바꾼다), 글·칸 속성·첫 문단 모양이 넣기 전과 같은지 본다.
      for (const x of spans) {
        const grown = now.find((y) => y.row === x.cell.row && y.col === x.cell.col);
        if (!grown) throw new RowError('합친 칸을 찾지 못했어요.');
        if (t.props(grown.index).height !== x.props.height) t.setProps(grown.index, { height: x.props.height });
        const props = t.props(grown.index);
        const changed = Object.keys(x.props).some((k) => JSON.stringify(props[k]) !== JSON.stringify(x.props[k]));
        const texts = t.texts(grown.index);
        const shapes = t.shapes(grown.index);
        if (changed || texts.join('\n') !== x.texts.join('\n') || texts.length !== x.texts.length || JSON.stringify(shapes) !== JSON.stringify(x.shapes)) {
          throw new RowError('위아래로 합쳐진 칸을 새 행까지 늘리면 그 칸의 글이나 모양이 바뀌어서 행을 넣지 않았어요. 문서에서 직접 넣어 주세요.', 'unsupported');
        }
      }
      const fresh = startingAt(now, n);
      for (const c of fresh) {
        const src = sources.find((s) => s.col === c.col);
        if (!src) throw new RowError('새 칸의 기준 칸을 찾지 못했어요.');
        const texts = t.texts(c.index);
        if (texts.length !== 1 || texts[0] !== '' || t.hasControls(c.index)) throw new RowError('새 칸이 빈 문단 하나가 아니에요.');
        dress(t, c.index, src);
      }

      // 모델의 기억을 버리고 문서에서 다시 만든다.
      const oldCount = before.length;
      host.reset();
      const slots = host.slots();
      const paragraphs = slotsOf(slots, t, new Set(fresh.map((c) => c.index)));
      if (!paragraphs || slots.length !== oldCount + fresh.length) throw new RowError('새 행의 문단을 찾지 못했어요.');
      const data: RowUndoData = {
        v: 2,
        kind: 'row',
        sec: t.sec,
        anchors,
        controls: t.controls(),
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
  if (list.length !== data.cells.length || list.some((s) => !s || s.kind !== 'cell')) return stale(MOVED);
  const cellSlots = list as CellSlot[];
  const first = cellSlots[0] as CellSlot;
  const end = first.path[first.path.length - 1] as CellStep;
  const t = new TableAt(doc, first.sec, first.host, first.path.slice(0, -1), end.controlIndex);
  if (t.sec !== data.sec || !sameNumbers(t.controls(), data.controls)) return stale(MOVED);
  const mine = new Set<number>();
  for (const s of cellSlots) {
    const cell = cellOfSlot(s, t);
    if (cell === null || s.place.row !== first.place.row) return stale(MOVED);
    mine.add(cell);
  }

  let cells: Cell[];
  try {
    if (!sameNumbers(anchorsOf(host, t), data.anchors)) return stale(MOVED);
    cells = t.cells();
  } catch {
    return stale(MOVED);
  }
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
      const texts = t.texts(c.index);
      if (texts.length !== 1 || texts[0] !== '' || t.hasControls(c.index)) return stale(HAS_TEXT);
    }
  } catch {
    return stale(MOVED);
  }

  // 지울 행을 지나가는 세로 병합 칸의 지금 속성(지운 뒤 높이를 되돌리고 견준다)
  let spans: Array<{ cell: Cell; props: Props }>;
  try {
    spans = crossing(cells, n).map((cell) => ({ cell, props: t.props(cell.index) }));
  } catch {
    return stale(MOVED);
  }
  const expected = layoutKey(expectedAfterDelete(cells, n));
  const sorted = [...undo.paragraphs].sort((a, b) => a - b);
  const oldCount = slots.length;
  return inBatch(doc, (snapshot): UndoResult => {
    try {
      t.deleteRow(n);
      const now = t.cells();
      if (layoutKey(now) !== expected) throw new RowError('지운 뒤 표의 칸 구성이 넣기 전과 달라요.');
      for (const x of spans) {
        const shrunk = now.find((y) => y.row === x.cell.row && y.col === x.cell.col);
        if (!shrunk) throw new RowError('지운 뒤 합쳐진 칸을 찾지 못했어요.');
        if (t.props(shrunk.index).height !== x.props.height) t.setProps(shrunk.index, { height: x.props.height });
        const props = t.props(shrunk.index);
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
