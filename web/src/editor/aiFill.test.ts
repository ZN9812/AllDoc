import type { AiFillRequestInput, AiFillResponse, FormField, MeResponse } from '@alldoc/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineHandle } from '../engines/types';
import type { FieldFill, FillResult } from '../forms/fill';
import { useAuth } from '../state/auth';
import { useSettings } from '../state/settings';
import { useToasts } from '../state/toast';
import { useEditor } from './store';

vi.mock('../ai/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('../ai/client')>()), postFill: vi.fn() }));
import { ApiError, postFill } from '../ai/client';

const mockFill = vi.mocked(postFill);
const st = () => useEditor.getState();
const flush = () => new Promise((r) => setTimeout(r, 0));

const me = (extra: Partial<MeResponse> = {}): MeResponse => ({
  authMode: 'none',
  authenticated: false,
  user: null,
  quota: null,
  plan: null,
  usage: null,
  ai: { available: true, demo: false, provider: 'test' },
  maxDocChars: 100000,
  agreement: null,
  compile: null,
  ...extra,
});

const field = (id: string, extra: Partial<FormField> = {}): FormField => {
  const n = Number(id.slice(1));
  return { id, kind: 'empty', label: `칸${n}`, current: '', paragraphs: [n], guides: [], cell: { table: 1, row: n, col: 2, depth: 1 }, ...extra };
};

/** 양식 분석과 넣기만 하는 가짜 편집기. 분석할 때마다 칸 번호를 바꿔 다시 분석한 것을 흉내 낼 수 있다. */
function engine(fields: FormField[], opts: { prefix?: () => string } = {}) {
  const handle = {
    kind: 'hwp',
    canFormat: false,
    getBlob: async () => new Blob(['']),
    exportOptions: () => [],
    summarize: async () => ({ kind: 'hwp', paragraphs: [] }),
    apply: async () => ({ ok: true, inverse: [] }),
    setHighlights: () => undefined,
    analyzeForm: async () => ({ fields: fields.map((f) => ({ ...f, id: `${opts.prefix?.() ?? ''}${f.id}` })), guides: [{ id: 'g1', text: '작성요령 글', paragraphs: [0] }, { id: 'g2', text: '묶이지 않은 요령', paragraphs: [0] }], rules: [{ id: 'r1', kind: 'pages', text: '5쪽 이내', paragraphs: [0] }] }),
    fillForm: async (fills: FieldFill[]): Promise<FillResult> => ({
      ok: true,
      shifts: [],
      results: fills.map((x) => ({ id: x.field.id, ok: true as const, paragraphs: x.field.paragraphs, undo: { paragraphs: x.field.paragraphs, data: null } })),
    }),
    undoFill: async () => ({ ok: true as const, shifts: [] }),
  } as unknown as EngineHandle;
  return handle;
}

const reply = (fills: AiFillResponse['fills'], blanks: AiFillResponse['blanks'] = [], extra: Partial<AiFillResponse> = {}): AiFillResponse => ({ reply: '', fills, blanks, demo: false, quota: null, ...extra });
const sug = (field: string, text: string, extra: Partial<AiFillResponse['fills'][number]> = {}): AiFillResponse['fills'][number] => ({ field, text, evidence: [{ material: 'm1', paragraph: 0, quote: text }], checks: [], ...extra });
const blank = (field: string, note = '자료에서 찾지 못했어요.'): AiFillResponse['blanks'][number] => ({ field, reason: 'no_source', note });
const sent = (call = 0): AiFillRequestInput => mockFill.mock.calls[call]![0];

async function start(fields: FormField[], opts?: Parameters<typeof engine>[1]) {
  st().setEngine(engine(fields, opts));
  await st().runFormAnalysis();
  st().addPastedMaterial('대표자: 홍길동\n연락처: 010');
}

beforeEach(() => {
  mockFill.mockReset();
  st().reset();
  useToasts.setState({ items: [] } as never);
  useAuth.setState({ me: me() });
  useSettings.setState({ aiEnabled: true, aiConsentAt: 1 });
});

describe('AI 로 채우기: 보낼 것', () => {
  it('AI 가 채우는 갈래이고 쓴 글도 넣은 기록도 없는 칸만 문서 순서로 보낸다', async () => {
    await start([field('f1'), field('f2', { kind: 'check', current: '□ 가 □ 나' }), field('f3', { kind: 'image' }), field('f4', { kind: 'example', current: '예시 글' }), field('f5'), field('f6'), field('f7', { kind: 'narrative' })]);
    st().setDraft(st().form.analysis!.fields[4]!, { text: '직접 쓴 글' }); // f5
    st().setDraft(st().form.analysis!.fields[5]!, { text: '넣을 글' }); // f6
    await st().fillFields(['f6']);
    mockFill.mockResolvedValue(reply([sug('f1', 'a')], [blank('f4'), blank('f7')]));
    await st().runAiFill();
    expect(sent().fields.map((f) => f.id)).toEqual(['f1', 'f4', 'f7']);
    expect(sent().style).toBeUndefined();
  });

  it('칸에는 작성요령 글(5개·1,000자까지)과 이름·현재 글을, 요청에는 규격과 칸에 묶이지 않은 요령을 담는다', async () => {
    await start([field('f1', { section: '1. 개요', keep: '◦ ', current: '◦ ', guides: ['g1'], kind: 'bullet' })]);
    mockFill.mockResolvedValue(reply([sug('f1', 'a')]));
    await st().runAiFill();
    expect(sent().fields[0]).toEqual({ id: 'f1', kind: 'bullet', label: '칸1', section: '1. 개요', current: '◦ ', keep: '◦ ', guides: ['작성요령 글'] });
    expect(sent().notes).toEqual(['5쪽 이내', '묶이지 않은 요령']);
    expect(sent().materials).toEqual([{ id: 'm1', name: '붙여넣은 글 1', paragraphs: ['대표자: 홍길동', '연락처: 010'] }]);
  });

  it('대상이 없으면 보내지 않고 안내한다', async () => {
    await start([field('f1', { kind: 'check', current: '□ 가' })]);
    await st().runAiFill();
    expect(mockFill).not.toHaveBeenCalled();
    expect(st().aiFill.notice).toContain('채울 빈 칸이 없어요');
  });

  it('로그인하지 않았으면 보내지 않고 이유를 알린다', async () => {
    useAuth.setState({ me: me({ authMode: 'google', authenticated: false }) });
    await start([field('f1')]);
    await st().runAiFill();
    expect(mockFill).not.toHaveBeenCalled();
    expect(st().aiFill.error).toBe('AI 기능은 로그인 후에 쓸 수 있어요.');
    expect(st().aiFill.busy).toBe(false);
  });

  it('자료가 없으면 보내지 않는다', async () => {
    st().setEngine(engine([field('f1')]));
    await st().runFormAnalysis();
    await st().runAiFill();
    expect(mockFill).not.toHaveBeenCalled();
    expect(st().aiFill.error).toContain('자료');
  });

  it('칸이 100곳을 넘으면 앞에서 100곳만 보내고, 다시 누르면 아직 묻지 않은 칸부터 이어 보낸다', async () => {
    await start(Array.from({ length: 130 }, (_, i) => field(`f${i + 1}`)));
    mockFill.mockImplementation(async (body) => reply([], body.fields.map((f) => blank(f.id))));
    await st().runAiFill();
    expect(sent(0).fields).toHaveLength(100);
    expect(sent(0).fields[99]!.id).toBe('f100');
    expect(st().aiFill.lastRun).toEqual({ suggested: 0, blank: 100, remaining: 30 });
    await st().runAiFill();
    const second = new Set(sent(1).fields.map((f) => f.id));
    expect(second.size).toBe(100);
    for (let i = 101; i <= 130; i++) expect(second.has(`f${i}`)).toBe(true); // 아직 묻지 않은 30곳이 먼저 들어가고
    expect(second.has('f70')).toBe(true); // 남는 자리에 전에 못 채운 칸이 다시 들어간다
    expect(second.has('f71')).toBe(false);
    expect(st().aiFill.lastRun?.remaining).toBe(0);
  });
});

describe('AI 로 채우기: 받은 것', () => {
  it('제안은 쓰는 글에 글과 근거로 들어가고, 문서에는 넣지 않는다', async () => {
    await start([field('f1', { guides: ['g1'], cell: { table: 1, row: 1, col: 2, depth: 1 }, cellGuides: [3] } as Partial<FormField>)]);
    st().setDraft(st().form.analysis!.fields[0]!, { removeGuide: true }); // 글 없이 요령 지우기만 켜 둠
    mockFill.mockResolvedValue(reply([sug('f1', '홍길동', { evidence: [{ material: 'm1', paragraph: 0, quote: '대표자: 홍길동' }], checks: ['숫자를 확인해 주세요'] })], [], { reply: '채웠어요', demo: true }));
    await st().runAiFill();
    const d = st().fill.drafts.f1!;
    expect(d.text).toBe('홍길동');
    expect(d.removeGuide).toBe(true);
    expect(d.ai).toEqual({ text: '홍길동', evidence: [{ materialName: '붙여넣은 글 1', paragraph: 0, quote: '대표자: 홍길동' }], checks: ['숫자를 확인해 주세요'] });
    expect(st().fill.records).toEqual([]);
    expect(st().aiFill).toMatchObject({ busy: false, error: null, demo: true, lastReply: '채웠어요', lastRun: { suggested: 1, blank: 0, remaining: 0 } });
  });

  it('못 채운 칸은 화면 알림에만 두고 쓰는 글은 만들지 않는다', async () => {
    await start([field('f1'), field('f2')]);
    mockFill.mockResolvedValue(reply([sug('f1', 'a')], [blank('f2', '연락처를 찾지 못했어요.')]));
    await st().runAiFill();
    expect(st().aiFill.blanks).toEqual({ f2: { reason: 'no_source', note: '연락처를 찾지 못했어요.' } });
    expect(st().fill.drafts.f2).toBeUndefined();
  });

  it('못 채운 칸에 글을 쓰면 그 칸의 못 채움 알림을 지운다', async () => {
    await start([field('f1'), field('f2')]);
    mockFill.mockResolvedValue(reply([], [blank('f1'), blank('f2')]));
    await st().runAiFill();
    st().setDraft(st().form.analysis!.fields[0]!, { text: '직접 씀' });
    expect(Object.keys(st().aiFill.blanks)).toEqual(['f2']);
  });

  it('다시 분석하면 못 채움 알림을 비운다', async () => {
    await start([field('f1')]);
    mockFill.mockResolvedValue(reply([], [blank('f1')]));
    await st().runAiFill();
    expect(st().aiFill.blanks).not.toEqual({});
    await st().runFormAnalysis();
    expect(st().aiFill.blanks).toEqual({});
  });

  it('요청을 보낸 사이 사용자가 쓴 칸은 덮지 않는다', async () => {
    await start([field('f1'), field('f2')]);
    let release: (r: AiFillResponse) => void = () => undefined;
    mockFill.mockReturnValue(new Promise<AiFillResponse>((r) => (release = r)));
    const run = st().runAiFill();
    await flush();
    expect(st().aiFill.busy).toBe(true);
    st().setDraft(st().form.analysis!.fields[0]!, { text: '내가 쓴 글' });
    release(reply([sug('f1', 'AI 글'), sug('f2', 'AI 둘')]));
    await run;
    expect(st().fill.drafts.f1).toEqual({ text: '내가 쓴 글', removeGuide: false });
    expect(st().fill.drafts.f2?.text).toBe('AI 둘');
    expect(st().aiFill.lastRun?.suggested).toBe(1);
  });

  it('진행 중에는 다시 보내지 않고, 다시 분석도 하지 않는다', async () => {
    await start([field('f1')]);
    let release: (r: AiFillResponse) => void = () => undefined;
    mockFill.mockReturnValue(new Promise<AiFillResponse>((r) => (release = r)));
    const first = st().runAiFill();
    await flush();
    await st().runAiFill();
    await st().runFormAnalysis();
    expect(mockFill).toHaveBeenCalledTimes(1);
    expect(st().form.status).toBe('done');
    release(reply([sug('f1', 'a')]));
    await first;
  });

  it('지금 분석에 없는 칸 번호와 보내지 않은 칸의 답은 무시한다', async () => {
    await start([field('f1'), field('f2', { kind: 'check', current: '□ 가' })]);
    mockFill.mockResolvedValue(reply([sug('f1', 'a'), sug('f2', 'b'), sug('f99', 'c')]));
    await st().runAiFill();
    expect(Object.keys(st().fill.drafts)).toEqual(['f1']);
  });

  it('오류는 메시지로 보이고 쓰는 글은 그대로다', async () => {
    await start([field('f1')]);
    mockFill.mockRejectedValue(new ApiError(429, 'quota', '오늘 쓸 수 있는 AI 횟수를 모두 사용했어요.'));
    await st().runAiFill();
    expect(st().aiFill.error).toBe('오늘 쓸 수 있는 AI 횟수를 모두 사용했어요.');
    expect(st().aiFill.busy).toBe(false);
    expect(st().fill.drafts).toEqual({});
  });

  it('다른 문서로 옮기면 자료와 못 채움을 비우고, 늦게 온 답은 버린다', async () => {
    await start([field('f1')]);
    let release: (r: AiFillResponse) => void = () => undefined;
    mockFill.mockReturnValue(new Promise<AiFillResponse>((r) => (release = r)));
    const run = st().runAiFill();
    await flush();
    st().setEngine(engine([field('f1')]));
    expect(st().materials).toEqual([]);
    await st().runFormAnalysis();
    release(reply([sug('f1', '엉뚱한 문서의 글')]));
    await run;
    expect(st().fill.drafts).toEqual({});
    expect(st().aiFill.busy).toBe(false);
  });
});

describe('AI 제안이 든 쓰는 글', () => {
  it('글을 고쳐도 제안은 남고, 글을 다 지우면 없어진다', async () => {
    await start([field('f1')]);
    mockFill.mockResolvedValue(reply([sug('f1', '원문')]));
    await st().runAiFill();
    const f = st().form.analysis!.fields[0]!;
    st().setDraft(f, { text: '원문을 고침' });
    expect(st().fill.drafts.f1?.ai?.text).toBe('원문');
    st().setDraft(f, { removeGuide: false });
    expect(st().fill.drafts.f1?.ai?.text).toBe('원문');
    st().setDraft(f, { text: '  ' }); // 공백만 남은 글에는 제안 표시를 남기지 않는다
    expect(st().fill.drafts.f1?.ai).toBeUndefined();
    st().setDraft(f, { text: '원문' });
    st().setDraft(f, { text: '' });
    expect(st().fill.drafts.f1).toBeUndefined();
    st().setDraft(f, { text: '다시 씀' });
    expect(st().fill.drafts.f1?.ai).toBeUndefined();
  });

  it('다시 분석해 칸 번호가 바뀌어도 제안이 같은 칸으로 이어진다', async () => {
    let round = 0;
    await start([field('f1'), field('f2')], { prefix: () => (round === 0 ? '' : 'x') });
    mockFill.mockResolvedValue(reply([sug('f2', '둘째 글')]));
    await st().runAiFill();
    round = 1;
    await st().runFormAnalysis();
    expect(Object.keys(st().fill.drafts)).toEqual(['xf2']);
    expect(st().fill.drafts.xf2?.ai?.evidence[0]?.materialName).toBe('붙여넣은 글 1');
    expect(st().fill.orphans).toEqual([]);
  });

  it('넣으면 넣은 기록에 근거가 남고, 되돌리면 입력칸으로 근거와 함께 돌아온다', async () => {
    await start([field('f1')]);
    mockFill.mockResolvedValue(reply([sug('f1', '홍길동')]));
    await st().runAiFill();
    await st().fillFields(['f1']);
    const rec = st().fill.records[0]!;
    expect(rec.draft.ai?.evidence).toHaveLength(1);
    expect(st().fill.drafts.f1).toBeUndefined();
    await st().undoFill(rec.id);
    expect(st().fill.drafts.f1?.ai?.text).toBe('홍길동');
  });

  it('넣은 칸은 다시 AI 에 보내지 않는다', async () => {
    await start([field('f1'), field('f2')]);
    mockFill.mockResolvedValue(reply([sug('f1', 'a'), sug('f2', 'b')]));
    await st().runAiFill();
    await st().fillFields(['f1']);
    mockFill.mockClear();
    await st().runAiFill(); // f2 는 AI 가 채운 글이 이미 있고, f1 은 넣었다
    expect(mockFill).not.toHaveBeenCalled();
    expect(st().aiFill.notice).toContain('채울 빈 칸이 없어요');
  });
});

describe('자료 목록', () => {
  it('번호는 지워도 다시 쓰지 않고, 붙여넣은 글 이름도 이어서 붙는다', () => {
    expect(st().addPastedMaterial('첫째')).toBe(true);
    expect(st().addPastedMaterial('둘째')).toBe(true);
    const [a, b] = st().materials;
    st().removeMaterial(b!.id);
    expect(st().addPastedMaterial('셋째')).toBe(true);
    const ids = st().materials.map((m) => m.id);
    expect(ids).toEqual([a!.id, `m${Number(b!.id.slice(1)) + 1}`]);
    expect(st().materials[1]!.name).toBe('붙여넣은 글 3');
  });

  it('빈 글과 11번째 자료는 거절하고 까닭을 알린다', () => {
    expect(st().addPastedMaterial('  \n ')).toBe(false);
    for (let i = 0; i < 10; i++) expect(st().addPastedMaterial(`글 ${i}`)).toBe(true);
    expect(st().addPastedMaterial('열한째')).toBe(false);
    expect(st().materials).toHaveLength(10);
  });

  it('PDF 파일은 거절한다', async () => {
    const pdf = { name: '참고.pdf', size: 10, text: async () => '' } as unknown as File;
    expect(await st().addMaterialFile(pdf)).toBe(false);
    expect(st().materials).toEqual([]);
  });
});
