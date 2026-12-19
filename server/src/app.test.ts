import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ACCOUNT_DELETE_CONFIRM, AiFillResponseSchema, type AiFillRequestInput, type AiFillResponse, type AiRequest, type AiResponse, type ErrorResponse, type MeResponse, type PolicyResponse, type SiteInfo } from '@alldoc/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, type AppDeps } from './app';
import { MockProvider } from './ai/mock';
import { ProviderFailedError, ProviderRefusedError, type AiProvider, type FillResult, type ProviderResult } from './ai/types';
import { AuditLog } from './audit';
import { deletedAlias } from './auth/deletion';
import { AccountStore } from './auth/accounts';
import { InviteStore } from './auth/invites';
import { EntitlementStore } from './billing/entitlements';
import { openDb } from './db';
import { LedgerStore } from './ledger';
import { QuotaStore } from './quota';
import { testConfig } from './test-support/helpers';

const NOW = new Date('2026-10-01T03:00:00Z'); // 한국 시간 12시

/** 제안만 시험하는 가짜 연결부의 양식 채우기(불리면 시험이 실패한다) */
const noFill: AiProvider['fill'] = async () => {
  throw new Error('이 시험에서는 양식 채우기를 부르지 않아요.');
};

const doc = { kind: 'docx' as const, paragraphs: [{ index: 0, text: '몇일 뒤에 만나요', char: {}, para: {} }] };
const chatBody = (over: Partial<AiRequest> = {}): AiRequest => ({ mode: 'chat', instruction: '맞춤법을 확인해 줘', document: doc, ...over });

