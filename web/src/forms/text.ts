// 양식 분석이 글과 색을 보고 판단하는 작은 규칙들(엔진·문서와 무관한 순수 함수).
import type { FormParagraph, FormRun } from './facts';

/** "#rrggbb" → [r, g, b](0~255). 읽지 못하면 null */
function rgb(color: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color.trim());
  return m ? [parseInt(m[1] as string, 16), parseInt(m[2] as string, 16), parseInt(m[3] as string, 16)] : null;
}

/** 색상(0~360)·채도(0~1)·명도(0~1) */
function hsv(color: string): { h: number; s: number; v: number } | null {
  const c = rgb(color);
  if (!c) return null;
  const [r, g, b] = c;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max / 255 };
}

/**
 * 파랑 계열인가. 양식의 안내·예시 글은 #0000ff 가 가장 흔하지만 #001aff 처럼 조금 다른 파랑도 쓴다.
 * 색상 190~260도, 채도 0.5 이상, 명도 0.55 이상을 파랑으로 본다(남색 #000080 처럼 어두운 색은 본문 제목에 흔히 써서 뺀다).
 */
export function isBlue(color: string): boolean {
  const c = hsv(color);
  return c !== null && c.h >= 190 && c.h <= 260 && c.s >= 0.5 && c.v >= 0.55;
}

/** 검정·회색이 아닌 색 글씨인가(빨강·파랑·초록 등) */
export function isColored(color: string): boolean {
  const c = hsv(color);
  return c !== null && c.s >= 0.4 && c.v >= 0.35;
}

/** 문단의 글자(공백 제외) 중 조건에 맞는 색 구간에 든 글자의 비율. 글자 모양을 읽지 못했으면 0 */
export function colorShare(p: Pick<FormParagraph, 'text' | 'runs'>, test: (run: FormRun) => boolean): number {
  let all = 0;
  let hit = 0;
  for (const run of p.runs) {
    const n = p.text.slice(run.start, run.end).replace(/\s/gu, '').length;
    all += n;
    if (test(run)) hit += n;
  }
  return all === 0 ? 0 : hit / all;
}

/** 공백을 하나로 줄이고 앞뒤를 자른다(줄바꿈도 공백으로). */
export const squash = (s: string): string => s.replace(/\s+/gu, ' ').trim();

/**
 * 항목 이름을 다듬는다. 양식은 칸 너비를 맞추려고 "명     칭", "합  계"처럼 글자 사이를 띄우므로, 한 글자씩 띄운 이름은 붙인다.
 * 줄바꿈은 공백 하나로 바꾸고("문제 인식\n(Problem)" → "문제 인식 (Problem)"), 끝의 쌍점(":")은 뗀다.
 */
export function cleanLabel(s: string): string {
  const t = squash(s).replace(/\s*[:：]$/u, '');
  const parts = t.split(' ');
  if (parts.length >= 2 && parts.every((w) => [...w].length === 1)) return parts.join('');
  return t;
}

