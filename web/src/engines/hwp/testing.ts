// 시험 전용: Node 에서 진짜 @rhwp/core(WASM)를 불러오고, 시험용 문서를 만든다. 화면 코드에서는 쓰지 않는다.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { HwpDocument, initSync } from '@rhwp/core';
import { HwpModel, type HwpFormat } from './model';

let ready = false;

export function loadNodeCore(): typeof HwpDocument {
  if (!ready) {
    // 코어는 글자 폭 계산을 브라우저에 맡긴다. Node 에는 canvas 가 없으므로 글자 수에 비례하는 근사값을 쓴다.
    (globalThis as { measureTextWidth?: (font: string, text: string) => number }).measureTextWidth = (font, text) => {
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
      let w = 0;
      for (const ch of text) w += ch.charCodeAt(0) > 0x2000 ? size : size / 2;
      return w;
    };
    const wasm = createRequire(import.meta.url).resolve('@rhwp/core/rhwp_bg.wasm');
    initSync({ module: readFileSync(wasm) });
    ready = true;
  }
  return HwpDocument;
}

/** 줄마다 한 문단인 문서를 만들어 파일(바이트)로 내보낸 뒤 다시 연다(실제 파일을 여는 것과 같은 경로). */
export function openSample(lines: string[], format: HwpFormat = 'hwp', tweak?: (doc: HwpDocument) => void): { doc: HwpDocument; model: HwpModel } {
  const Doc = loadNodeCore();
  const built = Doc.createEmpty();
  built.createBlankDocument();
  let p = 0;
  lines.forEach((line, i) => {
    if (line) built.insertText(0, p, 0, line);
    if (i < lines.length - 1) {
      built.splitParagraph(0, p, built.getParagraphLength(0, p));
      p++;
    }
  });
  tweak?.(built);
  const bytes = format === 'hwpx' ? built.exportHwpx() : built.exportHwp();
  const doc = new Doc(new Uint8Array(bytes));
  return { doc, model: new HwpModel(doc, format) };
}

export interface TableSampleSpec {
  /** 표 앞 본문 줄들(줄마다 한 문단) */
  before?: string[];
  /** 행마다 칸의 글(빈 문자열은 빈 칸) */
  cells: string[][];
  /** 바깥 표의 [행, 열](0부터) 칸 안에 넣을 표(표 안의 표) */
  nested?: { at: [number, number]; cells: string[][] };
  /** 표 뒤 본문 줄들 */
  after?: string[];
}

/** 칸 글을 채운 표를 본문 문단에 놓는다. 표가 놓인 문단 번호와 컨트롤 번호를 돌려준다. */
function putTable(d: HwpDocument, para: number, cells: string[][]): { paraIdx: number; controlIdx: number } {
  const cols = Math.max(...cells.map((r) => r.length));
  const t = JSON.parse(d.createTable(0, para, 0, cells.length, cols)) as { paraIdx: number; controlIdx: number };
  cells.forEach((row, r) =>
    row.forEach((text, c) => {
      if (text) d.insertTextInCell(0, t.paraIdx, t.controlIdx, r * cols + c, 0, 0, text);
    }),
  );
  return t;
}

/**
 * 본문 줄 사이에 표를 하나 끼운 문서를 만들어 파일로 내보낸 뒤 다시 연다(실제 파일을 여는 것과 같은 경로).
 * 표 안의 표는 코어에 직접 만드는 함수가 없어서, 본문 끝에 임시 표를 만들어 복사한 뒤 칸에 붙이고 임시 표는 지운다.
 * host 는 바깥 표가 놓인 본문 문단 번호다(코어의 표 함수를 직접 부를 때 쓴다).
 */