function setup(env: Record<string, string> = {}, over: Partial<AppDeps> = {}) {
  const dist = mkdtempSync(join(tmpdir(), 'alldoc-web-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), '<!doctype html><title>AllDoc</title>');
  writeFileSync(join(dist, 'assets', 'app-abc123.js'), 'console.log(1)');
  writeFileSync(join(dist, 'favicon.svg'), '<svg/>');
  mkdirSync(join(dist, 'rhwp-studio', 'assets'), { recursive: true });
  writeFileSync(join(dist, 'rhwp-studio', 'index.html'), '<!doctype html><title>studio</title>');
  writeFileSync(join(dist, 'rhwp-studio', 'assets', 'studio-abc123.js'), 'console.log(2)');

  const config = testConfig({ WEB_DIST: dist, ...env });
  const db = openDb(':memory:');
  const quota = new QuotaStore(db);
  const accounts = new AccountStore(db);
  const entitlements = new EntitlementStore(db, config);
  const provider = new MockProvider();
  const invites = new InviteStore(db);
  const audit = new AuditLog(db);
  const deps: AppDeps = {
    config,
    quota,
    accounts,
    entitlements,
    audit,
    invites,
    providers: { chat: provider, format_check: provider, tex_chat: provider, tex_fix: provider, form_fill: provider },
    now: () => NOW,
    log: () => undefined,
    ...over,
  };
  const app = createApp(deps);
  return { app, quota, accounts, entitlements, invites, audit, db, config, deps };
}

type App = ReturnType<typeof setup>['app'];
const ctxSecret = () => testConfig().sessionSecret;

async function login(app: App, user = '테스터'): Promise<string> {
  const res = await app.request(`/api/auth/login?user=${encodeURIComponent(user)}&next=/edit/1`);
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('/edit/1');
  const cookie = res.headers.get('set-cookie') ?? '';
  return cookie.split(';')[0] as string;
}

const post = (app: App, body: unknown, cookie?: string, headers: Record<string, string> = {}) =>
  app.request('/api/ai/propose', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const errorOf = async (res: Response) => ((await res.json()) as ErrorResponse).error;

describe('내 정보(/api/me)', () => {
  it('로그인 전에는 로그인하지 않은 상태와 AI 연결 상태를 알려 준다', async () => {
    const { app } = setup();
    const me = (await (await app.request('/api/me')).json()) as MeResponse;
    expect(me).toMatchObject({ authMode: 'dev', authenticated: false, user: null, quota: null, ai: { available: true, demo: true, provider: 'mock' } });
  });

  it('로그인하면 이름과 오늘 남은 횟수를 알려 준다', async () => {
    const { app } = setup();
    const cookie = await login(app);
    const me = (await (await app.request('/api/me', { headers: { cookie } })).json()) as MeResponse;
    expect(me).toMatchObject({ authenticated: true, user: { name: '테스터' }, quota: { limit: 3, used: 0, remaining: 3 } });
  });

  it('위조한 쿠키는 로그인으로 치지 않는다', async () => {
    const { app } = setup();
    const me = (await (await app.request('/api/me', { headers: { cookie: 'alldoc_session=eyJ1Ijp7ImlkIjoieCJ9LCJleHAiOjk5OTk5OTk5OTl9.AAAA' } })).json()) as MeResponse;
    expect(me.authenticated).toBe(false);
  });

  it('AI 가 연결되지 않았으면 그렇게 알려 준다', async () => {
    const { app } = setup({}, { providers: { chat: null, format_check: null, tex_chat: null, tex_fix: null, form_fill: null } });
    const me = (await (await app.request('/api/me')).json()) as MeResponse;
    expect(me.ai).toEqual({ available: false, demo: false, provider: 'none' });
  });

  it('응답은 캐시하지 않고, 보안 헤더를 붙인다', async () => {
    const { app } = setup();
    const res = await app.request('/api/me');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
  });
});

describe('로그인 방식', () => {
  it('로그아웃하면 쿠키를 지운다', async () => {
    const { app } = setup();
    const res = await app.request('/api/auth/logout', { method: 'POST' });
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain('alldoc_session=;');
  });

  it('none 방식: 로그인 없이 AI 를 쓰고 한도가 없다', async () => {
    const { app } = setup({ AUTH_MODE: 'none', SESSION_SECRET: '' });
    const me = (await (await app.request('/api/me')).json()) as MeResponse;
    expect(me).toMatchObject({ authMode: 'none', authenticated: false, quota: null });
    for (let i = 0; i < 5; i++) expect((await post(app, chatBody())).status).toBe(200);
  });

  it('로그인 뒤 돌아갈 주소는 사이트 안으로 제한한다', async () => {
    const { app } = setup();
    const res = await app.request('/api/auth/login?next=https://evil.example');
    expect(res.headers.get('location')).toBe('/');
  });
});

describe('구글 로그인', () => {
  const env = { AUTH_MODE: 'google', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'csecret', PUBLIC_URL: 'https://docs.example.com' };

  function fakeGoogle() {
    return vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const u = String(url);
      if (u.includes('oauth2.googleapis.com/token')) return Response.json({ access_token: 'at' });
      return Response.json({ sub: '1234', name: '홍길동', email: 'hong@example.com' });
    });
  }

  it('로그인 주소로 가면 구글 동의 화면(PKCE 포함)으로 보내고 상태 쿠키를 둔다', async () => {
    const { app } = setup(env);
    const res = await app.request('/api/auth/login?next=/docs');
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get('location') as string);
    expect(loc.origin + loc.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(loc.searchParams.get('client_id')).toBe('cid');
    expect(loc.searchParams.get('redirect_uri')).toBe('https://docs.example.com/api/auth/callback');
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
    expect(loc.searchParams.get('code_challenge')).toBeTruthy();
    expect(loc.searchParams.get('state')).toBeTruthy();
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('alldoc_oauth=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
  });

  it('돌아온 요청의 state 가 맞으면 세션을 만들고 원래 가려던 곳으로 보낸다', async () => {
    const f = fakeGoogle();
    const { app } = setup(env, { fetch: f as unknown as typeof fetch });
    const start = await app.request('/api/auth/login?next=/docs');
    const state = new URL(start.headers.get('location') as string).searchParams.get('state') as string;
    const oauthCookie = (start.headers.get('set-cookie') as string).split(';')[0] as string;

    const done = await app.request(`/api/auth/callback?code=abc&state=${state}`, { headers: { cookie: oauthCookie } });
    expect(done.status).toBe(302);
    expect(done.headers.get('location')).toBe('/docs');
    const sessionCookie = (done.headers.getSetCookie().find((c) => c.startsWith('alldoc_session=')) as string).split(';')[0] as string;

    const tokenCall = f.mock.calls.find((c) => String(c[0]).includes('/token'));
    const sent = new URLSearchParams(String((tokenCall?.[1] as RequestInit).body));
    expect(sent.get('code')).toBe('abc');
    expect(sent.get('code_verifier')).toBeTruthy();
    expect(sent.get('client_secret')).toBe('csecret');

    const me = (await (await app.request('/api/me', { headers: { cookie: sessionCookie } })).json()) as MeResponse;
    expect(me).toMatchObject({ authenticated: true, user: { name: '홍길동', email: 'hong@example.com', picture: null } });
  });

  it('state 가 다르거나 쿠키가 없으면 로그인하지 않는다', async () => {
    const f = fakeGoogle();
    const { app } = setup(env, { fetch: f as unknown as typeof fetch });
    const start = await app.request('/api/auth/login');
    const oauthCookie = (start.headers.get('set-cookie') as string).split(';')[0] as string;
    const wrongState = await app.request('/api/auth/callback?code=abc&state=nope', { headers: { cookie: oauthCookie } });
    expect(wrongState.headers.get('location')).toBe('/?login=failed');
    const noCookie = await app.request('/api/auth/callback?code=abc&state=nope');
    expect(noCookie.headers.get('location')).toBe('/?login=failed');
    expect(f).not.toHaveBeenCalled();
  });

  it('구글이 오류를 돌려주면 실패로 돌려보낸다', async () => {
    const f = vi.fn(async () => new Response('bad', { status: 400 }));
    const { app } = setup(env, { fetch: f as unknown as typeof fetch });
    const start = await app.request('/api/auth/login');
    const state = new URL(start.headers.get('location') as string).searchParams.get('state') as string;
    const oauthCookie = (start.headers.get('set-cookie') as string).split(';')[0] as string;
    const res = await app.request(`/api/auth/callback?code=abc&state=${state}`, { headers: { cookie: oauthCookie } });
    expect(res.headers.get('location')).toBe('/?login=failed');
    expect(res.headers.getSetCookie().some((c) => c.startsWith('alldoc_session=') && !c.startsWith('alldoc_session=;'))).toBe(false);
  });
});

describe('AI 제안(/api/ai/propose)', () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it('로그인이 필요하다', async () => {
    const res = await post(ctx.app, chatBody());
    expect(res.status).toBe(401);
    expect((await errorOf(res)).code).toBe('unauthenticated');
  });

  it('제안과 남은 횟수를 돌려주고, 데모임을 알린다', async () => {
    const cookie = await login(ctx.app);
    const res = await post(ctx.app, chatBody(), cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AiResponse;
    expect(body.demo).toBe(true);
    expect(body.proposals[0]).toMatchObject({ category: 'spelling', ops: [{ type: 'replaceText', paragraph: 0, find: '몇일', replace: '며칠' }] });
    expect(body.proposals[0]?.id).toMatch(/^ai-/);
    expect(body.quota).toEqual({ limit: 3, used: 1, remaining: 2 });
  });

  it('하루 한도를 넘으면 429 로 거절하고, 한도 안내에 시간대를 밝힌다', async () => {
    const cookie = await login(ctx.app);
    for (let i = 0; i < 3; i++) expect((await post(ctx.app, chatBody(), cookie)).status).toBe(200);
    const res = await post(ctx.app, chatBody(), cookie);
    expect(res.status).toBe(429);
    const e = await errorOf(res);
    expect(e.code).toBe('quota_exceeded');
    expect(e.message).toContain('3회');
    expect(e.message).toContain('Asia/Seoul');
  });

  it('한도는 사용자마다 따로 센다', async () => {
    const a = await login(ctx.app, '가');
    const b = await login(ctx.app, '나');
    for (let i = 0; i < 3; i++) await post(ctx.app, chatBody(), a);
    expect((await post(ctx.app, chatBody(), a)).status).toBe(429);
    expect((await post(ctx.app, chatBody(), b)).status).toBe(200);
  });

  it('한국 시간 자정이 지나면 다시 쓸 수 있다', async () => {
    let now = new Date('2026-10-01T14:00:00Z'); // 23:00 KST
    ctx = setup({}, { now: () => now });
    const cookie = await login(ctx.app);
    for (let i = 0; i < 3; i++) await post(ctx.app, chatBody(), cookie);
    expect((await post(ctx.app, chatBody(), cookie)).status).toBe(429);
    now = new Date('2026-10-01T15:00:01Z'); // 00:00:01 KST (다음 날)
    expect((await post(ctx.app, chatBody(), cookie)).status).toBe(200);
  });

  it('AI 서비스 문제로 실패하면 502 로 알리고 사용 횟수를 돌려준다', async () => {
    const failing: AiProvider = { id: 'x', demo: false, fill: noFill, propose: async () => { throw new ProviderFailedError('AI 서비스가 지금 혼잡해요.'); } };
    ctx = setup({}, { providers: { chat: failing, format_check: failing, tex_chat: failing, tex_fix: failing, form_fill: failing } });
    const cookie = await login(ctx.app);
    const res = await post(ctx.app, chatBody(), cookie);
    expect(res.status).toBe(502);
    expect(await errorOf(res)).toEqual({ code: 'ai_failed', message: 'AI 서비스가 지금 혼잡해요.' });
    const me = (await (await ctx.app.request('/api/me', { headers: { cookie } })).json()) as MeResponse;
    expect(me.quota?.used).toBe(0);
  });

  it('예상하지 못한 오류도 사용자에게 내부 내용을 보이지 않고 횟수를 돌려준다', async () => {
    const broken: AiProvider = { id: 'x', demo: false, fill: noFill, propose: async () => { throw new Error('sk-secret internal'); } };
    ctx = setup({}, { providers: { chat: broken, format_check: broken, tex_chat: broken, tex_fix: broken, form_fill: broken } });
    const cookie = await login(ctx.app);
    const res = await post(ctx.app, chatBody(), cookie);
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain('sk-secret');
    expect(ctx.quota.used('dev:테스터', '2026-10-01')).toBe(0);
  });

  it('모델이 거절하면 422 로 알리고 횟수는 돌려주지 않는다', async () => {
    const refusing: AiProvider = { id: 'x', demo: false, fill: noFill, propose: async () => { throw new ProviderRefusedError(); } };
    ctx = setup({}, { providers: { chat: refusing, format_check: refusing, tex_chat: refusing, tex_fix: refusing, form_fill: refusing } });
    const cookie = await login(ctx.app);
    const res = await post(ctx.app, chatBody(), cookie);
    expect(res.status).toBe(422);
    expect((await errorOf(res)).code).toBe('ai_refused');
    expect(ctx.quota.used('dev:테스터', '2026-10-01')).toBe(1);
  });

  it('같은 사용자의 요청이 끝나기 전에 또 보내면 거절하고 횟수를 쓰지 않는다', async () => {
    let release: (r: ProviderResult) => void = () => undefined;
    const slow: AiProvider = { id: 'x', demo: false, fill: noFill, propose: () => new Promise<ProviderResult>((r) => (release = r)) };
    ctx = setup({}, { providers: { chat: slow, format_check: slow, tex_chat: slow, tex_fix: slow, form_fill: slow } });
    const cookie = await login(ctx.app);
    const first = post(ctx.app, chatBody(), cookie);
    await vi.waitFor(() => expect(ctx.quota.used('dev:테스터', '2026-10-01')).toBe(1));
    const second = await post(ctx.app, chatBody(), cookie);
    expect(second.status).toBe(429);
    expect((await errorOf(second)).code).toBe('busy');
    expect(ctx.quota.used('dev:테스터', '2026-10-01')).toBe(1);
    release({ reply: '끝', proposals: [] });
    expect((await first).status).toBe(200);
    expect(ctx.quota.used('dev:테스터', '2026-10-01')).toBe(1);
  });

  it('AI 가 만든 제안 중 문서와 맞지 않는 것은 걸러내고 그 사실을 알린다', async () => {
    const sloppy: AiProvider = {
      id: 'x',
      demo: false,
      fill: noFill,
      propose: async () => ({
        reply: '두 개 찾았어요.',
        proposals: [
          { category: 'spelling', title: '좋은 제안', description: 'd', before: '몇일', after: '며칠', ops: [{ type: 'replaceText', paragraph: 0, find: '몇일', replace: '며칠', fontFamily: null, fontSizePt: null, bold: null, italic: null, underline: null, align: null, lineSpacingPct: null }] },
          { category: 'spelling', title: '없는 문단', description: 'd', before: 'a', after: 'b', ops: [{ type: 'replaceText', paragraph: 42, find: 'a', replace: 'b', fontFamily: null, fontSizePt: null, bold: null, italic: null, underline: null, align: null, lineSpacingPct: null }] },
        ],
      }),
    };
    ctx = setup({}, { providers: { chat: sloppy, format_check: sloppy, tex_chat: sloppy, tex_fix: sloppy, form_fill: sloppy } });
    const body = (await (await post(ctx.app, chatBody(), await login(ctx.app))).json()) as AiResponse;
    expect(body.proposals).toHaveLength(1);
    expect(body.reply).toContain('1개는 제외했어요');
    expect(body.demo).toBe(false);
  });

  it('잘못된 요청은 400: 본문, 형식, 빈 지시, PDF', async () => {
    const cookie = await login(ctx.app);
    expect((await post(ctx.app, '{not json', cookie)).status).toBe(400);
    expect((await post(ctx.app, { mode: 'nope' }, cookie)).status).toBe(400);
    expect((await post(ctx.app, chatBody({ instruction: '   ' }), cookie)).status).toBe(400);
    expect((await post(ctx.app, chatBody({ document: { kind: 'pdf', paragraphs: [] } }), cookie)).status).toBe(400);
    const noRules = await post(ctx.app, chatBody({ mode: 'format_check', instruction: '', criteria: 'rules', rulesText: ' ' }), cookie);
    expect(noRules.status).toBe(400);
    expect(ctx.quota.used('dev:테스터', '2026-10-01')).toBe(0);
  });

  it('문서가 너무 길면 413 으로 거절하고 횟수를 쓰지 않는다', async () => {
    const cookie = await login(ctx.app);
    const big = { kind: 'txt' as const, paragraphs: [{ index: 0, text: '가'.repeat(120_001), char: {}, para: {} }] };
    const res = await post(ctx.app, chatBody({ document: big }), cookie);
    expect(res.status).toBe(413);
    expect((await errorOf(res)).code).toBe('document_too_large');
    expect(ctx.quota.used('dev:테스터', '2026-10-01')).toBe(0);
  });

  it('AI 가 연결되지 않은 서버는 503', async () => {
    ctx = setup({}, { providers: { chat: null, format_check: null, tex_chat: null, tex_fix: null, form_fill: null } });
    const res = await post(ctx.app, chatBody(), await login(ctx.app));
    expect(res.status).toBe(503);
    expect((await errorOf(res)).code).toBe('ai_unavailable');
  });

  it('다른 사이트에서 보낸 요청은 거절한다(CSRF)', async () => {
    const cookie = await login(ctx.app);
    const evil = await post(ctx.app, chatBody(), cookie, { origin: 'https://evil.example' });
    expect(evil.status).toBe(403);
    const crossSite = await post(ctx.app, chatBody(), cookie, { 'sec-fetch-site': 'cross-site' });
    expect(crossSite.status).toBe(403);
    const same = await post(ctx.app, chatBody(), cookie, { origin: 'http://localhost:8787' });
    expect(same.status).toBe(200);
    const vite = await post(ctx.app, chatBody(), cookie, { origin: 'http://localhost:5173' });
    expect(vite.status).toBe(200);
  });

  it('LaTeX 프로젝트의 대화는 tex_chat, 오류 고치기는 tex_fix 연결부로 가고, 원장에 작업 이름이 남는다', async () => {
    const mk = (name: string): AiProvider => ({ id: name, demo: false, fill: noFill, propose: vi.fn(async () => ({ reply: name, proposals: [] })) });
    const chat = mk('chat');
    const texChat = mk('tex_chat');
    const texFix = mk('tex_fix');
    const db = openDb(':memory:');
    const ledger = new LedgerStore(db);
    ctx = setup({}, { providers: { chat, format_check: null, tex_chat: texChat, tex_fix: texFix, form_fill: texFix }, ledger });
    const cookie = await login(ctx.app);
    const texDoc = { kind: 'tex' as const, paragraphs: [{ index: 1, text: '몇일 뒤', char: {}, para: {}, src: { file: 'main.tex', line: 3, role: 'body' as const } }] };
    const compile = { diagnostics: [{ severity: 'error' as const, file: 'main.tex', line: 3, message: 'x' }], logExcerpt: '' };
    expect(((await (await post(ctx.app, chatBody({ document: texDoc }), cookie)).json()) as AiResponse).reply).toBe('tex_chat');
    expect(((await (await post(ctx.app, chatBody({ mode: 'tex_fix', document: texDoc, compile }), cookie)).json()) as AiResponse).reply).toBe('tex_fix');
    expect(chat.propose).not.toHaveBeenCalled();
    expect(db.prepare('SELECT task FROM ai_events ORDER BY id').all()).toEqual([{ task: 'tex_chat' }, { task: 'tex_fix' }]);
  });

  it('LaTeX 의 서식 점검, 컴파일 결과 없는 오류 고치기, 위치(src) 없는 블록, LaTeX 가 아닌 문서의 오류 고치기는 400', async () => {
    ctx = setup();
    const cookie = await login(ctx.app);
    const texDoc = { kind: 'tex' as const, paragraphs: [{ index: 1, text: '가', char: {}, para: {}, src: { file: 'main.tex', line: 3, role: 'body' as const } }] };
    const compile = { diagnostics: [], logExcerpt: '' };
    expect((await post(ctx.app, chatBody({ mode: 'format_check', instruction: '', criteria: 'rules', rulesText: '11pt', document: texDoc }), cookie)).status).toBe(400);
    expect((await post(ctx.app, chatBody({ mode: 'tex_fix', document: texDoc }), cookie)).status).toBe(400);
    expect((await post(ctx.app, chatBody({ document: { kind: 'tex', paragraphs: [{ index: 1, text: '가', char: {}, para: {} }] } }), cookie)).status).toBe(400);
    expect((await post(ctx.app, chatBody({ mode: 'tex_fix', compile }), cookie)).status).toBe(400);
  });

  it('서식 점검(내 규칙)은 format_check 연결부로 간다', async () => {
    const chat: AiProvider = { id: 'chat', demo: false, fill: noFill, propose: vi.fn(async () => ({ reply: 'chat', proposals: [] })) };
    const fmt: AiProvider = { id: 'fmt', demo: false, fill: noFill, propose: vi.fn(async () => ({ reply: 'fmt', proposals: [] })) };
    ctx = setup({}, { providers: { chat, format_check: fmt, tex_chat: null, tex_fix: null, form_fill: null } });
    const cookie = await login(ctx.app);
    const body = (await (await post(ctx.app, chatBody({ mode: 'format_check', instruction: '', criteria: 'rules', rulesText: '본문 11pt' }), cookie)).json()) as AiResponse;
    expect(body.reply).toBe('fmt');
    expect(chat.propose).not.toHaveBeenCalled();
  });
});

describe('AI 로 양식 채우기(/api/ai/fill)', () => {
  /** 자료에 넣는 표식. 로그·원장에 이 글이 남으면 안 된다. */
  const SECRET = '비밀표식-자료글-7Q9Z';
  const fillBody = (over: Partial<AiFillRequestInput> = {}): AiFillRequestInput => ({
    fields: [
      { id: 'f1', kind: 'empty', label: '기업 정보 · 기업명', current: '', guides: [] },
      { id: 'f2', kind: 'empty', label: '연락처', current: '', guides: ['전화번호'] },
    ],
    materials: [{ id: 'm1', name: `${SECRET}.txt`, paragraphs: [`기업명: 주식회사 한빛 ${SECRET}`, '설립: 2019년'] }],
    ...over,
  });
  const postFill = (app: App, body: unknown, cookie?: string) =>
    app.request('/api/ai/fill', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  const used = (ctx: ReturnType<typeof setup>) => ctx.quota.used('dev:테스터', '2026-10-01');
  const fillOnly = (fill: AiProvider['fill']): AiProvider => ({ id: 'x', demo: false, propose: async () => ({ reply: '', proposals: [] }), fill });
  const withFill = (p: AiProvider | null, over: Partial<AppDeps> = {}) => setup({}, { providers: { chat: new MockProvider(), format_check: null, tex_chat: null, tex_fix: null, form_fill: p }, ...over });

  it('로그인이 필요하다', async () => {
    const ctx = setup();
    const res = await postFill(ctx.app, fillBody());
    expect(res.status).toBe(401);
    expect((await errorOf(res)).code).toBe('unauthenticated');
  });

  it('데모 AI: 칸마다 넣을 글과 확인된 근거, 못 채운 칸을 돌려주고 횟수를 1회 쓴다', async () => {
    const ctx = setup();
    const cookie = await login(ctx.app);
    const res = await postFill(ctx.app, fillBody(), cookie);
    expect(res.status).toBe(200);
    const body = AiFillResponseSchema.parse(await res.json());
    expect(body.demo).toBe(true);
    expect(body.fills).toEqual([{ field: 'f1', text: `주식회사 한빛 ${SECRET}`, evidence: [{ material: 'm1', paragraph: 0, quote: `기업명: 주식회사 한빛 ${SECRET}` }], checks: [] }]);
    expect(body.blanks).toEqual([{ field: 'f2', reason: 'no_source', note: "자료에서 '연락처'에 해당하는 내용을 찾지 못했어요." }]);
    expect(body.reply).toContain('1곳을 제안했고 1곳은 못 채웠어요');
    expect(body.quota).toEqual({ limit: 3, used: 1, remaining: 2 });
    expect(used(ctx)).toBe(1);
  });

  it('잘못된 요청은 400 이고 횟수를 쓰지 않는다: 본문, 형식, 겹친 id, 자료 id 모양, 글 없는 자료', async () => {
    const ctx = setup();
    const cookie = await login(ctx.app);
    const field = { id: 'f1', kind: 'empty', label: '가', current: '', guides: [] };
    const cases: unknown[] = [
      '{not json',
      { fields: [], materials: [] },
      fillBody({ fields: [{ ...field, kind: 'check' as never }] }),
      fillBody({ style: 'nope' as never }),
      fillBody({ fields: [field, field] as never }),
      fillBody({ materials: [{ id: 'm1', name: 'a', paragraphs: ['가'] }, { id: 'm1', name: 'b', paragraphs: ['나'] }] }),
      fillBody({ materials: [{ id: 'm 1', name: 'a', paragraphs: ['가'] }] }),
      fillBody({ materials: [{ id: 'm1', name: 'a', paragraphs: ['  ', ''] }] }),
    ];
    for (const b of cases) expect((await postFill(ctx.app, b, cookie)).status).toBe(400);
    expect(used(ctx)).toBe(0);
  });

  it('자료가 너무 길면 413 이고 횟수를 쓰지 않는다(자료 글자 + 칸 이름·지금 글·작성요령 + notes)', async () => {
    const ctx = setup();
    const cookie = await login(ctx.app);
    const big = fillBody({ materials: [{ id: 'm1', name: 'a', paragraphs: [...Array(5).fill('가'.repeat(20_000)), '나'.repeat(19_990)] }] });
    // 자료 119,990자 + 칸 글자(라벨 "기업 정보 · 기업명" 11 + "연락처" 3, 작성요령 "전화번호" 4) = 120,008자
    const res = await postFill(ctx.app, big, cookie);
    expect(res.status).toBe(413);
    const e = await errorOf(res);
    expect(e.code).toBe('document_too_large');
    expect(e.message).toContain('자료가 너무 길어요(120,008자)');
    expect(used(ctx)).toBe(0);
    // 딱 120,000자는 받고, notes 를 더하면 넘는다
    const justUnder = fillBody({ materials: [{ id: 'm1', name: 'a', paragraphs: [...Array(5).fill('가'.repeat(20_000)), '가'.repeat(19_982)] }] });
    expect((await postFill(ctx.app, justUnder, cookie)).status).toBe(200);
    expect((await postFill(ctx.app, { ...justUnder, notes: ['한 글자 더'] }, cookie)).status).toBe(413);
  });

  it('요금제 글자 상한도 지킨다', async () => {
    const plans = JSON.stringify({ default: 'free', plans: [{ id: 'free', name: '무료', limits: { aiRequestsPerDay: 3, aiRequestsPerMonth: null, aiMaxDocChars: 10, aiCostCapMicroUsdPerMonth: null } }] });
    const base = setup();
    const config = testConfig({ WEB_DIST: base.config.webDist, PLANS_CONFIG_PATH: '/srv/plans.json' }, { 'plans.json': plans });
    const db = openDb(':memory:');
    const quota = new QuotaStore(db);
    const app = createApp({ ...base.deps, config, quota, accounts: new AccountStore(db), entitlements: new EntitlementStore(db, config) });
    const res = await postFill(app, fillBody(), await login(app));
    expect(res.status).toBe(413);
    expect((await errorOf(res)).message).toContain('지금 요금제(무료)로는 한 번에 10자까지');
    expect(quota.used('dev:테스터', '2026-10-01')).toBe(0);
  });

  it('AI 서비스가 실패하면 502 이고 횟수를 돌려준다. 거절은 422 이고 돌려주지 않는다', async () => {
    let ctx = withFill(fillOnly(async () => { throw new ProviderFailedError('AI 서비스가 지금 혼잡해요.'); }));
    let cookie = await login(ctx.app);
    const res = await postFill(ctx.app, fillBody(), cookie);
    expect(res.status).toBe(502);
    expect(await errorOf(res)).toEqual({ code: 'ai_failed', message: 'AI 서비스가 지금 혼잡해요.' });
    expect(used(ctx)).toBe(0);

    ctx = withFill(fillOnly(async () => { throw new ProviderRefusedError(); }));
    cookie = await login(ctx.app);
    const refused = await postFill(ctx.app, fillBody(), cookie);
    expect(refused.status).toBe(422);
    expect((await errorOf(refused)).code).toBe('ai_refused');
    expect(used(ctx)).toBe(1);
  });

  it('양식 채우기 연결부가 없는 서버는 503 이고 횟수를 쓰지 않는다', async () => {
    const ctx = withFill(null);
    const res = await postFill(ctx.app, fillBody(), await login(ctx.app));
    expect(res.status).toBe(503);
    expect(used(ctx)).toBe(0);
  });

  it('진행 중인 AI 요청(제안 포함)이 있으면 429 busy 이고 횟수를 쓰지 않는다', async () => {
    let release: (r: FillResult) => void = () => undefined;
    const ctx = withFill(fillOnly(() => new Promise<FillResult>((r) => (release = r))));
    const cookie = await login(ctx.app);
    const first = postFill(ctx.app, fillBody(), cookie);
    await vi.waitFor(() => expect(used(ctx)).toBe(1));
    const second = await postFill(ctx.app, fillBody(), cookie);
    expect(second.status).toBe(429);
    expect((await errorOf(second)).code).toBe('busy');
    // 두 경로가 진행 중 표시를 함께 쓴다
    expect((await post(ctx.app, chatBody(), cookie)).status).toBe(429);
    expect(used(ctx)).toBe(1);
    release({ reply: '', answers: [] });
    expect((await first).status).toBe(200);
    // 끝나면 다시 보낼 수 있다
    const third = postFill(ctx.app, fillBody(), cookie);
    await vi.waitFor(() => expect(used(ctx)).toBe(2));
    release({ reply: '', answers: [] });
    expect((await third).status).toBe(200);
  });

  it('근거가 자료에 없는 값은 fills 에 없고 unverified 로 나온다. 원장에는 채운 수와 버린 수만 남는다', async () => {
    const ledgerDb = openDb(':memory:');
    const ledger = new LedgerStore(ledgerDb);
    const sloppy = fillOnly(async () => ({
      reply: '',
      answers: [
        { field: 'f1', text: '주식회사 두빛', evidence: [{ material: 'm1', paragraph: 0, quote: '주식회사 두빛' }], note: null },
        { field: 'f2', text: '02-123-4567', evidence: [], note: null },
        { field: 'zz', text: '없는 칸', evidence: [{ material: 'm1', paragraph: 1, quote: '설립: 2019년' }], note: null },
      ],
    }));
    const ctx = withFill(sloppy, { ledger });
    const body = (await (await postFill(ctx.app, fillBody(), await login(ctx.app))).json()) as AiFillResponse;
    expect(body.fills).toEqual([]);
    expect(body.blanks.map((b) => [b.field, b.reason])).toEqual([
      ['f1', 'unverified'],
      ['f2', 'unverified'],
    ]);
    expect(body.reply).toContain('근거를 자료에서 확인하지 못한 값 2개는 넣지 않았어요');
    expect(body.demo).toBe(false);
    expect(ledgerDb.prepare('SELECT task, proposals, dropped, outcome FROM ai_events').get()).toMatchObject({ task: 'form_fill', proposals: 0, dropped: 3, outcome: 'ok' });
  });

  it('로그와 원장에 자료 글·칸 글·응답 글을 남기지 않는다(수만 남긴다)', async () => {
    const db = openDb(':memory:');
    const ledger = new LedgerStore(db);
    const lines: string[] = [];
    const log = (m: string, extra?: Record<string, unknown>) => lines.push(`${m} ${JSON.stringify(extra ?? {})}`);
    const ok = setup({}, { ledger, log });
    const cookie = await login(ok.app);
    const body = fillBody({ notes: [`작성요령 ${SECRET}`], fields: [{ id: 'f1', kind: 'empty', label: `기업명`, current: SECRET, guides: [SECRET] }] });
    expect((await postFill(ok.app, body, cookie)).status).toBe(200);
    const failing = setup({}, { ledger, log, providers: { chat: null, format_check: null, tex_chat: null, tex_fix: null, form_fill: fillOnly(async () => { throw new ProviderFailedError('끊겼어요', new Error('모델 오류')); }) } });
    expect((await postFill(failing.app, body, await login(failing.app))).status).toBe(502);
    const done = lines.find((l) => l.startsWith('AI 양식 채우기 완료'));
    expect(done).toBeDefined();
    expect(JSON.parse(done?.slice('AI 양식 채우기 완료 '.length) ?? '{}')).toMatchObject({ task: 'form_fill', fields: 1, materials: 1, fills: 1, blanks: { no_source: 0, unverified: 0, missing: 0 }, dropped: 0 });
    expect(lines.some((l) => l.startsWith('AI 요청 실패'))).toBe(true);
    expect(lines.join('\n')).not.toContain(SECRET);
    const rows = db.prepare('SELECT * FROM ai_events').all();
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain(SECRET);
    expect(rows[0]).toMatchObject({ task: 'form_fill', model_requested: 'mock', proposals: 1, dropped: 0, outcome: 'ok' });
  });
});

describe('웹 앱 제공', () => {
  const { app, config } = setup();

  it('주소가 앱 화면(/docs, /edit/..)이면 index.html 을 준다', async () => {
    for (const path of ['/', '/docs', '/settings', '/edit/abc-123']) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');
      expect(res.headers.get('cache-control')).toBe('no-cache');
      expect(await res.text()).toContain('<title>AllDoc</title>');
    }
  });

  it('해시가 붙은 파일은 오래 캐시하고, 없는 파일은 404', async () => {
    const hit = await app.request('/assets/app-abc123.js');
    expect(hit.status).toBe(200);
    expect(hit.headers.get('content-type')).toContain('text/javascript');
    expect(hit.headers.get('cache-control')).toContain('immutable');
    expect((await app.request('/assets/missing.js')).status).toBe(404);
    expect((await app.request('/favicon.svg')).headers.get('content-type')).toBe('image/svg+xml');
  });

  it('한글 편집기(/rhwp-studio/assets/)의 해시 파일도 오래 캐시하고, 해시가 없는 파일은 매번 확인한다', async () => {
    const hashed = await app.request('/rhwp-studio/assets/studio-abc123.js');
    expect(hashed.status).toBe(200);
    expect(hashed.headers.get('cache-control')).toContain('immutable');
    expect((await app.request('/rhwp-studio/index.html')).headers.get('cache-control')).toBe('no-cache');
  });

  it('주소가 해시 폴더처럼 보여도 그 폴더의 파일이 아니면(없는 주소가 대신 받는 앱 화면, ..%2f 로 빠져나간 파일) 오래 캐시하지 않는다', async () => {
    for (const path of ['/assets/typo', '/rhwp-studio/assets/', '/assets/..%2findex.html', '/rhwp-studio/assets/..%2f..%2findex.html']) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain('<title>AllDoc</title>');
      expect(res.headers.get('cache-control'), path).toBe('no-cache');
    }
  });

  it('이름만 비슷한 폴더(assets-old)의 파일은 해시 폴더가 아니므로 오래 캐시하지 않는다', async () => {
    const dir = join(config.webDist, 'assets-old');
    mkdirSync(dir);
    writeFileSync(join(dir, 'x.js'), 'console.log(3)');
    expect((await app.request('/assets-old/x.js')).headers.get('cache-control')).toBe('no-cache');
  });

  it('폴더 밖의 파일은 줄 수 없다', async () => {
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/assets/..%2f..%2fsecret.txt', '/%00']) {
      expect((await app.request(path)).status).toBe(404);
    }
  });

  it('없는 API 주소는 JSON 404', async () => {
    const res = await app.request('/api/nope');
    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe('not_found');
  });

  it('웹 앱이 빌드되지 않았다면 안내한다', async () => {
    const empty = setup({ WEB_DIST: join(tmpdir(), 'alldoc-does-not-exist') });
    const res = await empty.app.request('/');
    expect(res.status).toBe(503);
    expect(await res.text()).toContain('npm run build');
  });

  it('상태 확인 주소', async () => {
    expect(await (await app.request('/api/health')).json()).toEqual({ ok: true });
  });
});

