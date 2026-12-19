// 양식 채우기(docs/WORKFLOW.md W2)의 한글 쪽: 채울 곳(FormField)에 글을 넣고(여러 줄이면 문단을 늘린다), 넣은 것을 되돌린다.
// 화면과의 약속은 web/src/forms/fill.ts 에 있다.
//
// 넣는 규칙
// - 글은 줄(\r\n, \r, \n)마다 문단 하나다. 탭 말고 다른 제어 문자가 든 글과 공백뿐인 글은 넣지 않는다.
// - 대상은 field.paragraphs(문서 순서)이고 모두 한 목록(본문 한 구역, 또는 표 칸·글상자 하나)에 있어야 한다. 머리말·꼬리말·각주·캡션은 아직 넣지 않는다.
// - 첫 문단은 field.keep(앞 공백 다음의 글머리·이름)을 남기고 그 뒤를 바꾼다. 글머리 줄은 줄마다 자기 글머리를 남긴다.
//   예시·형식 문단은 앞 공백을 남긴다(field.current 와 넣을 글에는 앞뒤 공백이 없다). 빈 칸·서술형의 공백뿐인 문단은 공백까지 바꾼다.
//   글머리 뒤에 공백이 없으면("ㅇ") 글 앞에 공백 하나를 넣는다.
// - 바뀌지 않은 앞뒤 글은 건드리지 않는다(앞뒤로 같은 글을 빼고 가운데만 바꾼다). 넣은 글은 바꾼 자리 첫 글자의 모양(빈 문단이면 빈 문단의 글자 모양)을 잇고,
//   검정(#000000)으로, 기울임을 풀어 둔다. 남은 글 가운데 파랑·회색 글자도 검정으로 바꾼다(keep 의 글자는 건드리지 않는다. 글머리가 붙은 예시는 글머리도 예시의 색이라 검정으로 바꾼다).
// - empty·narrative: 빈 문단부터 채우고, 모자라면 마지막에 채운 문단 뒤에 문단을 늘린다. 남는 빈 문단은 둔다.
//   작성요령만 든 칸(빈 문단 없이 작성요령 문단뿐)은 작성요령을 지우라고 했으면 그 글을 값으로 바꾸고, 아니면 작성요령 뒤에 문단을 늘려 넣는다.
// - bullet: 있는 글머리 줄부터 채우고, 모자라면 늘려서 앞 줄과 같은 글머리(같은 글자 모양)를 붙인다. 남는 글머리 줄은 둔다.
// - example·format: 줄이 모자라면 남는 문단을 지운다(첫 문단은 늘 남는다). 많으면 늘리고 앞 공백을 잇는다. 글머리가 붙은 한 줄짜리 예시(keep 이 글머리)는 늘린 줄에도 글머리를 붙인다.
// - 늘린 문단은 앞 문단의 문단 모양·글자 모양을 잇는다(코어의 문단 나누기가 그렇게 한다).
// - removeGuide: field.cellGuides(같은 칸 안의 작성요령 문단) 가운데 같은 목록에 있는 것을 지운다.
//   칸의 첫 문단을 지울 때는 다음 문단을 그 자리로 합치고 문단 모양 번호를 옮겨 입힌다. 그래서 본문에 바로 놓인 표의 칸(문단 모양을 읽고 쓸 수 있는 칸)에서만,
//   두 문단의 스타일이 같을 때만 한다.
// - 표·그림·글상자·누름틀 같은 컨트롤이 든 문단은 쓰지도 지우지도 않는다(그런 칸은 unsupported). 코어로 그 문단의 글을 바꿀 때 컨트롤이 어디로 가는지 확인하지 않았다.
// - field.current 와 지금 글이 다르면 stale. 빈 칸 갈래는 작성요령이 아닌 대상 문단이 비어 있어야 한다.
// - 한 곳은 전부 되거나 전혀 안 된다. 넣다가 실패하면 그 곳에서 한 일을 거꾸로 되돌리고(그것도 실패하면 묶음 전 스냅숏으로 돌려 그 곳만 빼고 다시 넣는다) 나머지는 넣는다.
// - 문단 번호가 밀리므로 뒤쪽 채울 곳부터 넣는다. results·undo 의 번호는 묶음이 끝난 뒤 번호이고, shifts 는 일어난 순서다.
//
// 되돌리기: undo.data 에 이 곳에서 한 일(글 넣기·지우기·글자 모양·문단 나누기·합치기·문단 모양)을 목록 안 상대 위치로 적어 두고, 거꾸로 한다.
//   문단 칸 번호는 넣지 않는다(화면이 rebaseUndo 로 undo.paragraphs 만 옮긴다). 자리는 undo.paragraphs[0] 의 문단 칸에서 다시 찾고,
//   구역·표 칸 경로(컨트롤·칸 번호)와, "그 앞에 컨트롤이 든 문단이 몇 개인가"(본문 문단과 경로의 단계마다)가 넣을 때와 같은지 본다.
//   컨트롤이 든 문단은 채우기가 늘리거나 지우지 않으므로 이 수는 다른 곳을 채우거나 되돌려도 그대로이고, 사용자가 표를 넣거나 지우면 달라진다.
//   그 뒤 그 자리의 글이 넣은 뒤의 글과 같은지 보고, 다르면 문서를 건드리지 않고 stale 이다.
//   모델 객체에 상태를 숨겨 두지 않는다(사용자가 편집기에서 고치면 모델을 새로 읽는다).
import { applyChoices, choiceEdits, readChoices } from '../../forms/choices';
import type { FieldFill, FillFailure, FillOne, FillResult, FillUndo, ParagraphShift, UndoResult } from '../../forms/fill';
import { isFillable } from '../../forms/fill';
import { isBlue, isBulletKeep, isGray } from '../../forms/text';
import type { CellStep, FillHost, HwpDocLike, PathSlot, Slot } from './model';

// ───────────────────────── 작은 도구 ─────────────────────────

const cps = (s: string): string[] => [...s];
const cpLen = (s: string): number => cps(s).length;
const last = <T>(list: readonly T[]): T => list[list.length - 1] as T;

const stale = (message: string): FillFailure => ({ ok: false, reason: 'stale', message });
const unsupported = (message: string): FillFailure => ({ ok: false, reason: 'unsupported', message });
const failed = (message: string): FillFailure => ({ ok: false, reason: 'failed', message });

/** 넣는 줄에 있으면 안 되는 제어 문자(탭은 된다. 줄바꿈은 이미 줄로 나눴다) */
const CONTROL_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F]/u;
/** 코어가 "그 컨트롤이 없다"고 알리는 오류(나머지 오류는 컨트롤이 있다고 본다) */
const NO_CONTROL = /범위 초과|out of range/i;
const BLACK = '#000000';
const BLACK_PROPS = JSON.stringify({ textColor: BLACK, italic: false });

/** 코어 함수가 실패했다(이 곳에서 한 일을 되돌리고 실패로 알린다) */
class CoreError extends Error {}

export const okOf = (raw: string): boolean => {
  try {
    return (JSON.parse(raw) as { ok?: boolean }).ok === true;
  } catch {
    return false;
  }
};
const must = (raw: string, what: string): string => {
  if (!okOf(raw)) throw new CoreError(`한글 편집기가 ${what} 못했어요.`);
  return raw;
};

const isPathSlot = (slot: Slot): slot is PathSlot => slot.kind === 'cell' || slot.kind === 'box' || slot.kind === 'caption';
const sameStep = (a: CellStep, b: CellStep): boolean => a.controlIndex === b.controlIndex && a.cellIndex === b.cellIndex && a.cellParaIndex === b.cellParaIndex;

