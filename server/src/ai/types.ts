import type { AiFillRequest, AiRequest } from '@alldoc/shared';
import type { RawFillAnswer, RawProposal } from './schema';

export interface ProposeInput {
  request: AiRequest;
  signal?: AbortSignal;
}

/** 양식 채우기 요청. 자료(materials)는 이 호출 동안만 쓰고 어디에도 남기지 않는다. */
export interface FillInput {
  request: AiFillRequest;
  signal?: AbortSignal;
}

/** 양식 채우기에서 연결부가 돌려주는 값. 아직 검증 전이다(서버가 fillcheck 로 근거를 자료와 대조한다). */
export interface FillResult {
  reply: string;
  /** 칸마다 넣을 글과 근거, 또는 못 채운 까닭 */
  answers: RawFillAnswer[];
  usage?: ProviderUsage;
}

/** AI 서비스가 한 번의 시도(대체 모델이 받은 시도 포함)에 쓴 토큰. 원가는 시도마다 그 모델의 단가로 계산한다. */
export interface UsagePart {
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** 캐시에 쓴 입력 토큰 전체(5분·1시간 보관 합계) */
  cacheWriteTokens: number;
  /** 그중 1시간 보관으로 쓴 토큰(단가가 다르다) */
  cacheWrite1hTokens: number;
  cacheReadTokens: number;
}

/** 요청 한 번의 사용량. 문서 글은 담지 않는다. */
export interface ProviderUsage {
  modelRequested: string;
  /** 실제로 답한 모델(응답의 model) */
  modelServed: string;
  /** 대체 모델이 답했는지 */
  fallback: boolean;
  parts: UsagePart[];
}

/** 연결부가 돌려주는 값. 아직 검증 전이다(서버가 문서와 대조해 걸러낸 뒤 화면에 보낸다). */
export interface ProviderResult {
  reply: string;
  proposals: RawProposal[];
  /** AI 서비스가 알려 준 사용량. 알 수 없으면 비운다. */
  usage?: ProviderUsage;
}

/**
 * AI 연결부. Claude 외의 모델(예: Gemini, 직접 학습시킨 모델)을 붙이려면 이 약속만 지키면 된다.
 * 연결부는 ProviderRefusedError / ProviderFailedError 로 실패를 알린다.
 */
export interface AiProvider {
  readonly id: string;
  /** 실제 AI 가 아닌 예시 응답이면 true(화면에 "데모" 안내를 띄운다) */
  readonly demo: boolean;
  propose(input: ProposeInput): Promise<ProviderResult>;
  /** AI 로 양식 채우기(작업 form_fill) */
  fill(input: FillInput): Promise<FillResult>;
}

/** 모델이 정책상 답하기를 거절했다. 요청은 처리됐으므로 사용 횟수는 돌려주지 않는다. */
export class ProviderRefusedError extends Error {
  constructor(
    message = 'AI가 이 요청에는 답할 수 없다고 했어요.',
    /** 거절도 과금될 수 있어 사용량을 함께 넘긴다. */
    readonly usage?: ProviderUsage,
  ) {
    super(message);
    this.name = 'ProviderRefusedError';
  }
}

/** 연결 실패, 한도 초과, 응답 이해 실패 등. 사용 횟수를 돌려준다. */
export class ProviderFailedError extends Error {
  constructor(
    message: string,
    override readonly cause?: unknown,
    /** 응답을 받은 뒤의 실패(끊김·형식 오류)는 과금되므로 사용량을 함께 넘긴다. */
    readonly usage?: ProviderUsage,
  ) {
    super(message);
    this.name = 'ProviderFailedError';
  }
}