describe('계정과 세션 무효화', () => {
  const me = async (app: App, cookie: string) => (await (await app.request('/api/me', { headers: { cookie } })).json()) as MeResponse;

  it('로그인하면 계정이 생긴다', async () => {
    const { app, accounts } = setup();
    await login(app);
    expect(accounts.get('dev:테스터')).toMatchObject({ name: '테스터', status: 'active', sessionVersion: 1 });
  });

  it('세션 버전을 올리면(모든 기기 로그아웃) 옛 쿠키로는 로그인 상태가 아니고 AI 도 401', async () => {
    const { app, accounts } = setup();
    const cookie = await login(app);
    expect((await me(app, cookie)).authenticated).toBe(true);
    accounts.bumpSession('dev:테스터');
    expect((await me(app, cookie)).authenticated).toBe(false);
    expect((await post(app, chatBody(), cookie)).status).toBe(401);
    // 다시 로그인하면 새 버전의 쿠키를 받는다
    expect((await me(app, await login(app))).authenticated).toBe(true);
  });

  it('탈퇴한 계정의 쿠키는 401', async () => {
    const { app, accounts } = setup();
    const cookie = await login(app);
    accounts.markDeleted('dev:테스터', NOW.getTime());
    expect((await post(app, chatBody(), cookie)).status).toBe(401);
  });

  it('차단한 계정은 쿠키가 무효이고 다시 로그인할 수 없다', async () => {
    const { app, accounts } = setup();
    const cookie = await login(app);
    accounts.setStatus('dev:테스터', 'banned');
    expect((await me(app, cookie)).authenticated).toBe(false);
    const res = await app.request('/api/auth/login?user=' + encodeURIComponent('테스터'));
    expect(res.headers.get('location')).toBe('/?login=blocked');
    expect(res.headers.get('set-cookie') ?? '').not.toContain('alldoc_session=ey');
  });

  it('계정 행이 없는 쿠키(서명은 맞음)는 무효다', async () => {
    const { app, db } = setup();
    const cookie = await login(app);
    db.exec('DELETE FROM users');
    expect((await me(app, cookie)).authenticated).toBe(false);
  });
});

