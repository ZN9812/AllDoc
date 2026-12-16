// 양식에 적힌 문장에서 규격(FormRule)을 읽는다. 숫자는 문장에서 확실히 읽은 때만 넣는다(추측하지 않는다).
import type { FormRule, FormRuleKind } from '@alldoc/shared';

type Limit = NonNullable<FormRule['limit']>;
type Unit = Limit['unit'];

/** 숫자 뒤(또는 앞)의 말이 정하는 기준의 방향 */
const MAX_WORDS = /^(이내|이하|까지|미만|을 넘지|를 넘지|넘지)/u;
const MIN_WORDS = /^(이상|초과|부터)/u;
const ABOUT_WORDS = /^(내외|안팎|정도|가량|수준|전후)/u;

/** 숫자 뒤에서 "그 분량으로 쓰라"는 말("1매(Page)로 작성", "10쪽으로 작성") */
const EXACT_WORDS = /^(?:으로|로)\s*(?:작성|제한|한정)/u;

/** 방향 말 뒤에 붙어 조건을 만드는 말("이상인 경우", "이하일 때", "초과이면") */
const CONDITION = /^\s*(?:인|일)?\s*(?:경우|때|이면|이라면|라면|면\b)/u;

/** 숫자 바로 앞에 오는 방향 말(최대 10쪽, 약 20백만원) */
const BEFORE_MAX = /(최대|최고|상한)\s*$/u;
const BEFORE_MIN = /(최소|최저|하한)\s*$/u;
const BEFORE_ABOUT = /(약|대략)\s*$/u;

const parseNumber = (raw: string): number | null => {
  const n = Number(raw.replace(/,/gu, ''));
  return Number.isFinite(n) ? n : null;
};

/** 금액 단위를 원으로 */
const WON_UNIT: Record<string, number> = { 원: 1, 천원: 1_000, 만원: 10_000, 십만원: 100_000, 백만원: 1_000_000, 천만원: 10_000_000, 억원: 100_000_000, 십억원: 1_000_000_000 };

/**
 * 문장에서 "숫자 + 단위 + 방향 말"을 찾아 기준을 만든다. 방향 말(이내·이상·내외 등)이 숫자 앞이나 뒤에 붙어 있을 때만 기준으로 본다.
 * "목차(1페이지)를 제외하고 10페이지 이내"처럼 방향 말이 없는 숫자는 건너뛰고 다음 것을 본다.
 */
