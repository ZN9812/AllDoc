import { create } from 'zustand';
import { proposalParagraphs, type Criteria, type FormAnalysis, type FormField, type FormFieldKind, type Op, type Proposal, type StyleProfile } from '@alldoc/shared';
import type { ConsistencyResult } from '../ai/consistency';
import type { EngineHandle, HighlightState, HighlightTarget, PagesApi, TexScope } from '../engines/types';
import { inTableRow, rebaseAfterRowAdd, rebaseAfterRowRemove, rebaseAnalysis, rebaseUndo, shiftParagraph, type FieldFill, type FillUndo, type ParagraphShift } from '../forms/fill';
import { buildFillRequest, mergeAiResponse, pickAiTargets, type AiBlank } from '../forms/aifill';
import { fileMaterial, materialLimitMessage, pastedMaterial, type Material } from '../forms/materials';
import { ApiError, postFill } from '../ai/client';
import { aiAvailability, useAuth } from '../state/auth';
import { ensureConsent } from '../state/consent';
import { useSettings } from '../state/settings';
import { toast } from '../state/toast';
import { carryDrafts, cellGuidesOf, fieldKey, initialText, isBlankDraft, matchField, newOrphan, normalizeFillText, writtenText, type FillDraft, type OrphanDraft } from './formFill';
import { fieldPlace, fieldTitle } from './formView';

export type Tab = 'chat' | 'form' | 'format' | 'changes' | 'compile';
export type ItemStatus = 'pending' | 'applied' | 'dismissed' | 'stale' | 'failed';

export interface ProposalItem {
  proposal: Proposal;
  status: ItemStatus;
  /** 적용했을 때 되돌리기에 쓸 역변경 */
  inverse: Op[] | null;
  /** 실패한 이유 등 카드에 보여줄 안내 */
  message: string | null;
}

export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tone?: 'error' | 'demo';
  /** 이 답변에서 변경 내역에 제안이 올라갔는지(링크를 보여준다) */
  hasProposals?: boolean;
}

export interface ReferenceDoc {
  name: string;
  profile: StyleProfile;
}

/** 양식 분석(W1) 화면 상태. 결과는 분석한 때의 문단 번호를 쓰므로 문서가 바뀌면 stale 이 된다. */
export interface FormState {
  status: 'idle' | 'running' | 'done';
  analysis: FormAnalysis | null;
  /** 분석한 뒤(또는 분석하는 도중) 문서가 바뀌어 문단 번호가 어긋날 수 있다 */
  stale: boolean;
  error: string | null;
}
const FORM_IDLE: FormState = { status: 'idle', analysis: null, stale: false, error: null };

/** 문서에 넣은 글 한 곳의 기록. 되돌리기에 쓸 것과, 되돌린 뒤 입력칸에 돌려줄 글을 들고 있다. */
export interface FillRecord {
  id: string;
  /** 지금 분석 목록의 채울 곳 번호. 다시 분석하면 그 자리는 목록에 없으므로 null 이 된다. */
  fieldId: string | null;
  /** 다시 분석한 뒤 같은 칸을 찾을 열쇠 */
  key: string | null;
  label: string;
  place: string;
  kind: FormFieldKind;
  /** 문서에 넣은 글 */
  text: string;
  /** 되돌리면 입력칸에 돌려줄 글 */
  draft: FillDraft;
  undo: FillUndo;
  /** undoing: 되돌리는 중 */
  status: 'done' | 'undoing';
  /** 되돌리지 못한 이유 */
  message: string | null;
}

/** 표에 넣은 행 한 곳의 기록(W2 셋째 묶음). 그 행을 지우는 데 쓸 것을 들고 있다. */
export interface RowRecord {
  id: string;
  table: number;
  /** 지금 행 번호(1부터). 위쪽에 행을 넣거나 지우면 함께 바뀐다. */
  row: number;
  undo: FillUndo;
  /** undoing: 지우는 중 */
  status: 'done' | 'undoing';
  /** 지우지 못한 이유 */
  message: string | null;
}

/** 행 기록과 행 넣기 실패 이유를 찾는 열쇠 */
export const rowKey = (table: number, row: number): string => `${table}:${row}`;

/** 양식 채우기(W2) 상태: 쓰는 중인 글, 넣은 기록, 자리를 잃은 글 */
export interface FillState {
  /** 채울 곳 번호 -> 쓰는 중인 글(처음 상태와 같으면 담지 않는다) */
  drafts: Record<string, FillDraft>;
  /** 채울 곳 번호 -> 넣지 못한 이유 */
  failures: Record<string, string>;
  records: FillRecord[];
  /** 넣은 행의 기록 */
  rows: RowRecord[];
  /** 행 넣기에 실패한 이유(rowKey -> 이유). 다음에 행을 넣거나 지우면 비운다. */
  rowFailures: Record<string, string>;
  orphans: OrphanDraft[];
  /** 넣거나 되돌리는 중 */
  working: boolean;
  /** 이 문서를 떠났다 돌아와 아직 다시 분석하지 않았을 때, drafts 의 번호가 가리키는 그때의 채울 곳들. 분석하면 같은 칸으로 이어 준다. */
  left: FormField[] | null;
}
const FILL_IDLE: FillState = { drafts: {}, failures: {}, records: [], rows: [], rowFailures: {}, orphans: [], working: false, left: null };