describe('계정 API: 모든 기기 로그아웃·계정 삭제', () => {
  const me = async (app: App, cookie: string) => (await (await app.request('/api/me', { headers: { cookie } })).json()) as MeResponse;
  const postJson = (app: App, path: string, cookie: string | undefined, body: unknown = {}) =>
    app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });

  it('모든 기기에서 로그아웃하면 이 쿠키와 다른 기기의 쿠키가 모두 무효가 된다', async () => {
    const { app } = setup();
    const a = await login(app);
    const b = await login(app); // 다른 기기
    const res = await postJson(app, '/api/account/logout-all', a);
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain('alldoc_session=;');
    expect((await me(app, a)).authenticated).toBe(false);
    expect((await me(app, b)).authenticated).toBe(false);
    expect((await postJson(app, '/api/account/logout-all', undefined)).status).toBe(401);
  });

  it('계정 삭제: 확인 문구가 있어야 하고, 지우면 옛 쿠키는 401, 원장은 가명, 수동 요금제는 회수, 기록은 가명으로 남는다', async () => {
    const db = openDb(':memory:');
    const ledger = new LedgerStore(db);
    const { app, accounts, entitlements, quota } = setup({}, { ledger });
    const cookie = await login(app);
    expect((await post(app, chatBody(), cookie)).status).toBe(200);
    entitlements.grant('dev:테스터', 'free', null, null, 'x', 0);
    expect((await postJson(app, '/api/account/delete', cookie, { confirm: '삭제' })).status).toBe(400);
    expect((await postJson(app, '/api/account/delete', cookie, { confirm: ACCOUNT_DELETE_CONFIRM })).status).toBe(200);
    expect(accounts.get('dev:테스터')).toMatchObject({ name: null, email: null, deletedAt: NOW.getTime() });
    expect((await post(app, chatBody(), cookie)).status).toBe(401);
    expect(db.prepare('SELECT user_id FROM ai_events').all()).toEqual([{ user_id: deletedAlias('dev:테스터', ctxSecret()) }]);
    expect(entitlements.override('dev:테스터')).toBeNull();
    // 사용 횟수는 남겨 같은 날 다시 가입해도 한도가 되돌아가지 않는다
    const again = await login(app);
    expect(quota.used('dev:테스터', '2026-10-01')).toBe(1);
    expect((await me(app, again)).authenticated).toBe(true);
  });
});