/** 작성요령이 시작되는 표시(※, ☞). 괄호 안에서 ※ 로 시작하는 글("(※ 해당되는 분야에 ■ 체크)")도 작성요령이다. */
export const GUIDE_START = /^\s*[(（]?\s*[※☞]/u;
/** 작성요령의 덧붙임 줄로 흔히 쓰는 표시(*, -, ·). 색 글씨이고 작성요령 바로 뒤에 올 때만 작성요령으로 본다. */
export const GUIDE_CONTINUE = /^\s*[*＊\-–·•◦○]/u;

/** 글머리 기호만 있는 줄인가(" ◦ ", "  - ", "ㅇ"). □·■ 는 선택 상자나 제목 표시로 흔히 써서 넣지 않는다. */
export function isBulletOnly(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && t.length <= 3 && /^[◦○●•∙·▪▫◆◇▶▷►\-–—ㅇo*＊]+$/u.test(t);
}

const BULLET_LEAD = /^[◦○●•∙·▪▫◆◇▶▷►\-–—ㅇ⁃‧․*＊]\s+/u;
/** 글머리로 시작하는 줄("ㅇ (예) …", "• 재료비 …")의 글머리와 그 뒤 공백(앞 공백은 뺀다). 동그라미를 띄어 쓴 이름("○ ○ ○ 단체장")처럼 기호가 되풀이되면 글머리가 아니다. 없으면 빈 글 */
export function bulletLead(text: string): string {
  const t = text.trimStart();
  const lead = BULLET_LEAD.exec(t)?.[0] ?? '';
  return lead !== '' && lead.length < t.length && !t.slice(lead.length).startsWith(t[0] as string) ? lead : '';
}
/** 남겨 둘 앞 글(keep)이 글머리뿐인가 */
export const isBulletKeep = (keep: string): boolean => isBulletOnly(keep) || BULLET_LEAD.exec(keep)?.[0] === keep;

/**
 * 예시 글의 모양: 동그라미·영문 O 를 이어 쓴 이름(OO, ○○), 0 을 이어 쓴 숫자(00.00, 0000원, 00명), X 를 이어 쓴 연도(20XX),
 * 줄임표(…, ...: 되풀이 행의 "이하 같은 식으로" 자리). 숫자 속의 0(2000, 3,000,000)은 세지 않는다.
 */
const PLACEHOLDER = /(?<![A-Za-z])O{2,}(?![a-z])|[○◯]{2,}|(?<![\d,.])0{2,}(?:[.,]0+)*(?![\d])|(?<![A-Za-z])[Xx]{2,}(?![a-z])|△{2,}|홍길동|[…⋯]+|\.{3,}/gu;

/** 글자(공백 제외) 중 예시 모양(PLACEHOLDER)이 차지하는 비율 */
export function placeholderShare(text: string): number {
  const all = text.replace(/\s/gu, '').length;
  if (all === 0) return 0;
  let hit = 0;
  for (const m of text.matchAll(PLACEHOLDER)) hit += m[0].length;
  return hit / all;
}

/** "이곳에 … 넣으세요", "여기에 … 입력" 처럼 채울 자리를 알리는 문구, 또는 "< 그림 제목 >" 처럼 꺾쇠로 감싼 자리 표시 */
export function isPlaceholderPhrase(text: string): boolean {
  const t = squash(text);
  if (/(여기|이곳|이 곳|이 칸)에.{0,30}(입력|작성|기재|넣|삽입|붙여)/u.test(t)) return true;
  return /^[<＜〈].{1,40}[>＞〉]$/u.test(t) && /(제목|명칭|이름|입력|기재)/u.test(t);
}

/** 그림을 넣을 자리임을 알리는 낱말 */
export const IMAGE_WORDS = /(사진|이미지|그림|설계도|도면|로고)/u;
/** 넣으라는 말 */
export const INSERT_WORDS = /(삽입|첨부|넣)/u;

/** 문장으로 끝나는 글("… 인정한다.", "… 작성함", "… 넣으세요"). "개요", "필요" 같은 낱말의 "요"는 문장 끝이 아니다. */
const SENTENCE_END = /(?:다|음|함|것)\.?$|요\.$|(?:세|어|아|에|해|여|죠)요$/u;

/**
 * 큰 제목인가: "1. 문제 인식", "□ 일반현황", "Ⅱ. 사업 내용", "제1장 …" 처럼 번호·기호로 시작하는 짧은 글.
 * "가." 같은 작은 번호와 ※ 로 시작하는 작성요령은 제목으로 보지 않는다.
 */
export function isHeadingText(text: string): boolean {
  const t = squash(text);
  // 길거나 문장으로 끝나는 글("4. 하도급실적은 … 인정한다.")은 번호가 붙은 본문 문장이지 제목이 아니다.
  if (t.length < 2 || t.length > 50 || SENTENCE_END.test(t)) return false;
  return /^(□|■|[0-9]{1,2}\s*\.(?!\d)\s*\S|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\s*[.)]?\s*\S|[IVX]{1,4}\.\s*\S|제\s*\d+\s*[장절편부]\s*\S)/u.test(t);
}

/** 회색 글씨인가(검정·흰색에 가깝지 않은 무채색). 양식은 "(기간, 대상을 기재)" 같은 자리 안내나 표시 예(○, ●)를 회색으로 적는다. */
export function isGray(color: string): boolean {
  const c = hsv(color);
  return c !== null && c.s < 0.15 && c.v >= 0.35 && c.v <= 0.9;
}