/** AI 로 채우기(W3) 화면 상태. 못 채운 칸은 화면에서만 알리고 문서는 건드리지 않는다. */
export interface AiFillState {
  /** 요청을 보내고 답을 기다리는 중 */
  busy: boolean;
  error: string | null;
  /** 채울 곳 없음 같은 안내(오류는 아니다) */
  notice: string | null;
  /** 채울 곳 번호 -> 못 채운 까닭. 다시 분석하면 비운다(칸 번호가 바뀌므로). */
  blanks: Record<string, AiBlank>;
  /** 마지막 응답이 데모(mock) AI 의 것인가 */
  demo: boolean;
  /** AI 가 한 말 */
  lastReply: string | null;
  /** 마지막으로 돌린 결과: 제안한 곳, 못 채운 곳, 아직 묻지 않은 곳 */
  lastRun: { suggested: number; blank: number; remaining: number } | null;
}
const AI_FILL_IDLE: AiFillState = { busy: false, error: null, notice: null, blanks: {}, demo: false, lastReply: null, lastRun: null };

/** 행을 넣거나 지워 표 칸 열쇠(fieldKey 의 "c|깊이|표|행|열")의 행 번호가 바뀐 만큼 옮긴다 */
function moveKeyRow(key: string | null, table: number, from: number, delta: number): string | null {
  if (key === null || !key.startsWith('c|')) return key;
  const p = key.split('|');
  if (Number(p[2]) !== table || Number(p[3]) < from) return key;
  p[3] = String(Number(p[3]) + delta);
  return p.join('|');
}

/** 앱 안에서 다른 화면으로 갔을 때 넣지 않은 글(문서 번호별). 이 창이 열려 있는 동안만 남는다. */
const leftFills = new Map<string, Pick<FillState, 'drafts' | 'orphans' | 'left'>>();

/** 아직 문서에 넣지 않은 글이 있는 채울 곳(쓴 글이 있고 넣은 기록이 없는 곳) */
export function writtenFields(s: Pick<EditorState, 'form' | 'fill'>): FormField[] {
  const fields = s.form.analysis?.fields;
  if (!fields) return [];
  const filled = new Set(s.fill.records.flatMap((r) => (r.fieldId ? [r.fieldId] : [])));
  return fields.filter((f) => !filled.has(f.id) && writtenText(f, s.fill.drafts[f.id]) !== null);
}
export const selectWrittenCount = (s: Pick<EditorState, 'form' | 'fill'>): number => writtenFields(s).length;
/** 문서에 넣지 않은 글(쓴 글, 자리를 잃은 글)이 있으면 창을 닫기 전에 물어야 한다 */
export const selectUnsentFill = (s: Pick<EditorState, 'form' | 'fill'>): boolean => s.fill.orphans.length > 0 || s.fill.left !== null || selectWrittenCount(s) > 0;

interface EditorState {
  engine: EngineHandle | null;
  pages: PagesApi | null;
  tab: Tab;
  sheetOpen: boolean;
  items: ProposalItem[];
  focusId: string | null;
  thread: ChatMsg[];
  busy: boolean;
  criteria: Criteria;
  rulesText: string;
  reference: ReferenceDoc | null;
  consistency: ConsistencyResult | null;
  /** 서식 점검 결과를 눌렀을 때 잠깐 진하게 표시할 곳 */
  flashTargets: HighlightTarget[];
  /** LaTeX 프로젝트에서 AI 에 보낼 범위 */
  texScope: TexScope;
  form: FormState;
  fill: FillState;
  /** AI 로 채울 때 근거로 쓸 자료. 브라우저 메모리에만 두고 문서를 떠나면 지운다. */
  materials: Material[];
  aiFill: AiFillState;
  /** 문서가 바뀐 횟수(직접 편집·제안 적용·되돌리기). 양식 분석이 늦게 끝났을 때 그 사이 바뀌었는지 보는 데 쓴다. */
  docRev: number;

  reset: () => void;
  setEngine: (e: EngineHandle | null) => void;
  setPages: (p: PagesApi | null) => void;
  setTab: (t: Tab) => void;
  openSheet: (t?: Tab) => void;
  closeSheet: () => void;
  setBusy: (b: boolean) => void;
  pushMsg: (m: Omit<ChatMsg, 'id'>) => void;
  setCriteria: (c: Criteria) => void;
  setRulesText: (t: string) => void;
  setReference: (r: ReferenceDoc | null) => void;
  setConsistency: (r: ConsistencyResult | null) => void;
  setTexScope: (s: TexScope) => void;
  /** 양식 분석을 돌린다. 이미 도는 중이거나 편집기가 지원하지 않으면 아무 일도 하지 않는다. */
  runFormAnalysis: () => Promise<void>;
  /** 문서가 바뀌었음을 알린다(편집기의 onDirty 와 제안 적용·되돌리기가 부른다). 우리가 양식을 채우는 동안에는 분석 결과를 낡은 것으로 만들지 않는다. */
  markDocChanged: () => void;
  /** 채울 곳 하나에 쓰는 글을 바꾼다 */
  setDraft: (field: FormField, change: Partial<FillDraft>) => void;
  /** 쓴 글을 문서에 넣는다(채울 곳 번호들). 한 묶음으로 엔진에 맡기고 실패한 곳만 남긴다. */
  fillFields: (ids: string[]) => Promise<void>;
  /** 쓴 글을 모두 넣는다 */
  fillAll: () => Promise<void>;
  /** 넣은 글 한 곳을 되돌린다 */
  undoFill: (recordId: string) => Promise<void>;
  /** 표의 table 번째 표 row 행 아래에 같은 모양의 빈 행을 넣는다 */
  addRow: (table: number, row: number) => Promise<void>;
  /** 넣은 행을 지운다. 그 행에 넣은 글이 있으면 먼저 되돌리라고 알린다. */
  undoRow: (recordId: string) => Promise<void>;
  removeOrphan: (id: string) => void;
  /** 붙여넣은 글을 자료로 더한다. 거절하면 false 이고 까닭을 알린다. */
  addPastedMaterial: (text: string) => boolean;
  /** 파일을 읽어 자료로 더한다(편집기 없이). 거절하면 false 이고 까닭을 알린다. */
  addMaterialFile: (file: File) => Promise<boolean>;
  removeMaterial: (id: string) => void;
  /** 자료로 빈 칸을 AI 에 채우게 한다. 제안은 쓰는 글에만 싣고 문서는 바꾸지 않는다. */
  runAiFill: () => Promise<void>;
  /** 이 문서를 떠나기 전에 넣지 않은 글을 담아 둔다 */
  keepFill: (docId: string) => void;
  /** 문서를 다시 열었을 때 담아 둔 글을 꺼낸다(편집기가 준비된 뒤에 부른다) */
  bringFill: (docId: string) => void;

