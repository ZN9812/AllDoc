// 양식 분석(docs/WORKFLOW.md W1)에 넘기는 "문서에서 읽은 사실". 엔진(한글 등)이 만들고, 분석(analyze.ts)은 이것만 보고 판단한다.
// 판단(채울 곳인지, 작성요령인지)은 여기 넣지 않는다. 엔진은 읽은 그대로만 담는다.
import type { AreaPlace, CellPlace } from '@alldoc/shared';

/** 문단 안에서 글자 모양이 같은 구간. start·end 는 자바스크립트 문자열 위치([start, end)) */
export interface FormRun {
  start: number;
  end: number;
  /** 글자색 "#rrggbb"(소문자) */
  color: string;
  italic: boolean;
  bold: boolean;
}

/** 문단 칸 하나(빈 문단 포함) */
export interface FormParagraph {
  /** 문단 칸 번호(DocSummary 와 같은 번호) */
  index: number;
  text: string;
  /** 글자 모양 구간. 글이 없거나 글자 모양을 읽을 수 없는 곳(각주·미주)은 빈 목록 */
  runs: FormRun[];
  /** 놓인 곳 */
  place: 'body' | 'cell' | 'area';
  cell?: CellPlace;
  area?: AreaPlace;
  /** 이 문단에 놓인 그림 수(글 캡션이 달린 그림 포함) */
  pictures: number;
  /**
   * 이 문단에 놓인 그 밖의 개체 수(표·글상자·그림이 아닌 것: 양식 개체(누름 단추·선택 상자), 수식, 직선 등).
   * 본문 문단에는 구역·단 설정처럼 보이지 않는 것도 섞여 센다. 글이 없어도 이것이 있는 칸은 빈 칸으로 보지 않는다.
   */
  objects: number;
  /**
   * 이 문단에 든 누름틀(입력 칸). value 는 지금 든 값(빈 글이면 비어 있다), guide 는 비어 있을 때 보이는 안내 문구다.
   * 누름틀도 개체라서 objects 에 함께 센다.
   */
  inputs?: Array<{ name: string; guide: string; value: string }>;
  /** 이 문단에 놓인 표의 번호(표 안의 표면 안쪽 표 번호) */
  tables: number[];
}

export interface FormTableCell {
  /** 0부터 */
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  /** 이 칸의 문단 칸 번호(문서 순서). 안쪽 표의 문단은 들지 않는다. */
  paragraphs: number[];
  /** 칸 배경색 "#rrggbb". 읽지 못하면(표 안의 표 등) 없다. */
  fill?: string;
  /** 파일에 적힌 칸 너비·높이(HWPUNIT, 1mm ≈ 283). 한컴오피스는 그려진 높이를 적어 두지만, 코어로 새로 만든 표는 최소값(1mm)만 적힌다. 읽지 못하면(표 안의 표 등) 없다. */
  width?: number;
  height?: number;
}

export interface FormTable {
  /** 표 번호(CellPlace.table 과 같은 번호) */
  number: number;
  /** 1 = 본문에 놓인 표, 2 = 표 안의 표 … */
  depth: number;
  rows: number;
  cols: number;
  /** 이 표가 놓인 문단의 문단 칸 번호(본문 문단 또는 바깥 표 칸의 문단) */
  paragraph: number;
  /** 글상자 안에 놓인 표인가(그 칸 문단은 CellPlace 가 아니라 글상자 위치로 담긴다) */
  inBox: boolean;
  cells: FormTableCell[];
}

export interface FormFacts {
  paragraphs: FormParagraph[];
  tables: FormTable[];
  pageCount?: number;
}