export function openTableSample(spec: TableSampleSpec, format: HwpFormat = 'hwp', tweak?: (doc: HwpDocument) => void): { doc: HwpDocument; model: HwpModel; host: number } {
  const Doc = loadNodeCore();
  const built = Doc.createEmpty();
  built.createBlankDocument();

  let p = 0;
  for (const line of spec.before ?? []) {
    if (line) built.insertText(0, p, 0, line);
    built.splitParagraph(0, p, built.getParagraphLength(0, p));
    p++;
  }
  const outer = putTable(built, p, spec.cells);

  // 표 뒤 문단: 코어가 표 다음에 빈 문단을 하나 두므로 거기에 이어 쓴다.
  const after = spec.after ?? [];
  let q = outer.paraIdx + 1;
  after.forEach((line, i) => {
    if (line) built.insertText(0, q, 0, line);
    if (i < after.length - 1) {
      built.splitParagraph(0, q, built.getParagraphLength(0, q));
      q++;
    }
  });

  if (spec.nested) {
    const [row, col] = spec.nested.at;
    const cols = Math.max(...spec.cells.map((r) => r.length));
    // 임시 표를 놓을 문단을 맨 끝에 하나 더 만든다.
    const tail = built.getParagraphCount(0) - 1;
    built.splitParagraph(0, tail, built.getParagraphLength(0, tail));
    const temp = putTable(built, tail + 1, spec.nested.cells);
    built.copyControl(0, temp.paraIdx, '', temp.controlIdx);
    built.pasteInternalInCell(0, outer.paraIdx, outer.controlIdx, row * cols + col, 0, 0);
    built.deleteTableControl(0, temp.paraIdx, temp.controlIdx);
  }

  tweak?.(built);
  const bytes = format === 'hwpx' ? built.exportHwpx() : built.exportHwp();
  const doc = new Doc(new Uint8Array(bytes));
  return { doc, model: new HwpModel(doc, format), host: outer.paraIdx };
}

/** 표 안의 표 하나를 코어의 경로 함수로 가리키는 값: 가장 바깥 표가 놓인 본문 문단, 그 표에 이르는 앞 단계들, 표의 컨트롤 번호 */
export interface InnerTableAt {
  host: number;
  outer: Array<{ controlIndex: number; cellIndex: number; cellParaIndex: number }>;
  control: number;
}

export interface NestedTableSampleSpec {
  /** 표 앞 본문 줄들 */
  before?: string[];
  /** 바깥 표(본문에 놓인 표)의 칸 글 */
  cells: string[][];
  /** 안쪽 표를 놓을 바깥 표 칸 [행, 열](0부터). 그 칸 첫 문단의 글 뒤에 놓는다. */
  at: [number, number];
  /** 바깥 칸에서 안쪽 표 앞에 둘 문단들(있으면 안쪽 표는 그 뒤의 새 문단에 놓인다) */
  leading?: string[];
  /** 깊이 3: 바깥 칸에 이 표를 놓고, 그 칸 at 에 inner 를 놓는다 */
  middle?: { cells: string[][]; at: [number, number] };
  /** 행을 넣을 안쪽 표의 칸 글 */
  inner: string[][];
  /** 표 뒤 본문 줄들 */
  after?: string[];
}

/**
 * 본문 표의 칸 안에 표(깊이 2, middle 이 있으면 깊이 3)를 코어의 createTableInCellByPath 로 만든 문서를 파일로 내보낸 뒤 다시 연다.
 * tweak 은 내보내기 전에 안쪽 표를 꾸미는 데 쓴다. inner 는 안쪽 표의 자리다(내보냈다 다시 열어도 같다).
 */
