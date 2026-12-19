// 양식 채우기(docs/WORKFLOW.md W2)에서 편집기 연결부와 화면이 함께 쓰는 약속. AI 를 부르지 않는다.
// 글을 여러 줄 넣으면 문단이 늘어 뒤쪽 문단 칸 번호가 밀리므로, 바꾼 쪽이 "어디서부터 몇 칸 밀렸는지"(ParagraphShift)를 함께 알려 준다.
import type { CellPlace, FormAnalysis, FormField } from '@alldoc/shared';
import type { ChoiceValues } from './choices';

/** 글을 넣거나 표시할 수 있는 갈래. 그림 자리는 다음 차례다. */
export const FILLABLE_KINDS = ['empty', 'example', 'bullet', 'format', 'narrative', 'check'] as const satisfies readonly FormField['kind'][];
export const isFillable = (f: Pick<FormField, 'kind'>): boolean => (FILLABLE_KINDS as readonly string[]).includes(f.kind);

/** 채울 곳 하나에 넣을 글 */
export interface FieldFill {
  field: FormField;
  /** 넣을 글. 줄바꿈(\n)마다 문단 하나가 된다. field.keep 이 있으면 그 글은 빼고 뒤에 올 글만 담는다. */
  text: string;
  /** 고르는 칸(check)에서 보기마다 넣을 표시나 글(번호는 choices.ts 의 readChoices 순서). 고르는 칸은 이것만 보고 쓰며, text 는 넣은 뒤의 칸 글(applyChoices)로 화면에 보이는 데 쓴다. */
  choices?: ChoiceValues;
  /** 같은 칸 안에 든 작성요령 문단을 함께 지울지(사용자가 고른다) */
  removeGuide: boolean;
}

/** 옛 번호가 from 이상인 문단 칸이 delta 만큼 밀렸다. delta 가 음수면 from + delta 이상 from 미만의 문단이 없어진 것이다. */
export interface ParagraphShift {
  from: number;
  delta: number;
}

/** 채우기를 되돌리는 데 필요한 것. 화면은 속을 보지 않고 보관했다가 그대로 돌려준다(문단 번호만 rebaseUndo 로 옮긴다). */
export interface FillUndo {
  /** 채운 뒤 그 자리의 문단 칸 번호(문서 순서) */
  paragraphs: number[];
  /** 편집기 연결부만 읽는 값. JSON 으로 담을 수 있는 값만 넣고, 문단 칸 번호는 넣지 않는다. */
  data: unknown;
}

export type FillFailure = { ok: false; reason: 'stale' | 'unsupported' | 'failed'; message: string };
/** id 는 FormField.id. paragraphs 는 이 묶음이 모두 끝난 뒤의 번호다. */
export type FillOne = { id: string; ok: true; paragraphs: number[]; undo: FillUndo } | ({ id: string } & FillFailure);
/** 묶음 결과. 실패한 곳만 빼고 나머지는 넣는다. 문서에 반영하지 못했으면 통째로 FillFailure 이고 문서는 그대로다. */
export type FillResult = { ok: true; results: FillOne[]; shifts: ParagraphShift[] } | FillFailure;
export type UndoResult = { ok: true; shifts: ParagraphShift[] } | FillFailure;

/** 표의 되풀이 행 아래에 같은 모양의 빈 행을 넣는다(W2 셋째 묶음). 본문에 놓인 표와 표 안의 표가 되고, 글상자 안의 표는 안 된다. */
export interface RowAdd {
  /** 표 번호(CellPlace.table) */
  table: number;
  /** 이 행(1부터, CellPlace.row) 바로 아래에 넣고, 이 행의 모양(칸 나눔·테두리·글자 모양·문단 모양)을 따른다 */
  row: number;
}

/**
 * 행을 넣은 결과. 문서에 반영하지 못했으면 FillFailure 이고 문서는 그대로다.
 * - row: 새 행의 번호(1부터). 그 표에서 이 번호 이상이던 행은 하나씩 밀렸다.
 * - paragraphs: 새 행 칸들의 문단 칸 번호(넣은 뒤의 번호, 문서 순서). 모두 빈 문단이다.
 * - shifts: 새 문단이 생겨 밀린 문단 번호
 * - undo: undoRow 에 그대로 돌려준다. undo.paragraphs 는 새 행의 문단들이고, 화면이 rebaseUndo 로 옮긴다.
 * - fields: 새 행에서 찾은 채울 곳(편집기 연결부가 양식 분석으로 채운다. 모델은 채우지 않는다). id 는 이 목록 안에서만 쓰는 임시 이름이다.
 * - cells: 새 행의 칸마다 첫 문단 번호와 칸 위치(편집기 연결부가 rowcells.ts 의 newRowCells 로 채운다). 다른 행을 이미 채운 표는 새 분석이 새 빈 칸을
 *   채울 곳으로 내지 않아(자료 표로 본다) fields 에 빠지는 칸이 생기는데, rebaseAfterRowAdd 가 이것으로 기준 행의 채울 곳을 본떠 채운다.
 */