describe('약관 동의', () => {
  const me = async (app: App, cookie: string) => (await (await app.request('/api/me', { headers: { cookie } })).json()) as MeResponse;
  const agree = (app: App, cookie: string, body: unknown) =>
    app.request('/api/account/agree', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });

  it('약관 판이 없는 서버는 동의를 묻지 않는다', async () => {
    const { app } = setup();
    const cookie = await login(app);
    expect((await me(app, cookie)).agreement).toBeNull();
    expect((await post(app, chatBody(), cookie)).status).toBe(200);
  });

  it('약관 판이 있으면 동의 전에는 AI 가 403 이고 횟수를 쓰지 않으며, 동의하면 쓸 수 있다', async () => {
    const { app, quota } = setup({ TERMS_VERSION: '2026-10', TERMS_URL: 'https://example.com/terms', PRIVACY_URL: 'https://example.com/privacy' });
    const cookie = await login(app);
    expect((await me(app, cookie)).agreement).toEqual({ required: true, version: '2026-10', termsUrl: 'https://example.com/terms', privacyUrl: 'https://example.com/privacy' });
    const blocked = await post(app, chatBody(), cookie);
    expect(blocked.status).toBe(403);
    expect((await errorOf(blocked)).code).toBe('agreement_required');
    expect(quota.used('dev:테스터', '2026-10-01')).toBe(0);
    expect((await agree(app, cookie, { version: '2026-10' })).status).toBe(400); // 만 14세 확인 없음
    expect((await agree(app, cookie, { version: '2026-09', age14: true })).status).toBe(409); // 옛 판
    expect((await agree(app, cookie, { version: '2026-10', age14: true })).status).toBe(200);
    expect((await me(app, cookie)).agreement?.required).toBe(false);
    expect((await post(app, chatBody(), cookie)).status).toBe(200);
  });

  it('약관 판이 바뀌면 다시 동의해야 한다', async () => {
    const first = setup({ TERMS_VERSION: 'v1', TERMS_URL: 'https://example.com/t', PRIVACY_URL: 'https://example.com/p' });
    const cookie = await login(first.app);
    await agree(first.app, cookie, { version: 'v1', age14: true });
    const next = createApp({ ...first.deps, config: testConfig({ WEB_DIST: first.config.webDist, TERMS_VERSION: 'v2', TERMS_URL: 'https://example.com/t', PRIVACY_URL: 'https://example.com/p' }) });
    expect((await me(next, cookie)).agreement?.required).toBe(true);
  });
});