export function openNestedTableSample(
  spec: NestedTableSampleSpec,
  format: HwpFormat = 'hwp',
  tweak?: (doc: HwpDocument, inner: InnerTableAt) => void,
): { doc: HwpDocument; model: HwpModel; inner: InnerTableAt } {
  const Doc = loadNodeCore();
  const built = Doc.createEmpty();
  built.createBlankDocument();
  let p = 0;
  for (const line of spec.before ?? []) {
    if (line) built.insertText(0, p, 0, line);
    built.splitParagraph(0, p, built.getParagraphLength(0, p));
    p++;
  }
  const outer = putTable(built, p, spec.cells);
  const after = spec.after ?? [];
  let q = outer.paraIdx + 1;
  after.forEach((line, i) => {
    if (line) built.insertText(0, q, 0, line);
    if (i < after.length - 1) {
      built.splitParagraph(0, q, built.getParagraphLength(0, q));
      q++;
    }
  });

  const host = outer.paraIdx;
  type Step = InnerTableAt['outer'][number];
  /** cell(첫 문단 경로)의 첫 문단 글 뒤에 표를 만들고 칸 글을 채운다. 새 표의 첫 칸 경로를 돌려준다. */
  const place = (cell: Step[], cells: string[][], leading: string[] = []): Step[] => {
    const at = cell.slice(0, -1);
    const end = cell[cell.length - 1] as Step;
    let para = 0;
    for (const line of leading) {
      const path = JSON.stringify([...at, { ...end, cellParaIndex: para }]);
      built.splitParagraphInCellByPath(0, host, path, built.getCellParagraphLengthByPath(0, host, path));
      para++;
      const next = JSON.stringify([...at, { ...end, cellParaIndex: para }]);
      if (line) built.insertTextInCellByPath(0, host, next, 0, line);
    }
    // leading 이 있으면 마지막 줄 뒤에 빈 문단을 하나 더 만들어 그곳에 표를 놓는다.
    if (leading.length > 0) {
      const path = JSON.stringify([...at, { ...end, cellParaIndex: para }]);
      built.splitParagraphInCellByPath(0, host, path, built.getCellParagraphLengthByPath(0, host, path));
      para++;
    }
    const target = JSON.stringify([...at, { ...end, cellParaIndex: para }]);
    const cols = Math.max(...cells.map((r) => r.length));
    const made = JSON.parse(
      built.createTableInCellByPath(0, host, target, built.getCellParagraphLengthByPath(0, host, target), JSON.stringify({ rowCount: cells.length, colCount: cols, treatAsChar: true })),
    ) as { ok: boolean; cellPath: Step[] };
    if (!made.ok) throw new Error('시험 문서에 표 안의 표를 만들지 못했어요.');
    const base = made.cellPath.slice(0, -1);
    const tableStep = made.cellPath[made.cellPath.length - 1] as Step;
    cells.forEach((row, r) =>
      row.forEach((text, c) => {
        if (text) built.insertTextInCellByPath(0, host, JSON.stringify([...base, { controlIndex: tableStep.controlIndex, cellIndex: r * cols + c, cellParaIndex: 0 }]), 0, text);
      }),
    );
    return made.cellPath;
  };
  const outerCols = Math.max(...spec.cells.map((r) => r.length));
  const outerCell: Step[] = [{ controlIndex: outer.controlIdx, cellIndex: spec.at[0] * outerCols + spec.at[1], cellParaIndex: 0 }];
  let firstCell: Step[];
  if (spec.middle) {
    const mid = place(outerCell, spec.middle.cells, spec.leading);
    const midCols = Math.max(...spec.middle.cells.map((r) => r.length));
    const midStep = mid[mid.length - 1] as Step;
    firstCell = place([...mid.slice(0, -1), { controlIndex: midStep.controlIndex, cellIndex: spec.middle.at[0] * midCols + spec.middle.at[1], cellParaIndex: 0 }], spec.inner);
  } else {
    firstCell = place(outerCell, spec.inner, spec.leading);
  }
  const inner: InnerTableAt = { host, outer: firstCell.slice(0, -1), control: (firstCell[firstCell.length - 1] as Step).controlIndex };

  tweak?.(built, inner);
  const bytes = format === 'hwpx' ? built.exportHwpx() : built.exportHwp();
  const doc = new Doc(new Uint8Array(bytes));
  return { doc, model: new HwpModel(doc, format), inner };
}