  addProposals: (ps: Proposal[]) => number;
  applyItem: (id: string) => Promise<void>;
  applyAll: () => Promise<void>;
  revertItem: (id: string) => Promise<void>;
  dismissItem: (id: string) => void;
  restoreItem: (id: string) => void;
  setFocus: (id: string | null) => void;
  flash: (targets: HighlightTarget[], ms?: number) => void;
  /** 제안이 가리키는 첫 곳을 문서에서 보여 준다(편집기가 지원할 때). */
  revealItem: (id: string) => void;
}

/**
 * 변경 하나가 성공했을 때 문단 글의 지문이 어떻게 바뀌었는지: 문단 번호 → { 적용 전, 적용 후 }.
 * 적용 전은 먼저 적용된 변경의 guard, 적용 후는 되돌리기용 역변경(되돌릴 순서)에서 가장 먼저 나오는 것의 guard 이다.
 */
function guardTransitions(ops: Op[], inverse: Op[]): Map<number, { pre: string; post: string }> {
  const out = new Map<number, { pre: string; post: string }>();
  for (const op of ops) if (op.guard !== undefined && !out.has(op.paragraph)) out.set(op.paragraph, { pre: op.guard, post: op.guard });
  const done = new Set<number>();
  for (const inv of inverse) {
    const t = out.get(inv.paragraph);
    if (t && inv.guard !== undefined && !done.has(inv.paragraph)) {
      t.post = inv.guard;
      done.add(inv.paragraph);
    }
  }
  return out;
}

const remap = (op: Op, t: Map<number, { pre: string; post: string }>): Op => {
  const e = t.get(op.paragraph);
  return e && op.guard === e.pre && e.pre !== e.post ? { ...op, guard: e.post } : op;
};

/**
 * 우리가 직접 문서를 바꾼 뒤에는, 같은 문단을 가리키는 다른 제안들의 "본 글의 지문"도 새 글에 맞춰 준다.
 * (같은 문단에 제안이 여러 개일 때, 하나를 적용하거나 되돌려도 나머지가 "문서가 바뀌었다"고 거절되지 않도록.)
 * 사용자가 직접 고쳐서 달라진 경우는 지문이 맞지 않으므로 그대로 거절된다.
 */
export function rebaseGuards(items: ProposalItem[], skipId: string, ops: Op[], inverse: Op[]): ProposalItem[] {
  const t = guardTransitions(ops, inverse);
  if (t.size === 0) return items;
  return items.map((it) => {
    if (it.proposal.id === skipId) return it;
    const next: ProposalItem = { ...it };
    if (it.status === 'pending' || it.status === 'stale' || it.status === 'failed' || it.status === 'dismissed') {
      next.proposal = { ...it.proposal, ops: it.proposal.ops.map((op) => remap(op, t)) };
    }
    if (it.status === 'applied' && it.inverse) next.inverse = it.inverse.map((op) => remap(op, t));
    return next;
  });
}

const STALE_BY_FILL = '양식을 채우면서 이 글의 위치가 바뀌어 적용할 수 없어요. 다시 점검해 주세요.';
const NO_REVERT_BY_FILL = '양식을 채우면서 이 글의 위치가 바뀌어 되돌릴 수 없어요. 문서에서 직접 고쳐 주세요.';

/** 변경 목록의 문단 번호를 옮긴다. 하나라도 없어진 문단이면 null */
export function shiftOps(ops: Op[], shifts: readonly ParagraphShift[]): Op[] | null {
  const out: Op[] = [];
  for (const op of ops) {
    const at = shiftParagraph(op.paragraph, shifts);
    if (at === null) return null;
    out.push(at === op.paragraph ? op : { ...op, paragraph: at });
  }
  return out;
}

/**
 * 우리가 양식을 채우거나 되돌려 문단 칸 번호가 밀렸을 때, 변경 내역의 제안도 같이 옮긴다(아직 안 넣은 제안의 변경, 적용한 제안의 되돌리기).
 * 문단이 없어졌다면 그 제안은 낡은 것으로 한다.
 */
export function rebaseProposalItems(items: ProposalItem[], shifts: readonly ParagraphShift[]): ProposalItem[] {
  if (shifts.length === 0) return items;
  return items.map((it) => {
    if (it.status === 'applied') {
      if (!it.inverse) return it;
      const inverse = shiftOps(it.inverse, shifts);
      return inverse ? { ...it, inverse } : { ...it, inverse: null, message: NO_REVERT_BY_FILL };
    }
    const ops = shiftOps(it.proposal.ops, shifts);
    if (ops) return { ...it, proposal: { ...it.proposal, ops } };
    return { ...it, status: 'stale', message: STALE_BY_FILL };
  });
}

const targetOf = (op: Op): HighlightTarget => (op.type === 'replaceText' ? { paragraph: op.paragraph, find: op.find } : { paragraph: op.paragraph });

export function computeHighlights(items: ProposalItem[], focusId: string | null, flash: HighlightTarget[] = []): HighlightState {
  const pending = items.filter((i) => i.status === 'pending');
  const focused = pending.find((i) => i.proposal.id === focusId);
  return {
    pending: pending.flatMap((i) => i.proposal.ops.map(targetOf)),
    focus: [...(focused ? focused.proposal.ops.map(targetOf) : []), ...flash],
  };
}