// ───────────────────────── 문단 목록 ─────────────────────────

/** 문단 목록 하나: 본문 한 구역(host 가 null), 또는 표 칸·글상자 하나(가장 바깥 표가 놓인 본문 문단 host 와 그 칸까지의 경로) */
interface List {
  sec: number;
  host: number | null;
  /** 칸까지의 경로. 마지막 단계의 cellParaIndex 는 쓰지 않는다(목록 안 위치는 따로 센다). 본문이면 빈 목록 */
  steps: CellStep[];
}

/** 문단 칸이 든 목록과 그 안의 위치. 머리말·꼬리말·각주·캡션은 null(아직 넣지 않는다) */
function listOf(slot: Slot): { list: List; pos: number } | null {
  if (slot.kind === 'body') return { list: { sec: slot.sec, host: null, steps: [] }, pos: slot.para };
  if (slot.kind === 'cell' || slot.kind === 'box') return { list: { sec: slot.sec, host: slot.host, steps: slot.path.map((s) => ({ ...s })) }, pos: last(slot.path).cellParaIndex };
  return null;
}

function sameList(a: List, b: List): boolean {
  if (a.sec !== b.sec || a.host !== b.host || a.steps.length !== b.steps.length) return false;
  const d = a.steps.length;
  for (let i = 0; i < d - 1; i++) if (!sameStep(a.steps[i] as CellStep, b.steps[i] as CellStep)) return false;
  if (d === 0) return true;
  const x = last(a.steps);
  const y = last(b.steps);
  return x.controlIndex === y.controlIndex && x.cellIndex === y.cellIndex;
}

/** 경로 path 가 목록 l(깊이 d) 의 문단이나 그 아래(그 문단에 놓인 표·글상자 안)를 가리키는가. 가리키면 목록 안 위치 */
function pathPos(path: readonly CellStep[], l: List, below: boolean): number | null {
  const d = l.steps.length;
  if (below ? path.length <= d : path.length < d) return null;
  for (let i = 0; i < d - 1; i++) if (!sameStep(path[i] as CellStep, l.steps[i] as CellStep)) return null;
  const a = path[d - 1] as CellStep;
  const b = l.steps[d - 1] as CellStep;
  return a.controlIndex === b.controlIndex && a.cellIndex === b.cellIndex ? a.cellParaIndex : null;
}

/** 문단 칸이 목록의 문단이면 그 위치, 목록의 문단 아래(그 문단에 놓인 표 칸·각주 등)면 'below', 아니면 'out' */
function relation(slot: Slot, l: List): number | 'below' | 'out' {
  if (l.host === null) {
    if (slot.kind === 'hf' || slot.sec !== l.sec) return 'out';
    return slot.kind === 'body' ? slot.para : 'below';
  }
  if (!isPathSlot(slot) || slot.sec !== l.sec || slot.host !== l.host) return 'out';
  const d = l.steps.length;
  if (pathPos(slot.path, l, false) === null) return 'out';
  if (slot.path.length > d) return 'below';
  return slot.kind === 'caption' ? 'out' : (last(slot.path).cellParaIndex as number);
}

/** 코어 함수로 목록의 문단을 읽고 고친다(위치·길이는 코어의 글자 수) */
class Paras {
  constructor(private readonly doc: HwpDocLike) {}

  pathJson(l: List, q: number): string {
    const steps = l.steps.slice(0, -1);
    const end = last(l.steps);
    return JSON.stringify([...steps, { controlIndex: end.controlIndex, cellIndex: end.cellIndex, cellParaIndex: q }]);
  }

  /** 본문에 바로 놓인 표의 칸(평평한 함수로 문단 모양·스타일을 읽고 쓸 수 있다)이면 그 단계 */
  flat(l: List): CellStep | null {
    return l.host !== null && l.steps.length === 1 ? (l.steps[0] as CellStep) : null;
  }

  count(l: List): number {
    return l.host === null ? this.doc.getParagraphCount(l.sec) : this.doc.getCellParagraphCountByPath(l.sec, l.host, this.pathJson(l, 0));
  }

  len(l: List, q: number): number {
    return l.host === null ? this.doc.getParagraphLength(l.sec, q) : this.doc.getCellParagraphLengthByPath(l.sec, l.host, this.pathJson(l, q));
  }

  text(l: List, q: number): string {
    const n = this.len(l, q);
    if (n <= 0) return '';
    return l.host === null ? this.doc.getTextRange(l.sec, q, 0, n) : this.doc.getTextInCellByPath(l.sec, l.host, this.pathJson(l, q), 0, n);
  }

  char(l: List, q: number, off: number): { id: number; color: string; italic: boolean } {
    const raw = l.host === null ? this.doc.getCharPropertiesAt(l.sec, q, off) : this.doc.getCellCharPropertiesAtByPath(l.sec, l.host, this.pathJson(l, q), off);
    const c = JSON.parse(raw) as { charShapeId?: number; textColor?: string; italic?: boolean };
    if (typeof c.charShapeId !== 'number') throw new CoreError('한글 편집기가 글자 모양을 알려 주지 않았어요.');
    return { id: c.charShapeId, color: (c.textColor ?? BLACK).toLowerCase(), italic: Boolean(c.italic) };
  }

  insert(l: List, q: number, off: number, text: string): void {
    must(l.host === null ? this.doc.insertText(l.sec, q, off, text) : this.doc.insertTextInCellByPath(l.sec, l.host, this.pathJson(l, q), off, text), '글을 넣지');
  }

  remove(l: List, q: number, off: number, count: number): void {
    must(l.host === null ? this.doc.deleteText(l.sec, q, off, count) : this.doc.deleteTextInCellByPath(l.sec, l.host, this.pathJson(l, q), off, count), '글을 지우지');
  }

  setShape(l: List, q: number, start: number, end: number, id: number): void {
    must(
      l.host === null ? this.doc.setCharShapeId(l.sec, q, start, end, id) : this.doc.setCharShapeIdInCellByPath(l.sec, l.host, this.pathJson(l, q), start, end, id),
      '글자 모양을 입히지',
    );
  }

  format(l: List, q: number, start: number, end: number, props: string): void {
    must(
      l.host === null ? this.doc.applyCharFormat(l.sec, q, start, end, props) : this.doc.applyCharFormatInCellByPath(l.sec, l.host, this.pathJson(l, q), start, end, props),
      '글자 색을 바꾸지',
    );
  }

  split(l: List, q: number, off: number, meta: unknown): void {
    const m = meta === undefined ? undefined : JSON.stringify(meta);
    must(l.host === null ? this.doc.splitParagraph(l.sec, q, off, m) : this.doc.splitParagraphInCellByPath(l.sec, l.host, this.pathJson(l, q), off, m), '문단을 나누지');
  }

  /** 문단 q 를 앞 문단에 합친다. 지운 문단의 모양(removedParaMeta)을 돌려준다. */
  merge(l: List, q: number): unknown {
    const raw = must(l.host === null ? this.doc.mergeParagraph(l.sec, q) : this.doc.mergeParagraphInCellByPath(l.sec, l.host, this.pathJson(l, q)), '문단을 합치지');
    const meta = (JSON.parse(raw) as { removedParaMeta?: unknown }).removedParaMeta;
    if (meta === undefined || meta === null) throw new CoreError('한글 편집기가 지운 문단의 모양을 알려 주지 않았어요.');
    return meta;
  }