/** 시험용 문서에 만들 머리말·꼬리말 하나 */
export interface HeaderFooterSpec {
  /** 적용 쪽: 0 양쪽(기본), 1 짝수 쪽, 2 홀수 쪽 */
  applyTo?: 0 | 1 | 2;
  /** 문단마다 한 줄 */
  lines: string[];
  /** 글자 서식을 줄 범위(첫 문단 안의 글자 위치 [start, end)) */
  format?: Array<{ start: number; end: number; props: Record<string, unknown> }>;
}

/** 시험용 문서에 만들 각주·미주 하나 */
export interface NoteSpec {
  kind?: 'footnote' | 'endnote';
  /** 이것을 달 본문 문단 번호와, 그 문단 안 글자 위치 */
  para: number;
  at: number;
  /** 각주 안 문단마다 한 줄(번호 자리 뒤에 이어 쓴다) */
  lines: string[];
}

export interface AreaSampleSpec {
  /** 본문 줄들(줄마다 한 문단) */
  body: string[];
  headers?: HeaderFooterSpec[];
  footers?: HeaderFooterSpec[];
  notes?: NoteSpec[];
}

/**
 * 본문 줄에 머리말·꼬리말·각주·미주를 단 문서를 만들어 파일로 내보낸 뒤 다시 연다(실제 파일을 여는 것과 같은 경로).
 * 각주는 뒤쪽 것부터 달아서, 같은 문단에 여럿을 달아도 앞에서 단 각주의 컨트롤 번호가 밀리지 않게 한다.
 */
export function openAreaSample(
  spec: AreaSampleSpec,
  format: HwpFormat = 'hwp',
  tweak?: (doc: HwpDocument) => void,
  options: { reopen?: boolean } = {},
): { doc: HwpDocument; model: HwpModel } {
  const Doc = loadNodeCore();
  const built = Doc.createEmpty();
  built.createBlankDocument();
  spec.body.forEach((line, i) => {
    if (line) built.insertText(0, i, 0, line);
    if (i < spec.body.length - 1) built.splitParagraph(0, i, built.getParagraphLength(0, i));
  });

  const area = (isHeader: boolean, hf: HeaderFooterSpec): void => {
    const applyTo = hf.applyTo ?? 0;
    built.createHeaderFooter(0, isHeader, applyTo);
    hf.lines.forEach((line, q) => {
      if (line) built.insertTextInHeaderFooter(0, isHeader, applyTo, q, 0, line);
      if (q < hf.lines.length - 1) built.splitParagraphInHeaderFooter(0, isHeader, applyTo, q, [...line].length);
    });
    for (const f of hf.format ?? []) built.applyCharFormatInHeaderFooter(0, isHeader, applyTo, 0, f.start, 0, f.end, JSON.stringify(f.props));
  };
  (spec.headers ?? []).forEach((h) => area(true, h));
  (spec.footers ?? []).forEach((f) => area(false, f));

  const notes = [...(spec.notes ?? [])].sort((a, b) => b.para - a.para || b.at - a.at);
  for (const n of notes) {
    const made = JSON.parse(n.kind === 'endnote' ? built.insertEndnote(0, n.para, n.at) : built.insertFootnote(0, n.para, n.at)) as { paraIdx: number; controlIdx: number };
    // 첫 문단은 번호 자리(2글자) 뒤에 모든 줄을 이어 쓴 뒤, 줄 경계에서 뒤쪽부터 쪼갠다.
    // 코어 0.9.2 의 각주 문단 쪼개기는 글 읽기와 같은 글자 위치를 쓴다(0.8.6 에서는 번호 자리 때문에 한 글자 앞으로 쏠려 +1 로 맞췄다.
    // 두 코어를 불러 "  ABCDEFG" 를 위치 3 에서 쪼개 보니 0.8.6 은 "  "|"ABCDEFG", 0.9.2 는 "  A"|"BCDEFG"였다). 맞게 쪼개졌는지 아래에서 확인한다.
    built.insertTextInFootnote(0, made.paraIdx, made.controlIdx, 0, 2, n.lines.join(''));
    let boundary = 2 + [...n.lines.join('')].length;
    for (let q = n.lines.length - 1; q >= 1; q--) {
      boundary -= [...(n.lines[q] as string)].length;
      built.splitParagraphInFootnote(0, made.paraIdx, made.controlIdx, 0, boundary);
    }
    const got = (JSON.parse(built.getFootnoteInfo(0, made.paraIdx, made.controlIdx)) as { texts: string[] }).texts.map((t, q) => (q === 0 ? t.slice(2) : t));
    if (JSON.stringify(got) !== JSON.stringify(n.lines)) throw new Error(`시험 문서의 각주를 줄 단위로 만들지 못했어요: ${JSON.stringify(got)}`);
  }

  tweak?.(built);
  // reopen: false 면 내보내지 않고 만든 문서를 그대로 쓴다(내보내기 때 사라지는 시험용 표시 문자를 시험할 때).
  if (options.reopen === false) return { doc: built, model: new HwpModel(built, format) };
  const bytes = format === 'hwpx' ? built.exportHwpx() : built.exportHwp();
  const doc = new Doc(new Uint8Array(bytes));
  return { doc, model: new HwpModel(doc, format) };
}

