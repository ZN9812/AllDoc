import { FILL_AI_KINDS, MAX_FILL_FIELDS, type AiFillRequestInput, type AiFillResponse, type FillBlankReason, type FillAiKind, type FormAnalysis, type FormField } from '@alldoc/shared';
import { writtenText, type AiSuggestion, type FillDraft } from '../editor/formFill';
import type { Material } from './materials';

// AI 로 채우기(W3): 요청 만들기와 응답 합치기. 화면과 store 에 기대지 않는 순수 함수다.

export const isAiKind = (f: Pick<FormField, 'kind'>): boolean => (FILL_AI_KINDS as readonly string[]).includes(f.kind);

/** 못 채운 칸 하나(화면에서만 알린다) */
export interface AiBlank {
  reason: FillBlankReason;
  note: string;
}

/** 글을 UTF-16 길이 max 로 자른다(서로게이트 쌍은 가운데에서 자르지 않는다) */
export function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let end = max;
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return text.slice(0, end);
}

export interface AiTargets {
  /** 이번에 보낼 칸(문서 순서, MAX_FILL_FIELDS 개까지) */
  batch: FormField[];
  /** 이번에 보내지 못한, 아직 AI 에 물어 보지 않은 칸 수 */
  remaining: number;
  /** 대상 전체(보낼 칸 + 남은 칸 + 전에 못 채웠던 칸) */
  total: number;
}

/**
 * AI 가 채울 대상: 갈래가 AI 가 채우는 것이고, 문서에 넣은 기록이 없고, 쓴 글이 없는 칸.
 * 전에 못 채운 칸(blanks)은 뒤로 보낸다. 그래야 칸이 100곳을 넘을 때 눌러서 이어 가면 아직 묻지 않은 칸부터 나아간다.
 * 못 채운 칸도 자료를 더하면 다시 물을 수 있도록 대상에서 빼지는 않는다.
 */
export function pickAiTargets(analysis: Pick<FormAnalysis, 'fields'>, drafts: Readonly<Record<string, FillDraft>>, filledIds: ReadonlySet<string>, blanks: Readonly<Record<string, AiBlank>>): AiTargets {
  const open = analysis.fields.filter((f) => isAiKind(f) && !filledIds.has(f.id) && writtenText(f, drafts[f.id]) === null);
  const fresh = open.filter((f) => !(f.id in blanks));
  const retried = open.filter((f) => f.id in blanks);
  const ordered = [...fresh, ...retried];
  const batch = ordered.slice(0, MAX_FILL_FIELDS);
  // 보낸 칸은 문서 순서로 돌려놓는다.
  const sent = new Set(batch.map((f) => f.id));
  return { batch: open.filter((f) => sent.has(f.id)), remaining: Math.max(0, fresh.length - batch.filter((f) => !(f.id in blanks)).length), total: open.length };
}

/** 칸에 묶이지 않은 작성요령과 규격 문장(양식 전체에 해당하는 것)을 40개·1,000자까지 */
export function formNotes(analysis: FormAnalysis): string[] {
  const bound = new Set(analysis.fields.flatMap((f) => f.guides));
  const texts = [...analysis.rules.map((r) => r.text), ...analysis.guides.filter((g) => !bound.has(g.id)).map((g) => g.text)];
  // 같은 안내문이 양식의 여러 쪽에 되풀이되는 일이 많다. 같은 글은 한 번만 보낸다.
  return [...new Set(texts.map((t) => t.trim()))]
    .filter((t) => t !== '')
    .slice(0, 40)
    .map((t) => cut(t, 1000));
}

/** 양식 분석의 칸을 요청에 담을 모양으로(길이 상한은 shared/src/formfill.ts) */
export function toFillField(f: FormField, guideTexts: ReadonlyMap<string, string>): AiFillRequestInput['fields'][number] {
  const guides = f.guides
    .map((id) => guideTexts.get(id)?.trim() ?? '')
    .filter((t) => t !== '')
    .slice(0, 5)
    .map((t) => cut(t, 1000));
  return {
    id: cut(f.id, 20),
    kind: f.kind as FillAiKind,
    label: cut(f.label.trim(), 400),
    ...(f.section && f.section.trim() !== '' ? { section: cut(f.section.trim(), 400) } : {}),
    current: cut(f.current, 2000),
    ...(f.keep ? { keep: cut(f.keep, 200) } : {}),
    guides,
  };
}

/** AI 에 보낼 요청. style 은 보내지 않는다(서버 기본: 개조식). */
export function buildFillRequest(analysis: FormAnalysis, batch: readonly FormField[], materials: readonly Material[]): AiFillRequestInput {
  const guideTexts = new Map(analysis.guides.map((g) => [g.id, g.text] as const));
  const notes = formNotes(analysis);
  return {
    fields: batch.map((f) => toFillField(f, guideTexts)),
    materials: materials.map((m) => ({ id: m.id, name: cut(m.name, 200), paragraphs: m.paragraphs })),
    ...(notes.length > 0 ? { notes } : {}),
  };
}

export interface MergedAiFill {
  drafts: Record<string, FillDraft>;
  blanks: Record<string, AiBlank>;
  /** 제안을 쓰는 글에 실은 칸 수 */
  suggested: number;
  /** 못 채움으로 알린 칸 수 */
  blank: number;
}

/**
 * 응답을 쓰는 글(drafts)과 못 채움(blanks)에 합친다.
 * - 보내지 않은 칸, 지금 분석에 없는 칸, 이미 넣은 칸은 무시한다.
 * - 요청을 보낸 뒤 사용자가 직접 글을 쓴 칸은 덮지 않는다.
 * - 제안이 든 칸의 못 채움은 지운다. 새로 못 채운 칸은 못 채움에 둔다.
 */
export function mergeAiResponse(args: {
  res: Pick<AiFillResponse, 'fills' | 'blanks'>;
  asked: ReadonlySet<string>;
  materials: readonly Pick<Material, 'id' | 'name'>[];
  fields: readonly FormField[];
  drafts: Readonly<Record<string, FillDraft>>;
  filledIds: ReadonlySet<string>;
  blanks: Readonly<Record<string, AiBlank>>;
}): MergedAiFill {
  const byId = new Map(args.fields.map((f) => [f.id, f] as const));
  const names = new Map(args.materials.map((m) => [m.id, m.name] as const));
  const drafts = { ...args.drafts };
  const blanks = { ...args.blanks };
  let suggested = 0;
  let blank = 0;
  const usable = (id: string): FormField | null => {
    const field = byId.get(id);
    if (!field || !args.asked.has(id) || args.filledIds.has(id)) return null;
    return writtenText(field, drafts[id]) === null ? field : null;
  };
  for (const s of args.res.fills) {
    const field = usable(s.field);
    if (!field) continue;
    const ai: AiSuggestion = {
      text: s.text,
      evidence: s.evidence.map((e) => ({ materialName: names.get(e.material) ?? '알 수 없는 자료', paragraph: e.paragraph, quote: e.quote })),
      checks: s.checks,
    };
    drafts[field.id] = { text: s.text, removeGuide: drafts[field.id]?.removeGuide ?? false, ai };
    delete blanks[field.id];
    suggested++;
  }
  for (const b of args.res.blanks) {
    const field = usable(b.field);
    if (!field) continue;
    blanks[field.id] = { reason: b.reason, note: b.note };
    blank++;
  }
  return { drafts, blanks, suggested, blank };
}