function findLimit(text: string, unitPattern: string, unit: Unit, scale: (n: number, unitWord: string) => number = (n) => n, exact = false): Limit | null {
  // 단위 뒤의 영문 덧말("1매(Page)")은 건너뛴다.
  const re = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${unitPattern})\\s*(?:[(（][A-Za-z]+[)）]\\s*)?`, 'gu');
  for (const m of text.matchAll(re)) {
    const n = parseNumber(m[1] as string);
    if (n === null) continue;
    const value = scale(n, m[2] as string);
    const after = text.slice((m.index ?? 0) + m[0].length);
    // "1매로 작성"처럼 그 분량으로 쓰라는 말은 그것을 넘지 말라는 뜻이다(쪽수만). "1매로 하되, … 2매까지"는 뒤의 숫자가 기준이다.
    if (exact && EXACT_WORDS.test(after)) return { max: value, unit };
    const before = text.slice(0, m.index ?? 0);
    // 대괄호 안의 숫자("[500만원 이하 사업]")는 갈래 이름이고, "… 이상인 경우"처럼 조건을 말하는 숫자는 기준이 아니다.
    if (/\[[^\]]*$/u.test(before)) continue;
    const direction = (MAX_WORDS.exec(after) ?? MIN_WORDS.exec(after) ?? ABOUT_WORDS.exec(after))?.[0] ?? '';
    if (direction !== '' && CONDITION.test(after.slice(direction.length))) continue;
    if (MAX_WORDS.test(after) || BEFORE_MAX.test(before)) return { max: value, unit };
    if (MIN_WORDS.test(after) || BEFORE_MIN.test(before)) return { min: value, unit };
    if (ABOUT_WORDS.test(after) || BEFORE_ABOUT.test(before)) return { about: value, unit };
  }
  return null;
}

const PAGE_UNIT = '페이지|쪽|pages?|p\\b';
/** "장"·"매"는 사진·첨부물의 수에도 쓰므로, 글의 분량을 말하는 문장에서만 쪽수로 읽는다. */
const SHEET_UNIT = '매|장';
const SHEET_TEXT = /(A4|용지|분량|page|작성|하되)/iu;
/** 사진·첨부물·증빙의 장수를 말하는 문장. "제출"·"신청서"는 넣지 않는다("A4 5매 이내로 작성하여 제출"은 분량이다). */
const NOT_SHEET_TEXT = /(사진|이미지|그림|도면|원고지|첨부|사본|증빙|영수증)/u;
/** 벌칙 조문(벌금·징역·과태료)의 금액은 지킬 규격이 아니다 */
const PENALTY_TEXT = /(벌금|징역|과태료|벌칙)/u;
const CHAR_UNIT = '자|글자|字';
const WON_UNITS = '십억원|억원|천만원|백만원|십만원|만원|천원|원';

/** 숫자로 읽는 규격(쪽수·글자 수·금액·글자 크기·줄 간격) */
function quantityRules(text: string): Array<{ kind: FormRuleKind; limit?: Limit }> {
  const out: Array<{ kind: FormRuleKind; limit?: Limit }> = [];
  const sheets = SHEET_TEXT.test(text) && !NOT_SHEET_TEXT.test(text);
  const pages = findLimit(text, sheets ? `${PAGE_UNIT}|${SHEET_UNIT}` : PAGE_UNIT, 'page', undefined, true);
  if (pages) out.push({ kind: 'pages', limit: pages });
  const chars = findLimit(text, CHAR_UNIT, 'char');
  if (chars) out.push({ kind: 'chars', limit: chars });
  const won = PENALTY_TEXT.test(text) ? null : findLimit(text, WON_UNITS, 'won', (n, w) => Math.round(n * (WON_UNIT[w] ?? 1)));
  if (won) out.push({ kind: 'amount', limit: won });
  // 글자 크기: "11pt", "글자 크기 11포인트". 방향 말이 없으면 그 크기로 쓰라는 뜻으로 보고 최소·최대를 같은 값으로 둔다.
  const size = /(\d{1,2}(?:\.\d)?)\s*(pt|포인트|point)/iu.exec(text);
  if (size && /(글자|글씨|폰트|글꼴|크기|pt|포인트)/iu.test(text)) {
    const n = parseNumber(size[1] as string) as number;
    const after = text.slice(size.index + size[0].length);
    const limit: Limit = MAX_WORDS.test(after.trimStart()) ? { max: n, unit: 'pt' } : MIN_WORDS.test(after.trimStart()) ? { min: n, unit: 'pt' } : { min: n, max: n, unit: 'pt' };
    out.push({ kind: 'fontSize', limit });
  }
  // 줄 간격: "줄 간격 160%"
  const spacing = /(줄\s*간격|행\s*간격|행간)[^0-9]{0,10}(\d{2,3})\s*%/u.exec(text);
  if (spacing) {
    const n = parseNumber(spacing[2] as string) as number;
    out.push({ kind: 'lineSpacing', limit: { min: n, max: n, unit: 'percent' } });
  }
  return out;
}

/** 지시 문장(작성요령)에서만 읽는 규격: 지울 것, 개인정보, 양식 구조, 그 밖의 지시 */
function instructionRules(text: string): FormRuleKind[] {
  const out: FormRuleKind[] = [];
  const t = text.replace(/\s+/gu, ' ');
  const privacy = /(개인정보|마스킹|주민등록|생년월일)/u.test(t);
  if (privacy) out.push('privacy');
  const structure =
    /(양식|서식|목차|(?<![가-힣])(?:표|행|열|칸)|항목).{0,25}(변경|삭제|수정|추가|삽입|편집).{0,15}(수\s*없|불가|금지|가능|않)/u.test(t) || /공란(을|으로)?\s*(유지|두)/u.test(t);
  if (structure) out.push('structure');
  if (!privacy && /(삭제|지우|제거)(하고|한\s*후|하여|해서|후|해)/u.test(t)) out.push('remove');
  if (out.length === 0 && /(반드시|하여야|해야|할 것|금지|불가|필수|제외)/u.test(t)) out.push('other');
  return out;
}

export interface RuleSource {
  /** 문단 칸 번호 */
  index: number;
  text: string;
  section?: string;
  /** 작성요령인가(아니면 일반 문장: 숫자 기준이 확실한 것만 규격으로 본다) */
  guide: boolean;
}

/** 문장들에서 규격을 읽는다. 문단 하나에서 같은 갈래는 하나만 낸다. id 는 부르는 쪽이 붙인다. */
export function readRules(sources: RuleSource[]): Array<Omit<FormRule, 'id'>> {
  const out: Array<Omit<FormRule, 'id'>> = [];
  for (const s of sources) {
    const text = s.text.trim();
    if (!text) continue;
    const kinds = new Map<FormRuleKind, Limit | undefined>();
    for (const q of quantityRules(text)) if (!kinds.has(q.kind)) kinds.set(q.kind, q.limit);
    if (s.guide) {
      // 작성요령은 숫자 기준이 없어도 쪽수·글자 수를 말하면 규격으로 남긴다(기준 숫자는 없다).
      if (!kinds.has('pages') && /(페이지|쪽)\s*(수|이내|이하|내외|분량)/u.test(text)) kinds.set('pages', undefined);
      for (const k of instructionRules(text)) if (!kinds.has(k) && !(k === 'other' && kinds.size > 0)) kinds.set(k, undefined);
    }
    for (const [kind, limit] of kinds) out.push({ kind, text, ...(limit ? { limit } : {}), paragraphs: [s.index], ...(s.section ? { section: s.section } : {}) });
  }
  return out;
}