/** 시험용 문서에 만들 글상자 하나 */
export interface BoxSpec {
  /** 이 글상자를 놓을 본문 문단 번호(`body` 의 줄 번호) */
  para: number;
  /** 글상자 안 문단마다 한 줄(빈 목록이면 글이 없는 글상자) */
  lines: string[];
}

export interface BoxSampleSpec {
  /** 본문 줄들(줄마다 한 문단) */
  body: string[];
  /** 본문 문단에 놓는 글상자들(문서 순서는 문단 번호 순이고, 한 문단에 둘 이상이면 적은 순서) */
  boxes?: BoxSpec[];
  /** 본문 문단에 표를 놓고 그 칸 하나에 글상자를 놓는다(표 칸 안의 글상자). at 은 [행, 열](0부터). */
  cellBox?: { para: number; cells: string[][]; at: [number, number]; lines: string[] };
  /** 본문에 놓인 글상자(boxes 의 몇 번째인가) 안에 글상자를 하나 더 놓는다(글상자 안의 글상자) */
  innerBox?: { outer: number; lines: string[] };
  /** 본문에 놓인 글상자(boxes 의 몇 번째인가) 안에 표를 하나 놓는다(글상자 안의 표) */
  innerTable?: { outer: number; cells: string[][] };
}

export interface BoxSampleInfo {
  doc: HwpDocument;
  model: HwpModel;
  /** 본문에 놓인 글상자마다 놓인 본문 문단 번호와 컨트롤 번호(내보냈다 다시 연 뒤의 값) */
  boxes: Array<{ para: number; control: number }>;
}

/** 본문 문단 para 에 글상자를 만들고 글을 채운다. 글상자가 놓인 문단 번호와 컨트롤 번호를 돌려준다. */
function putBox(d: HwpDocument, para: number, lines: string[]): { paraIdx: number; controlIdx: number } {
  const made = JSON.parse(
    d.createShapeControl(JSON.stringify({ sectionIdx: 0, paraIdx: para, charOffset: 0, width: 12000, height: 4000, horzOffset: 0, vertOffset: 0, shapeType: 'textbox', treatAsChar: false, textWrap: 'Square' })),
  ) as { paraIdx: number; controlIdx: number };
  fillBox(d, made.paraIdx, made.controlIdx, lines);
  return made;
}

/** 글상자 안 문단들에 글을 채운다(첫 문단은 이미 있고, 나머지는 문단 나누기로 늘린다). */
function fillBox(d: HwpDocument, para: number, control: number, lines: string[]): void {
  lines.forEach((line, q) => {
    if (q > 0) d.splitParagraphInCell(0, para, control, 0, q - 1, [...(lines[q - 1] as string)].length);
    if (line) d.insertTextInCellByPath(0, para, JSON.stringify([{ controlIndex: control, cellIndex: 0, cellParaIndex: q }]), 0, line);
  });
}

