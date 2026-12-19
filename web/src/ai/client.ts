// 서버(/api)와 대화하는 부분. AI 키는 서버에만 있고, 브라우저는 우리 서버에만 요청한다.
import {
  ACCOUNT_DELETE_CONFIRM,
  AiFillResponseSchema,
  AiResponseSchema,
  ErrorResponseSchema,
  MeResponseSchema,
  PolicyResponseSchema,
  SiteInfoSchema,
  type AiFillRequestInput,
  type AiFillResponse,
  type AiRequest,
  type PolicyName,
  type PolicyResponse,
  type SiteInfo,
  type AiResponse,
  type MeResponse,
} from '@alldoc/shared';
import { z, type ZodType } from 'zod';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function genericMessage(status: number): string {
  if (status === 0) return '서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.';
  if (status === 401) return '로그인이 필요해요.';
  if (status === 429) return '오늘 쓸 수 있는 AI 횟수를 모두 사용했어요.';
  if (status >= 500) return '서버에 문제가 생겼어요. 잠시 뒤에 다시 시도해 주세요.';
  return '요청을 처리하지 못했어요.';
}

async function request<T>(path: string, init: RequestInit, schema: ZodType<T>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: 'same-origin', ...init });
  } catch {
    throw new ApiError(0, 'network', genericMessage(0));
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // JSON 이 아닌 응답은 아래에서 일반 오류로 처리한다.
  }

  if (!res.ok) {
    const parsed = ErrorResponseSchema.safeParse(body);
    if (parsed.success) throw new ApiError(res.status, parsed.data.error.code, parsed.data.error.message);
    throw new ApiError(res.status, 'http_error', genericMessage(res.status));
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(res.status, 'bad_response', '서버 응답을 이해하지 못했어요.');
  return parsed.data;
}

export function fetchMe(signal?: AbortSignal): Promise<MeResponse> {
  return request('/api/me', { signal }, MeResponseSchema);
}

export function postPropose(body: AiRequest, signal?: AbortSignal): Promise<AiResponse> {
  return request(
    '/api/ai/propose',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal },
    AiResponseSchema,
  );
}

/** 양식 채우기(W3): 자료와 채울 곳을 보내고 칸마다 넣을 글과 근거(또는 못 채움)를 받는다 */
export function postFill(body: AiFillRequestInput, signal?: AbortSignal): Promise<AiFillResponse> {
  return request(
    '/api/ai/fill',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal },
    AiFillResponseSchema,
  );
}

const OkSchema = z.object({ ok: z.literal(true) });
const postJson = (path: string, body: unknown) =>
  request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, OkSchema);

/** 약관(과 만 14세 이상) 동의 */
export const postAgree = (version: string) => postJson('/api/account/agree', { version, age14: true });
/** 모든 기기에서 로그아웃(이 기기 포함) */
export const postLogoutAll = () => postJson('/api/account/logout-all', {});
/** 계정 삭제 */
export const postDeleteAccount = () => postJson('/api/account/delete', { confirm: ACCOUNT_DELETE_CONFIRM });

export async function postLogout(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => undefined);
}

/** 하단 사업자 정보·문의 창구·정책 파일 유무·비공개 베타 여부 */
export function fetchSite(signal?: AbortSignal): Promise<SiteInfo> {
  return request('/api/site', { signal }, SiteInfoSchema);
}

export function fetchPolicy(name: PolicyName, signal?: AbortSignal): Promise<PolicyResponse> {
  return request(`/api/site/policies/${name}`, { signal }, PolicyResponseSchema);
}

/** 로그인 주소. 비공개 베타에서는 초대 코드를 함께 보낸다(이메일로 초대받았으면 없어도 된다). */
export function loginUrl(next: string, invite?: string): string {
  const code = invite?.trim();
  return `/api/auth/login?next=${encodeURIComponent(next)}${code ? `&invite=${encodeURIComponent(code)}` : ''}`;
}
