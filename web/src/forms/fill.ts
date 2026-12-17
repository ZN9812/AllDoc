// 양식 채우기(docs/WORKFLOW.md W2)에서 편집기 연결부와 화면이 함께 쓰는 약속. AI 를 부르지 않는다.
// 글을 여러 줄 넣으면 문단이 늘어 뒤쪽 문단 칸 번호가 밀리므로, 바꾼 쪽이 "어디서부터 몇 칸 밀렸는지"(ParagraphShift)를 함께 알려 준다.
import type { FormAnalysis, FormField } from '@alldoc/shared';
import type { ChoiceValues } from './choices';

/** 글을 넣거나 표시할 수 있는 갈래. 그림 자리는 다음 차례다. */
export const FILLABLE_KINDS = ['empty', 'example', 'bullet', 'format', 'narrative', 'check'] as const satisfies readonly FormField['kind'][];
export const isFillable = (f: Pick<FormField, 'kind'>): boolean => (FILLABLE_KINDS as readonly string[]).includes(f.kind);

/** 채울 곳 하나에 넣을 글 */
export interface FieldFill {
  field: FormField;
  /** 넣을 글. 줄바꿈(\n)마다 문단 하나가 된다. field.keep 이 있으면 그 글은 빼고 뒤에 올 글만 담는다. */
  text: string;
  /** 고르는 칸(check)에서 보기마다 넣을 표시나 글(번호는 choices.ts 의 readChoices 순서). 고르는 칸은 이것만 보고 쓰며, text 는 넣은 뒤의 칸 글(applyChoices)로 화면에 보이는 데 쓴다. */
  choices?: ChoiceValues;
  /** 같은 칸 안에 든 작성요령 문단을 함께 지울지(사용자가 고른다) */
  removeGuide: boolean;
}

/** 옛 번호가 from 이상인 문단 칸이 delta 만큼 밀렸다. delta 가 음수면 from + delta 이상 from 미만의 문단이 없어진 것이다. */
export interface ParagraphShift {
  from: number;
  delta: number;
}

/** 채우기를 되돌리는 데 필요한 것. 화면은 속을 보지 않고 보관했다가 그대로 돌려준다(문단 번호만 rebaseUndo 로 옮긴다). */
export interface FillUndo {
  /** 채운 뒤 그 자리의 문단 칸 번호(문서 순서) */
  paragraphs: number[];
  /** 편집기 연결부만 읽는 값. JSON 으로 담을 수 있는 값만 넣고, 문단 칸 번호는 넣지 않는다. */
  data: unknown;
}

export type FillFailure = { ok: false; reason: 'stale' | 'unsupported' | 'failed'; message: string };
/** id 는 FormField.id. paragraphs 는 이 묶음이 모두 끝난 뒤의 번호다. */
export type FillOne = { id: string; ok: true; paragraphs: number[]; undo: FillUndo } | ({ id: string } & FillFailure);
/** 묶음 결과. 실패한 곳만 빼고 나머지는 넣는다. 문서에 반영하지 못했으면 통째로 FillFailure 이고 문서는 그대로다. */
export type FillResult = { ok: true; results: FillOne[]; shifts: ParagraphShift[] } | FillFailure;
export type UndoResult = { ok: true; shifts: ParagraphShift[] } | FillFailure;

/** 옛 문단 번호를 새 번호로. 없어진 문단이면 null. shifts 는 일어난 순서다. */
export function shiftParagraph(index: number, shifts: readonly ParagraphShift[]): number | null {
  let at = index;
  for (const { from, delta } of shifts) {
    if (at >= from) at += delta;
    else if (delta < 0 && at >= from + delta) return null;
  }
  return at;
}

const shiftAll = (list: readonly number[], shifts: readonly ParagraphShift[]): number[] => list.flatMap((p) => shiftParagraph(p, shifts) ?? []);

/** 다른 곳을 채우거나 되돌린 뒤, 보관해 둔 되돌리기의 문단 번호를 옮긴다. */
export const rebaseUndo = (undo: FillUndo, shifts: readonly ParagraphShift[]): FillUndo => (shifts.length === 0 ? undo : { ...undo, paragraphs: shiftAll(undo.paragraphs, shifts) });

/** 분석 결과의 문단 번호를 옮긴다(다시 분석하지 않고 목록을 이어 쓰기 위해). */
export function rebaseAnalysis(a: FormAnalysis, shifts: readonly ParagraphShift[]): FormAnalysis {
  if (shifts.length === 0) return a;
  const move = <T extends { paragraphs: number[] }>(x: T): T => ({ ...x, paragraphs: shiftAll(x.paragraphs, shifts) });
  // 칸 안 작성요령 문단(cellGuides)도 옮긴다. 모두 없어졌으면 필드를 뺀다.
  const moveField = (f: FormField): FormField => {
    const { cellGuides, ...rest } = move(f);
    const kept = cellGuides ? shiftAll(cellGuides, shifts) : [];
    return kept.length > 0 ? { ...rest, cellGuides: kept } : rest;
  };
  return { ...a, fields: a.fields.map(moveField), guides: a.guides.map(move), rules: a.rules.map(move) };
}
