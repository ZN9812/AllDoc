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

/** 작성요령이 시작되는 표시(※, ☞). */
export const GUIDE_START = /^\s*[※☞]/u;
/** 작성요령의 덧붙임 줄로 흔히 쓰는 표시(*, -, ·). 색 글씨이고 작성요령 바로 뒤에 올 때만 작성요령으로 본다. */
export const GUIDE_CONTINUE = /^\s*[*＊\-–·•◦○]/u;

/** 글머리 기호만 있는 줄인가(" ◦ ", "  - ", "ㅇ"). □·■ 는 선택 상자나 제목 표시로 흔히 써서 넣지 않는다. */
export function isBulletOnly(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && t.length <= 3 && /^[◦○●•∙·▪▫◆◇▶▷►\-–—ㅇo*＊]+$/u.test(t);
}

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

/**
 * 큰 제목인가: "1. 문제 인식", "□ 일반현황", "Ⅱ. 사업 내용", "제1장 …" 처럼 번호·기호로 시작하는 짧은 글.
 * "가." 같은 작은 번호와 ※ 로 시작하는 작성요령은 제목으로 보지 않는다.
 */
export function isHeadingText(text: string): boolean {
  const t = squash(text);
  // 길거나 문장으로 끝나는 글("4. 하도급실적은 … 인정한다.")은 번호가 붙은 본문 문장이지 제목이 아니다.
  if (t.length < 2 || t.length > 50 || /(다|음|함|것|요)\.?$/u.test(t)) return false;
  return /^(□|■|[0-9]{1,2}\s*\.(?!\d)\s*\S|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\s*[.)]?\s*\S|[IVX]{1,4}\.\s*\S|제\s*\d+\s*[장절편부]\s*\S)/u.test(t);
}