describe('요금제와 한도', () => {
  const lim = (over: Record<string, unknown> = {}) => ({ aiRequestsPerDay: 2, aiRequestsPerMonth: null, aiMaxDocChars: 120_000, aiCostCapMicroUsdPerMonth: null, ...over });
  const plansFile = (free: Record<string, unknown> = {}) =>
    JSON.stringify({ default: 'free', plans: [{ id: 'free', name: '무료', limits: lim(free) }, { id: 'pro', name: '프로', limits: lim({ aiRequestsPerDay: null }) }] });
  const withPlans = (free: Record<string, unknown> = {}, env: Record<string, string> = {}, over: Partial<AppDeps> = {}) => {
    const dist = mkdtempSync(join(tmpdir(), 'alldoc-web-'));
    writeFileSync(join(dist, 'index.html'), '<!doctype html>');
    const config = testConfig({ WEB_DIST: dist, PLANS_CONFIG_PATH: '/srv/plans.json', ...env }, { 'plans.json': plansFile(free) });
    const db = openDb(':memory:');
    const deps: AppDeps = {
      config,
      quota: new QuotaStore(db),
      accounts: new AccountStore(db),
      entitlements: new EntitlementStore(db, config),
      audit: new AuditLog(db),
      providers: { chat: new MockProvider(), format_check: new MockProvider(), tex_chat: new MockProvider(), tex_fix: new MockProvider(), form_fill: new MockProvider() },
      now: () => NOW,
      log: () => undefined,
      ...over,
    };
    return { app: createApp(deps), deps, db };
  };
  const me = async (app: App, cookie: string) => (await (await app.request('/api/me', { headers: { cookie } })).json()) as MeResponse;

  it('내 정보에 요금제와 오늘·이번 달 사용 횟수가 나온다', async () => {
    const { app } = withPlans();
    const cookie = await login(app);
    await post(app, chatBody(), cookie);
    expect(await me(app, cookie)).toMatchObject({
      quota: { limit: 2, used: 1, remaining: 1 },
      plan: { id: 'free', name: '무료', source: 'default', aiRequestsPerDay: 2 },
      usage: { aiToday: 1, aiThisMonth: 1 },
    });
  });

  it('관리자가 요금제를 수동으로 주면 한도가 오른다(하루 한도 없는 요금제는 남은 횟수를 보이지 않는다)', async () => {
    const { app, deps } = withPlans();
    const cookie = await login(app);
    for (let i = 0; i < 2; i++) expect((await post(app, chatBody(), cookie)).status).toBe(200);
    expect((await post(app, chatBody(), cookie)).status).toBe(429);
    deps.entitlements.grant('dev:테스터', 'pro', null, '베타', 'admin-cli', NOW.getTime());
    expect((await post(app, chatBody(), cookie)).status).toBe(200);
    expect(await me(app, cookie)).toMatchObject({ quota: null, plan: { id: 'pro', source: 'override' }, usage: { aiToday: 3 } });
  });

  it('월 한도를 넘으면 429 이고 하루 횟수를 쓰지 않는다', async () => {
    const { app, deps } = withPlans({ aiRequestsPerDay: 10, aiRequestsPerMonth: 3 });
    const cookie = await login(app);
    deps.quota.consume('dev:테스터', '2026-09-30', 99); // 지난달 기록은 세지 않는다
    deps.quota.consume('dev:테스터', '2026-10-01', 99);
    deps.quota.consume('dev:테스터', '2026-10-01', 99);
    expect((await post(app, chatBody(), cookie)).status).toBe(200); // 이번 달 3번째
    const res = await post(app, chatBody(), cookie);
    expect(res.status).toBe(429);
    expect((await errorOf(res)).message).toContain('이번 달 쓸 수 있는 AI 횟수(3회)');
    expect(deps.quota.used('dev:테스터', '2026-10-01')).toBe(3);
  });

  it('요금제의 글자 상한을 넘는 문서는 413', async () => {
    const { app } = withPlans({ aiMaxDocChars: 5 });
    const cookie = await login(app);
    const res = await post(app, chatBody(), cookie); // 문서 글 "몇일 뒤에 만나요" 9자
    expect(res.status).toBe(413);
    expect((await errorOf(res)).message).toContain('5자까지');
    expect((await me(app, cookie)).maxDocChars).toBe(5);
  });

  it('사용자의 이번 달 원가가 숨은 상한에 닿으면 429', async () => {
    const db = openDb(':memory:');
    const ledger = new LedgerStore(db);
    const { app } = withPlans({ aiCostCapMicroUsdPerMonth: 100_000 }, {}, { ledger });
    const cookie = await login(app);
    const usage = { modelRequested: 'claude-opus-5-5', modelServed: 'claude-opus-5-5', fallback: false, parts: [{ model: 'claude-opus-5-5', inputTokens: 20_000, outputTokens: 3_000, cacheWriteTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0 }] };
    ledger.recordAi({ at: 0, day: '2026-10-01', userId: 'dev:테스터', planId: 'free', task: 'chat', provider: 'anthropic', modelRequested: 'claude-opus-5-5', usage, docChars: 1, proposals: 0, dropped: 0, ms: 1, outcome: 'ok' });
    const res = await post(app, chatBody(), cookie);
    expect(res.status).toBe(429);
    expect((await errorOf(res)).message).toContain('이번 달 AI 사용량이 많아');
  });

  it('전체 하루 비용 상한에 닿으면 모두에게 503 이고 횟수를 쓰지 않는다', async () => {
    const db = openDb(':memory:');
    const ledger = new LedgerStore(db);
    const { app, deps } = withPlans({}, { AI_DAILY_BUDGET_USD: '0.1' }, { ledger });
    const cookie = await login(app);
    const usage = { modelRequested: 'claude-opus-5-5', modelServed: 'claude-opus-5-5', fallback: false, parts: [{ model: 'claude-opus-5-5', inputTokens: 20_000, outputTokens: 3_000, cacheWriteTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0 }] };
    ledger.recordAi({ at: 0, day: '2026-10-01', userId: 'g:다른 사람', planId: 'free', task: 'chat', provider: 'anthropic', modelRequested: 'claude-opus-5-5', usage, docChars: 1, proposals: 0, dropped: 0, ms: 1, outcome: 'ok' });
    const res = await post(app, chatBody(), cookie);
    expect(res.status).toBe(503);
    expect(deps.quota.used('dev:테스터', '2026-10-01')).toBe(0);
  });

  it('원장에 요청 당시 요금제를 남긴다', async () => {
    const db = openDb(':memory:');
    const { app } = withPlans({}, {}, { ledger: new LedgerStore(db) });
    await post(app, chatBody(), await login(app));
    expect(db.prepare('SELECT plan_id FROM ai_events').get()).toEqual({ plan_id: 'free' });
  });
});

describe('AI 사용량 원장 기록', () => {
  const usage = { modelRequested: 'claude-opus-5-5', modelServed: 'claude-opus-5-5', fallback: false, parts: [{ model: 'claude-opus-5-5', inputTokens: 1_000, outputTokens: 100, cacheWriteTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0 }] };
  const rows = (ledger: LedgerStore) => ledger.summary('2026-10-01', '2026-10-01');

  it('성공한 요청은 결과와 원가를 남긴다(데모 AI 는 모델 mock, 원가 0)', async () => {
    const ledger = new LedgerStore(openDb(':memory:'));
    const { app } = setup({}, { ledger });
    expect((await post(app, chatBody(), await login(app))).status).toBe(200);
    expect(rows(ledger)).toMatchObject([{ task: 'chat', model: 'mock', requests: 1, ok: 1, noUsage: 0, totalMicroUsd: 0 }]);
  });

  it('거절과 응답 뒤 실패도 사용량과 함께 남기고, 연결 실패는 원가를 비워 둔다', async () => {
    const ledger = new LedgerStore(openDb(':memory:'));
    const refusing: AiProvider = { id: 'anthropic', demo: false, fill: noFill, propose: async () => { throw new ProviderRefusedError(undefined, usage); } };
    const cut: AiProvider = { id: 'anthropic', demo: false, fill: noFill, propose: async () => { throw new ProviderFailedError('끊겼어요', undefined, usage); } };
    const down: AiProvider = { id: 'anthropic', demo: false, fill: noFill, propose: async () => { throw new ProviderFailedError('연결하지 못했어요'); } };
    for (const p of [refusing, cut, down]) {
      const { app } = setup({}, { ledger, providers: { chat: p, format_check: p, tex_chat: p, tex_fix: p, form_fill: p } });
      await post(app, chatBody(), await login(app));
    }
    // 4,000 + 2,000 마이크로달러씩 두 건
    expect(rows(ledger)).toMatchObject([{ model: 'claude-opus-5-5', requests: 3, ok: 0, noUsage: 1, totalMicroUsd: 12_000 }]);
  });

  it('원장 기록이 실패해도 사용자 응답은 그대로 간다', async () => {
    const closed = openDb(':memory:');
    const ledger = new LedgerStore(closed);
    closed.close(); // 닫힌 DB 에 쓰면 오류가 난다
    const log = vi.fn();
    const { app } = setup({}, { ledger, log });
    expect((await post(app, chatBody(), await login(app))).status).toBe(200);
    expect(log.mock.calls.some(([m]) => m === 'AI 원장 기록 실패')).toBe(true);
  });
});