  /** 문단 모양 번호. 읽지 못하는 곳(표 안의 표 등)은 null */
  paraShape(l: List, q: number): number | null {
    const f = this.flat(l);
    if (l.host !== null && !f) return null;
    const raw = f ? this.doc.getCellParaPropertiesAt(l.sec, l.host as number, f.controlIndex, f.cellIndex, q) : this.doc.getParaPropertiesAt(l.sec, q);
    const id = (JSON.parse(raw) as { paraShapeId?: number }).paraShapeId;
    return typeof id === 'number' ? id : null;
  }

  setParaShape(l: List, q: number, id: number): void {
    const f = this.flat(l);
    if (l.host !== null && !f) throw new CoreError('표 안의 표에서는 문단 모양을 바꿀 수 없어요.');
    must(f ? this.doc.setCellParaShapeId(l.sec, l.host as number, f.controlIndex, f.cellIndex, q, id) : this.doc.setParaShapeId(l.sec, q, id), '문단 모양을 입히지');
  }

  /** 문단 스타일 번호. 읽지 못하면 null */
  style(l: List, q: number): number | null {
    const f = this.flat(l);
    if (l.host !== null && !f) return null;
    try {
      const raw = f ? this.doc.getCellStyleAt(l.sec, l.host as number, f.controlIndex, f.cellIndex, q) : this.doc.getStyleAt(l.sec, q);
      const id = (JSON.parse(raw) as { id?: number }).id;
      return typeof id === 'number' ? id : null;
    } catch {
      return null;
    }
  }

  /** 칸 문단에 컨트롤(표·그림·글상자·누름틀 등)이 들었는가. 첫 컨트롤을 표로 읽어 보고, "범위 초과"면 없다. 그 밖의 답은 있다고 본다. */
  cellHasControls(l: List, q: number): boolean {
    const steps = JSON.parse(this.pathJson(l, q)) as CellStep[];
    try {
      this.doc.getTableDimensionsByPath(l.sec, l.host as number, JSON.stringify([...steps, { controlIndex: 0, cellIndex: 0, cellParaIndex: 0 }]));
      return true;
    } catch (e) {
      return !NO_CONTROL.test(e instanceof Error ? e.message : String(e));
    }
  }
}

// ───────────────────────── 문단 칸 목록 고치기 ─────────────────────────

/** 한 번의 채우기·되돌리기 동안 문서와 문단 칸 목록을 함께 고친다. shifts 는 일어난 순서로 쌓인다. */
class Session {
  readonly paras: Paras;
  readonly slots: Slot[];
  readonly shifts: ParagraphShift[] = [];
  /** 표 칸 기록의 문단 칸 배열(양식 분석이 칸의 문단을 읽는 곳). 문단을 늘리고 줄일 때 함께 고친다. */
  private cellArrays: Map<Slot, Slot[]> | null = null;

  constructor(readonly host: FillHost) {
    this.paras = new Paras(host.doc);
    this.slots = host.slots();
  }

  locate(index: number): Slot | null {
    return Number.isInteger(index) && index >= 0 && index < this.slots.length ? (this.slots[index] ?? null) : null;
  }

  /** 목록 l 의 위치 q 문단의 문단 칸 번호(hint 근처에서 찾는다). 없으면 -1 */
  find(l: List, q: number, hint: number): number {
    const slots = this.slots;
    if (slots.length === 0) return -1;
    // 목록의 문단은 문서 순서로 놓이고 그 사이에 아래 칸(문단에 놓인 표 칸 등)이 낀다. hint 에서 위치가 q 이하인 문단까지 거슬러 올라간 뒤 앞으로 찾는다.
    let i = Math.min(Math.max(hint, 0), slots.length - 1);
    while (i > 0) {
      const r = relation(slots[i] as Slot, l);
      if (typeof r === 'number' && r <= q) break;
      i--;
    }
    let inside = false;
    for (; i < slots.length; i++) {
      const r = relation(slots[i] as Slot, l);
      if (r === 'out') {
        if (inside) return -1;
        continue;
      }
      inside = true;
      if (typeof r === 'number') {
        if (r === q) return i;
        if (r > q) return -1;
      }
    }
    return -1;
  }

  /** 문단 위치 from 이상을 delta 만큼 옮긴다(그 아래의 표 칸·각주 등과 표·개체 기록도) */
  private moveList(l: List, from: number, delta: number): void {
    const d = l.steps.length;
    const movePath = (path: CellStep[]): CellStep[] => path.map((s, i) => (i === d - 1 ? { ...s, cellParaIndex: s.cellParaIndex + delta } : s));
    if (l.host === null) {
      for (const s of this.slots) {
        if (s.sec !== l.sec) continue;
        if (s.kind === 'body') {
          if (s.para >= from) s.para += delta;
        } else if (s.host >= from) s.host += delta;
      }
      for (const t of this.host.tables()) if (t.sec === l.sec && t.host >= from) t.host += delta;
      for (const o of this.host.objects()) if (o.sec === l.sec && o.host >= from) o.host += delta;
      return;
    }
    for (const s of this.slots) {
      if (!isPathSlot(s) || s.sec !== l.sec || s.host !== l.host) continue;
      const p = pathPos(s.path, l, false);
      if (p === null || p < from) continue;
      s.path = movePath(s.path);
      s.pathJson = JSON.stringify(s.path);
    }
    for (const t of this.host.tables()) {
      const p = t.sec === l.sec && t.host === l.host ? pathPos(t.tablePath, l, true) : null;
      if (p !== null && p >= from) t.tablePath = movePath(t.tablePath);
    }
    for (const o of this.host.objects()) {
      const p = o.sec === l.sec && o.host === l.host ? pathPos(o.paragraphPath, l, false) : null;
      if (p !== null && p >= from) o.paragraphPath = movePath(o.paragraphPath);
    }
  }

  private cells(): Map<Slot, Slot[]> {
    if (!this.cellArrays) {
      this.cellArrays = new Map();
      for (const t of this.host.tables()) for (const c of t.cells) for (const s of c.slots) this.cellArrays.set(s, c.slots);
    }
    return this.cellArrays;
  }

  /** 코어가 목록 l 의 위치 q - 1 문단을 나눠 위치 q 에 새 문단을 만든 뒤 부른다. */
  inserted(l: List, q: number, hint: number): void {
    const at = this.find(l, q - 1, hint);
    if (at < 0) throw new CoreError('나눈 문단의 자리를 찾지 못했어요.');
    const sibling = this.slots[at] as Slot;
    let idx = at + 1;
    while (idx < this.slots.length && relation(this.slots[idx] as Slot, l) === 'below') idx++;
    this.moveList(l, q, 1);
    let slot: Slot;
    if (l.host === null) {
      slot = { kind: 'body', sec: l.sec, para: q };
      this.host.bodyControls(l.sec).splice(q, 0, false);
      this.host.bodyChanged();
    } else {
      const s = sibling as PathSlot;
      const path = s.path.map((x, i) => (i === s.path.length - 1 ? { ...x, cellParaIndex: q } : x));
      slot = { ...s, path, pathJson: JSON.stringify(path) } as Slot;
    }
    this.slots.splice(idx, 0, slot);
    const arr = this.cells().get(sibling);
    if (arr) {
      arr.splice(arr.indexOf(sibling) + 1, 0, slot);
      this.cells().set(slot, arr);
    }
    const prev = this.shifts[this.shifts.length - 1];
    if (prev && prev.delta > 0 && prev.from + prev.delta === idx) prev.delta++;
    else this.shifts.push({ from: idx, delta: 1 });
  }

