import { z } from 'zod';
import { ALIGNS, PROPOSAL_CATEGORIES } from '@alldoc/shared';

/**
 * AI 가 채우는 출력 모양. 모델의 "구조화된 출력"은 서로 다른 모양의 합집합(유니온)에 약하므로,
 * 변경(op)은 필드가 모두 있는 평평한 모양으로 받고 쓰지 않는 필드는 null 로 둔다.
 * 서버가 이것을 문서와 대조해 shared 의 엄격한 Op/Proposal 로 바꾼다.
 */
export const RawOpSchema = z.object({
  type: z.enum(['replaceText', 'setCharStyle', 'setParaStyle']),
  paragraph: z.number().int(),
  find: z.string().nullable(),
  replace: z.string().nullable(),
  fontFamily: z.string().nullable(),
  fontSizePt: z.number().nullable(),
  bold: z.boolean().nullable(),
  italic: z.boolean().nullable(),
  underline: z.boolean().nullable(),
  align: z.enum(ALIGNS).nullable(),
  lineSpacingPct: z.number().nullable(),
});
export type RawOp = z.infer<typeof RawOpSchema>;

export const RawProposalSchema = z.object({
  category: z.enum(PROPOSAL_CATEGORIES),
  title: z.string(),
  description: z.string(),
  before: z.string(),
  after: z.string(),
  ops: z.array(RawOpSchema),
});
export type RawProposal = z.infer<typeof RawProposalSchema>;

export const AiOutputSchema = z.object({
  reply: z.string(),
  proposals: z.array(RawProposalSchema),
});
export type AiOutput = z.infer<typeof AiOutputSchema>;

/**
 * 양식 채우기(form_fill)의 출력 모양. 채운 칸과 못 채운 칸을 한 배열로 받는다(합집합을 피한다).
 * 채웠으면 text 와 evidence, 못 채웠으면 text 를 null 로 두고 note 에 까닭을 적는다.
 * 서버가 이것을 요청·자료와 대조해(fillcheck.ts) shared 의 FillSuggestion·FillBlank 로 바꾼다.
 */
export const RawFillEvidenceSchema = z.object({
  /** 자료 id("m1") */
  material: z.string(),
  /** 자료 안의 문단 번호(0부터) */
  paragraph: z.number().int(),
  /** 그 문단에서 글자 그대로 따온 글 */
  quote: z.string(),
});
export type RawFillEvidence = z.infer<typeof RawFillEvidenceSchema>;

export const RawFillAnswerSchema = z.object({
  /** 채울 곳 id */
  field: z.string(),
  text: z.string().nullable(),
  evidence: z.array(RawFillEvidenceSchema),
  /** 못 채운 까닭 */
  note: z.string().nullable(),
});
export type RawFillAnswer = z.infer<typeof RawFillAnswerSchema>;

export const AiFillOutputSchema = z.object({
  reply: z.string(),
  answers: z.array(RawFillAnswerSchema),
});
export type AiFillOutput = z.infer<typeof AiFillOutputSchema>;
