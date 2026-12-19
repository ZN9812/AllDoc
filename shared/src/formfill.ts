import { z } from 'zod';
import { QuotaSchema } from './api';

// AI 로 양식 채우기(docs/WORKFLOW.md "W3 첫 묶음")에서 웹과 서버가 주고받는 모양.
// 웹은 양식 분석으로 찾은 채울 곳과 사용자가 준 자료를 보내고, 서버는 칸마다 "넣을 글 + 근거" 또는 "못 채움"을 돌려준다.
// 원칙: 지어내지 않는다. 근거(자료의 어느 문단의 어느 글)가 자료에 글자 그대로 있지 않은 값은 서버가 버리고 못 채움으로 돌려준다.
// 자료는 서버에 보관하지 않는다(요청을 처리하는 동안만 쓴다).

/** AI 가 채우는 갈래. 고르는 칸(check)과 그림 자리(image)는 다음 묶음이다. */
export const FILL_AI_KINDS = ['empty', 'example', 'bullet', 'format', 'narrative'] as const;
export type FillAiKind = (typeof FILL_AI_KINDS)[number];

/** 요청 한 번에 보내는 채울 곳 수. 더 많으면 웹이 문서 순서대로 나눠 여러 번 보낸다(누를 때마다 한 번). */
export const MAX_FILL_FIELDS = 100;
/** 요청 한 번에 보내는 자료 수 */
export const MAX_FILL_MATERIALS = 10;
/** 자료 하나의 문단 수 */
export const MAX_MATERIAL_PARAGRAPHS = 4000;
/** 칸 하나에 넣을 글의 길이 */
export const MAX_FILL_TEXT = 4000;
/** 근거로 따온 글의 길이 */
export const MAX_FILL_QUOTE = 300;
/** 값 하나에 붙는 근거 수 */
export const MAX_FILL_EVIDENCE = 5;

/**
 * 서술형 칸의 문체. 양식(작성요령)이 문체를 정했으면 그것을 따르고, 아니면 이것을 따른다.
 * gaejo 개조식("~함", "~임") · hapnida 서술식("~합니다") · handa 서술식("~한다"). 기본은 개조식이다(사용자 결정, 2026-12-20).
 */
export const FILL_STYLES = ['gaejo', 'hapnida', 'handa'] as const;
export type FillStyle = (typeof FILL_STYLES)[number];

/** 채울 곳 하나(양식 분석의 FormField 에서 AI 가 볼 것만 추린 것) */
export const FillFieldSchema = z.object({
  /** FormField.id */
  id: z.string().min(1).max(20),
  kind: z.enum(FILL_AI_KINDS),
  /** 항목 이름. 찾지 못했으면 빈 글 */
  label: z.string().max(400),
  /** 이 칸이 속한 큰 제목 */
  section: z.string().max(400).optional(),
  /** 지금 든 글(예시 글·글머리·형식). 빈 칸이면 빈 글 */
  current: z.string().max(2000),
  /** 칸 앞쪽에 남겨 둘 글(글머리 "◦ ", 이름 "2. 교부신청액 : "). 넣을 글에는 이 글을 다시 쓰지 않는다. */
  keep: z.string().max(200).optional(),
  /** 이 칸의 작성요령 글 */
  guides: z.array(z.string().max(1000)).max(5),
});
export type FillField = z.infer<typeof FillFieldSchema>;

/** 근거 자료 하나. 붙여넣은 글이나 문서 파일에서 읽은 문단들이다. */
export const FillMaterialSchema = z.object({
  /** 이 요청 안에서 쓰는 이름("m1", "m2", …) */
  id: z.string().min(1).max(10),
  /** 사용자에게 보이는 이름(파일 이름 또는 "붙여넣은 글 1") */
  name: z.string().min(1).max(200),
  /** 문단 글(문서 순서). 근거의 paragraph 는 이 배열의 번호(0부터)다. */
  paragraphs: z.array(z.string().max(20_000)).min(1).max(MAX_MATERIAL_PARAGRAPHS),
});
export type FillMaterial = z.infer<typeof FillMaterialSchema>;

export const AiFillRequestSchema = z.object({
  fields: z.array(FillFieldSchema).min(1).max(MAX_FILL_FIELDS),
  materials: z.array(FillMaterialSchema).min(1).max(MAX_FILL_MATERIALS),
  /** 칸에 묶이지 않은 양식 전체의 작성요령·규격 문장 */
  notes: z.array(z.string().max(1000)).max(40).optional(),
  style: z.enum(FILL_STYLES).default('gaejo'),
});
export type AiFillRequest = z.infer<typeof AiFillRequestSchema>;
/** 웹이 보낼 때의 모양(style 을 생략할 수 있다) */
export type AiFillRequestInput = z.input<typeof AiFillRequestSchema>;

/** 값의 근거: 자료 material 의 paragraph 번째 문단(0부터)에 quote 가 글자 그대로 있다(서버가 확인한 뒤에만 돌려준다) */
export const FillEvidenceSchema = z.object({
  material: z.string(),
  paragraph: z.number().int().min(0),
  quote: z.string().min(1).max(MAX_FILL_QUOTE),
});
export type FillEvidence = z.infer<typeof FillEvidenceSchema>;

/** AI 가 제안한 칸 하나: 넣을 글과 근거. 근거는 하나 이상이다. */
export const FillSuggestionSchema = z.object({
  /** FormField.id */
  field: z.string(),
  /** 넣을 글. 줄바꿈(\n)마다 문단 하나가 된다. keep 글은 들어 있지 않다. */
  text: z.string().min(1).max(MAX_FILL_TEXT),
  evidence: z.array(FillEvidenceSchema).min(1).max(MAX_FILL_EVIDENCE),
  /** 사람이 확인해야 할 까닭(서버가 코드로 붙인다. 예: 넣을 글의 숫자가 근거 글에 없음). 없으면 빈 배열 */
  checks: z.array(z.string().max(300)).max(5),
});
export type FillSuggestion = z.infer<typeof FillSuggestionSchema>;

/**
 * 못 채운 까닭.
 * no_source AI 가 자료에서 내용을 찾지 못했다고 함 · unverified AI 가 값을 냈지만 근거를 자료에서 확인하지 못해 서버가 버림 · missing AI 가 이 칸에 답하지 않음
 */
export const FILL_BLANK_REASONS = ['no_source', 'unverified', 'missing'] as const;
export type FillBlankReason = (typeof FILL_BLANK_REASONS)[number];

/** 못 채운 칸 하나. 문서의 그 칸은 빈 칸 그대로 두고 앱 화면에서만 알린다(사용자 결정, 2026-12-20). */
export const FillBlankSchema = z.object({
  field: z.string(),
  reason: z.enum(FILL_BLANK_REASONS),
  /** 사용자에게 보여 줄 한 줄 설명(한국어) */
  note: z.string().max(300),
});
export type FillBlank = z.infer<typeof FillBlankSchema>;

/** 요청한 채울 곳은 모두 fills 나 blanks 가운데 한 곳에 정확히 한 번 들어 있다(서버가 맞춘다). */
export const AiFillResponseSchema = z.object({
  reply: z.string(),
  fills: z.array(FillSuggestionSchema),
  blanks: z.array(FillBlankSchema),
  /** 실제 AI 가 아닌 데모(mock) 응답이면 true */
  demo: z.boolean(),
  quota: QuotaSchema.nullable(),
});
export type AiFillResponse = z.infer<typeof AiFillResponseSchema>;
