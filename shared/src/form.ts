import type { AreaPlace, CellPlace } from './style';

// 양식 분석(docs/WORKFLOW.md W1)의 결과. 문서를 바꾸지 않고 "채울 곳 · 작성요령 · 규격"을 찾아 목록으로 낸다.
// 문단 번호(paragraphs)는 DocSummary 와 같은 문단 칸 번호다. 다만 요약에서 빠지는 빈 문단의 번호도 들어온다.

/**
 * 채울 곳의 갈래.
 * empty 빈 칸 · example 예시 글이 들어 있어 바꿔 써야 하는 칸 · bullet 글머리(◦, -)만 있는 줄 · image 그림을 넣을 자리
 * format 적는 형식만 있는 칸·줄("YYYY. MM. DD", "   %", "기관명:    (역할:   )"). 형식을 지키며 값을 넣는다
 * check 고르는 칸·줄("기초[  ] 응용[  ]"). 고른 것에 표시한다
 * narrative 제목이나 안내 상자 아래의 빈 줄(문장으로 풀어 쓰는 자리)
 */
export const FORM_FIELD_KINDS = ['empty', 'example', 'bullet', 'image', 'format', 'check', 'narrative'] as const;
export type FormFieldKind = (typeof FORM_FIELD_KINDS)[number];

export interface FormField {
  /** 이 분석 안에서만 쓰는 이름(문서 순서: f1, f2, …) */
  id: string;
  /** 처음 연 원본의 분석에서 이 채울 곳의 id. 채우다 다시 분석해도 같은 곳이면 같다. 원본에 없던 곳이면 없다. */
  origin?: string;
  kind: FormFieldKind;
  /** 항목 이름. 표에서는 행 이름들과 열 이름들을 바깥 단계부터 " · " 로 잇는다. 서술형 자리는 바로 위 제목이다. 찾지 못하면 빈 글(지어내지 않는다). */
  label: string;
  /** 같은 표(표가 아니면 같은 큰 제목) 안에 이름이 같은 채울 곳이 또 있으면, 그중 몇 번째인가(1부터)와 모두 몇 곳인가. 이름이 하나뿐이거나 비어 있으면 없다. */
  same?: { index: number; count: number };
  /** 이 칸이 속한 큰 제목(예: "1. 문제 인식"). 찾지 못하면 없다. */
  section?: string;
  /** 지금 든 글(예시 글·글머리·형식·고르는 글). 빈 칸이면 빈 글 */
  current: string;
  /** 이 칸에 든 문단 칸 번호(문서 순서). 하나 이상 */
  paragraphs: number[];
  cell?: CellPlace;
  area?: AreaPlace;
  /**
   * 첫 문단 앞쪽에서 값이 아니라 남겨 둘 글(글머리 "◦ ", 이름 "2. 교부신청액 : "). 채울 때 이 글은 두고 그 뒤만 바꾼다. 없으면 문단 전체가 값 자리다.
   * 첫 문단 글에서 앞 공백을 뺀 뒤의 앞쪽이다(앞 공백은 문서에 그대로 남는다). 글머리 줄, 글머리가 붙은 한 줄짜리 예시, 본문의 "검정 이름·글머리 + 회색 값" 줄에만 있다.
   */
  keep?: string;
  /** 고르는 칸의 네모(□)를 고를 때 쓸 글자. 이미 표시된 보기나 작성요령에 있을 때만 있고, 없으면 ■ 를 쓴다. */
  mark?: string;
  /** 이 칸과 같은 표 칸 안에 든, 이 칸의 작성요령(guides) 문단 번호. 채울 때 함께 지울 수 있다. 없으면 이 필드가 없다. */
  cellGuides?: number[];
  /** 이 칸에 해당하는 작성요령(FormGuide.id) */
  guides: string[];
  /** 같은 모양의 행이 되풀이되는 표에 든 칸이면 그 표 번호와 행 번호(1부터). 화면이 행으로 묶어 보여 준다. */
  row?: { table: number; row: number };
}

/** 양식이 글로 적어 둔 작성요령·안내 문구 */
export interface FormGuide {
  id: string;
  text: string;
  paragraphs: number[];
  section?: string;
}

/**
 * 글에서 읽은 규격의 갈래.
 * pages 쪽수 · chars 글자 수 · fontSize 글자 크기 · lineSpacing 줄 간격 · amount 금액 · remove 지우고 내야 할 것 · privacy 빼거나 가릴 개인정보
 * structure 바꾸면 안 되거나 바꿔도 되는 양식 구조 · other 그 밖의 지시
 */
export const FORM_RULE_KINDS = ['pages', 'chars', 'fontSize', 'lineSpacing', 'amount', 'remove', 'privacy', 'structure', 'other'] as const;
export type FormRuleKind = (typeof FORM_RULE_KINDS)[number];

export interface FormRule {
  id: string;
  kind: FormRuleKind;
  /** 양식에 적힌 문장 그대로 */
  text: string;
  /** 문장에서 읽은 숫자 기준. 읽지 못했으면 없다(추측하지 않는다). */
  limit?: { max?: number; min?: number; /** "내외"처럼 어림으로 적힌 값 */ about?: number; unit: 'page' | 'char' | 'pt' | 'percent' | 'won' };
  paragraphs: number[];
  section?: string;
}

export interface FormAnalysis {
  fields: FormField[];
  guides: FormGuide[];
  rules: FormRule[];
  /** 지금 문서의 쪽수(편집기가 센 값) */
  pageCount?: number;
}