  /** 코어가 목록 l 의 위치 q 문단을 지운(앞 문단에 합친) 뒤 부른다. 그 문단에는 컨트롤이 없었다. */
  removed(l: List, q: number, hint: number): void {
    const idx = this.find(l, q, hint);
    if (idx < 0) throw new CoreError('지운 문단의 자리를 찾지 못했어요.');
    const next = this.slots[idx + 1];
    if (next && relation(next, l) === 'below' && (l.host !== null || (next.kind !== 'body' && 'host' in next && next.host === q))) {
      throw new CoreError('지운 문단 아래에 다른 개체가 있었어요.');
    }
    const slot = this.slots[idx] as Slot;
    this.slots.splice(idx, 1);
    const arr = this.cells().get(slot);
    if (arr) {
      arr.splice(arr.indexOf(slot), 1);
      this.cells().delete(slot);
    }
    this.moveList(l, q + 1, -1);
    if (l.host === null) {
      this.host.bodyControls(l.sec).splice(q, 1);
      this.host.bodyChanged();
    }
    this.shifts.push({ from: idx + 1, delta: -1 });
  }

  /** 목록 l 에서 위치 q 앞에 컨트롤이 든 문단이 몇 개인가 */
  controlsBefore(l: List, q: number): number {
    if (l.host === null) return this.host.bodyControls(l.sec).slice(0, q).filter(Boolean).length;
    let n = 0;
    for (let k = 0; k < q; k++) if (this.paras.cellHasControls(l, k)) n++;
    return n;
  }

  hasControls(l: List, q: number): boolean {
    return l.host === null ? this.host.bodyControls(l.sec)[q] !== false : this.paras.cellHasControls(l, q);
  }

  /**
   * 자리 확인 값: 본문 목록이면 [base 앞 컨트롤 문단 수], 칸 목록이면 [표가 놓인 본문 문단 앞 컨트롤 문단 수, 경로 단계마다 그 단계 문단 앞 컨트롤 문단 수…, base 앞 컨트롤 문단 수].
   * 채우기는 컨트롤이 든 문단을 늘리거나 지우지 않으므로, 다른 곳을 채우거나 되돌려도 이 값은 그대로다.
   */
  anchors(l: List, base: number): number[] {
    if (l.host === null) return [this.controlsBefore(l, base)];
    const out = [this.controlsBefore({ sec: l.sec, host: null, steps: [] }, l.host)];
    for (let i = 0; i < l.steps.length - 1; i++) out.push(this.controlsBefore({ sec: l.sec, host: l.host, steps: l.steps.slice(0, i + 1) }, (l.steps[i] as CellStep).cellParaIndex));
    out.push(this.controlsBefore(l, base));
    return out;
  }
}

// ───────────────────────── 한 곳에서 한 일(되돌리기 기록) ─────────────────────────

/** [글자 수, 글자 모양 번호] */
type Run = [number, number];

/** 목록 안 위치는 r(그 곳의 시작 위치 base 에서 센 상대 위치, -1 은 base 바로 앞 문단)로 적는다. */
type LogOp =
  /** 글 넣기 */
  | { o: 'i'; r: number; at: number; t: string }
  /** 글 지우기(지운 글과 그 글자 모양) */
  | { o: 'd'; r: number; at: number; t: string; s: Run[] }
  /** 글자 모양 바꾸기(바꾸기 전 글자 모양) */
  | { o: 's'; r: number; at: number; s: Run[] }
  /** 문단 r 을 at 에서 나눠 r + 1 을 만들었다 */
  | { o: 'p'; r: number; at: number }
  /** 문단 r 을 r - 1 의 글자 위치 at(-1 이면 끝)에 합쳤다. m 은 지운 문단의 모양, e 는 그때 빈 문단 r 의 글자 모양(빈 문단이 아니었으면 null) */
  | { o: 'm'; r: number; at: number; m: unknown; e: number | null }
  /** 문단 모양 바꾸기(바꾸기 전 번호) */
  | { o: 'a'; r: number; v: number };

/** undo.data 의 모양(JSON 으로 담을 수 있는 값만. 문단 칸 번호는 없다) */
interface UndoData {
  v: 1;
  sec: number;
  /** 칸까지의 경로(컨트롤 번호·칸 번호). 본문이면 빈 목록 */
  steps: Array<[number, number]>;
  anchors: number[];
  /** 넣기 전 그 자리(base 부터) 문단들의 글 */
  before: string[];
  /** 넣은 뒤 그 자리(base 부터) 문단들의 글 */
  after: string[];
  log: LogOp[];
}

/** 한 곳의 글을 고치며 한 일을 적는다. 위치는 base 에서 센 상대 위치다. */
class Writer {
  readonly log: LogOp[] = [];
  constructor(
    private readonly s: Session,
    readonly list: List,
    readonly base: number,
    /** base 문단의 문단 칸 번호(찾기 시작점) */
    private readonly hint: number,
  ) {
    // 본문 문단의 컨트롤 표시는 문서를 고치기 전에 읽어 둔다(문단을 늘리고 줄일 때 함께 고친다).
    if (list.host === null) s.host.bodyControls(list.sec);
  }

  private get p(): Paras {
    return this.s.paras;
  }
  q(r: number): number {
    return this.base + r;
  }
  len(r: number): number {
    return this.p.len(this.list, this.q(r));
  }
  text(r: number): string {
    return this.p.text(this.list, this.q(r));
  }
  char(r: number, at: number): { id: number; color: string; italic: boolean } {
    return this.p.char(this.list, this.q(r), at);
  }

  /** [start, end) 의 글자 모양 번호를 구간으로 */
  runs(r: number, start: number, end: number): Run[] {
    const out: Run[] = [];
    for (let k = start; k < end; k++) {
      const id = this.char(r, k).id;
      const prev = out[out.length - 1];
      if (prev && prev[1] === id) prev[0]++;
      else out.push([1, id]);
    }
    return out;
  }

  /** 글자 모양 구간들을 at 부터 입힌다 */
  paint(r: number, at: number, runs: Run[]): void {
    let off = at;
    for (const [n, id] of runs) {
      this.p.setShape(this.list, this.q(r), off, off + n, id);
      off += n;
    }
  }

  insert(r: number, at: number, t: string): void {
    if (t === '') return;
    this.p.insert(this.list, this.q(r), at, t);
    this.log.push({ o: 'i', r, at, t });
  }

  remove(r: number, at: number, n: number): void {
    if (n <= 0) return;
    const t = cps(this.text(r)).slice(at, at + n).join('');
    const s = this.runs(r, at, at + n);
    this.p.remove(this.list, this.q(r), at, n);
    this.log.push({ o: 'd', r, at, t, s });
  }

  shape(r: number, start: number, end: number, id: number): void {
    if (end <= start) return;
    const s = this.runs(r, start, end);
    if (s.length === 1 && (s[0] as Run)[1] === id) return;
    this.p.setShape(this.list, this.q(r), start, end, id);
    this.log.push({ o: 's', r, at: start, s });
  }

  /**
   * 검정·기울임 풀기. 코어는 글자 모양이 섞인 구간에 한 번에 입히면 첫 글자의 모양(글자 크기 등)으로 모두 맞춰 버리므로(이 PC 에서 확인),
   * 같은 글자 모양 구간마다 따로 입힌다.
   */
  blacken(r: number, start: number, end: number): void {
    if (end <= start) return;
    const s = this.runs(r, start, end);
    let off = start;
    for (const [n] of s) {
      this.p.format(this.list, this.q(r), off, off + n, BLACK_PROPS);
      off += n;
    }
    this.log.push({ o: 's', r, at: start, s });
  }