// 적용과 되돌리기는 한 번에 하나씩 순서대로 실행한다(편집기가 동시에 여러 변경을 받지 않도록).
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

let msgSeq = 0;

const initial = {
  engine: null,
  pages: null,
  tab: 'changes' as Tab,
  sheetOpen: false,
  items: [] as ProposalItem[],
  focusId: null,
  thread: [] as ChatMsg[],
  busy: false,
  criteria: 'consistency' as Criteria,
  rulesText: '',
  reference: null,
  consistency: null,
  flashTargets: [] as HighlightTarget[],
  texScope: 'file' as TexScope,
  form: FORM_IDLE,
  fill: FILL_IDLE,
  materials: [] as Material[],
  aiFill: AI_FILL_IDLE,
  docRev: 0,
};

// 양식 분석 호출 번호. 편집기가 바뀌거나 화면을 떠나면 올려서 늦게 온 결과를 버린다.
let formSeq = 0;
// 우리가 양식을 채우거나 되돌리는 동안에는 엔진이 문서가 바뀌었다고 알려도 분석 결과를 낡은 것으로 만들지 않는다.
let ownChange = 0;
let recSeq = 0;
let rowSeq = 0;
// 자료 번호와 붙여넣은 글 번호. 지워도 다시 쓰지 않는다.
let materialSeq = 0;
let pasteSeq = 0;

/**
 * 다시 분석한 뒤에도 넣은 행의 기록이 그 행을 가리키는가. 문서를 편집기에서 직접 고치면(행을 더하거나 지우면) 기록의 행 번호·문단 번호가 어긋날 수 있다.
 * 그 행의 빈 칸이 기록의 문단에 그대로 있거나, 그 문단에 넣은 글의 기록이 있을 때만 남긴다. 어긋난 기록은 버린다(행은 문서에 남고, 편집기에서 지울 수 있다).
 */
function rowStillThere(row: RowRecord, next: FormAnalysis, records: readonly FillRecord[]): boolean {
  const mine = new Set(row.undo.paragraphs);
  const at = next.fields.filter((f) => inTableRow(f, row.table, row.row));
  if (at.length > 0) return at.every((f) => f.paragraphs.every((p) => mine.has(p)));
  return records.some((r) => r.undo.paragraphs.some((p) => mine.has(p)));
}

/** 다시 분석한 결과가 왔을 때: 넣은 기록은 목록에서 떼고, 쓰던 글은 같은 칸으로 이어 주고, 못 이은 글은 자리를 잃은 글로 모은다. */
function reanalyzed(fill: FillState, old: FormAnalysis | null, next: FormAnalysis): FillState {
  const records = fill.records.map((r) => ({ ...r, fieldId: null }));
  const rows = fill.rows.filter((r) => rowStillThere(r, next, fill.records));
  const from = old?.fields ?? fill.left;
  if (!from) return { ...fill, records, rows, rowFailures: {}, failures: {} };
  const skip = new Set(fill.records.flatMap((r) => (r.fieldId ? [r.fieldId] : [])));
  const carried = carryDrafts(from, fill.drafts, next.fields, skip);
  return { ...fill, records, rows, rowFailures: {}, failures: {}, left: null, drafts: carried.drafts, orphans: [...fill.orphans, ...carried.orphans] };
}