export type RowAddResult = { ok: true; table: number; row: number; paragraphs: number[]; shifts: ParagraphShift[]; undo: FillUndo; fields?: FormField[]; cells?: RowCell[] } | FillFailure;

/** 새 행의 칸 하나: 그 칸의 첫 문단 번호(넣은 뒤의 번호)와 칸 위치 */
export interface RowCell {
  paragraph: number;
  cell: CellPlace;
}

/** 행을 넣은 결과(RowAddResult 의 성공 쪽)에서 분석 결과를 고치는 데 쓰는 부분 */
export interface RowAddedInfo {
  table: number;
  /** 새 행의 번호(1부터) */
  row: number;
  shifts: readonly ParagraphShift[];
  fields?: readonly FormField[] | undefined;
  /** 새 행의 칸들. 새 분석이 채울 곳으로 내지 않은 칸은 기준 행의 채울 곳을 본떠 만든다. */
  cells?: readonly RowCell[] | undefined;
}

const newFieldId = (taken: ReadonlySet<string>, from: number): { id: string; next: number } => {
  let n = from;
  while (taken.has(`n${n}`)) n++;
  return { id: `n${n}`, next: n + 1 };
};

/** 한 표의 행 번호를 delta 만큼 옮긴다(from 행 이상만). 채울 곳의 cell.row 와 row.row 를 따로 본다. */
function moveRows(fields: readonly FormField[], table: number, from: number, delta: number): FormField[] {
  return fields.map((f) => {
    const cellMoves = f.cell !== undefined && f.cell.table === table && f.cell.row >= from;
    const rowMoves = f.row !== undefined && f.row.table === table && f.row.row >= from;
    if (!cellMoves && !rowMoves) return f;
    return { ...f, ...(cellMoves && f.cell ? { cell: { ...f.cell, row: f.cell.row + delta } } : {}), ...(rowMoves && f.row ? { row: { table: f.row.table, row: f.row.row + delta } } : {}) };
  });
}

/** 채울 곳을 첫 문단 번호가 맞는 자리(문서 순서)에 끼운다. */
function insertInOrder(fields: FormField[], made: FormField): void {
  const at = fields.findIndex((f) => (f.paragraphs[0] ?? 0) > (made.paragraphs[0] ?? 0));
  if (at < 0) fields.push(made);
  else fields.splice(at, 0, made);
}

/**
 * 행을 넣은 뒤 분석 결과를 다시 분석하지 않고 고친다.
 * 문단 번호를 옮기고, 같은 표에서 새 행 번호 이상인 행을 하나씩 밀고, 새 행의 채울 곳을 문서 순서(첫 문단 번호)에 맞게 끼운다.
 * 기존 채울 곳의 id 는 바꾸지 않는다(쓰던 글과 넣은 기록이 id 로 묶여 있다). 새 채울 곳에는 겹치지 않는 id 를 새로 붙인다.
 */