  /** 문단 r 을 at 에서 나눠 r + 1 을 만든다 */
  split(r: number, at: number): void {
    this.p.split(this.list, this.q(r), at, undefined);
    this.s.inserted(this.list, this.q(r) + 1, this.hint);
    this.log.push({ o: 'p', r, at });
  }

  /** 문단 r 을 앞 문단 r - 1 에 합친다. at 은 r - 1 의 글자 위치(그 뒤에 r 의 글이 붙는다. -1 이면 끝이고, 그때 r 은 비어 있어야 한다) */
  merge(r: number, at: number): unknown {
    const e = at === -1 ? this.char(r, 0).id : null;
    const m = this.p.merge(this.list, this.q(r));
    this.s.removed(this.list, this.q(r), this.hint);
    this.log.push({ o: 'm', r, at, m, e });
    return m;
  }

  paraShape(r: number, id: number): void {
    const v = this.p.paraShape(this.list, this.q(r));
    if (v === null) throw new CoreError('문단 모양을 읽지 못했어요.');
    if (v === id) return;
    this.p.setParaShape(this.list, this.q(r), id);
    this.log.push({ o: 'a', r, v });
  }

  /** 빈 문단 r 의 글자 모양을 id 로(빈 문단에는 글자 모양을 바로 입힐 수 없어서, 임시 글자를 넣어 모양을 입힌 뒤 지운다) */
  emptyShape(r: number, id: number): void {
    if (this.len(r) !== 0 || this.char(r, 0).id === id) return;
    this.insert(r, 0, ' ');
    this.shape(r, 0, 1, id);
    this.remove(r, 0, 1);
  }
}

/** 기록을 거꾸로 해서 되돌린다(되돌리기와, 넣다가 실패한 곳을 되돌릴 때). 기록은 남기지 않는다. */
function rewind(s: Session, list: List, base: number, hint: number, log: readonly LogOp[]): void {
  const w = new Writer(s, list, base, hint);
  const p = s.paras;
  for (let k = log.length - 1; k >= 0; k--) {
    const op = log[k] as LogOp;
    const q = base + op.r;
    switch (op.o) {
      case 'i':
        p.remove(list, q, op.at, cpLen(op.t));
        break;
      case 'd':
        p.insert(list, q, op.at, op.t);
        w.paint(op.r, op.at, op.s);
        break;
      case 's':
        w.paint(op.r, op.at, op.s);
        break;
      case 'p':
        if (p.len(list, q + 1) !== 0 || op.at !== p.len(list, q)) throw new CoreError('늘린 문단에 다른 글이 들어 있어요.');
        p.merge(list, q + 1);
        s.removed(list, q + 1, hint);
        break;
      case 'm': {
        p.split(list, q - 1, op.at === -1 ? p.len(list, q - 1) : op.at, op.m);
        s.inserted(list, q, hint);
        if (op.e !== null && p.len(list, q) === 0 && p.char(list, q, 0).id !== op.e) {
          p.insert(list, q, 0, ' ');
          p.setShape(list, q, 0, 1, op.e);
          p.remove(list, q, 0, 1);
        }
        break;
      }
      case 'a':
        p.setParaShape(list, q, op.v);
        break;
    }
  }
}

// ───────────────────────── 넣을 계획 ─────────────────────────

/** 문단의 [at, at + del) 을 t 로 바꾼다 */
interface MarkEdit {
  at: number;
  del: number;
  t: string;
}

interface Plan {
  index: number;
  fill: FieldFill;
  list: List;
  /** 넣기 전 위치들. targets 의 앞 written 개에 texts 를 쓴다. */
  written: number[];
  texts: string[];
  /** 쓰는 문단마다 남겨 둘 앞 글의 글자 수(keep·글머리) */
  keepLens: number[];
  /** 고르는 칸: 쓰는 문단마다 바꿀 자리(코드 포인트 위치, 앞에서부터). 있으면 문단 글을 통째로 쓰지 않고 이 자리만 바꾼다. */
  edits: MarkEdit[][] | null;
  /** 글자색을 검정으로 볼 시작 자리. null 이면 앞 글(keep) 다음부터. 글머리까지 파란 예시는 글머리도 검정으로 바꾼다. */
  colorFrom: number | null;
  /** 지울 문단 위치(작성요령, 남는 예시) */
  deletes: number[];
  /** 늘릴 문단의 글과, 늘리기 시작할 문단(그 뒤에 늘린다) */
  extra: string[];
  extraAfter: number;
  /** 늘린 줄에 붙일 앞 글(글머리·들여쓰기)의 글자 수 */
  extraPrefix: number[];
  /** 지운 첫 문단 자리로 합칠 다음 문단이 빈 문단이면 그 글자 모양 */
  firstMerge: { emptyShape: number | null } | null;
  base: number;
  end: number;
  hint: number;
  span: [number, number];
  anchors: number[];
  before: string[];
}

/** 글머리 줄의 글머리(앞 공백·기호·뒤 공백) */
const bulletPrefix = (text: string): string => (/^\s*\S+\s*/u.exec(text)?.[0] ?? text);
/** 글머리·이름 뒤에 공백이 없으면 글 앞에 하나 넣는다 */
const joinPrefix = (prefix: string, line: string): string => (prefix !== '' && line !== '' && !/\s$/u.test(prefix) && !/^\s/u.test(line) ? `${prefix} ${line}` : prefix + line);