/**
 * 본문 줄에 글상자를 놓은 문서를 만들어 파일(바이트)로 내보낸다. 글상자가 놓인 문단·컨트롤 번호는 내보내기 전의 값이다(내보냈다 다시 열어도 같다).
 * 표 칸·글상자 안의 글상자와 글상자 안의 표는 코어에 직접 만드는 함수가 없어서, 본문 끝에 임시로 만들어 복사한 뒤 붙이고 임시 개체는 지운다
 * (그래서 그런 구조를 쓰면 본문 끝에 빈 문단이 하나 남는다).
 */
export function buildBoxSample(spec: BoxSampleSpec, format: HwpFormat = 'hwp', tweak?: (doc: HwpDocument) => void): { bytes: Uint8Array; boxes: BoxSampleInfo['boxes'] } {
  const Doc = loadNodeCore();
  const built = Doc.createEmpty();
  built.createBlankDocument();
  spec.body.forEach((line, i) => {
    if (line) built.insertText(0, i, 0, line);
    if (i < spec.body.length - 1) built.splitParagraph(0, i, built.getParagraphLength(0, i));
  });

  const needsTemp = spec.cellBox !== undefined || spec.innerBox !== undefined || spec.innerTable !== undefined;
  const tempPara = spec.body.length; // 임시 개체를 놓을 문단(본문 끝에 하나 더 둔다)
  if (needsTemp) built.splitParagraph(0, spec.body.length - 1, built.getParagraphLength(0, spec.body.length - 1));

  const placed = (spec.boxes ?? []).map((b) => putBox(built, b.para, b.lines));

  if (spec.cellBox) {
    const { para, cells, at, lines } = spec.cellBox;
    const cols = Math.max(...cells.map((r) => r.length));
    const t = JSON.parse(built.createTable(0, para, 0, cells.length, cols)) as { paraIdx: number; controlIdx: number };
    cells.forEach((row, r) =>
      row.forEach((text, c) => {
        if (text) built.insertTextInCell(0, t.paraIdx, t.controlIdx, r * cols + c, 0, 0, text);
      }),
    );
    const temp = putBox(built, tempPara, lines);
    built.copyControl(0, temp.paraIdx, '', temp.controlIdx);
    built.pasteInternalInCell(0, t.paraIdx, t.controlIdx, at[0] * cols + at[1], 0, 0);
    built.deleteShapeControl(0, temp.paraIdx, temp.controlIdx);
  }
  if (spec.innerBox) {
    const outer = placed[spec.innerBox.outer] as { paraIdx: number; controlIdx: number };
    const temp = putBox(built, tempPara, spec.innerBox.lines);
    built.copyControl(0, temp.paraIdx, '', temp.controlIdx);
    built.pasteInternalInCellByPath(0, outer.paraIdx, JSON.stringify([{ controlIndex: outer.controlIdx, cellIndex: 0, cellParaIndex: 0 }]), 0);
    built.deleteShapeControl(0, temp.paraIdx, temp.controlIdx);
  }
  if (spec.innerTable) {
    const outer = placed[spec.innerTable.outer] as { paraIdx: number; controlIdx: number };
    const t = putTable(built, tempPara, spec.innerTable.cells);
    built.copyControl(0, t.paraIdx, '', t.controlIdx);
    // 글상자 첫 문단의 끝에 붙인다(그 문단에 이미 든 글 뒤).
    const path = JSON.stringify([{ controlIndex: outer.controlIdx, cellIndex: 0, cellParaIndex: 0 }]);
    built.pasteInternalInCellByPath(0, outer.paraIdx, path, built.getCellParagraphLengthByPath(0, outer.paraIdx, path));
    built.deleteTableControl(0, t.paraIdx, t.controlIdx);
  }

  tweak?.(built);
  const bytes = format === 'hwpx' ? built.exportHwpx() : built.exportHwp();
  return { bytes: new Uint8Array(bytes), boxes: placed.map((p) => ({ para: p.paraIdx, control: p.controlIdx })) };
}

