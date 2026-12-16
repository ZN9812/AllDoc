import type { DocSummary, FormAnalysis, Op, Proposal } from '@alldoc/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attachGuards } from '../ai/guards';
import { applyAtomic } from '../engines/applyOps';
import { applyTextOp, summarizeText } from '../engines/text/model';
import type { EngineHandle, HighlightState } from '../engines/types';
import { useToasts } from '../state/toast';
import { computeHighlights, selectPendingCount, useEditor } from './store';

/** 글 모델 위에 올린 가짜 편집기. 실제 화면 없이 제안 흐름만 시험한다. */
function fakeEngine(initial: string) {
  let text = initial;
  const highlights: HighlightState[] = [];
  let release: (() => void) | null = null;
  const order: string[] = [];
  const handle: EngineHandle = {
    kind: 'txt',
    canFormat: false,
    getBlob: async () => new Blob([text]),
    exportOptions: () => [],
    summarize: async (): Promise<DocSummary> => summarizeText(text, 'txt'),
    apply: async (ops: Op[]) => {
      order.push(`start:${JSON.stringify(ops[0])}`);
      if (release === null && hold) await new Promise<void>((r) => (release = r));
      const result = await applyAtomic(async (op) => {
        const r = applyTextOp(text, op);
        if (!r.ok) return r;
        text = r.text;
        return { ok: true, inverse: r.inverse };
      }, ops);
      order.push('end');
      return result;
    },
    setHighlights: (h) => highlights.push(h),
  };
  let hold = false;
  return {
    handle,
    highlights,
    order,
    get text() {
      return text;
    },
    set text(v: string) {
      text = v;
    },
    holdFirst() {
      hold = true;
    },
    releaseFirst() {
      hold = false;
      release?.();
    },
  };
}

const replace = (id: string, paragraph: number, find: string, replaceWith: string): Proposal => ({
  id,
  category: 'spelling',
  title: `${find} 고치기`,
  description: '시험',
  before: find,
  after: replaceWith,
  ops: [{ type: 'replaceText', paragraph, find, replace: replaceWith }],
});

const item = (id: string) => useEditor.getState().items.find((i) => i.proposal.id === id);

let eng: ReturnType<typeof fakeEngine>;

beforeEach(() => {
  useEditor.getState().reset();
  useToasts.setState({ items: [] });
  eng = fakeEngine('제출기한을 지켜 주세요.\n자료를 보내 주세요.');
  useEditor.getState().setEngine(eng.handle);
});

describe('제안 목록', () => {
  it('제안을 올리면 "대기" 상태가 되고, 문서는 바뀌지 않는다', () => {
    const added = useEditor.getState().addProposals([replace('a', 0, '제출기한을', '제출 기한을')]);
    expect(added).toBe(1);
    expect(item('a')?.status).toBe('pending');
    expect(eng.text).toContain('제출기한을');
    expect(selectPendingCount(useEditor.getState())).toBe(1);
  });

  it('같은 제안을 다시 올려도 중복되지 않는다', () => {
    const p = replace('a', 0, '제출기한을', '제출 기한을');
    useEditor.getState().addProposals([p]);
    expect(useEditor.getState().addProposals([p])).toBe(0);
    expect(useEditor.getState().items).toHaveLength(1);
  });

  it('취소한 제안을 같은 id 로 다시 올리면 새로 대기 상태가 된다', () => {
    const p = replace('a', 0, '제출기한을', '제출 기한을');
    useEditor.getState().addProposals([p]);
    useEditor.getState().dismissItem('a');
    expect(item('a')?.status).toBe('dismissed');
    expect(useEditor.getState().addProposals([p])).toBe(1);
    expect(item('a')?.status).toBe('pending');
  });
});