export const useEditor = create<EditorState>((set, get) => {
  const sync = () => {
    const { engine, items, focusId, flashTargets } = get();
    engine?.setHighlights(computeHighlights(items, focusId, flashTargets));
  };
  const patch = (id: string, change: Partial<ProposalItem>) => {
    set((s) => ({ items: s.items.map((i) => (i.proposal.id === id ? { ...i, ...change } : i)) }));
  };

  return {
    ...initial,

    reset: () => {
      formSeq++;
      materialSeq = 0;
      pasteSeq = 0;
      set({ ...initial });
    },
    setEngine: (engine) => {
      if (get().engine !== engine) {
        // 다른 문서(편집기)로 옮겨 가면 이전 분석 결과와 도는 중인 분석을 버린다.
        formSeq++;
        materialSeq = 0;
        pasteSeq = 0;
        set({ engine, form: FORM_IDLE, fill: FILL_IDLE, materials: [], aiFill: AI_FILL_IDLE, docRev: 0 });
      } else set({ engine });
      sync();
    },
    setPages: (pages) => set({ pages }),
    setTab: (tab) => set({ tab }),
    openSheet: (tab) => set({ sheetOpen: true, ...(tab ? { tab } : {}) }),
    closeSheet: () => set({ sheetOpen: false }),
    setBusy: (busy) => set({ busy }),
    pushMsg: (m) => set((s) => ({ thread: [...s.thread, { ...m, id: `m${++msgSeq}` }] })),
    setCriteria: (criteria) => set({ criteria }),
    setRulesText: (rulesText) => set({ rulesText }),
    setReference: (reference) => set({ reference }),
    setConsistency: (consistency) => set({ consistency }),
    setTexScope: (texScope) => set({ texScope }),

    runFormAnalysis: async () => {
      const engine = get().engine;
      if (!engine?.analyzeForm || get().form.status === 'running' || get().fill.working || get().aiFill.busy) return;
      const token = ++formSeq;
      const startRev = get().docRev;
      set((s) => ({ form: { ...s.form, status: 'running', error: null } }));
      try {
        const analysis = await engine.analyzeForm();
        // 그 사이 다른 문서로 옮겼거나 화면을 떠났으면 버린다.
        if (token !== formSeq || get().engine !== engine) return;
        set((s) => ({ form: { status: 'done', analysis, stale: s.docRev !== startRev, error: null }, fill: reanalyzed(s.fill, s.form.analysis, analysis), aiFill: { ...s.aiFill, blanks: {} } }));
      } catch (e) {
        if (token !== formSeq || get().engine !== engine) return;
        const message = e instanceof Error && e.message ? e.message : '양식을 분석하지 못했어요.';
        set((s) => ({ form: { ...s.form, status: s.form.analysis ? 'done' : 'idle', error: message } }));
        toast('양식을 분석하지 못했어요. 다시 시도해 주세요.', 'error');
      }
    },

    markDocChanged: () =>
      set((s) => ({
        docRev: s.docRev + 1,
        form: ownChange === 0 && s.form.status === 'done' && !s.form.stale ? { ...s.form, stale: true } : s.form,
      })),

    setDraft: (field, change) =>
      set((s) => {
        const prev = s.fill.drafts[field.id];
        const next: FillDraft = { text: prev?.text ?? initialText(field), removeGuide: prev?.removeGuide ?? false, ...(prev?.choices ? { choices: prev.choices } : {}), ...(prev?.ai ? { ai: prev.ai } : {}), ...change };
        // 글을 다 지우면 AI 제안의 표시도 지운다(고친 글이 남아 있는 동안은 근거를 남긴다).
        if (change.text !== undefined && normalizeFillText(change.text).trim() === '') delete next.ai;
        const drafts = { ...s.fill.drafts };
        if (isBlankDraft(field, next)) delete drafts[field.id];
        else drafts[field.id] = next;
        const failures = field.id in s.fill.failures ? Object.fromEntries(Object.entries(s.fill.failures).filter(([k]) => k !== field.id)) : s.fill.failures;
        // 못 채운 칸에 글을 쓰면 못 채움 알림을 지운다.
        const wrote = change.text !== undefined && writtenText(field, drafts[field.id]) !== null;
        const aiFill = wrote && field.id in s.aiFill.blanks ? { ...s.aiFill, blanks: Object.fromEntries(Object.entries(s.aiFill.blanks).filter(([k]) => k !== field.id)) } : s.aiFill;
        return { fill: { ...s.fill, drafts, failures }, aiFill };
      }),

    addPastedMaterial: (text) => {
      const limit = materialLimitMessage(get().materials.length);
      if (limit) {
        toast(limit, 'error');
        return false;
      }
      const made = pastedMaterial(`m${materialSeq + 1}`, `붙여넣은 글 ${pasteSeq + 1}`, text);
      if (!made.ok) {
        toast(made.message, 'error');
        return false;
      }
      materialSeq++;
      pasteSeq++;
      set((s) => ({ materials: [...s.materials, made.material] }));
      return true;
    },

    addMaterialFile: async (file) => {
      const limit = materialLimitMessage(get().materials.length);
      if (limit) {
        toast(limit, 'error');
        return false;
      }
      const engine = get().engine;
      const made = await fileMaterial('m0', file); // 번호는 다 읽은 뒤에 붙인다(여러 파일을 동시에 읽어도 겹치지 않게)
      if (!made.ok) {
        toast(made.message, 'error');
        return false;
      }
      // 읽는 동안 다른 문서로 옮겼거나 그 사이 자료가 가득 찼으면 더하지 않는다.
      if (get().engine !== engine) return false;
      const late = materialLimitMessage(get().materials.length);
      if (late) {
        toast(late, 'error');
        return false;
      }
      set((s) => ({ materials: [...s.materials, { ...made.material, id: `m${++materialSeq}` }] }));
      return true;
    },

    removeMaterial: (id) => set((s) => ({ materials: s.materials.filter((m) => m.id !== id) })),

    runAiFill: async () => {
      const st = get();
      const engine = st.engine;
      const analysis = st.form.analysis;
      if (!engine || !analysis || st.aiFill.busy || st.form.stale || st.form.status === 'running' || st.fill.working) return;
      const note = (change: Partial<AiFillState>) => set((s) => ({ aiFill: { ...s.aiFill, ...change } }));
      const avail = aiAvailability(useAuth.getState().me, useSettings.getState().aiEnabled);
      if (!avail.ok) return note({ error: avail.message, notice: null });
      if (st.materials.length === 0) return note({ error: '먼저 자료를 붙여넣거나 파일로 올려 주세요.', notice: null });
      const filled = new Set(st.fill.records.flatMap((r) => (r.fieldId ? [r.fieldId] : [])));
      const targets = pickAiTargets(analysis, st.fill.drafts, filled, st.aiFill.blanks);
      if (targets.batch.length === 0) return note({ error: null, notice: 'AI 가 채울 빈 칸이 없어요. 이미 쓴 글이 있거나 넣은 칸은 건드리지 않아요.' });
      note({ busy: true, error: null, notice: null });
      const materials = st.materials;
      try {
        if (!(await ensureConsent())) return note({ busy: false });
        const res = await postFill(buildFillRequest(analysis, targets.batch, materials));
        useAuth.getState().setQuota(res.quota);
        // 그 사이 다른 문서로 옮겼으면 버린다(칸 번호가 다른 문서의 것이다).
        if (get().engine !== engine) return;
        const now = get();
        const merged = mergeAiResponse({
          res,
          asked: new Set(targets.batch.map((f) => f.id)),
          materials,
          fields: now.form.analysis?.fields ?? [],
          drafts: now.fill.drafts,
          filledIds: new Set(now.fill.records.flatMap((r) => (r.fieldId ? [r.fieldId] : []))),
          blanks: now.aiFill.blanks,
        });
        set((s) => ({
          fill: { ...s.fill, drafts: merged.drafts },
          aiFill: { busy: false, error: null, notice: null, blanks: merged.blanks, demo: res.demo, lastReply: res.reply.trim() === '' ? null : res.reply, lastRun: { suggested: merged.suggested, blank: merged.blank, remaining: targets.remaining } },
        }));
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 429)) void useAuth.getState().refresh();
        if (get().engine !== engine) return;
        note({ busy: false, error: e instanceof Error && e.message ? e.message : '알 수 없는 문제가 생겼어요. 잠시 뒤에 다시 시도해 주세요.' });
      }
    },

    removeOrphan: (id) => set((s) => ({ fill: { ...s.fill, orphans: s.fill.orphans.filter((o) => o.id !== id) } })),

    keepFill: (docId) => {
      const { form, fill } = get();
      if (!selectUnsentFill(get())) {
        leftFills.delete(docId);
        return;
      }
      leftFills.set(docId, { drafts: fill.drafts, orphans: fill.orphans, left: form.analysis?.fields ?? fill.left });
    },
    bringFill: (docId) => {
      const kept = leftFills.get(docId);
      if (!kept) return;
      leftFills.delete(docId);
      // 넣을 글 없이 자리를 잃은 글만 있었으면 이어 줄 것이 없다.
      const left = Object.keys(kept.drafts).length > 0 ? kept.left : null;
      set((s) => ({ fill: { ...s.fill, drafts: left ? kept.drafts : {}, orphans: kept.orphans, left } }));
    },

    fillFields: (ids) =>
      enqueue(async () => {
        const st = get();
        const engine = st.engine;
        const analysis = st.form.analysis;
        if (!engine?.fillForm || !analysis || st.form.stale || st.form.status === 'running' || st.fill.working) return;
        const wanted = new Set(ids);
        const filled = new Set(st.fill.records.flatMap((r) => (r.fieldId ? [r.fieldId] : [])));
        const targets: Array<{ field: FormField; text: string; draft: FillDraft; fill: FieldFill }> = [];
        for (const field of analysis.fields) {
          if (!wanted.has(field.id) || filled.has(field.id)) continue;
          const draft = st.fill.drafts[field.id];
          const text = writtenText(field, draft);
          if (!draft || text === null) continue;
          targets.push({ field, text, draft, fill: { field, text, ...(draft.choices ? { choices: draft.choices } : {}), removeGuide: draft.removeGuide && cellGuidesOf(field).length > 0 } });
        }
        if (targets.length === 0) return;
        set((s) => ({ fill: { ...s.fill, working: true, failures: Object.fromEntries(Object.entries(s.fill.failures).filter(([k]) => !wanted.has(k))) } }));
        ownChange++;
        let result: Awaited<ReturnType<NonNullable<EngineHandle['fillForm']>>>;
        try {
          result = await engine.fillForm(targets.map((t) => t.fill));
        } catch (e) {
          result = { ok: false, reason: 'failed', message: e instanceof Error && e.message ? e.message : '문서에 넣지 못했어요.' };
        } finally {
          ownChange--;
        }
        if (get().engine !== engine) return;
        if (!result.ok) {
          const failures = Object.fromEntries(targets.map((t) => [t.field.id, result.message]));
          set((s) => ({ fill: { ...s.fill, working: false, failures: { ...s.fill.failures, ...failures } } }));
          toast(result.message, 'error');
          return;
        }
        const shifts = result.shifts;
        const byId = new Map(result.results.map((r) => [r.id, r]));
        let okCount = 0;
        let bad = 0;
        const added: FillRecord[] = [];
        const failures: Record<string, string> = {};
        for (const t of targets) {
          const r = byId.get(t.field.id);
          if (r?.ok) {
            okCount++;
            added.push({ id: `r${++recSeq}`, fieldId: t.field.id, key: fieldKey(t.field), label: fieldTitle(t.field), place: fieldPlace(t.field), kind: t.field.kind, text: t.text, draft: t.draft, undo: r.undo, status: 'done', message: null });
          } else {
            bad++;
            failures[t.field.id] = r ? r.message : '엔진이 이 곳의 결과를 알려 주지 않았어요.';
          }
        }
        // 넣은 글은 기록이 들고 있다(되돌리면 입력칸으로 돌아온다).
        const given = new Set(added.map((r) => r.fieldId));
        set((s) => ({
          docRev: s.docRev + 1,
          form: s.form.analysis ? { ...s.form, analysis: rebaseAnalysis(s.form.analysis, shifts) } : s.form,
          items: rebaseProposalItems(s.items, shifts),
          fill: { ...s.fill, working: false, drafts: Object.fromEntries(Object.entries(s.fill.drafts).filter(([k]) => !given.has(k))), failures: { ...s.fill.failures, ...failures }, records: [...s.fill.records.map((r) => ({ ...r, undo: rebaseUndo(r.undo, shifts) })), ...added] },
        }));
        sync();
        toast(bad === 0 ? `${okCount}곳에 넣었어요.` : okCount === 0 ? `${bad}곳을 넣지 못했어요. 카드의 안내를 확인해 주세요.` : `${okCount}곳에 넣었고, ${bad}곳은 넣지 못했어요.`, bad === 0 ? 'info' : 'error');
      }),

    fillAll: () => get().fillFields(writtenFields(get()).map((f) => f.id)),

    undoFill: (recordId) =>
      enqueue(async () => {
        const st = get();
        const engine = st.engine;
        const rec = st.fill.records.find((r) => r.id === recordId);
        if (!engine?.undoFill || !rec || rec.status !== 'done' || st.fill.working || st.form.status === 'running') return;
        const patchRec = (change: Partial<FillRecord>, fill?: Partial<FillState>) => set((s) => ({ fill: { ...s.fill, ...fill, records: s.fill.records.map((r) => (r.id === recordId ? { ...r, ...change } : r)) } }));
        patchRec({ status: 'undoing', message: null }, { working: true });
        ownChange++;
        let result: Awaited<ReturnType<NonNullable<EngineHandle['undoFill']>>>;
        try {
          result = await engine.undoFill(rec.undo);
        } catch (e) {
          result = { ok: false, reason: 'failed', message: e instanceof Error && e.message ? e.message : '되돌리지 못했어요.' };
        } finally {
          ownChange--;
        }
        if (get().engine !== engine) return;
        if (!result.ok) {
          patchRec({ status: 'done', message: result.message }, { working: false });
          toast(result.message, 'error');
          return;
        }
        const shifts = result.shifts;
        set((s) => {
          const analysis = s.form.analysis ? rebaseAnalysis(s.form.analysis, shifts) : null;
          const others = s.fill.records.filter((r) => r.id !== recordId).map((r) => ({ ...r, undo: rebaseUndo(r.undo, shifts) }));
          // 되돌리면 쓰던 글이 입력칸에 그대로 돌아온다. 그 칸이 목록에 없으면 열쇠로 찾고, 못 찾으면 자리를 잃은 글로 둔다.
          let fill: FillState = { ...s.fill, working: false, records: others };
          const here = rec.fieldId && analysis?.fields.find((f) => f.id === rec.fieldId);
          const target = here || (analysis ? matchField(rec.key, analysis.fields, analysis.fields) : null);
          if (target && !fill.drafts[target.id]) fill = { ...fill, drafts: { ...fill.drafts, [target.id]: rec.draft } };
          else fill = { ...fill, orphans: [...fill.orphans, { id: `o-${rec.id}`, label: rec.label, place: rec.place, text: rec.draft.text }] };
          return { docRev: s.docRev + 1, form: analysis ? { ...s.form, analysis } : s.form, items: rebaseProposalItems(s.items, shifts), fill };
        });
        sync();
        toast('되돌렸어요.');
      }),

    addRow: (table, row) =>
      enqueue(async () => {
        const st = get();
        const engine = st.engine;
        const analysis = st.form.analysis;
        if (!engine?.addRow || !analysis || st.form.stale || st.form.status === 'running' || st.fill.working) return;
        const failKey = rowKey(table, row);
        set((s) => ({ fill: { ...s.fill, working: true, rowFailures: {} } }));
        ownChange++;
        let result: Awaited<ReturnType<NonNullable<EngineHandle['addRow']>>>;
        try {
          result = await engine.addRow({ table, row });
        } catch (e) {
          result = { ok: false, reason: 'failed', message: e instanceof Error && e.message ? e.message : '행을 넣지 못했어요.' };
        } finally {
          ownChange--;
        }
        if (get().engine !== engine) return;
        if (!result.ok) {
          set((s) => ({ fill: { ...s.fill, working: false, rowFailures: { [failKey]: result.message } } }));
          toast(result.message, 'error');
          return;
        }
        const shifts = result.shifts;
        const at = result.row;
        const added = result;
        set((s) => {
          const next = s.form.analysis ? rebaseAfterRowAdd(s.form.analysis, { table, row: at, shifts, fields: added.fields, cells: added.cells }) : null;
          const records = s.fill.records.map((r) => ({ ...r, key: moveKeyRow(r.key, table, at, 1), undo: rebaseUndo(r.undo, shifts) }));
          const rows = s.fill.rows.map((r) => ({ ...r, row: r.table === table && r.row >= at ? r.row + 1 : r.row, undo: rebaseUndo(r.undo, shifts) }));
          rows.push({ id: `w${++rowSeq}`, table, row: at, undo: added.undo, status: 'done', message: null });
          return {
            docRev: s.docRev + 1,
            form: next ? { ...s.form, analysis: next } : s.form,
            items: rebaseProposalItems(s.items, shifts),
            fill: { ...s.fill, working: false, records, rows, rowFailures: {} },
          };
        });
        sync();
        toast('행을 넣었어요. 새 행의 칸은 비어 있어요.');
      }),

    undoRow: (recordId) =>
      enqueue(async () => {
        const st = get();
        const engine = st.engine;
        const rec = st.fill.rows.find((r) => r.id === recordId);
        if (!engine?.undoRow || !rec || rec.status !== 'done' || st.fill.working || st.form.status === 'running') return;
        const patchRow = (change: Partial<RowRecord>, fill?: Partial<FillState>) => set((s) => ({ fill: { ...s.fill, ...fill, rows: s.fill.rows.map((r) => (r.id === recordId ? { ...r, ...change } : r)) } }));
        // 이 행에 글을 넣어 둔 기록이 있으면 엔진을 부르지 않고 먼저 되돌리라고 알린다.
        const rowFields = (st.form.analysis?.fields ?? []).filter((f) => inTableRow(f, rec.table, rec.row));
        const ids = new Set(rowFields.map((f) => f.id));
        const mine = new Set(rec.undo.paragraphs);
        if (st.fill.records.some((r) => (r.fieldId !== null && ids.has(r.fieldId)) || r.undo.paragraphs.some((p) => mine.has(p)))) {
          const message = '이 행에 넣은 글을 먼저 되돌려 주세요.';
          patchRow({ message });
          toast(message, 'error');
          return;
        }
        patchRow({ status: 'undoing', message: null }, { working: true });
        ownChange++;
        let result: Awaited<ReturnType<NonNullable<EngineHandle['undoRow']>>>;
        try {
          result = await engine.undoRow(rec.undo);
        } catch (e) {
          result = { ok: false, reason: 'failed', message: e instanceof Error && e.message ? e.message : '행을 지우지 못했어요.' };
        } finally {
          ownChange--;
        }
        if (get().engine !== engine) return;
        if (!result.ok) {
          patchRow({ status: 'done', message: result.message }, { working: false });
          toast(result.message, 'error');
          return;
        }
        const shifts = result.shifts;
        set((s) => {
          const analysis = s.form.analysis ? rebaseAfterRowRemove(s.form.analysis, rec.table, rec.row, shifts) : null;
          // 그 행의 칸에 쓰던 글은 말없이 버리지 않고 자리를 잃은 글로 둔다.
          const lost: OrphanDraft[] = [];
          for (const f of rowFields) {
            const d = s.fill.drafts[f.id];
            if (d && writtenText(f, d) !== null) lost.push(newOrphan(f, d.text));
          }
          const drafts = Object.fromEntries(Object.entries(s.fill.drafts).filter(([k]) => !ids.has(k)));
          const failures = Object.fromEntries(Object.entries(s.fill.failures).filter(([k]) => !ids.has(k)));
          const records = s.fill.records.map((r) => ({ ...r, key: moveKeyRow(r.key, rec.table, rec.row + 1, -1), undo: rebaseUndo(r.undo, shifts) }));
          const rows = s.fill.rows.filter((r) => r.id !== recordId).map((r) => ({ ...r, row: r.table === rec.table && r.row > rec.row ? r.row - 1 : r.row, undo: rebaseUndo(r.undo, shifts) }));
          return {
            docRev: s.docRev + 1,
            form: analysis ? { ...s.form, analysis } : s.form,
            items: rebaseProposalItems(s.items, shifts),
            fill: { ...s.fill, working: false, drafts, failures, records, rows, rowFailures: {}, orphans: [...s.fill.orphans, ...lost] },
          };
        });
        sync();
        toast('행을 지웠어요.');
      }),

    addProposals: (ps) => {
      let added = 0;
      set((s) => {
        const items = [...s.items];
        for (const proposal of ps) {
          const at = items.findIndex((i) => i.proposal.id === proposal.id);
          const existing = at >= 0 ? items[at] : undefined;
          if (existing?.status === 'applied') continue;
          if (existing?.status === 'pending') {
            // 같은 제안을 다시 올리면 최신 점검 결과(문단 번호·지문)로 갱신하되, 새로 올라간 것으로 세지는 않는다.
            items[at] = { ...existing, proposal };
            continue;
          }
          const fresh: ProposalItem = { proposal, status: 'pending', inverse: null, message: null };
          if (at >= 0) items[at] = fresh;
          else items.push(fresh);
          added++;
        }
        return { items };
      });
      sync();
      return added;
    },

    applyItem: (id) =>
      enqueue(async () => {
        const { engine, items } = get();
        const item = items.find((i) => i.proposal.id === id);
        if (!engine || !item || item.status !== 'pending') return;
        const r = await engine.apply(item.proposal.ops);
        if (r.ok) {
          set((st) => ({ items: rebaseGuards(st.items, id, item.proposal.ops, r.inverse) }));
          patch(id, { status: 'applied', inverse: r.inverse, message: null });
          get().markDocChanged();
        } else patch(id, { status: r.reason === 'stale' ? 'stale' : 'failed', message: r.message });
        sync();
      }),

    applyAll: async () => {
      const ids = get()
        .items.filter((i) => i.status === 'pending')
        .map((i) => i.proposal.id);
      for (const id of ids) await get().applyItem(id);
      const items = get().items.filter((i) => ids.includes(i.proposal.id));
      const ok = items.filter((i) => i.status === 'applied').length;
      const bad = items.length - ok;
      toast(bad === 0 ? `${ok}개를 적용했어요.` : `${ok}개를 적용했고, ${bad}개는 적용하지 못했어요.`, bad === 0 ? 'info' : 'error');
    },

    revertItem: (id) =>
      enqueue(async () => {
        const { engine, items } = get();
        const item = items.find((i) => i.proposal.id === id);
        if (!engine || !item || item.status !== 'applied') return;
        if (!item.inverse) {
          patch(id, { message: item.message ?? NO_REVERT_BY_FILL });
          return;
        }
        const r = await engine.apply(item.inverse);
        if (r.ok) {
          set((st) => ({ items: rebaseGuards(st.items, id, item.inverse as Op[], r.inverse) }));
          // 되돌린 제안은 다시 적용할 수 있어야 하므로, 되돌린 뒤의 글에 맞춰 지문을 새로 맞춘다.
          const t = guardTransitions(item.inverse, r.inverse);
          const ops = item.proposal.ops.map((op) => {
            const e = t.get(op.paragraph);
            return e && op.guard !== undefined ? { ...op, guard: e.post } : op;
          });
          patch(id, { status: 'pending', inverse: null, message: null, proposal: { ...item.proposal, ops } });
          get().markDocChanged();
        } else patch(id, { message: '고친 뒤 문서가 바뀌어 되돌릴 수 없어요. 문서에서 직접 고쳐 주세요.' });
        sync();
      }),

    dismissItem: (id) => {
      const item = get().items.find((i) => i.proposal.id === id);
      if (item?.status !== 'pending') return;
      patch(id, { status: 'dismissed', message: null });
      sync();
    },

    restoreItem: (id) => {
      const item = get().items.find((i) => i.proposal.id === id);
      if (!item || item.status === 'pending' || item.status === 'applied') return;
      patch(id, { status: 'pending', message: null });
      sync();
    },

    setFocus: (focusId) => {
      if (get().focusId === focusId) return;
      set({ focusId });
      sync();
    },

    revealItem: (id) => {
      const item = get().items.find((i) => i.proposal.id === id);
      const op = item?.proposal.ops[0];
      if (op) get().engine?.reveal?.(targetOf(op));
    },

    flash: (targets, ms = 1600) => {
      set({ flashTargets: targets });
      sync();
      const first = targets[0];
      if (first) get().engine?.reveal?.(first);
      setTimeout(() => {
        // 그 사이 다른 곳을 눌렀다면 지우지 않는다.
        if (get().flashTargets === targets) {
          set({ flashTargets: [] });
          sync();
        }
      }, ms);
    },
  };
});

export const selectPendingCount = (s: Pick<EditorState, 'items'>): number => s.items.filter((i) => i.status === 'pending').length;

export { proposalParagraphs };