/** buildBoxSample 로 만든 파일을 다시 열어(실제 파일을 여는 것과 같은 경로) 모델과 함께 돌려준다. */
export function openBoxSample(spec: BoxSampleSpec, format: HwpFormat = 'hwp', tweak?: (doc: HwpDocument) => void): BoxSampleInfo {
  const Doc = loadNodeCore();
  const { bytes, boxes } = buildBoxSample(spec, format, tweak);
  const doc = new Doc(bytes);
  return { doc, model: new HwpModel(doc, format), boxes };
}

/** 한 픽셀짜리 PNG(시험용 그림) */
export const TEST_PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));

/** 코어가 표 캡션을 가리키는 칸 번호 */
export const TABLE_CAPTION_CELL = 65534;

/** 시험용 문서에 만들 그림·표 캡션 */
export interface CaptionSampleSpec {
  /** 본문 줄들(줄마다 한 문단). 개체를 놓을 줄은 빈 문자열로 둔다. */
  body: string[];
  /** 본문 문단 para 에 그림을 놓고 글 캡션을 단다. caption 은 번호 자리 뒤에 이어 쓸 글(없으면 "그림 번호"만 있는 캡션) */
  pictures?: Array<{ para: number; caption?: string }>;
  /** 본문 문단 para 에 표를 놓고 글 캡션을 단다. direction 은 캡션 위치(기본 아래) */
  tables?: Array<{ para: number; cells: string[][]; caption?: string; direction?: 'top' | 'bottom' }>;
}

export interface CaptionSampleInfo {
  doc: HwpDocument;
  model: HwpModel;
  /** 문서 순서로 센 그림·표가 놓인 본문 문단 번호와 컨트롤 번호(내보냈다 다시 연 뒤의 값) */
  pictures: Array<{ para: number; control: number }>;
  tables: Array<{ para: number; control: number }>;
}

/**
 * 코어가 새 캡션에 넣는 글 뒤에 공백과 글을 이어 써서 실제 문서처럼 "라벨 + 공백 + 번호 자리 + 공백 + 글"로 만든다
 * (내보낸 HWPX 의 XML 에서 `그림 ` + autoNum + ` 글` 이 되는 모양이다).
 * 코어 0.9.2 가 새 캡션에 넣는 글은 "그림  "(라벨 + 공백 + 번호 자리)이고 XML 로는 `그림 ` + autoNum 이다. 그래서 글 끝(번호 뒤)에 이어 쓰기만 한다.
 * (0.8.6 은 "라벨 + 번호 자리 + 공백"을 넣어서 라벨 뒤에 공백을 하나 더 넣어야 했다. 두 코어를 불러 내보낸 XML 로 확인했다.)
 */
function dressCaption(raw: { length(): number; insert(offset: number, text: string): void }, text: string | undefined): void {
  if (text) raw.insert(raw.length(), ` ${text}`);
}

/**
 * 본문 줄에 글 캡션이 달린 그림·표를 놓은 문서를 만들어 파일(바이트)로 내보낸다. 그림·표가 놓인 문단·컨트롤 번호는 내보내기 전의 값이다(다시 열어도 같다).
 * 개체는 뒤쪽 문단부터 놓는다(표를 놓으면 코어가 뒤에 문단을 하나 더 만들어 뒤 번호를 밀기 때문). 그림·표의 위치는 만든 뒤 컨트롤 목록에서 읽는다.
 */
