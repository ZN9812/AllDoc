import type { FormField } from '@alldoc/shared';
import type { ChoiceValues } from '../forms/choices';
import { fieldPlace, fieldTitle } from './formView';

// 양식 탭에서 직접 쓴 글(W2)을 다루는 순수 함수: 쓴 글 판정, 다시 분석할 때 글 이어 주기. 화면과 store 에 기대지 않는다.

/** 칸 하나에 쓰고 있는 글. text 는 줄바꿈이 든 입력 그대로다. 고르는 칸이면 고른 것을 쓴 칸 전체의 글이다. */
export interface FillDraft {
  text: string;
  /** 같은 칸 안의 작성요령 문단도 지울지 */
  removeGuide: boolean;
  /** 고르는 칸에서 손댄 보기(보기 번호 -> 표시나 글. 빈 글이면 표시를 지움) */
  choices?: ChoiceValues;
  /** AI 가 제안한 글이면 그 제안(W3). 사용자가 글을 고쳐도 남고, 글을 다 지우면 없어진다. 다시 분석해도 글과 함께 옮겨지고 넣은 기록에도 남는다. */
  ai?: AiSuggestion;
}

/** AI 가 한 칸에 낸 제안: 원문, 근거, 사람이 확인할 것 */
export interface AiSuggestion {
  /** AI 가 준 원문(사용자가 고쳤는지 비교하는 기준) */
  text: string;
  evidence: AiEvidence[];
  /** 사람이 확인해야 할 까닭(서버가 붙인다) */
  checks: string[];
}

/** 근거: 자료 이름, 그 자료의 몇 번째 문단(0부터)에서 따온 글 */
export interface AiEvidence {
  materialName: string;
  paragraph: number;
  quote: string;
}

/** AI 제안을 사용자가 고쳤는가 */
export const aiEdited = (ai: AiSuggestion, text: string): boolean => normalizeFillText(text) !== normalizeFillText(ai.text);

/** 다시 분석한 뒤 같은 칸을 하나로 정하지 못해 자리를 잃은 글 */
export interface OrphanDraft {
  id: string;
  label: string;
  place: string;
  text: string;
}

/** 이 칸 안에 든 작성요령 문단 번호(엔진 쪽 분석이 알려 줄 때만 있다) */
export const cellGuidesOf = (f: FormField): number[] => (f as FormField & { cellGuides?: number[] }).cellGuides ?? [];

/** 줄끝을 \n 으로 맞추고 끝의 빈 줄을 뺀 글 */
export const normalizeFillText = (text: string): string => text.replace(/\r\n?/g, '\n').replace(/\n+$/, '');

/** 문단 전체에서 앞에 남는 글(keep)을 뺀 값 자리의 글 */
export const valuePart = (f: Pick<FormField, 'current' | 'keep'>): string => (f.keep && f.current.startsWith(f.keep) ? f.current.slice(f.keep.length) : f.current);

/** 처음 글: 형식 칸은 지금 글(고쳐 쓰라고), 고르는 칸은 칸의 글, 나머지는 비어 있다. */
export const initialText = (f: Pick<FormField, 'kind' | 'current' | 'keep'>): string => (f.kind === 'format' ? valuePart(f) : f.kind === 'check' ? f.current : '');

/** 입력칸에 보일 글 */
export const draftText = (f: Pick<FormField, 'kind' | 'current' | 'keep'>, d: FillDraft | undefined): string => d?.text ?? initialText(f);

/** 문서에 넣을 글. 쓰지 않았거나(형식 칸은 고치지 않았거나, 고르는 칸은 처음과 같거나) 공백뿐이면 null */
export function writtenText(f: Pick<FormField, 'kind' | 'current' | 'keep'>, d: FillDraft | undefined): string | null {
  if (!d) return null;
  const t = normalizeFillText(d.text);
  if (t.trim() === '') return null;
  if ((f.kind === 'format' || f.kind === 'check') && t === normalizeFillText(initialText(f))) return null;
  return t;
}

/** 입력 상태를 저장할 가치가 없으면(처음 상태와 같고 작성요령도 안 지움) true */
export const isBlankDraft = (f: Pick<FormField, 'kind' | 'current' | 'keep'>, d: FillDraft): boolean => !d.removeGuide && d.text === initialText(f);