function makePlan(s: Session, fill: FieldFill, index: number): Plan | FillFailure {
  const f = fill.field;
  if (!isFillable(f)) return unsupported('그림 자리에는 아직 글을 넣을 수 없어요.');
  const check = f.kind === 'check';
  const choices = check ? (fill.choices ?? {}) : {};
  if (!check && fill.text.trim() === '') return failed('넣을 글이 비어 있어요.');
  const lines = check ? Object.values(choices) : fill.text.split(/\r\n?|\n/u);
  if (check && lines.some((l) => /[\r\n]/u.test(l))) return unsupported('고르는 칸의 괄호 안에는 한 줄만 넣을 수 있어요.');
  if (lines.some((l) => CONTROL_CHARS.test(l))) return unsupported('넣을 글에 탭·줄바꿈이 아닌 제어 문자가 들어 있어서 넣을 수 없어요.');
  if (f.paragraphs.length === 0) return stale('문서가 바뀌어 이 칸을 찾을 수 없어요. 양식을 다시 분석해 주세요.');

  const located = f.paragraphs.map((i) => s.locate(i));
  if (located.some((x) => x === null)) return stale('문서가 바뀌어 이 칸을 찾을 수 없어요. 양식을 다시 분석해 주세요.');
  const slots = located as Slot[];
  const at = slots.map(listOf);
  if (at.some((x) => x === null)) return unsupported('머리말·꼬리말·각주·캡션 안에는 아직 글을 넣을 수 없어요.');
  const places = at as Array<{ list: List; pos: number }>;
  const list = (places[0] as { list: List }).list;
  if (places.some((x) => !sameList(x.list, list))) return unsupported('이 칸의 문단들이 한곳(같은 칸·같은 본문)에 있지 않아서 넣을 수 없어요.');
  const qs = places.map((x) => x.pos);
  if (qs.some((q, i) => i > 0 && q <= (qs[i - 1] as number))) return stale('문서가 바뀌어 이 칸의 문단 순서가 맞지 않아요. 양식을 다시 분석해 주세요.');
  const first = slots[0] as Slot;
  if (f.cell && first.kind === 'cell' && (first.place.table !== f.cell.table || first.place.row !== f.cell.row || first.place.col !== f.cell.col || first.place.depth !== f.cell.depth)) {
    return stale('문서가 바뀌어 이 칸의 자리가 달라졌어요. 양식을 다시 분석해 주세요.');
  }

  // 같은 칸 안의 작성요령 문단(같은 목록에 있는 것만)
  const guideSet = new Set<number>();
  if (list.host !== null) {
    for (const g of f.cellGuides ?? []) {
      const slot = s.locate(g);
      const where = slot ? listOf(slot) : null;
      if (where && sameList(where.list, list)) guideSet.add(where.pos);
    }
  }

  const texts = qs.map((q) => s.paras.text(list, q));
  const written = check || f.kind === 'example' || f.kind === 'bullet' || f.kind === 'format';
  if (written) {
    if (texts.map((t) => t.trim()).join('\n') !== f.current) return stale('문서가 바뀌어 이 칸의 글이 분석할 때와 달라요. 양식을 다시 분석해 주세요.');
  } else if (qs.some((q, i) => !guideSet.has(q) && (texts[i] as string).trim() !== '')) {
    return stale('문서가 바뀌어 이 칸에 글이 들어 있어요. 양식을 다시 분석해 주세요.');
  }
  const lead = /^\s*/u.exec(texts[0] as string)?.[0] ?? '';
  if (f.keep && !(texts[0] as string).slice(lead.length).startsWith(f.keep)) return stale('문서가 바뀌어 이 칸의 앞 글이 분석할 때와 달라요. 양식을 다시 분석해 주세요.');

  // 고르는 칸: 문단마다 바꿀 자리를 찾는다. 보기 번호는 앞 문단에서 이어진다(화면이 이어 붙인 글에서 읽은 번호와 같다).
  const marks = new Map<number, { edits: MarkEdit[]; text: string }>();
  if (check) {
    let number = 0;
    qs.forEach((q, i) => {
      const text = texts[i] as string;
      const found = readChoices(text);
      const edits = choiceEdits(found, choices, number);
      number += found.length;
      if (edits.length === 0) return;
      const own = Object.fromEntries(found.flatMap((_, k) => (choices[number - found.length + k] === undefined ? [] : [[k, choices[number - found.length + k] as string]])));
      marks.set(q, { edits: edits.map((e) => ({ at: cpLen(text.slice(0, e.start)), del: cpLen(text.slice(e.start, e.end)), t: e.text })), text: applyChoices(text, own) });
    });
    if (marks.size === 0) return failed('새로 고른 것이 없어요.');
  }

  // 쓸 문단
  let targets: number[];
  let anchorAfter: number;
  if (f.kind === 'empty' || f.kind === 'narrative') {
    const blanks = qs.filter((q) => !guideSet.has(q));
    targets = blanks.length > 0 ? blanks : fill.removeGuide ? qs : [];
    anchorAfter = last(qs);
  } else {
    targets = check ? [...marks.keys()] : qs;
    anchorAfter = last(qs);
  }
  const count = check ? targets.length : Math.min(lines.length, targets.length);
  const writtenQs = targets.slice(0, count);
  const leftover = targets.slice(count);
  const deletes = new Set<number>();
  if (f.kind === 'example' || f.kind === 'format') for (const q of leftover) deletes.add(q);
  if (fill.removeGuide) for (const q of guideSet) if (!writtenQs.includes(q)) deletes.add(q);

  // 문단마다 남겨 둘 앞 글: 글머리 줄은 글머리, 예시·형식은 앞 공백(current 는 앞뒤 공백을 뺀 글이라 넣을 글에도 없다)과 첫 문단의 keep
  const prefixes = writtenQs.map((q, i) => {
    const old = texts[qs.indexOf(q)] ?? '';
    if (f.kind === 'bullet') return bulletPrefix(old);
    if (check || !written || guideSet.has(q)) return '';
    const own = /^\s*/u.exec(old)?.[0] ?? '';
    return i === 0 && f.keep && q === qs[0] ? lead + f.keep : own;
  });
  const textsOut = writtenQs.map((q, i) => marks.get(q)?.text ?? joinPrefix(prefixes[i] as string, lines[i] as string));
  const extra = check ? [] : lines.slice(count);
  const extraAfter = writtenQs.length > 0 ? last(writtenQs) : anchorAfter;
  let extraPrefix: number[] = [];
  let extraTexts = extra;
  // 글머리 줄과 글머리가 붙은 예시는 늘린 줄에도 글머리를 붙이고, 그 밖의 예시·형식은 앞 공백(들여쓰기)만 잇는다.
  const headed = f.kind === 'bullet' || (f.kind === 'example' && f.keep !== undefined && isBulletKeep(f.keep));
  if (written && extra.length > 0) {
    const prefix = headed ? last(prefixes) : (/^\s*/u.exec(last(prefixes))?.[0] ?? '');
    extraTexts = extra.map((l) => joinPrefix(prefix, l));
    extraPrefix = extra.map(() => cpLen(prefix));
  }

  // 컨트롤이 든 문단은 쓰지도 지우지도 않는다(늘리기 시작 문단도 그 끝에서 나누므로 함께 본다).
  const touched = [...writtenQs, ...deletes, ...(extra.length > 0 ? [extraAfter] : [])];
  if (touched.some((q) => s.hasControls(list, q))) {
    return unsupported('이 칸에는 표·그림·누름틀 같은 개체가 함께 들어 있어서 글을 넣지 않았어요. 문서에서 직접 넣어 주세요.');
  }

  // 칸의 첫 문단을 지우면 다음 문단을 그 자리로 합친다: 문단 모양을 옮겨 입힐 수 있고 스타일이 같을 때만
  let firstMerge: Plan['firstMerge'] = null;
  if (deletes.has(0)) {
    if (list.host === null) return unsupported('본문의 첫 문단은 지울 수 없어요.');
    let survivor = 0;
    while (deletes.has(survivor)) survivor++;
    if (survivor >= s.paras.count(list)) return unsupported('칸의 문단을 모두 지우게 되어 넣지 않았어요.');
    if (!s.paras.flat(list) || s.paras.style(list, 0) === null || s.paras.style(list, 0) !== s.paras.style(list, survivor) || s.hasControls(list, survivor)) {
      return unsupported('작성요령이 칸의 첫 문단인데, 이 칸에서는 첫 문단을 지우면 문단 모양을 지킬 수 없어요. 작성요령을 남기고 넣어 주세요.');
    }
    firstMerge = { emptyShape: s.paras.len(list, survivor) === 0 ? s.paras.char(list, survivor, 0).id : null };
  }

  const base = Math.min(...touched);
  const end = Math.max(...touched);
  const hintSlot = f.paragraphs[0] as number;
  const hint = s.find(list, base, hintSlot);
  const endSlot = s.find(list, end, hintSlot);
  if (hint < 0 || endSlot < 0) return stale('문서가 바뀌어 이 칸을 찾을 수 없어요. 양식을 다시 분석해 주세요.');
  const before: string[] = [];
  for (let q = base; q <= end; q++) before.push(s.paras.text(list, q));
  return {
    index,
    fill,
    list,
    written: writtenQs,
    texts: textsOut,
    keepLens: prefixes.map(cpLen),
    edits: check ? writtenQs.map((q) => marks.get(q)?.edits ?? []) : null,
    colorFrom: f.kind === 'example' && headed ? 0 : null,
    deletes: [...deletes].sort((a, b) => a - b),
    extra: extraTexts,
    extraAfter,
    extraPrefix,
    firstMerge,
    base,
    end,
    hint,
    span: [hint, endSlot],
    anchors: s.anchors(list, base),
    before,
  };
}