/** 회색으로 적어 두는 자리 안내의 모양: 괄호로 감싼 글, "… 기재/작성/입력"으로 끝나는 글, 표시 기호 하나 */
export function isGrayPlaceholder(text: string): boolean {
  const t = squash(text);
  if (t === '') return false;
  if (/^[(（].*[)）]$/u.test(t)) return true;
  if (/(기재|작성|입력|기입)\s*[)）]?\.?$/u.test(t)) return true;
  return /^[○●◎◯✓✔√∨vV]$/u.test(t);
}

/**
 * 가린 글자(보기 값 속 이름·숫자를 가린 자리): ○○·△△·□□, 영문 OO·XX, 0 을 이어 쓴 숫자("00구", "000-0000", 띄워 쓴 "0 0 비").
 * 숫자 속의 0("2000", "3,000,000", "0.00", "1:00")은 세지 않는다.
 */
const MASK = /[○◯△□]{2,}|(?<![A-Za-z\d])(?:O{2,}|[Xx]{2,})(?![a-z\d])|(?<![\d,.:])0{2,}(?![\d,.:])|(?<![\d,.:])0(?: 0)+(?= ?[가-힣])/gu;

/** 가린 글자 묶음의 수와, 글자(공백 제외) 중 가린 글자가 차지하는 비율 */
export function masks(text: string): { count: number; share: number } {
  const all = text.replace(/\s/gu, '').length;
  let count = 0;
  let hit = 0;
  for (const m of text.matchAll(MASK)) {
    count++;
    hit += m[0].replace(/\s/gu, '').length;
  }
  return { count, share: all === 0 ? 0 : hit / all };
}

/** 문장으로 끝나는 글인가("… 밝혀야 한다.", "… 바랍니다.") */
export const isSentence = (text: string): boolean => SENTENCE_END.test(squash(text));

/** 띄워 쓴 동그라미 셋 이상("○ ○ ○", "○  ○  ○  단 체 장"): 이름을 가린 자리 */
export const isSpacedCircles = (text: string): boolean => /(?:^|\s)[○◯](?:[^\S\n]{1,4}[○◯]){2,}(?=\s|$)/u.test(text);

/** 글머리(기호·PUA 글리프) 뒤 "(예)", "(예시)"로 시작하는 줄: 보기로 적어 둔 줄 */
export const isExampleLine = (text: string): boolean => /^[\s\p{Co}\p{S}\p{P}ㅇo]*?[(（]\s*예\s*(?:시)?\s*[)）]\s*\S/u.test(text);

