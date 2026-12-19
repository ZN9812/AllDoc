// 양식 채우기(form_fill)의 AI 답을 요청·자료와 대조한다(순수 함수).
// 원칙(docs/WORKFLOW.md "개발 원칙" 1): AI 가 채운 값에는 근거가 붙고, 근거가 자료에 글자 그대로 있지 않은 값은 버려 못 채운 칸으로 돌려준다.
// 셀 수 있는 것(근거가 자료에 있는지, 길이, 숫자)은 코드로 확인한다. 숫자는 버리지 않고 "확인 필요"만 붙인다.
import {
  iGa,
  MAX_FILL_EVIDENCE,
  MAX_FILL_QUOTE,
  MAX_FILL_TEXT,
  type AiFillRequest,
  type FillBlank,
  type FillBlankReason,
  type FillEvidence,
  type FillField,
  type FillSuggestion,
} from '@alldoc/shared';
import type { RawFillAnswer, RawFillEvidence } from './schema';

/** 못 채운 까닭 한 줄의 길이(계약의 FillBlank.note) */
const MAX_NOTE = 300;
/** 근거 글은 공백을 정리한 뒤 2자 이상이어야 한다(한 글자는 어디에나 있다) */
const MIN_QUOTE = 2;
/** 확인 필요 문구 수 */
const MAX_CHECKS = 5;

export const FILL_NOTES = {
  unverified: '근거를 자료에서 확인하지 못해 넣지 않았어요.',
  missing: 'AI가 이 칸에 답하지 않았어요.',
  tooLong: (n: number) => `넣을 글이 너무 길어(${n.toLocaleString('ko-KR')}자) 넣지 않았어요. 한 칸에 ${MAX_FILL_TEXT.toLocaleString('ko-KR')}자까지 넣을 수 있어요.`,
} as const;

/** 공백 정리: 유니코드 NFC, 연속 공백·줄바꿈을 한 칸으로, 앞뒤 공백 제거 */
export function normalizeSpace(s: string): string {
  return s.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** UTF-16 길이 n 까지 자른다(대리 쌍을 반으로 가르지 않는다). */
export function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  let out = s.slice(0, n);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out;
}

/** 글 속 숫자(쉼표를 뺀 2자리 이상 숫자열). 값은 쉼표를 뺀 숫자열, 처음 나온 모양을 함께 둔다. */
export function numbersIn(s: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of s.matchAll(/\d(?:[\d,]*\d)?/g)) {
    const digits = m[0].replace(/,/g, '');
    if (digits.length >= 2 && !out.has(digits)) out.set(digits, m[0]);
  }
  return out;
}

export interface FillCheckResult {
  fills: FillSuggestion[];
  blanks: FillBlank[];
  /** 서버가 버린 답 수: 근거를 확인하지 못했거나 너무 긴 값, 요청에 없는 칸, 같은 칸의 두 번째 답 */
  dropped: number;
  /** 못 채운 칸의 갈래별 수(로그용) */
  blankCounts: Record<FillBlankReason, number>;
}

interface Verified {
  evidence: FillEvidence[];
}