// ───────────────────────── 넣기 ─────────────────────────

/**
 * 문단 r 의 글을 next 로 바꾼다(앞 keep 글자는 건드리지 않는다). 바뀌지 않은 앞뒤 글은 두고 가운데만 바꾼다.
 * emptyShape: 빈 문단에 넣을 때 입힐 글자 모양(없으면 빈 문단의 글자 모양을 코어가 잇는다)
 */
function writeParagraph(w: Writer, r: number, next: string, keep: number, emptyShape?: number): void {
  const old = cps(w.text(r));
  const now = cps(next);
  let a = 0;
  while (a < old.length && a < now.length && old[a] === now[a]) a++;
  let b = 0;
  while (b < old.length - a && b < now.length - a && old[old.length - 1 - b] === now[now.length - 1 - b]) b++;
  const oldMid = old.length - a - b;
  const newMid = now.slice(a, now.length - b).join('');
  const added = now.length - a - b;
  if (added > 0) {
    // 넣은 글의 글자 모양: 바꾸는 글이 있으면 그 첫 글자, 없으면 바로 앞 글자(맨 앞이면 뒤 글자). 빈 문단이면 빈 문단의 글자 모양을 코어가 잇는다.
    // (코어는 문단 끝에 붙인 글에 문단 끝 표시의 글자 모양을 입히기도 해서, 앞 글자 모양을 직접 입힌다.)
    const firstShape = oldMid > 0 ? w.char(r, a).id : a > 0 ? w.char(r, a - 1).id : old.length > 0 ? w.char(r, 0).id : (emptyShape ?? null);
    w.insert(r, a + oldMid, newMid);
    w.remove(r, a, oldMid);
    if (firstShape !== null) w.shape(r, a, a + added, firstShape);
  } else {
    w.remove(r, a, oldMid);
  }
  // 넣은 글은 검정·기울임 없이. 남은 글 가운데 파랑·회색 글자도 검정으로(keep 은 두고)
  const len = now.length;
  let start = -1;
  for (let k = Math.max(keep, 0); k <= len; k++) {
    let need = false;
    if (k < len) {
      const c = w.char(r, k);
      const mine = k >= a && k < a + added;
      need = mine ? c.color !== BLACK || c.italic : (isBlue(c.color) || isGray(c.color)) && c.color !== BLACK;
    }
    if (need && start < 0) start = k;
    if (!need && start >= 0) {
      w.blacken(r, start, k);
      start = -1;
    }
  }
}

/** 고르는 칸의 표시 자리만 바꾼다(뒤에서부터). 넣은 글은 바꾼 글자(없으면 앞 글자)의 모양을 잇고, 검정·기울임 없이 쓴다. 나머지 글은 건드리지 않는다. */
function writeMarks(w: Writer, r: number, edits: readonly MarkEdit[]): void {
  for (const e of [...edits].reverse()) {
    const n = cpLen(e.t);
    const id = w.char(r, e.del > 0 ? e.at : Math.max(e.at - 1, 0)).id;
    w.insert(r, e.at + e.del, e.t);
    w.remove(r, e.at, e.del);
    w.shape(r, e.at, e.at + n, id);
    const c = w.char(r, e.at);
    if (c.color !== BLACK || c.italic) w.blacken(r, e.at, e.at + n);
  }
}

function execute(w: Writer, plan: Plan): void {
  const del = plan.deletes;
  const newPos = (q: number): number => q - del.filter((d) => d < q).length;
  // 1) 지우기: 뒤에서 앞으로. 문단을 비운 뒤 앞 문단에 합친다. 칸의 첫 문단은 다음 문단을 그 자리로 합친다.
  for (let k = del.length - 1; k >= 0; k--) {
    const r = (del[k] as number) - plan.base;
    if (plan.base + r > 0) {
      w.remove(r, 0, w.len(r));
      w.merge(r, -1);
    } else {
      w.remove(r, 0, w.len(r));
      const meta = w.merge(r + 1, 0) as { para_shape_id?: unknown };
      if (typeof meta.para_shape_id !== 'number') throw new CoreError('지운 문단의 모양을 읽지 못했어요.');
      w.paraShape(r, meta.para_shape_id);
      if (plan.firstMerge?.emptyShape != null) w.emptyShape(r, plan.firstMerge.emptyShape);
    }
  }
  // 2) 쓰기
  plan.written.forEach((q, i) => {
    const at = newPos(q) - plan.base;
    if (plan.edits) writeMarks(w, at, plan.edits[i] as MarkEdit[]);
    else writeParagraph(w, at, plan.texts[i] as string, plan.colorFrom ?? (plan.keepLens[i] as number));
  });
  // 3) 늘리기: 앞 문단을 끝에서 나눠 새 문단을 만들고 쓴다. 넣는 글은 앞 문단 마지막 글자의 모양을 잇는다
  //    (코어가 나눈 새 문단에 주는 글자 모양은 문단 끝 표시의 것이라 앞 글과 다를 수 있다. 이 PC 에서 rnd-plan 양식으로 확인). 글머리는 앞 줄 글머리의 글자 모양을 그대로 입힌다.
  let r = newPos(plan.extraAfter) - plan.base;
  plan.extra.forEach((text, i) => {
    const prefix = plan.extraPrefix[i] ?? 0;
    const prefixRuns = prefix > 0 ? w.runs(r, 0, prefix) : [];
    const prevLen = w.len(r);
    const valueShape = w.char(r, Math.max(prevLen - 1, 0)).id;
    w.split(r, prevLen);
    r++;
    writeParagraph(w, r, text, 0, valueShape);
    if (prefix > 0) {
      let off = 0;
      for (const [n, id] of prefixRuns) {
        w.shape(r, off, off + n, id);
        off += n;
      }
    }
  });
}

/** 넣은 뒤 그 곳의 문단 칸들: 값을 쓴 문단과, 되돌리기가 볼 자리(base 부터) */
interface Done {
  plan: Plan;
  written: Slot[];
  range: Slot[];
  after: string[];
  log: LogOp[];
}

function collect(s: Session, w: Writer, plan: Plan): Done {
  const del = plan.deletes;
  const newPos = (q: number): number => q - del.filter((d) => d < q).length;
  const writtenPos = plan.written.map(newPos);
  const tail = newPos(plan.extraAfter);
  for (let k = 1; k <= plan.extra.length; k++) writtenPos.push(tail + k);
  const size = plan.end - plan.base + 1 - del.length + plan.extra.length;
  const slotAt = (q: number): Slot => {
    const i = s.find(plan.list, q, plan.hint);
    if (i < 0) throw new CoreError('넣은 문단의 자리를 찾지 못했어요.');
    return s.slots[i] as Slot;
  };
  const range: Slot[] = [];
  const after: string[] = [];
  for (let q = plan.base; q < plan.base + size; q++) {
    range.push(slotAt(q));
    after.push(s.paras.text(plan.list, q));
  }
  return { plan, written: writtenPos.map(slotAt), range, after, log: w.log };
}