const areaKey = (f: FormField): string => (f.area ? `${f.area.kind}:${f.area.number ?? ''}:${f.area.of ?? ''}:${f.area.pages ?? ''}:${f.area.section ?? ''}` : '');

/**
 * 다시 분석했을 때 같은 칸을 알아보는 열쇠. 원본의 채울 곳 번호(origin)가 있으면 그것, 없으면 표 칸은 표·행·열·깊이, 본문이면 영역+큰 제목+갈래+이름+몇 번째.
 * 이름이 빈 본문 칸은 열쇠를 만들 수 없다(null). 열쇠가 같아도 한쪽에 둘 이상이면 이어 주지 않는다(carryDrafts).
 */
export function fieldKey(f: FormField): string | null {
  if (f.origin) return `o|${f.origin}`;
  if (f.cell) return `c|${f.cell.depth}|${f.cell.table}|${f.cell.row}|${f.cell.col}`;
  if (f.label.trim() === '') return null;
  return `b|${areaKey(f)}|${f.section ?? ''}|${f.kind}|${f.label.trim()}|${f.same?.index ?? 0}`;
}

/** 열쇠 -> 그 열쇠를 가진 칸 수 */
function countKeys(fields: readonly FormField[]): Map<string, FormField[]> {
  const m = new Map<string, FormField[]>();
  for (const f of fields) {
    const k = fieldKey(f);
    if (k === null) continue;
    const list = m.get(k);
    if (list) list.push(f);
    else m.set(k, [f]);
  }
  return m;
}

/** 새 분석 결과에서 열쇠가 하나로 정해지는 칸을 찾는다(옛 목록에서도 그 열쇠가 하나일 때만). 없으면 null */
export function matchField(key: string | null, oldFields: readonly FormField[], newFields: readonly FormField[]): FormField | null {
  if (key === null) return null;
  const olds = countKeys(oldFields).get(key);
  const news = countKeys(newFields).get(key);
  return olds?.length === 1 && news?.length === 1 ? (news[0] ?? null) : null;
}

let orphanSeq = 0;
export const newOrphan = (f: FormField, text: string): OrphanDraft => ({ id: `o${++orphanSeq}`, label: fieldTitle(f), place: fieldPlace(f), text });

/**
 * 다시 분석한 뒤 쓰던 글을 새 칸으로 이어 준다. 열쇠가 하나로 정해질 때만 이어 주고, 나머지는 말없이 버리지 않고 orphans 로 돌려준다.
 * skipIds: 이미 문서에 넣은 칸(그 글은 넣은 기록이 들고 있다).
 */
export function carryDrafts(oldFields: readonly FormField[], drafts: Readonly<Record<string, FillDraft>>, newFields: readonly FormField[], skipIds: ReadonlySet<string> = new Set()): { drafts: Record<string, FillDraft>; orphans: OrphanDraft[] } {
  const out: Record<string, FillDraft> = {};
  const orphans: OrphanDraft[] = [];
  for (const f of oldFields) {
    const d = drafts[f.id];
    if (!d || skipIds.has(f.id)) continue;
    const text = writtenText(f, d);
    if (text === null) {
      // 글은 없고 작성요령 지우기만 켜 둔 상태는 이어 줄 수 있으면 이어 주고, 아니면 그냥 버려도 잃는 글이 없다.
      const target = d.removeGuide ? matchField(fieldKey(f), oldFields, newFields) : null;
      if (target && cellGuidesOf(target).length > 0) out[target.id] = { text: initialText(target), removeGuide: true };
      continue;
    }
    const target = matchField(fieldKey(f), oldFields, newFields);
    // 고르는 칸은 보기 번호로 이어 주므로 칸의 글까지 같아야 한다.
    const sameChoices = !target || (f.kind === 'check' ? target.kind === 'check' && target.current === f.current : target.kind !== 'check');
    if (!target || !sameChoices || out[target.id]) {
      orphans.push(newOrphan(f, d.text));
      continue;
    }
    out[target.id] = { text: d.text, removeGuide: d.removeGuide && cellGuidesOf(target).length > 0, ...(d.choices ? { choices: d.choices } : {}), ...(d.ai ? { ai: d.ai } : {}) };
  }
  return { drafts: out, orphans };
}