export function rebaseAfterRowAdd(a: FormAnalysis, info: RowAddedInfo): FormAnalysis {
  const moved = rebaseAnalysis(a, info.shifts);
  // 새 행의 구역은 기준 행(바로 위 행)의 채울 곳을 따른다
  const base = moved.fields.find((f) => f.cell?.table === info.table && f.cell.row === info.row - 1 && f.section !== undefined) ?? moved.fields.find((f) => f.row?.table === info.table && f.row.row === info.row - 1 && f.section !== undefined);
  const fields = moveRows(moved.fields, info.table, info.row, 1);
  const taken = new Set(fields.map((f) => f.id));
  // 틀: 같은 표·기준 행(바로 위)·같은 열의 채울 곳. 새 행의 채울 곳을 끼우기 전에 찾아 둔다.
  const frames = fields.filter((f) => f.cell?.table === info.table && f.cell.row === info.row - 1);
  const frameOf = (col: number): FormField | undefined => frames.find((f) => f.cell?.col === col);
  let counter = 1;
  for (const nf of info.fields ?? []) {
    if (!nf.cell) continue; // 표 칸이 아니면 행 묶음에 들일 수 없다
    const { id, next } = newFieldId(taken, counter);
    counter = next;
    taken.add(id);
    const section = nf.section ?? base?.section;
    // 이름은 기준 행의 같은 열 채울 곳(틀)이 있으면 그것을 따른다. 위 행들을 채운 뒤에는 새 분석이 그 채운 값을 칸 이름으로 읽기 때문이다.
    const frame = frameOf(nf.cell.col);
    const made: FormField = { ...nf, id, ...(frame ? { label: frame.label } : {}), row: { table: info.table, row: info.row }, ...(section !== undefined ? { section } : {}) };
    insertInOrder(fields, made);
  }
  // 새 분석이 내지 않은 새 칸: 같은 표·기준 행(바로 위)·같은 열의 채울 곳(틀)을 본떠 빈 칸으로 만든다. 틀이 없는 열은 만들지 않는다.
  const covered = new Set(fields.filter((f) => f.row?.table === info.table && f.row.row === info.row).flatMap((f) => f.paragraphs));
  for (const rc of info.cells ?? []) {
    if (covered.has(rc.paragraph) || rc.cell.table !== info.table || rc.cell.row !== info.row) continue;
    const frame = frameOf(rc.cell.col);
    if (!frame) continue;
    const { id, next } = newFieldId(taken, counter);
    counter = next;
    taken.add(id);
    covered.add(rc.paragraph);
    insertInOrder(fields, {
      id,
      kind: frame.kind === 'image' ? 'image' : 'empty',
      label: frame.label,
      current: '',
      paragraphs: [rc.paragraph],
      guides: frame.guides,
      cell: rc.cell,
      row: { table: info.table, row: info.row },
      ...(frame.section !== undefined ? { section: frame.section } : {}),
    });
  }
  return { ...moved, fields };
}

/** 이 채울 곳이 표 table 의 row 행에 있는가 */
export const inTableRow = (f: Pick<FormField, 'cell' | 'row'>, table: number, row: number): boolean => (f.cell?.table === table && f.cell.row === row) || (f.row?.table === table && f.row.row === row);

/**
 * 넣은 행을 지운 뒤 분석 결과를 고친다. 그 행의 채울 곳을 빼고, 아래 행의 번호를 하나씩 당기고, 문단 번호를 옮긴다.
 * 다른 표(표 안의 표 포함)의 채울 곳은 행 번호를 바꾸지 않는다.
 */
export function rebaseAfterRowRemove(a: FormAnalysis, table: number, row: number, shifts: readonly ParagraphShift[]): FormAnalysis {
  const kept = a.fields.filter((f) => !inTableRow(f, table, row));
  return rebaseAnalysis({ ...a, fields: moveRows(kept, table, row + 1, -1) }, shifts);
}

/** 옛 문단 번호를 새 번호로. 없어진 문단이면 null. shifts 는 일어난 순서다. */
export function shiftParagraph(index: number, shifts: readonly ParagraphShift[]): number | null {
  let at = index;
  for (const { from, delta } of shifts) {
    if (at >= from) at += delta;
    else if (delta < 0 && at >= from + delta) return null;
  }
  return at;
}

const shiftAll = (list: readonly number[], shifts: readonly ParagraphShift[]): number[] => list.flatMap((p) => shiftParagraph(p, shifts) ?? []);

/** 다른 곳을 채우거나 되돌린 뒤, 보관해 둔 되돌리기의 문단 번호를 옮긴다. */
export const rebaseUndo = (undo: FillUndo, shifts: readonly ParagraphShift[]): FillUndo => (shifts.length === 0 ? undo : { ...undo, paragraphs: shiftAll(undo.paragraphs, shifts) });

/** 분석 결과의 문단 번호를 옮긴다(다시 분석하지 않고 목록을 이어 쓰기 위해). */
export function rebaseAnalysis(a: FormAnalysis, shifts: readonly ParagraphShift[]): FormAnalysis {
  if (shifts.length === 0) return a;
  const move = <T extends { paragraphs: number[] }>(x: T): T => ({ ...x, paragraphs: shiftAll(x.paragraphs, shifts) });
  // 칸 안 작성요령 문단(cellGuides)도 옮긴다. 모두 없어졌으면 필드를 뺀다.
  const moveField = (f: FormField): FormField => {
    const { cellGuides, ...rest } = move(f);
    const kept = cellGuides ? shiftAll(cellGuides, shifts) : [];
    return kept.length > 0 ? { ...rest, cellGuides: kept } : rest;
  };
  return { ...a, fields: a.fields.map(moveField), guides: a.guides.map(move), rules: a.rules.map(move) };
}