describe('비공개 베타(BETA_MODE=invite)', () => {
  const me = async (app: App, cookie: string) => (await (await app.request('/api/me', { headers: { cookie } })).json()) as MeResponse;
  const devLogin = (app: App, user: string, invite?: string) =>
    app.request(`/api/auth/login?user=${encodeURIComponent(user)}&next=/docs${invite ? `&invite=${encodeURIComponent(invite)}` : ''}`);
  const cookieOf = (res: Response) => (res.headers.getSetCookie().find((c) => c.startsWith('alldoc_session=')) ?? '').split(';')[0] as string;
  const opts = { expiresAt: null, note: null, actor: '시험', now: NOW.getTime() };

  it('기본값(꺼짐)에서는 초대 없이 로그인된다', async () => {
    const { app, config } = setup();
    expect(config.beta).toBe(false);
    const res = await devLogin(app, '아무나');
    expect(res.headers.get('location')).toBe('/docs');
    expect(((await (await app.request('/api/site')).json()) as SiteInfo).beta).toBe(false);
  });

  it('초대가 없으면 로그인되지 않고 계정 행도 만들지 않는다', async () => {
    const { app, accounts } = setup({ BETA_MODE: 'invite' });
    const res = await devLogin(app, '손님');
    expect(res.headers.get('location')).toBe('/?login=invite');
    expect(cookieOf(res)).toBe('');
    expect(accounts.get('dev:손님')).toBeNull();
    const wrong = await devLogin(app, '손님', 'NOPE-NOPE');
    expect(wrong.headers.get('location')).toBe('/?login=invite');
    expect(((await (await app.request('/api/site')).json()) as SiteInfo).beta).toBe(true);
  });

  it('초대 코드로 들어오면 다음부터는 코드 없이 로그인되고, 횟수를 다 쓴 코드는 더 못 쓴다', async () => {
    const { app, invites, accounts, audit } = setup({ BETA_MODE: 'invite' });
    const inv = invites.addCode('beta-0001', { ...opts, maxUses: 1 });
    expect(inv.value).toBe('BETA0001');
    const first = await devLogin(app, '갑', 'beta 0001');
    expect(first.headers.get('location')).toBe('/docs');
    expect((await me(app, cookieOf(first))).authenticated).toBe(true);
    expect(accounts.get('dev:갑')?.inviteId).toBe(inv.id);
    expect(audit.recent('dev:갑')[0]?.action).toBe('beta.admit');
    // 다시 로그인할 때는 코드가 없어도 된다
    expect((await devLogin(app, '갑')).headers.get('location')).toBe('/docs');
    // 1회짜리 코드라 다른 사람은 못 쓴다
    expect((await devLogin(app, '을', 'BETA0001')).headers.get('location')).toBe('/?login=invite');
    expect(invites.get(inv.id)?.uses).toBe(1);
  });

  it('만료한 코드와 거둔 코드는 쓸 수 없다', async () => {
    const { app, invites } = setup({ BETA_MODE: 'invite' });
    invites.addCode('EXPIRED01', { ...opts, maxUses: null, expiresAt: NOW.getTime() - 1 });
    const revoked = invites.addCode('REVOKED01', { ...opts, maxUses: null });
    invites.revoke(revoked.id, NOW.getTime());
    expect((await devLogin(app, '병', 'EXPIRED01')).headers.get('location')).toBe('/?login=invite');
    expect((await devLogin(app, '병', 'REVOKED01')).headers.get('location')).toBe('/?login=invite');
  });

  it('초대를 거두면 그 초대로 들어온 계정의 쿠키가 다음 요청부터 무효다', async () => {
    const { app, invites } = setup({ BETA_MODE: 'invite' });
    const inv = invites.addCode('GROUP0001', { ...opts, maxUses: null });
    const cookie = cookieOf(await devLogin(app, '정', 'GROUP0001'));
    expect((await me(app, cookie)).authenticated).toBe(true);
    expect(invites.revoke(inv.id, NOW.getTime())).toEqual(['dev:정']);
    expect((await me(app, cookie)).authenticated).toBe(false);
    expect((await post(app, chatBody(), cookie)).status).toBe(401);
    expect((await devLogin(app, '정')).headers.get('location')).toBe('/?login=invite');
  });

  it('베타를 켜기 전에 만든 계정은 초대가 있어야 하고, 관리자 역할은 초대 없이 들어온다', async () => {
    const { app, accounts } = setup({ BETA_MODE: 'invite' });
    accounts.login({ id: 'dev:옛사용자', name: '옛사용자', email: null }, NOW.getTime());
    accounts.login({ id: 'dev:운영자', name: '운영자', email: null }, NOW.getTime());
    accounts.setRole('dev:운영자', 'admin');
    expect((await devLogin(app, '옛사용자')).headers.get('location')).toBe('/?login=invite');
    const admin = await devLogin(app, '운영자');
    expect(admin.headers.get('location')).toBe('/docs');
    expect((await me(app, cookieOf(admin))).authenticated).toBe(true);
  });

  it('차단한 계정은 맞는 코드가 있어도 막히고 코드를 쓰지 않는다', async () => {
    const { app, invites, accounts } = setup({ BETA_MODE: 'invite' });
    accounts.login({ id: 'dev:무', name: '무', email: null }, NOW.getTime());
    accounts.setStatus('dev:무', 'banned');
    const inv = invites.addCode('BANNED001', { ...opts, maxUses: 1 });
    expect((await devLogin(app, '무', 'BANNED001')).headers.get('location')).toBe('/?login=blocked');
    expect(invites.get(inv.id)?.uses).toBe(0);
  });

  describe('구글 로그인', () => {
    const env = { AUTH_MODE: 'google', GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'csecret', PUBLIC_URL: 'https://docs.example.com', BETA_MODE: 'invite' };
    const google = (info: Record<string, unknown>) =>
      vi.fn(async (url: string | URL | Request) => (String(url).includes('/token') ? Response.json({ access_token: 'at' }) : Response.json(info)));
    async function roundTrip(app: App, invite?: string) {
      const start = await app.request(`/api/auth/login?next=/docs${invite ? `&invite=${invite}` : ''}`);
      const state = new URL(start.headers.get('location') as string).searchParams.get('state') as string;
      const oauthCookie = (start.headers.get('set-cookie') as string).split(';')[0] as string;
      return app.request(`/api/auth/callback?code=abc&state=${state}`, { headers: { cookie: oauthCookie } });
    }

    it('허용 목록의 이메일(구글이 확인한 것)이면 들어온다. 대소문자는 가리지 않는다', async () => {
      const f = google({ sub: '77', name: '초대손님', email: 'Guest@Example.com', email_verified: true });
      const { app, invites, accounts } = setup(env, { fetch: f as unknown as typeof fetch });
      const inv = invites.addEmail('guest@example.com', opts);
      const res = await roundTrip(app);
      expect(res.headers.get('location')).toBe('/docs');
      expect(accounts.get('g:77')?.inviteId).toBe(inv.id);
    });

    it('구글이 확인하지 않은 이메일은 허용 목록과 대조하지 않는다', async () => {
      const f = google({ sub: '78', name: '미확인', email: 'guest@example.com', email_verified: false });
      const { app, invites, accounts } = setup(env, { fetch: f as unknown as typeof fetch });
      invites.addEmail('guest@example.com', opts);
      expect((await roundTrip(app)).headers.get('location')).toBe('/?login=invite');
      expect(accounts.get('g:78')).toBeNull();
    });

    it('초대 코드는 구글을 다녀오는 동안 서명한 쿠키에 담겨 쓰인다', async () => {
      const f = google({ sub: '79', name: '코드손님', email: 'other@example.com', email_verified: true });
      const { app, invites, accounts } = setup(env, { fetch: f as unknown as typeof fetch });
      const inv = invites.addCode('GOOGLE001', { ...opts, maxUses: null });
      expect((await roundTrip(app, 'google-001')).headers.get('location')).toBe('/docs');
      expect(accounts.get('g:79')?.inviteId).toBe(inv.id);
    });
  });

  it('로그인 없는 설치(AUTH_MODE=none)와 함께 켜면 설정 오류', () => {
    expect(() => testConfig({ AUTH_MODE: 'none', BETA_MODE: 'invite' })).toThrow('BETA_MODE=invite');
  });
});

