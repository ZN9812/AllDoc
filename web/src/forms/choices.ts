// 고르는 칸(W2 둘째 묶음)의 보기 나누기: "□ 동의 □ 동의하지 않음", "기초[  ] 응용[  ]", "컨설팅(   )"을 보기마다 떼어 읽고, 고른 것을 글의 어디에 쓸지 정한다.
// 화면(보기 단추)과 엔진(문서에 쓰기)이 같은 함수를 써서 보기 번호가 어긋나지 않게 한다. 보기 번호는 문단을 줄로 이은 글에서 앞에서부터 0, 1, 2, … 이다.
//
// 정한 것(docs/WORKFLOW.md "W2 둘째 묶음"): 네모는 양식이 정한 글자(없으면 ■), 네모 괄호는 √, 둥근 괄호는 직접 적은 글. 여러 개를 골라도 막지 않는다.
// 보기는 한 줄 안에서만 읽는다. 문단 글을 따로 읽어도, 이어 붙인 글을 읽어도 번호와 이름이 같아야 하기 때문이다.

/** box: "□ 보기"의 네모, bracket: "보기[  ]"의 네모 괄호, paren: "보기(   )"의 둥근 괄호 */
export type ChoiceShape = 'box' | 'bracket' | 'paren';

export interface Choice {
  shape: ChoiceShape;
  /** 보기의 이름("동의", "기초"). 찾지 못하면 빈 글 */
  label: string;
  /** 지금 든 표시. 고르지 않았으면 빈 글 */
  value: string;
  /** 바꿔 쓸 자리 [start, end): 네모는 그 글자, 괄호는 괄호 안쪽(자바스크립트 문자열 위치) */
  start: number;
  end: number;
}

/** 글에서 바꿀 자리와 새 글 */
export interface ChoiceEdit {
  start: number;
  end: number;
  text: string;
}

/** 보기 번호 → 넣을 표시나 글. 빈 글이면 표시를 지운다. 없는 번호는 그대로 둔다. */
export type ChoiceValues = Readonly<Record<number, string>>;

export const DEFAULT_BOX_MARK = '■';
export const BRACKET_MARK = '√';
const EMPTY_BOX = '□';
const EMPTY_BRACKET = '  ';

// 네모: 글자나 네모에 붙은 것("박□□")은 가린 이름이라 보기가 아니고, 뒤에 이름이 와야 한다.
// 네모 괄호: 비었거나 표시 글자만 든 것("[별지 …]"은 아니다). 둥근 괄호: 공백만 든 것.
const TOKEN = /(?<![\p{L}\p{N}□☐■☑☒▣])([□☐■☑☒▣])(?=[^\S\n]*[\p{L}\p{N}])|\[([^\S\n]*[√✓✔○●■vVoO]?[^\S\n]*)\]|[(（]([^\S\n]+)[)）]/gu;

const tidy = (s: string): string => s.replace(/\s+/gu, ' ').replace(/^[\s,·ㆍ/;]+|[\s,·ㆍ/;]+$/gu, '');
/** 넓은 빈자리 앞까지 */
const untilGap = (s: string): string => s.trimStart().split(/\s{4,}/u)[0] as string;

export function readChoices(text: string): Choice[] {
  const out: Choice[] = [];
  let base = 0;
  for (const line of text.split('\n')) {
    const tokens = [...line.matchAll(TOKEN)].map((m) => ({ at: m.index, stop: m.index + m[0].length, box: m[1], bracket: m[2], paren: m[3] }));
    // 줄이 네모 괄호로 시작하면 이름은 뒤에 온다("[  ] 신청용"). 아니면 앞에 있다("기초[  ]").
    const leading = tokens[0]?.bracket !== undefined && line.slice(0, tokens[0].at).trim() === '';
    tokens.forEach((t, i) => {
      const after = line.slice(t.stop, tokens[i + 1]?.at ?? line.length);
      const before = line.slice(tokens[i - 1]?.stop ?? 0, t.at);
      if (t.box !== undefined) {
        out.push({ shape: 'box', label: tidy(untilGap(after)), value: /[□☐]/u.test(t.box) ? '' : t.box, start: base + t.at, end: base + t.stop });
        return;
      }
      const name = t.bracket !== undefined && leading ? untilGap(after) : (before.split(/[:：]/u).at(-1) as string);
      out.push({ shape: t.bracket !== undefined ? 'bracket' : 'paren', label: tidy(name), value: (t.bracket ?? '').trim(), start: base + t.at + 1, end: base + t.stop - 1 });
    });
    base += line.length + 1;
  }
  return out;
}

/** 고른 것을 글의 어디에 쓸지. choices 는 readChoices 의 결과이고, first 는 그 첫 보기의 번호(문단을 따로 읽을 때). 바뀌지 않는 보기는 뺀다. 앞에서부터 놓인다. */
export function choiceEdits(choices: readonly Choice[], values: ChoiceValues, first = 0): ChoiceEdit[] {
  return choices.flatMap((c, i) => {
    const want = values[first + i]?.trim();
    if (want === undefined || want === c.value) return [];
    const empty = c.shape === 'box' ? EMPTY_BOX : EMPTY_BRACKET;
    return [{ start: c.start, end: c.end, text: want === '' ? empty : want }];
  });
}

/** 고른 것을 쓴 글 */
export function applyChoices(text: string, values: ChoiceValues): string {
  let out = text;
  for (const e of choiceEdits(readChoices(text), values).reverse()) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

/** 작성요령이 정한 표시 글자: "■ 체크", "‘√’ 표시", "체크(☑)" */
const SAID_MARK = /([■☑☒▣√✓✔])[^\n]{0,12}?(?:체크|표시|표기|선택)|(?:체크|표시|표기)[^\n]{0,6}?[(（‘'"“]\s*([■☑☒▣√✓✔])/u;

/** 네모 보기에 쓸 글자를 양식에서 찾는다: 이미 표시된 보기, 그다음 이 칸의 작성요령. 양식이 √ 로 표시하라고 하면 네모 안에 표시한 ☑ 로 쓴다. 네모 보기가 없거나 찾지 못하면 null */
export function boxMark(text: string, guides: readonly string[]): string | null {
  const boxes = readChoices(text).filter((c) => c.shape === 'box');
  if (boxes.length === 0) return null;
  const marked = boxes.find((c) => c.value !== '')?.value;
  if (marked) return marked;
  for (const g of guides) {
    const m = SAID_MARK.exec(g);
    const said = m?.[1] ?? m?.[2];
    if (said) return /[√✓✔]/u.test(said) ? '☑' : said;
  }
  return null;
}