/** 줄 앞의 번호·글머리("2.", "□", "❍", "○", "-", PUA 글리프) */
const LEAD = /^[\s\p{Co}]*(?:(?:[(（]?(?:\d{1,2}|[가-하])[.)）]|[①-⑳]|ㅇ(?=\s)|[^\p{L}\p{N}\s(（])[\s\p{Co}]*)?/u;

/**
 * 쌍점 바로 뒤에서 끝나는 짧은 이름 줄("생년월일 :", "□ 사 업 명 :", "  ❍ 사업기간 :")이면 그 이름을, 아니면 null.
 * 이름은 번호·글머리를 뺀 글이 20자 이하이고 문장으로 끝나지 않아야 한다("다음과 같습니다:"는 이름이 아니다).
 */
export function colonName(text: string): string | null {
  const t = squash(text);
  if (!/[:：]$/u.test(t)) return null;
  const name = squash(t.replace(LEAD, '').replace(/[:：]$/u, ''));
  if (name === '' || name.length > 20 || /[:：]/u.test(name) || SENTENCE_END.test(name) || /[.!?]$/u.test(name)) return null;
  return /[가-힣A-Za-z]/u.test(name) ? name : null;
}

/** 서명 줄: 띄워 둔 자리 뒤에 "(서명)", "(인)", "(인 또는 서명)", "(직인)" 등으로 끝나는 줄("단체명      대표      (서명)") */
export const isSignatureLine = (text: string): boolean =>
  /[가-힣]/u.test(text) && /\S[^\S\n]{3,}[(（]\s*(?:서명|인|날인|직인|실인|인\s*또는\s*서명|서명\s*또는\s*인)\s*[)）]\s*$/u.test(text);

/** 월·일 자리를 비우거나 0 으로 둔 날짜("2026.   00.   00.", "2026.    .    .", "2026.   .   . ~ 2026.   .   .") */
const DATE_SLOT = /(?<!\d)(?:19|20)\d{2}\s*\.(?:[ \t]{2,}|[ \t]*00?[ \t]*)\.(?:[ \t]{2,}|[ \t]*00?[ \t]*)(?:\.|$)/u;

/**
 * 이름(검정)·쌍점·글머리 뒤에 회색 값이 오는 줄인가("2. 교부신청액 : <회색>금4,000,000원", "○ <회색>…기여").
 * 회색이 아닌 앞부분은 번호·글머리 기호뿐이거나 쌍점으로 끝나는 짧은 이름이어야 하고, 그 뒤 글자는 거의 모두 회색이어야 한다.
 */
export function isGrayValueLine(p: Pick<FormParagraph, 'text' | 'runs'>): boolean {
  const first = p.runs.findIndex((r) => isGray(r.color) && p.text.slice(r.start, r.end).trim() !== '');
  if (first <= 0) return false; // 앞부분이 없거나(모두 회색) 회색 글자가 없다
  const start = (p.runs[first] as FormRun).start;
  const head = p.text.slice(0, start);
  const rest = { text: p.text, runs: p.runs.slice(first) };
  if (head.trim() === '' || colorShare(rest, (r) => isGray(r.color)) < 0.9 || p.text.slice(start).replace(/\s/gu, '').length < 2) return false;
  if (/^(?:[\s\p{Co}\p{S}\p{P}]|ㅇ(?=\s))+$/u.test(head) && !/[(（※]/u.test(head)) return true; // 글머리만
  return colonName(head) !== null;
}

/** 날짜 모양 틀(YYYY, MM, DD, yy, mm, dd) */
const DATE_MASK = /(?<![A-Za-z])(?:YYYY|YY|yyyy|yy|MM|mm|DD|dd)(?![A-Za-z])/gu;
/** 값 자리 뒤에 붙는 단위 */
const UNIT = '(?:천원|만원|백만원|억원|원|%|명|개월|개|건|회|년|월|일|시간|점)';
/** 띄어 둔 자리 뒤의 단위("     %", " 총    천원", "(  년  개월)"). 앞이 숫자면 값이 이미 든 것이다. */
const UNIT_GAP = new RegExp(`(?<![\\d.,\\s])\\s{2,}${UNIT}(?=$|[\\s,，)）.])`, 'u');
/** 빈 괄호 자리("(   )", "(우:      )", "(역할:    )", "(  년  개월)"): 괄호 안에 숫자가 없고 공백이 둘 이상 이어진다. */
const SLOT_PAREN = /[(（][^()（）\d]{0,12}?\s{2,}[^()（）\d]{0,12}?[)）]|[(（]\s+[)）]/u;
/** 쌍점 뒤를 띄워 둔 자리("기관명:    (역할", "…기관명:      ", "일시/장소 :      /"). 쌍점 뒤 공백이 둘 이상이고 그 뒤가 끝이거나 괄호·쉼표·빗금이다. */
const COLON_GAP = /[:：]\s{2,}(?=$|[(（)）,，/])/u;
/** 단위·기호만 있는 칸("%", "원", "@", "(우)"): 값을 그 앞에 적는다. 표 칸에서만 본다. */
const UNIT_ONLY = /^(?:%|원|천원|만원|백만원|억원|@|[(（]\s*(?:우|〒)\s*[:：]?\s*[)）])$/u;

/** 글자 사이를 벌려 쓴 낱말("회     사     명", "입   찰   일   자")을 붙인다. 날짜 단위만으로 된 "년   월   일"은 빈칸이므로 그대로 둔다. */
const SPREAD_WORD = /(?<![\p{L}\d])\p{L}(?:[ \t\u00a0]+\p{L}(?![\p{L}\d]))+/gu;
const unspread = (text: string): string =>
  text.replace(SPREAD_WORD, (m) => {
    const w = m.replace(/[ \t\u00a0]+/gu, '');
    return /^[년월일시분초주개]+$/u.test(w) ? m : w;
  });

/** 적는 형식만 있는 글인가(날짜 틀, 띄워 둔 값 자리). 단위만 있는 칸·쌍점으로 끝나는 칸은 놓인 자리를 봐야 하므로 여기서 보지 않는다. */
export function isFormatText(text: string): boolean {
  const t = unspread(text.replace(/\n/gu, ' '));
  if (t.trim() === '') return false;
  const all = t.replace(/\s/gu, '').length;
  let mask = 0;
  for (const m of t.matchAll(DATE_MASK)) mask += m[0].length;
  if (mask > 0 && mask / all >= 0.4) return true;
  return UNIT_GAP.test(t) || SLOT_PAREN.test(t) || COLON_GAP.test(t) || DATE_SLOT.test(t);
}

/** 단위·기호만 있는 글인가("%", "원", "@", "(우)") */
export const isUnitOnly = (text: string): boolean => UNIT_ONLY.test(squash(text));

/** 고르는 글인가: 빈 대괄호("기초[  ] 응용[  ]", "[  ] 신청용"), 낱말 뒤 빈 괄호가 둘 이상("예(  ) 아니오(  )"), 낱말과 섞인 □ 가 둘 이상("□ 예 □ 아니오") */
export function isCheckText(text: string): boolean {
  const t = squash(text);
  if (/\[\s{0,3}\]/u.test(t)) return true;
  if ((t.match(/[가-힣A-Za-z]\s*[(（]\s+[)）]/gu) ?? []).length >= 2) return true;
  // 미리 표시해 둔 보기("☑ 3년")도 세되, 빈 네모가 하나는 있어야 한다.
  return /[□☐]\s*[가-힣A-Za-z0-9]/u.test(t) && (t.match(/[□☐■☑☒▣]\s*[가-힣A-Za-z0-9]/gu) ?? []).length >= 2;
}

/** 법령 서식의 서식 표시("■ … 시행규칙 [별지 제1호서식]"). 제목이 아니다. */
export const isFormMark = (text: string): boolean => /\[\s*별\s*[지표][^\]]*\]/u.test(text) || /제\s*\d+\s*호\s*서식/u.test(text);

/** 작성요령 표의 제목에 쓰는 말 */
export const GUIDE_TITLE = /(작성\s*요령|작성\s*방법|기재\s*요령|기재\s*방법|작성\s*안내|유의\s*사항|주의\s*사항)/u;
/** 안내 상자의 첫 줄 표시(•, ※, ☞) */
export const BOX_START = /^\s*[•※☞]/u;

const KOREAN_ORDER = '[가나다라마바사아자차카타파하]';
/** 제목 번호의 갈래. 문서마다 단계 순서가 달라서 갈래만 가리고, 단계는 나온 순서로 정한다. */
const TITLE_MARKERS: Array<[string, RegExp]> = [
  ['Ⅰ', /^(?:[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\s*[.)]?|[IVX]{1,4}\.)\s*\S/u],
  ['장', /^제\s*\d+\s*[장절편부]\s*\S/u],
  ['□', /^[□■]\s*\S/u],
  ['1-1)', /^\d{1,2}\s*-\s*\d{1,2}\s*[).]/u],
  ['1.', /^\d{1,2}\s*\.(?!\d)\s*\S/u],
  ['1)', /^\d{1,2}\s*\)\s*\S/u],
  ['(1)', /^[(（]\d{1,2}[)）]\s*\S/u],
  ['가.', new RegExp(`^${KOREAN_ORDER}\\s*\\.\\s*\\S`, 'u')],
  ['가)', new RegExp(`^${KOREAN_ORDER}\\s*\\)\\s*\\S`, 'u')],
  ['(가)', new RegExp(`^[(（]${KOREAN_ORDER}[)）]\\s*\\S`, 'u')],
  ['①', /^[①-⑳]\s*\S/u],
];

/**
 * 짧은 제목 줄이면 번호의 갈래("1.", "1)", "(1)", "가." …)를, 아니면 null 을 준다.
 * 끝의 괄호 덧말("(해당 시 작성합니다)")을 빼고 60자 이하이며, 문장으로 끝나지 않고, 쌍점 뒤에 설명이 붙지 않은 줄만 제목으로 본다.
 */
export function titleMarker(text: string): string | null {
  const t = squash(text);
  if (t === '' || isFormMark(t)) return null;
  const core = t.replace(/\s*[(（][^()（）]*[)）]\s*$/u, '').trim();
  if (core.length < 2 || core.length > 60 || SENTENCE_END.test(core) || /[:：]\s*\S/u.test(core)) return null;
  return numberMarker(core);
}

/** 줄 앞 번호의 갈래("1.", "1)", "(1)", "가." …). 길이·문장 모양은 보지 않는다. 없으면 null */
export function numberMarker(text: string): string | null {
  const t = squash(text);
  for (const [kind, re] of TITLE_MARKERS) if (re.test(t)) return kind;
  return null;
}