export function buildCaptionSample(
  spec: CaptionSampleSpec,
  format: HwpFormat = 'hwp',
  tweak?: (doc: HwpDocument, placed: Pick<CaptionSampleInfo, 'pictures' | 'tables'>) => void,
): { bytes: Uint8Array } & Pick<CaptionSampleInfo, 'pictures' | 'tables'> {
  const Doc = loadNodeCore();
  const built = Doc.createEmpty();
  built.createBlankDocument();
  spec.body.forEach((line, i) => {
    if (line) built.insertText(0, i, 0, line);
    if (i < spec.body.length - 1) built.splitParagraph(0, i, built.getParagraphLength(0, i));
  });

  type Item = { para: number; picture?: NonNullable<CaptionSampleSpec['pictures']>[number]; table?: NonNullable<CaptionSampleSpec['tables']>[number] };
  const items: Item[] = [...(spec.pictures ?? []).map((picture) => ({ para: picture.para, picture })), ...(spec.tables ?? []).map((table) => ({ para: table.para, table }))];
  for (const item of items.sort((a, b) => b.para - a.para)) {
    if (item.picture) {
      const made = JSON.parse(built.insertPicture(0, item.para, 0, '', TEST_PNG, 7200, 7200, 1, 1, 'png', '시험 그림')) as { paraIdx: number; controlIdx: number };
      built.setPictureProperties(0, made.paraIdx, made.controlIdx, JSON.stringify({ hasCaption: true }));
      const path = JSON.stringify([{ controlIndex: made.controlIdx, cellIndex: 0, cellParaIndex: 0 }]);
      dressCaption(
        { length: () => built.getCellParagraphLengthByPath(0, made.paraIdx, path), insert: (o, t) => void built.insertTextInCellByPath(0, made.paraIdx, path, o, t) },
        item.picture.caption,
      );
    } else if (item.table) {
      const t = item.table;
      const cols = Math.max(...t.cells.map((r) => r.length));
      const made = JSON.parse(built.createTable(0, t.para, 0, t.cells.length, cols)) as { paraIdx: number; controlIdx: number };
      t.cells.forEach((row, r) =>
        row.forEach((text, c) => {
          if (text) built.insertTextInCell(0, made.paraIdx, made.controlIdx, r * cols + c, 0, 0, text);
        }),
      );
      built.setTableProperties(0, made.paraIdx, made.controlIdx, JSON.stringify({ hasCaption: true, captionDirection: t.direction === 'top' ? 2 : 3 }));
      dressCaption(
        {
          length: () => built.getCellParagraphLength(0, made.paraIdx, made.controlIdx, TABLE_CAPTION_CELL, 0),
          insert: (o, text) => void built.insertTextInCell(0, made.paraIdx, made.controlIdx, TABLE_CAPTION_CELL, 0, o, text),
        },
        t.caption,
      );
    }
  }

  // 그림·표가 놓인 자리를 컨트롤 목록(본문 것만)에서 문서 순서로 읽는다.
  const controls = (JSON.parse(built.getControls()) as Array<{ ctrlId: string; list: number; para: number; controlIndex: number }>).filter((c) => c.list === 0);
  const place = (id: string): Array<{ para: number; control: number }> => controls.filter((c) => c.ctrlId.trim() === id).map((c) => ({ para: c.para, control: c.controlIndex }));

  const placed = { pictures: place('gso'), tables: place('tbl') };
  tweak?.(built, placed);
  const bytes = format === 'hwpx' ? built.exportHwpx() : built.exportHwp();
  return { bytes: new Uint8Array(bytes), ...placed };
}

/** buildCaptionSample 로 만든 파일을 다시 열어(실제 파일을 여는 것과 같은 경로) 모델과 함께 돌려준다. */
export function openCaptionSample(
  spec: CaptionSampleSpec,
  format: HwpFormat = 'hwp',
  tweak?: (doc: HwpDocument, placed: Pick<CaptionSampleInfo, 'pictures' | 'tables'>) => void,
): CaptionSampleInfo {
  const Doc = loadNodeCore();
  const { bytes, pictures, tables } = buildCaptionSample(spec, format, tweak);
  const doc = new Doc(bytes);
  return { doc, model: new HwpModel(doc, format), pictures, tables };
}