/** 묶음 하나를 넣는다. 어느 곳을 되돌리지도 못했으면 그 곳의 번호를 알린다(문서를 묶음 전으로 돌려 그 곳만 빼고 다시 넣는다). */
function runBatch(host: FillHost, fills: FieldFill[], excluded: Map<number, FillFailure>): { ok: true; result: FillResult } | { ok: false; broken: number; failure: FillFailure } {
  const s = new Session(host);
  const outcome: Array<FillFailure | Plan> = fills.map((fill, i) => {
    const known = excluded.get(i);
    if (known) return known;
    try {
      return makePlan(s, fill, i);
    } catch (e) {
      return failed(`이 칸을 읽지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    }
  });

  // 같은 문단(또는 겹치는 자리)을 가리키는 것은 뒤엣것을 실패로
  const accepted: Plan[] = [];
  outcome.forEach((p, i) => {
    if (!('list' in p)) return;
    if (accepted.some((a) => a.span[0] <= p.span[1] && p.span[0] <= a.span[1])) {
      outcome[i] = failed('다른 채울 곳과 같은 문단을 가리켜서 넣지 않았어요.');
      return;
    }
    accepted.push(p);
  });

  // 뒤쪽 곳부터 넣는다(앞쪽 곳의 문단 칸 번호가 밀리지 않는다).
  const done = new Map<number, Done>();
  for (const plan of [...accepted].sort((a, b) => b.span[0] - a.span[0])) {
    const mark = s.shifts.length;
    const w = new Writer(s, plan.list, plan.base, plan.hint);
    try {
      execute(w, plan);
      done.set(plan.index, collect(s, w, plan));
    } catch (e) {
      const message = e instanceof CoreError ? e.message : `한글 편집기에서 넣지 못했어요: ${e instanceof Error ? e.message : String(e)}`;
      try {
        rewind(s, plan.list, plan.base, plan.hint, w.log);
        s.shifts.length = mark;
        outcome[plan.index] = failed(message);
      } catch {
        return { ok: false, broken: plan.index, failure: failed(message) };
      }
    }
  }

  const indexOf = new Map<Slot, number>();
  s.slots.forEach((slot, i) => indexOf.set(slot, i));
  const num = (slot: Slot): number => indexOf.get(slot) as number;
  const results: FillOne[] = fills.map((fill, i) => {
    const id = fill.field.id;
    const d = done.get(i);
    if (d) {
      const l = d.plan.list;
      const data: UndoData = {
        v: 1,
        sec: l.sec,
        steps: l.steps.map((x) => [x.controlIndex, x.cellIndex]),
        anchors: d.plan.anchors,
        before: d.plan.before,
        after: d.after,
        log: d.log,
      };
      const undo: FillUndo = { paragraphs: d.range.map(num), data };
      return { id, ok: true, paragraphs: d.written.map(num), undo };
    }
    const o = outcome[i] as FillFailure | Plan;
    return 'list' in o ? { id, ...failed('넣지 못했어요.') } : { id, ...o };
  });
  return { ok: true, result: { ok: true, results, shifts: s.shifts } };
}

/** 코어의 묶음 모드(쪽 나누기 계산을 끝에 한 번만)와 스냅숏 안에서 한다. */
export function inBatch<T>(doc: HwpDocLike, work: (snapshot: number | null) => T): T {
  const batching = typeof doc.beginBatch === 'function' && typeof doc.endBatch === 'function';
  let snapshot: number | null = null;
  try {
    snapshot = doc.saveSnapshot();
  } catch {
    snapshot = null;
  }
  if (batching) doc.beginBatch?.();
  try {
    return work(snapshot);
  } finally {
    if (batching) {
      try {
        doc.endBatch?.();
      } catch {
        // 묶음을 끝내지 못해도 한 일은 그대로다.
      }
    }
    if (snapshot !== null) {
      try {
        doc.discardSnapshot(snapshot);
      } catch {
        // 버리지 못해도 동작에는 영향이 없다.
      }
    }
  }
}

/** 문서를 묶음 전으로 되돌린다. 되돌리지 못하면 false */
export function restore(host: FillHost, snapshot: number | null): boolean {
  if (snapshot === null) return false;
  try {
    const ok = okOf(host.doc.restoreSnapshot(snapshot));
    host.reset();
    return ok;
  } catch {
    host.reset();
    return false;
  }
}

export function fillFields(host: FillHost, fills: FieldFill[]): FillResult {
  if (fills.length === 0) return { ok: true, results: [], shifts: [] };
  return inBatch(host.doc, (snapshot) => {
    const excluded = new Map<number, FillFailure>();
    try {
      for (let attempt = 0; attempt <= fills.length; attempt++) {
        const run = runBatch(host, fills, excluded);
        if (run.ok) return run.result;
        if (!restore(host, snapshot)) return failed(`${run.failure.message} 문서를 원래대로 돌리지 못했어요. 문서를 다시 열어 주세요.`);
        excluded.set(run.broken, run.failure);
      }
      return failed('문서에 넣지 못했어요.');
    } catch (e) {
      const message = `문서에 넣지 못했어요: ${e instanceof Error ? e.message : String(e)}`;
      return restore(host, snapshot) ? failed(message) : failed(`${message} 문서를 원래대로 돌리지 못했어요. 문서를 다시 열어 주세요.`);
    }
  });
}

// ───────────────────────── 되돌리기 ─────────────────────────

function readUndo(data: unknown): UndoData | null {
  const d = data as Partial<UndoData> | null;
  if (!d || d.v !== 1 || typeof d.sec !== 'number' || !Array.isArray(d.steps) || !Array.isArray(d.anchors) || !Array.isArray(d.before) || !Array.isArray(d.after) || !Array.isArray(d.log)) return null;
  if (d.after.length === 0 || d.before.length === 0) return null;
  return d as UndoData;
}

export function undoField(host: FillHost, undo: FillUndo): UndoResult {
  const data = readUndo(undo.data);
  if (!data) return failed('되돌리기 정보를 읽지 못했어요.');
  const s = new Session(host);
  const moved = stale('그 뒤에 이 자리가 바뀌어서 되돌리지 않았어요. 문서에서 직접 고쳐 주세요.');
  if (undo.paragraphs.length !== data.after.length) return moved;
  const slots = undo.paragraphs.map((i) => s.locate(i));
  if (slots.some((x) => x === null)) return moved;
  const at = (slots as Slot[]).map(listOf);
  const firstAt = at[0];
  if (!firstAt || at.some((x) => x === null)) return moved;
  const list = firstAt.list;
  const base = firstAt.pos;
  // 같은 목록의 이어진 문단인가, 자리(구역·경로·컨트롤 문단 수)가 넣을 때와 같은가
  if (at.some((x, k) => !x || !sameList(x.list, list) || x.pos !== base + k)) return moved;
  if (list.sec !== data.sec || list.steps.length !== data.steps.length || list.steps.some((x, k) => x.controlIndex !== data.steps[k]?.[0] || x.cellIndex !== data.steps[k]?.[1])) return moved;
  const anchors = s.anchors(list, base);
  if (anchors.length !== data.anchors.length || anchors.some((v, k) => v !== data.anchors[k])) return moved;
  if (data.after.some((t, k) => s.paras.text(list, base + k) !== t)) return moved;

  const hint = undo.paragraphs[0] as number;
  return inBatch(host.doc, (snapshot) => {
    try {
      rewind(s, list, base, hint, data.log);
      const ok = data.before.every((t, k) => s.paras.text(list, base + k) === t);
      if (!ok) throw new CoreError('되돌린 글이 넣기 전과 달라요.');
      return { ok: true, shifts: s.shifts };
    } catch (e) {
      const message = e instanceof CoreError ? e.message : `한글 편집기에서 되돌리지 못했어요: ${e instanceof Error ? e.message : String(e)}`;
      return restore(host, snapshot) ? failed(message) : failed(`${message} 문서를 원래대로 돌리지 못했어요. 문서를 다시 열어 주세요.`);
    }
  });
}