describe('적용과 되돌리기', () => {
  it('적용하면 문서가 바뀌고, 되돌리면 정확히 원래대로 돌아간다', async () => {
    const before = eng.text;
    useEditor.getState().addProposals([replace('a', 0, '제출기한을', '제출 기한을')]);
    await useEditor.getState().applyItem('a');
    expect(item('a')?.status).toBe('applied');
    expect(eng.text).toContain('제출 기한을');
    await useEditor.getState().revertItem('a');
    expect(item('a')?.status).toBe('pending');
    expect(eng.text).toBe(before);
  });

  it('그 사이 문서가 바뀌어 고칠 글이 없으면 stale 로 표시하고 문서는 그대로 둔다', async () => {
    useEditor.getState().addProposals([replace('a', 0, '제출기한을', '제출 기한을')]);
    eng.text = '완전히 다른 글';
    await useEditor.getState().applyItem('a');
    expect(item('a')?.status).toBe('stale');
    expect(item('a')?.message).toBeTruthy();
    expect(eng.text).toBe('완전히 다른 글');
  });

  it('사용자가 적용한 곳을 직접 또 고쳤다면 되돌리지 못하고 안내한다', async () => {
    useEditor.getState().addProposals([replace('a', 0, '제출기한을', '제출 기한을')]);
    await useEditor.getState().applyItem('a');
    eng.text = eng.text.replace('제출 기한을', '다른 말을');
    await useEditor.getState().revertItem('a');
    expect(item('a')?.status).toBe('applied');
    expect(item('a')?.message).toContain('되돌릴 수 없어요');
  });

  it('여러 변경이 든 제안은 하나라도 실패하면 아무것도 바꾸지 않는다', async () => {
    const before = eng.text;
    const p: Proposal = {
      ...replace('multi', 0, '제출기한을', '제출 기한을'),
      ops: [
        { type: 'replaceText', paragraph: 0, find: '제출기한을', replace: '제출 기한을' },
        { type: 'replaceText', paragraph: 1, find: '없는글', replace: 'x' },
      ],
    };
    useEditor.getState().addProposals([p]);
    await useEditor.getState().applyItem('multi');
    expect(item('multi')?.status).toBe('stale');
    expect(eng.text).toBe(before);
  });

  it('대기 상태가 아닌 제안은 적용하지 않는다', async () => {
    useEditor.getState().addProposals([replace('a', 0, '제출기한을', '제출 기한을')]);
    useEditor.getState().dismissItem('a');
    await useEditor.getState().applyItem('a');
    expect(item('a')?.status).toBe('dismissed');
    expect(eng.text).toContain('제출기한을');
  });

  it('전체 적용은 대기 중인 것만 순서대로 적용하고 결과를 알린다', async () => {
    useEditor.getState().addProposals([
      replace('a', 0, '제출기한을', '제출 기한을'),
      replace('b', 1, '보내 주세요', '보내 주십시오'),
      replace('c', 1, '없는글', 'x'),
    ]);
    useEditor.getState().dismissItem('b');
    await useEditor.getState().applyAll();
    expect(item('a')?.status).toBe('applied');
    expect(item('b')?.status).toBe('dismissed');
    expect(item('c')?.status).toBe('stale');
    expect(useToasts.getState().items.at(-1)?.message).toContain('1개를 적용했고, 1개는 적용하지 못했어요');
  });

  it('적용 요청이 겹쳐도 한 번에 하나씩 순서대로 처리한다', async () => {
    useEditor.getState().addProposals([replace('a', 0, '제출기한을', '제출 기한을'), replace('b', 1, '보내 주세요', '보내 주십시오')]);
    eng.holdFirst();
    const first = useEditor.getState().applyItem('a');
    const second = useEditor.getState().applyItem('b');
    await Promise.resolve();
    expect(eng.order.filter((x) => x.startsWith('start')).length).toBe(1);
    eng.releaseFirst();
    await Promise.all([first, second]);
    expect(eng.order.map((x) => (x === 'end' ? 'end' : 'start'))).toEqual(['start', 'end', 'start', 'end']);
    expect(eng.text).toBe('제출 기한을 지켜 주세요.\n자료를 보내 주십시오.');
  });
});