/** 근거를 자료와 대조한다. 그 문단에 없으면 같은 자료에서 가장 가까운 문단을 찾아 번호를 바로잡는다. 자료 id 가 틀리면 다른 자료에서 찾지 않는다. */
function verifyEvidence(raw: RawFillEvidence[], materials: Map<string, string[]>): Verified {
  const out: FillEvidence[] = [];
  const seen = new Set<string>();
  for (const ev of raw) {
    if (out.length >= MAX_FILL_EVIDENCE) break;
    const q = normalizeSpace(ev.quote);
    if ([...q].length < MIN_QUOTE) continue;
    const paras = materials.get(ev.material);
    if (!paras) continue;
    let found = -1;
    if (Number.isInteger(ev.paragraph) && ev.paragraph >= 0 && ev.paragraph < paras.length && (paras[ev.paragraph] as string).includes(q)) {
      found = ev.paragraph;
    } else {
      // 가까운 문단부터(같은 거리면 앞 문단) 찾는다
      const from = Math.min(Math.max(Number.isInteger(ev.paragraph) ? ev.paragraph : 0, 0), paras.length - 1);
      for (let d = 0; d < paras.length && found < 0; d++) {
        for (const i of d === 0 ? [from] : [from - d, from + d]) {
          if (i >= 0 && i < paras.length && (paras[i] as string).includes(q)) {
            found = i;
            break;
          }
        }
      }
    }
    if (found < 0) continue;
    const quote = clip(q, MAX_FILL_QUOTE).trimEnd();
    const key = `${ev.material}\u0000${found}\u0000${quote}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ material: ev.material, paragraph: found, quote });
  }
  return { evidence: out };
}

/** 넣을 글에서 keep 글(칸 앞쪽에 남겨 둘 글)을 다시 쓴 앞부분을 떼어 낸다. */
function stripKeep(text: string, keep: string | undefined): string {
  if (!keep) return text;
  if (keep.length > 0 && text.startsWith(keep)) return text.slice(keep.length);
  const k = keep.trim();
  const t = text.trimStart();
  if (k.length > 0 && t.startsWith(k)) return t.slice(k.length);
  return text;
}

/** 넣을 글의 숫자가 근거 글에 없으면 확인 필요 문구를 만든다(칸의 current·keep·label 에 이미 있는 숫자는 뺀다). */
function numberChecks(text: string, field: FillField, evidence: FillEvidence[]): string[] {
  const known = new Set<string>();
  for (const s of [field.current, field.keep ?? '', field.label, ...evidence.map((e) => e.quote)]) for (const d of numbersIn(s).keys()) known.add(d);
  const out: string[] = [];
  for (const [digits, shown] of numbersIn(text)) {
    if (known.has(digits)) continue;
    out.push(`넣을 글의 숫자 ${iGa(shown)} 근거 글에 없어요. 확인해 주세요.`);
    if (out.length >= MAX_CHECKS) break;
  }
  return out;
}

/**
 * 연결부의 답을 요청과 대조해 응답의 fills·blanks 로 만든다.
 * 요청한 칸은 모두 fills 나 blanks 에 정확히 한 번, 요청 순서대로 들어간다.
 */
export function checkFills(answers: RawFillAnswer[], req: AiFillRequest): FillCheckResult {
  const fields = new Map(req.fields.map((f) => [f.id, f]));
  const materials = new Map(req.materials.map((m) => [m.id, m.paragraphs.map(normalizeSpace)]));
  const decided = new Map<string, { fill: FillSuggestion } | { blank: FillBlank }>();
  let dropped = 0;

  for (const a of answers) {
    const field = fields.get(a.field);
    if (!field || decided.has(a.field)) {
      dropped++;
      continue;
    }
    const blank = (reason: FillBlankReason, note: string) => decided.set(field.id, { blank: { field: field.id, reason, note: clip(note, MAX_NOTE) } });
    const text = stripKeep((a.text ?? '').replace(/\r\n?/g, '\n'), field.keep).trim();
    if (text === '') {
      const note = normalizeSpace(a.note ?? '');
      if (note) blank('no_source', note);
      else blank('missing', FILL_NOTES.missing);
      continue;
    }
    // 값을 냈으면 반드시 확인된 근거가 있어야 한다. 근거가 없거나 너무 긴 값은 버린다.
    if (text.length > MAX_FILL_TEXT) {
      dropped++;
      blank('unverified', FILL_NOTES.tooLong(text.length));
      continue;
    }
    const { evidence } = verifyEvidence(a.evidence, materials);
    if (evidence.length === 0) {
      dropped++;
      blank('unverified', FILL_NOTES.unverified);
      continue;
    }
    decided.set(field.id, { fill: { field: field.id, text, evidence, checks: numberChecks(text, field, evidence) } });
  }

  const fills: FillSuggestion[] = [];
  const blanks: FillBlank[] = [];
  const blankCounts: Record<FillBlankReason, number> = { no_source: 0, unverified: 0, missing: 0 };
  for (const f of req.fields) {
    const d = decided.get(f.id) ?? { blank: { field: f.id, reason: 'missing' as const, note: FILL_NOTES.missing } };
    if ('fill' in d) fills.push(d.fill);
    else {
      blanks.push(d.blank);
      blankCounts[d.blank.reason]++;
    }
  }
  return { fills, blanks, dropped, blankCounts };
}