describe('운영 정보(/api/site)와 정책 문서', () => {
  it('설정이 없으면 사업자 정보·문의 창구는 null 이고 정책은 모두 준비 중이다', async () => {
    const { app } = setup();
    const site = (await (await app.request('/api/site')).json()) as SiteInfo;
    expect(site).toEqual({ beta: false, business: null, contact: null, policies: { terms: false, privacy: false, refund: false } });
    const terms = (await (await app.request('/api/site/policies/terms')).json()) as PolicyResponse;
    expect(terms).toEqual({ name: 'terms', title: '이용약관', markdown: null });
  });

  it('넣은 항목만 돌려주고 나머지는 null, 문의 이메일·주소를 돌려준다', async () => {
    const { app } = setup({ BUSINESS_NAME: '시험상호', BUSINESS_REG_NO: '000-00-00000', CONTACT_EMAIL: 'help@example.com' });
    const site = (await (await app.request('/api/site')).json()) as SiteInfo;
    expect(site.business).toMatchObject({ name: '시험상호', registrationNo: '000-00-00000', owner: null, mailOrderNo: null });
    expect(site.contact).toEqual({ email: 'help@example.com', url: null });
  });

  it('POLICY_DIR 의 파일을 요청마다 읽고, 없는 파일은 준비 중, 목록에 없는 이름은 404', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'alldoc-policy-'));
    writeFileSync(join(dir, 'terms.md'), '# 시험 약관\n첫 판');
    const { app } = setup({ POLICY_DIR: dir });
    expect(((await (await app.request('/api/site')).json()) as SiteInfo).policies).toEqual({ terms: true, privacy: false, refund: false });
    expect(((await (await app.request('/api/site/policies/terms')).json()) as PolicyResponse).markdown).toBe('# 시험 약관\n첫 판');
    writeFileSync(join(dir, 'terms.md'), '# 시험 약관\n둘째 판');
    expect(((await (await app.request('/api/site/policies/terms')).json()) as PolicyResponse).markdown).toContain('둘째 판');
    expect(((await (await app.request('/api/site/policies/refund')).json()) as PolicyResponse).markdown).toBeNull();
    expect((await app.request('/api/site/policies/..%2Fsecret')).status).toBe(404);
    expect((await app.request('/api/site/policies/secret')).status).toBe(404);
  });

  it('문의 주소는 http(s) 만 받는다', () => {
    expect(() => testConfig({ CONTACT_URL: 'javascript:alert(1)' })).toThrow();
  });
});

describe('조건부 요청(재방문 때 본문을 다시 받지 않는다)', () => {
  const { app, config } = setup();
  const HASHED = '/rhwp-studio/assets/studio-abc123.js';
  // 수정 시각을 시험에서 직접 정해 두면 밀리초 소수부(.500)와 초 경계가 우연에 기대지 않는다.
  const put = (name: string, text: string, mtime: string) => {
    const file = join(config.webDist, name);
    writeFileSync(file, text);
    utimesSync(file, new Date(mtime), new Date(mtime));
  };
  const PLAIN = '/favicon.svg';

  const validators = async (path: string) => {
    const res = await app.request(path);
    return { etag: res.headers.get('etag') ?? '', modified: res.headers.get('last-modified') ?? '' };
  };

  it('받아 둔 ETag 를 보내면 304 와 빈 본문을 주고, 캐시 규칙과 검증값을 다시 알려 준다', async () => {
    const { etag, modified } = await validators(HASHED);
    expect(etag).not.toBe('');
    const res = await app.request(HASHED, { headers: { 'if-none-match': etag } });
    expect(res.status).toBe(304);
    expect(await res.text()).toBe('');
    expect(res.headers.get('etag')).toBe(etag);
    expect(res.headers.get('last-modified')).toBe(modified);
    expect(res.headers.get('cache-control')).toContain('immutable');
  });

  it('날짜(If-Modified-Since)만 보내도 그 뒤로 바뀌지 않았으면 304', async () => {
    const { modified } = await validators(PLAIN);
    const res = await app.request(PLAIN, { headers: { 'if-modified-since': modified } });
    expect(res.status).toBe(304);
    expect(res.headers.get('cache-control')).toBe('no-cache');
  });

  it('여러 ETag 중 하나가 맞거나, 약한 표시(W/)만 다르면 같은 파일로 본다', async () => {
    const { etag } = await validators(PLAIN);
    const list = await app.request(PLAIN, { headers: { 'if-none-match': `W/"stale", ${etag}` } });
    expect(list.status).toBe(304);
    const strong = await app.request(PLAIN, { headers: { 'if-none-match': etag.replace(/^W\//, '') } });
    expect(strong.status).toBe(304);
  });

  it('HEAD 요청도 같은 규칙으로 304', async () => {
    const { etag } = await validators(PLAIN);
    const res = await app.request(PLAIN, { method: 'HEAD', headers: { 'if-none-match': etag } });
    expect(res.status).toBe(304);
  });

  it('검증값이 맞지 않으면(파일이 바뀌었으면) 새로 보낸다', async () => {
    const { modified } = await validators(PLAIN);
    const staleEtag = await app.request(PLAIN, { headers: { 'if-none-match': 'W/"stale"' } });
    expect(staleEtag.status).toBe(200);
    expect(await staleEtag.text()).toBe('<svg/>');

    const older = new Date(Date.parse(modified) - 3_600_000).toUTCString();
    expect((await app.request(PLAIN, { headers: { 'if-modified-since': older } })).status).toBe(200);
    expect((await app.request(PLAIN, { headers: { 'if-modified-since': 'not-a-date' } })).status).toBe(200);
  });

  it('ETag 를 보냈으면 날짜는 보지 않는다(ETag 가 틀리면 날짜가 맞아도 새로 보낸다)', async () => {
    const { modified } = await validators(PLAIN);
    const res = await app.request(PLAIN, { headers: { 'if-none-match': 'W/"stale"', 'if-modified-since': modified } });
    expect(res.status).toBe(200);
  });

  it('If-None-Match: * 는 있는 파일에는 304 이고, 없는 파일은 그대로 404', async () => {
    expect((await app.request(PLAIN, { headers: { 'if-none-match': '*' } })).status).toBe(304);
    expect((await app.request('/assets/nope.js', { headers: { 'if-none-match': '*' } })).status).toBe(404);
  });

  it('크기가 같아도 수정 시각이 바뀐 파일은 새로 보낸다(이전 ETag 로 물어도 200 과 새 본문)', async () => {
    put('swap.txt', 'aaaa', '2026-10-01T03:00:00.250Z');
    const etag = (await app.request('/swap.txt')).headers.get('etag') ?? '';
    put('swap.txt', 'bbbb', '2026-10-01T04:00:00.250Z'); // 같은 4바이트, 한 시간 뒤
    const res = await app.request('/swap.txt', { headers: { 'if-none-match': etag } });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('bbbb');
    expect(res.headers.get('etag')).not.toBe(etag);
  });

  it('수정 시각이 같아도 크기가 다르면 새로 보낸다', async () => {
    put('len.txt', 'aa', '2026-10-01T03:00:00.250Z');
    const etag = (await app.request('/len.txt')).headers.get('etag') ?? '';
    put('len.txt', 'aaa', '2026-10-01T03:00:00.250Z'); // 같은 수정 시각, 1바이트 더 길다
    const res = await app.request('/len.txt', { headers: { 'if-none-match': etag } });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('aaa');
  });

  it('같은 초 안에 같은 크기로 다시 쓴 파일도 새로 보낸다(ETag 는 수정 시각을 밀리초까지 본다)', async () => {
    put('ms.txt', 'aaaa', '2026-10-01T03:00:00.250Z');
    const etag = (await app.request('/ms.txt')).headers.get('etag') ?? '';
    put('ms.txt', 'bbbb', '2026-10-01T03:00:00.750Z');
    const res = await app.request('/ms.txt', { headers: { 'if-none-match': etag } });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('bbbb');
  });

  it('If-Modified-Since 는 초 단위로 비교한다(수정 시각의 밀리초는 무시, 1초만 일러도 새로 보낸다)', async () => {
    put('sec.txt', 'x', '2026-10-01T03:00:00.500Z');
    const same = await app.request('/sec.txt', { headers: { 'if-modified-since': 'Thu, 01 Oct 2026 03:00:00 GMT' } });
    expect(same.status).toBe(304);
    const older = await app.request('/sec.txt', { headers: { 'if-modified-since': 'Thu, 01 Oct 2026 02:59:59 GMT' } });
    expect(older.status).toBe(200);
  });

  it('gzip 으로 보내든 아니든 ETag 가 같고, 그 ETag 로 다시 물으면 압축 표시 없는 304', async () => {
    put('big.js', 'a'.repeat(5000), '2026-10-01T03:00:00.000Z');
    const plain = await app.request('/big.js');
    const res = await app.request('/big.js', { headers: { 'accept-encoding': 'gzip' } });
    expect(plain.headers.get('content-encoding')).toBeNull();
    expect(res.headers.get('content-encoding')).toBe('gzip');
    const etag = res.headers.get('etag') ?? '';
    expect(etag).not.toBe('');
    expect(plain.headers.get('etag')).toBe(etag);

    const again = await app.request('/big.js', { headers: { 'accept-encoding': 'gzip', 'if-none-match': etag } });
    expect(again.status).toBe(304);
    expect(again.headers.get('content-encoding')).toBeNull();
    expect(await again.text()).toBe('');
  });
});