describe('문서 위 표시(하이라이트)', () => {
  it('대기 중인 제안만 표시하고, 적용하면 표시가 사라진다', async () => {
    useEditor.getState().addProposals([replace('a', 0, '제출기한을', '제출 기한을'), replace('b', 1, '보내 주세요', '보내 주십시오')]);
    expect(eng.highlights.at(-1)?.pending).toEqual([
      { paragraph: 0, find: '제출기한을' },
      { paragraph: 1, find: '보내 주세요' },
    ]);
    await useEditor.getState().applyItem('a');
    expect(eng.highlights.at(-1)?.pending).toEqual([{ paragraph: 1, find: '보내 주세요' }]);
  });

  it('카드에 마우스를 올리면 그 제안만 진하게 표시한다', () => {
    useEditor.getState().addProposals([replace('a', 0, '제출기한을', '제출 기한을'), replace('b', 1, '보내 주세요', '보내 주십시오')]);
    useEditor.getState().setFocus('b');
    expect(eng.highlights.at(-1)?.focus).toEqual([{ paragraph: 1, find: '보내 주세요' }]);
    useEditor.getState().setFocus(null);
    expect(eng.highlights.at(-1)?.focus).toEqual([]);
  });

  it('점검 결과를 눌러 잠깐 표시한 곳은 시간이 지나면 지워진다', () => {
    vi.useFakeTimers();
    try {
      useEditor.getState().flash([{ paragraph: 1 }], 500);
      expect(eng.highlights.at(-1)?.focus).toEqual([{ paragraph: 1 }]);
      vi.advanceTimersByTime(600);
      expect(eng.highlights.at(-1)?.focus).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('computeHighlights 는 서식 변경은 문단 전체를 가리킨다', () => {
    const state = computeHighlights(
      [{ proposal: { id: 'x', category: 'format', title: 't', description: 'd', before: 'a', after: 'b', ops: [{ type: 'setCharStyle', paragraph: 4, style: { fontSizePt: 12 } }] }, status: 'pending', inverse: null, message: null }],
      null,
    );
    expect(state.pending).toEqual([{ paragraph: 4 }]);
  });
});


describe('같은 문단에 제안이 여러 개일 때(문단 글의 지문)', () => {
  const guarded = (ps: Proposal[]) => attachGuards(ps, summarizeText(eng.text, 'txt'));
  const LINE = '몇일 뒤에 할려고 해요';

  beforeEach(() => {
    eng = fakeEngine(LINE);
    useEditor.getState().reset();
    useEditor.getState().setEngine(eng.handle);
  });

  it('하나를 적용해도 같은 문단의 다른 제안이 "문서가 바뀌었다"고 거절되지 않는다', async () => {
    useEditor.getState().addProposals(guarded([replace('a', 0, '몇일', '며칠'), replace('b', 0, '할려고', '하려고')]));
    await useEditor.getState().applyItem('a');
    await useEditor.getState().applyItem('b');
    expect(item('a')?.status).toBe('applied');
    expect(item('b')?.status).toBe('applied');
    expect(eng.text).toBe('며칠 뒤에 하려고 해요');
  });

  it('먼저 적용한 것을 나중에 되돌려도(순서와 상관없이) 되돌려지고, 다시 적용할 수 있다', async () => {
    useEditor.getState().addProposals(guarded([replace('a', 0, '몇일', '며칠'), replace('b', 0, '할려고', '하려고')]));
    await useEditor.getState().applyItem('a');
    await useEditor.getState().applyItem('b');
    await useEditor.getState().revertItem('a'); // b 가 나중에 적용됐지만 a 를 먼저 되돌린다
    expect(item('a')?.status).toBe('pending');
    expect(eng.text).toBe('몇일 뒤에 하려고 해요');
    await useEditor.getState().revertItem('b');
    expect(eng.text).toBe(LINE);
    await useEditor.getState().applyItem('a');
    await useEditor.getState().applyItem('b');
    expect(eng.text).toBe('며칠 뒤에 하려고 해요');
  });

  it('사용자가 그 문단을 직접 고치면 제안은 적용되지 않는다', async () => {
    useEditor.getState().addProposals(guarded([replace('a', 0, '몇일', '며칠')]));
    eng.text = '몇일 뒤에 할려고 해요!'; // 글 끝에 한 글자만 직접 더해도 문서가 바뀐 것이다
    await useEditor.getState().applyItem('a');
    expect(item('a')?.status).toBe('stale');
    expect(eng.text).toBe('몇일 뒤에 할려고 해요!');
  });

  it('다른 문단을 고쳤다면 영향이 없다', async () => {
    eng = fakeEngine('첫 줄입니다\n몇일 뒤에 만나요');
    useEditor.getState().reset();
    useEditor.getState().setEngine(eng.handle);
    useEditor.getState().addProposals(guarded([replace('a', 1, '몇일', '며칠')]));
    eng.text = '첫 줄을 고쳤어요\n몇일 뒤에 만나요';
    await useEditor.getState().applyItem('a');
    expect(item('a')?.status).toBe('applied');
  });

  it('제안을 다시 올리면(같은 id) 대기 중인 것은 최신 지문으로 갱신된다', async () => {
    const first = guarded([replace('a', 0, '몇일', '며칠')]);
    useEditor.getState().addProposals(first);
    eng.text = '몇일 뒤에 할려고 해요!';
    const added = useEditor.getState().addProposals(attachGuards([replace('a', 0, '몇일', '며칠')], summarizeText(eng.text, 'txt')));
    expect(added).toBe(0);
    await useEditor.getState().applyItem('a');
    expect(item('a')?.status).toBe('applied');
    expect(eng.text).toBe('며칠 뒤에 할려고 해요!');
  });
});

describe('양식 분석 상태', () => {
  const analysis = (n: number): FormAnalysis => ({
    fields: [{ id: 'f1', kind: 'empty', label: `칸${n}`, current: '', paragraphs: [n], guides: [] }],
    guides: [],
    rules: [],
  });
  /** 분석 함수를 가진 가짜 편집기. release 를 불러야 결과가 나온다. */
  function formEngine() {
    const base = fakeEngine('가\n나');
    const pending: Array<(a: FormAnalysis) => void> = [];
    const rejects: Array<(e: Error) => void> = [];
    base.handle.analyzeForm = () =>
      new Promise<FormAnalysis>((res, rej) => {
        pending.push(res);
        rejects.push(rej);
      });
    return { ...base, release: (a: FormAnalysis, i = 0) => pending[i]?.(a), fail: (i = 0) => rejects[i]?.(new Error('실패')), calls: () => pending.length };
  }
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('분석이 끝나면 결과가 올라오고 바뀐 표시는 없다', async () => {
    const fe = formEngine();
    useEditor.getState().setEngine(fe.handle);
    const p = useEditor.getState().runFormAnalysis();
    expect(useEditor.getState().form.status).toBe('running');
    fe.release(analysis(1));
    await p;
    const f = useEditor.getState().form;
    expect(f.status).toBe('done');
    expect(f.analysis?.fields[0]?.label).toBe('칸1');
    expect(f.stale).toBe(false);
  });

  it('도는 중에 다시 눌러도 한 번만 부른다', async () => {
    const fe = formEngine();
    useEditor.getState().setEngine(fe.handle);
    const p = useEditor.getState().runFormAnalysis();
    void useEditor.getState().runFormAnalysis();
    expect(fe.calls()).toBe(1);
    fe.release(analysis(1));
    await p;
  });

  it('분석하는 도중 문서가 바뀌면 결과가 와도 바뀐 표시가 붙는다', async () => {
    const fe = formEngine();
    useEditor.getState().setEngine(fe.handle);
    const p = useEditor.getState().runFormAnalysis();
    useEditor.getState().markDocChanged();
    fe.release(analysis(1));
    await p;
    expect(useEditor.getState().form.stale).toBe(true);
  });

  it('분석한 뒤 문서가 바뀌면 바뀐 표시가 붙고, 다시 분석하면 사라진다', async () => {
    const fe = formEngine();
    useEditor.getState().setEngine(fe.handle);
    let p = useEditor.getState().runFormAnalysis();
    fe.release(analysis(1), 0);
    await p;
    useEditor.getState().markDocChanged();
    expect(useEditor.getState().form.stale).toBe(true);
    p = useEditor.getState().runFormAnalysis();
    // 새 결과가 오기 전까지는 예전 목록이 보이므로 바뀐 표시를 지우지 않는다.
    expect(useEditor.getState().form.stale).toBe(true);
    fe.release(analysis(2), 1);
    await p;
    expect(useEditor.getState().form.stale).toBe(false);
    expect(useEditor.getState().form.analysis?.fields[0]?.label).toBe('칸2');
  });

  it('다시 분석하다 실패하면 예전 목록의 바뀐 표시가 그대로 남는다', async () => {
    const fe = formEngine();
    useEditor.getState().setEngine(fe.handle);
    let p = useEditor.getState().runFormAnalysis();
    fe.release(analysis(1), 0);
    await p;
    useEditor.getState().markDocChanged();
    p = useEditor.getState().runFormAnalysis();
    fe.fail(1);
    await p;
    const f = useEditor.getState().form;
    expect(f.error).toBe('실패');
    expect(f.analysis?.fields[0]?.label).toBe('칸1');
    expect(f.stale).toBe(true);
  });

  it('제안을 적용하거나 되돌려도 바뀐 표시가 붙는다', async () => {
    const fe = formEngine();
    useEditor.getState().setEngine(fe.handle);
    const p = useEditor.getState().runFormAnalysis();
    fe.release(analysis(1));
    await p;
    useEditor.getState().addProposals([replace('a', 0, '가', '다')]);
    await useEditor.getState().applyItem('a');
    expect(useEditor.getState().form.stale).toBe(true);
    // 다시 분석하고 되돌리기
    const p2 = useEditor.getState().runFormAnalysis();
    fe.release(analysis(2), 1);
    await p2;
    expect(useEditor.getState().form.stale).toBe(false);
    await useEditor.getState().revertItem('a');
    expect(useEditor.getState().form.stale).toBe(true);
  });

  it('다른 문서(편집기)로 옮겨 간 뒤에 온 늦은 결과는 버린다', async () => {
    const fe = formEngine();
    useEditor.getState().setEngine(fe.handle);
    const p = useEditor.getState().runFormAnalysis();
    const other = formEngine();
    useEditor.getState().setEngine(other.handle);
    expect(useEditor.getState().form.status).toBe('idle');
    fe.release(analysis(9));
    await p;
    expect(useEditor.getState().form.analysis).toBeNull();
    expect(useEditor.getState().form.status).toBe('idle');
  });

  it('화면을 떠난(reset) 뒤에 온 결과도 버린다', async () => {
    const fe = formEngine();
    useEditor.getState().setEngine(fe.handle);
    const p = useEditor.getState().runFormAnalysis();
    useEditor.getState().reset();
    useEditor.getState().setEngine(fe.handle);
    fe.release(analysis(9));
    await p;
    expect(useEditor.getState().form.analysis).toBeNull();
  });

  it('분석이 실패하면 오류를 알리고 단추를 다시 쓸 수 있다', async () => {
    const fe = formEngine();
    useEditor.getState().setEngine(fe.handle);
    const p = useEditor.getState().runFormAnalysis();
    fe.fail();
    await p;
    const f = useEditor.getState().form;
    expect(f.status).toBe('idle');
    expect(f.error).toBe('실패');
    expect(useToasts.getState().items.length).toBe(1);
    await flush();
  });

  it('분석을 지원하지 않는 편집기에서는 아무 일도 하지 않는다', async () => {
    await useEditor.getState().runFormAnalysis();
    expect(useEditor.getState().form.status).toBe('idle');
  });
});
