import type { DocSummary, FormAnalysis, FormField, Op, Proposal } from '@alldoc/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { attachGuards } from '../ai/guards';
import { applyAtomic } from '../engines/applyOps';
import { applyTextOp, summarizeText } from '../engines/text/model';
import type { EngineHandle, HighlightState } from '../engines/types';
import { shiftParagraph, type FieldFill, type FillOne, type FillResult, type FillUndo, type ParagraphShift, type UndoResult } from '../forms/fill';
import { useToasts } from '../state/toast';
import { computeHighlights, selectPendingCount, selectUnsentFill, selectWrittenCount, useEditor } from './store';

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

describe('양식 채우기(W2)', () => {
  const f = (id: string, paragraph: number, extra: Partial<FormField> = {}): FormField => ({ id, kind: 'empty', label: `칸${id}`, current: '', paragraphs: [paragraph], guides: [], cell: { table: 1, row: Number(id.slice(1)), col: 2, depth: 1 }, ...extra });
  const flush = () => new Promise((r) => setTimeout(r, 0));

  /** 문단 목록을 가진 가짜 편집기. 줄을 나눠 넣으면 문단이 늘고(밀림), 엔진이 onDirty 로 알리는 것을 fillForm 안에서 흉내 낸다. */
  function fillEngine(paras: string[], fields: FormField[]) {
    const base = fakeEngine('');
    const doc = [...paras];
    const failIds = new Set<string>();
    const calls: string[][] = [];
    base.handle.analyzeForm = async () => ({ fields: fields.map((x) => ({ ...x })), guides: [], rules: [] });
    base.handle.fillForm = async (fills: FieldFill[]): Promise<FillResult> => {
      calls.push(fills.map((x) => x.field.id));
      useEditor.getState().markDocChanged(); // 엔진이 문서가 바뀌었다고 알리는 것
      const shifts: ParagraphShift[] = [];
      const done: Array<{ id: string; idx: number; count: number; before: string; after: number }> = [];
      const results: Array<{ id: string } & ({ ok: false; reason: 'failed'; message: string } | { ok: true })> = [];
      for (const fl of fills) {
        if (failIds.has(fl.field.id)) {
          results.push({ id: fl.field.id, ok: false, reason: 'failed', message: '이 칸에는 넣지 못했어요.' });
          continue;
        }
        const idx = shiftParagraph(fl.field.paragraphs[0] ?? 0, shifts) ?? 0;
        const lines = fl.text.split('\n');
        const before = doc[idx] ?? '';
        doc.splice(idx, 1, ...lines);
        if (lines.length > 1) shifts.push({ from: idx + 1, delta: lines.length - 1 });
        done.push({ id: fl.field.id, idx, count: lines.length, before, after: shifts.length });
        results.push({ id: fl.field.id, ok: true });
      }
      const out: FillOne[] = results.map((r) => {
        if (!r.ok) return r;
        const k = done.findIndex((d) => d.id === r.id);
        const d = done[k]!;
        const paragraphs = Array.from({ length: d.count }, (_, i) => d.idx + i).flatMap((p) => shiftParagraph(p, shifts.slice(d.after)) ?? []);
        return { id: r.id, ok: true, paragraphs, undo: { paragraphs, data: { before: d.before, count: d.count } } };
      });
      return { ok: true, results: out, shifts };
    };
    base.handle.apply = async (ops: Op[]) => {
      const inverse: Op[] = [];
      for (const op of ops) {
        const text = doc[op.paragraph];
        if (op.type !== 'replaceText' || text === undefined || !text.includes(op.find)) return { ok: false, reason: 'stale', message: '고칠 글을 찾지 못했어요.' };
        doc[op.paragraph] = text.replace(op.find, op.replace);
        inverse.unshift({ type: 'replaceText', paragraph: op.paragraph, find: op.replace, replace: op.find });
      }
      return { ok: true, inverse };
    };
    base.handle.undoFill = async (undo: FillUndo): Promise<UndoResult> => {
      useEditor.getState().markDocChanged();
      const data = undo.data as { before: string; count: number };
      const idx = undo.paragraphs[0] ?? 0;
      if (undo.paragraphs.length !== data.count || doc[idx] === undefined) return { ok: false, reason: 'stale', message: '그 사이 문서가 바뀌어 되돌릴 수 없어요.' };
      doc.splice(idx, data.count, data.before);
      return { ok: true, shifts: data.count > 1 ? [{ from: idx + data.count, delta: -(data.count - 1) }] : [] };
    };
    return { ...base, doc, failIds, calls };
  }

  const start = async (paras: string[], fields: FormField[]) => {
    const fe = fillEngine(paras, fields);
    useEditor.getState().setEngine(fe.handle);
    await useEditor.getState().runFormAnalysis();
    return fe;
  };
  const st = () => useEditor.getState();
  const field = (id: string) => st().form.analysis!.fields.find((x) => x.id === id)!;
  const write = (id: string, text: string) => st().setDraft(field(id), { text });

  it('한 곳에 글을 넣으면 문서가 바뀌고, 분석 결과는 낡은 것이 되지 않으며, 쓴 글은 기록에 남는다', async () => {
    const fe = await start(['', '', ''], [f('f1', 0), f('f2', 1), f('f3', 2)]);
    write('f2', '홍길동');
    expect(selectWrittenCount(st())).toBe(1);
    await st().fillFields(['f2']);
    expect(fe.doc).toEqual(['', '홍길동', '']);
    expect(st().form.stale).toBe(false);
    expect(st().docRev).toBeGreaterThan(0);
    expect(st().fill.records).toHaveLength(1);
    expect(st().fill.records[0]).toMatchObject({ fieldId: 'f2', text: '홍길동' });
    expect(st().fill.records[0]?.draft.text).toBe('홍길동'); // 되돌리면 입력칸으로 돌아올 글
    expect(st().fill.drafts.f2).toBeUndefined();
    // 넣은 곳은 "쓴 글"에서 빠진다
    expect(selectWrittenCount(st())).toBe(0);
    expect(useToasts.getState().items.at(-1)?.message).toBe('1곳에 넣었어요.');
  });

  it('쓰지 않은 칸과 공백뿐인 칸은 넣지 않고, 엔진도 부르지 않는다', async () => {
    const fe = await start(['', ''], [f('f1', 0), f('f2', 1)]);
    write('f2', '  \n ');
    expect(selectWrittenCount(st())).toBe(0);
    await st().fillFields(['f1', 'f2']);
    expect(fe.calls).toHaveLength(0);
  });

  it('형식 칸은 지금 글을 고쳐 쓴 때만 쓴 글이고, 그대로 두면 쓰지 않은 것이다', async () => {
    const fe = await start(['작성일 : YYYY. MM. DD'], [f('f1', 0, { kind: 'format', current: '작성일 : YYYY. MM. DD', keep: '작성일 : ' })]);
    expect(selectWrittenCount(st())).toBe(0);
    write('f1', '2026. 12. 16');
    expect(selectWrittenCount(st())).toBe(1);
    // 처음 글로 되돌려 쓰면 담아 둔 글도 사라진다
    write('f1', 'YYYY. MM. DD');
    expect(st().fill.drafts.f1).toBeUndefined();
    expect(fe.calls).toHaveLength(0);
  });

  it('모두 넣기에서 일부가 실패하면 성공한 곳만 넣고, 실패한 곳은 이유와 쓴 글을 남긴다', async () => {
    const fe = await start(['', '', ''], [f('f1', 0), f('f2', 1), f('f3', 2)]);
    fe.failIds.add('f2');
    write('f1', 'ㄱ');
    write('f2', 'ㄴ');
    write('f3', 'ㄷ');
    await st().fillAll();
    expect(fe.doc).toEqual(['ㄱ', '', 'ㄷ']);
    expect(st().fill.records.map((r) => r.fieldId)).toEqual(['f1', 'f3']);
    expect(st().fill.failures.f2).toBe('이 칸에는 넣지 못했어요.');
    expect(st().fill.drafts.f2?.text).toBe('ㄴ');
    expect(selectWrittenCount(st())).toBe(1);
    expect(useToasts.getState().items.at(-1)).toMatchObject({ message: '2곳에 넣었고, 1곳은 넣지 못했어요.', kind: 'error' });
    // 쓴 글을 고치면 이유는 사라진다
    write('f2', 'ㄴㄴ');
    expect(st().fill.failures.f2).toBeUndefined();
  });

  it('엔진이 묶음 전체를 거절하면 모든 칸에 이유를 남기고 문서는 그대로다', async () => {
    const fe = await start(['', ''], [f('f1', 0), f('f2', 1)]);
    fe.handle.fillForm = async () => ({ ok: false, reason: 'unsupported', message: '이 양식에는 넣을 수 없어요.' });
    write('f1', 'ㄱ');
    write('f2', 'ㄴ');
    await st().fillAll();
    expect(st().fill.records).toHaveLength(0);
    expect(st().fill.failures).toEqual({ f1: '이 양식에는 넣을 수 없어요.', f2: '이 양식에는 넣을 수 없어요.' });
    expect(st().fill.working).toBe(false);
    expect(useToasts.getState().items.at(-1)?.kind).toBe('error');
  });

  it('되돌리면 문서가 원래대로 돌아오고 입력칸에는 쓰던 글이 남는다', async () => {
    const fe = await start(['', ''], [f('f1', 0), f('f2', 1)]);
    write('f1', '첫 줄\n둘째 줄');
    await st().fillFields(['f1']);
    expect(fe.doc).toEqual(['첫 줄', '둘째 줄', '']);
    const rec = st().fill.records[0]!;
    await st().undoFill(rec.id);
    expect(fe.doc).toEqual(['', '']);
    expect(st().fill.records).toHaveLength(0);
    expect(st().fill.drafts.f1?.text).toBe('첫 줄\n둘째 줄');
    expect(st().fill.orphans).toEqual([]); // 같은 글이 "자리를 찾지 못한 글"로 또 나오지 않는다
    expect(selectWrittenCount(st())).toBe(1);
    expect(st().form.stale).toBe(false);
  });

  it('넣지 않은 글은 다른 화면에 갔다 와도 남고, 다시 분석하면 같은 칸으로 이어진다. 다른 문서에는 나오지 않는다', async () => {
    const fields = [f('f1', 0), f('f2', 1), f('f3', 2)];
    await start(['', '', ''], fields);
    write('f1', '넣은 글');
    await st().fillFields(['f1']);
    write('f2', '쓰던 글');
    st().keepFill('문서1');
    st().reset();
    expect(selectUnsentFill(st())).toBe(false);

    st().setEngine(fillEngine(['', '', ''], fields).handle);
    st().bringFill('문서2');
    expect(st().fill.left).toBeNull();

    st().setEngine(fillEngine(['넣은 글', '', ''], [f('f1', 1, { cell: { table: 1, row: 2, col: 2, depth: 1 } }), f('f2', 2, { cell: { table: 1, row: 3, col: 2, depth: 1 } })]).handle);
    st().bringFill('문서1');
    expect(selectUnsentFill(st())).toBe(true); // 아직 분석하지 않아도 창을 닫을 때 묻는다
    await st().runFormAnalysis();
    expect(Object.entries(st().fill.drafts).map(([k, d]) => [k, d.text])).toEqual([['f1', '쓰던 글']]); // 번호가 아니라 칸의 자리로 잇는다
    expect(st().fill.orphans).toEqual([]);
    expect(st().fill.left).toBeNull();
  });

  it('되돌리기가 실패하면 기록과 이유를 남기고 다시 시도할 수 있다', async () => {
    const fe = await start(['', ''], [f('f1', 0), f('f2', 1)]);
    write('f1', '가');
    await st().fillFields(['f1']);
    const rec = st().fill.records[0]!;
    const ok = fe.handle.undoFill!;
    fe.handle.undoFill = async () => ({ ok: false, reason: 'stale', message: '그 뒤 이 자리를 고쳐서 되돌릴 수 없어요.' });
    await st().undoFill(rec.id);
    expect(st().fill.records[0]).toMatchObject({ status: 'done', message: '그 뒤 이 자리를 고쳐서 되돌릴 수 없어요.' });
    expect(fe.doc).toEqual(['가', '']);
    fe.handle.undoFill = ok;
    await st().undoFill(rec.id);
    expect(st().fill.records).toHaveLength(0);
    expect(fe.doc).toEqual(['', '']);
  });

  it('문단이 늘면 분석 결과·다른 되돌리기 기록·변경 내역의 제안 번호가 함께 밀린다', async () => {
    const fe = await start(['', 'ㅂ 가', '', '', 'ㅅ 나'], [f('f1', 0), f('f2', 2), f('f3', 4)]);
    // 변경 내역: 아직 안 넣은 제안(문단 4), 적용한 제안(되돌리기가 문단 4를 가리킨다)
    st().addProposals([replace('p1', 4, '나', '다')]);
    st().addProposals([replace('p2', 4, 'ㅅ', 'ㅇ')]);
    await st().applyItem('p2');
    expect(item('p2')?.status).toBe('applied');
    await st().runFormAnalysis(); // 제안을 적용하면 낡아지므로 다시 분석한다
    // 앞쪽 칸을 세 줄로 채우면 뒤 문단이 둘 밀린다
    write('f2', '가\n나\n다');
    await st().fillFields(['f2']);
    expect(st().form.analysis?.fields.map((x) => x.paragraphs[0])).toEqual([0, 2, 6]);
    expect(st().form.stale).toBe(false);
    expect(item('p1')?.proposal.ops[0]?.paragraph).toBe(6);
    expect(item('p2')?.inverse?.[0]?.paragraph).toBe(6);
    // 다른 칸을 또 채워도 앞의 기록의 번호가 맞게 따라간다
    write('f1', 'ㄱ\nㄴ');
    await st().fillFields(['f1']);
    expect(st().fill.records.find((r) => r.fieldId === 'f2')?.undo.paragraphs).toEqual([3, 4, 5]);
    expect(item('p1')?.proposal.ops[0]?.paragraph).toBe(7);
  });

  it('되돌려서 없어진 문단을 가리키던 제안은 낡은 것으로 한다', async () => {
    await start(['', '', ''], [f('f1', 0), f('f2', 2)]);
    write('f1', '가\n나');
    await st().fillFields(['f1']);
    // 채워서 생긴 문단(1)을 가리키는 제안
    st().addProposals([replace('p1', 1, '나', '다')]);
    await st().undoFill(st().fill.records[0]!.id);
    expect(item('p1')?.status).toBe('stale');
    expect(item('p1')?.message).toContain('양식을 채우면서');
    expect(st().form.analysis?.fields.map((x) => x.paragraphs[0])).toEqual([0, 2]);
  });

  it('우리가 채운 것은 낡은 것이 아니지만, 사용자가 직접 고치거나 AI 제안을 적용하면 낡은 것이 된다', async () => {
    await start(['', 'ㅇ'], [f('f1', 0)]);
    write('f1', '가');
    await st().fillFields(['f1']);
    expect(st().form.stale).toBe(false);
    // 편집기에서 직접 고침(엔진이 onDirty 로 알림)
    st().markDocChanged();
    expect(st().form.stale).toBe(true);
  });

  it('AI 제안을 적용해 낡아진 뒤에는 넣기를 막고, 쓴 글은 그대로 둔다', async () => {
    const fe = await start(['', 'ㅇ가'], [f('f1', 0)]);
    write('f1', '가');
    st().addProposals([replace('p1', 1, '가', '나')]);
    await st().applyItem('p1');
    expect(st().form.stale).toBe(true);
    await st().fillFields(['f1']);
    expect(fe.calls).toHaveLength(0);
    expect(st().fill.drafts.f1?.text).toBe('가');
  });

  it('다시 분석하면 쓰던 글을 같은 칸(표·행·열)으로 이어 주고, 넣은 기록은 목록에서 떼어 둔다', async () => {
    const fe = await start(['', '', ''], [f('f1', 0), f('f2', 1), f('f3', 2)]);
    write('f1', '넣을 글');
    await st().fillFields(['f1']);
    write('f2', '쓰는 글');
    st().markDocChanged(); // 직접 고침 -> 낡음
    // 다시 분석했더니 칸 번호가 달라졌다(f2 가 g9 가 됨). 위치는 같다.
    fe.handle.analyzeForm = async () => ({ fields: [f('g1', 0, { cell: { table: 1, row: 1, col: 2, depth: 1 } }), f('g9', 1, { cell: { table: 1, row: 2, col: 2, depth: 1 } }), f('g3', 2, { cell: { table: 1, row: 3, col: 2, depth: 1 } })], guides: [], rules: [] });
    await st().runFormAnalysis();
    expect(st().form.stale).toBe(false);
    expect(st().fill.drafts).toEqual({ g9: { text: '쓰는 글', removeGuide: false } });
    expect(st().fill.orphans).toHaveLength(0);
    expect(st().fill.records).toHaveLength(1);
    expect(st().fill.records[0]?.fieldId).toBeNull();
  });

  it('칸을 하나로 정하지 못한 글은 버리지 않고 "자리를 찾지 못한 글"로 모은다', async () => {
    const fe = await start(['', '', ''], [f('f1', 0), f('f2', 1), f('f3', 2, { cell: undefined, label: '' })]);
    write('f1', '있어졌다');
    write('f2', '둘이 됐다');
    write('f3', '이름도 위치도 없다');
    fe.handle.analyzeForm = async () => ({
      // f1 의 표 칸은 사라지고, f2 의 칸은 같은 위치에 두 곳이 생겼다
      fields: [f('g2a', 1, { cell: { table: 1, row: 2, col: 2, depth: 1 } }), f('g2b', 1, { cell: { table: 1, row: 2, col: 2, depth: 1 } })],
      guides: [],
      rules: [],
    });
    await st().runFormAnalysis();
    expect(st().fill.drafts).toEqual({});
    expect(st().fill.orphans.map((o) => o.text)).toEqual(['있어졌다', '둘이 됐다', '이름도 위치도 없다']);
    expect(selectUnsentFill(st())).toBe(true);
    st().removeOrphan(st().fill.orphans[0]!.id);
    expect(st().fill.orphans).toHaveLength(2);
  });

  it('다시 분석한 뒤에도 넣은 기록을 되돌릴 수 있고, 그 칸이 없으면 쓰던 글은 자리를 잃은 글로 간다', async () => {
    const fe = await start(['', ''], [f('f1', 0), f('f2', 1)]);
    write('f1', '가\n나');
    await st().fillFields(['f1']);
    st().markDocChanged();
    fe.handle.analyzeForm = async () => ({ fields: [f('g2', 2, { cell: { table: 1, row: 2, col: 2, depth: 1 } })], guides: [], rules: [] });
    await st().runFormAnalysis();
    const rec = st().fill.records[0]!;
    expect(rec.fieldId).toBeNull();
    await st().undoFill(rec.id);
    expect(fe.doc).toEqual(['', '']);
    expect(st().fill.records).toHaveLength(0);
    expect(st().fill.orphans.map((o) => o.text)).toEqual(['가\n나']);
  });

  it('다시 분석한 목록에 같은 칸이 하나로 있으면, 되돌린 글이 그 칸 입력칸으로 돌아온다', async () => {
    const fe = await start(['', ''], [f('f1', 0), f('f2', 1)]);
    write('f1', '가');
    await st().fillFields(['f1']);
    st().markDocChanged();
    fe.handle.analyzeForm = async () => ({ fields: [f('g1', 0, { cell: { table: 1, row: 1, col: 2, depth: 1 } })], guides: [], rules: [] });
    await st().runFormAnalysis();
    await st().undoFill(st().fill.records[0]!.id);
    expect(st().fill.drafts.g1?.text).toBe('가');
    expect(st().fill.orphans).toHaveLength(0);
  });

  it('작성요령 지우기 선택은 칸 안 작성요령이 있을 때만 엔진에 전달한다', async () => {
    const fe = await start(['', ''], [f('f1', 0, { cellGuides: [1] } as Partial<FormField>), f('f2', 1)]);
    st().setDraft(field('f1'), { text: '가', removeGuide: true });
    st().setDraft(field('f2'), { text: '나', removeGuide: true });
    const seen: boolean[] = [];
    const orig = fe.handle.fillForm!;
    fe.handle.fillForm = async (fills) => {
      seen.push(...fills.map((x) => x.removeGuide));
      return orig(fills);
    };
    await st().fillAll();
    expect(seen).toEqual([true, false]);
  });

  it('넣는 동안 직접 고친 것이 아닌 변경 알림은 낡은 표시를 만들지 않고, 끝난 뒤에는 다시 만든다', async () => {
    await start(['', ''], [f('f1', 0)]);
    write('f1', '가');
    const p = st().fillFields(['f1']);
    await p;
    expect(st().form.stale).toBe(false);
    st().markDocChanged();
    expect(st().form.stale).toBe(true);
  });

  it('넣지 않은 글이 있으면 알려 준다(창을 닫기 전에 묻는 데 쓴다)', async () => {
    await start(['', ''], [f('f1', 0)]);
    expect(selectUnsentFill(st())).toBe(false);
    write('f1', '가');
    expect(selectUnsentFill(st())).toBe(true);
    await st().fillFields(['f1']);
    expect(selectUnsentFill(st())).toBe(false);
    await flush();
  });

  it('채우기를 지원하지 않는 편집기에서는 아무 일도 하지 않는다', async () => {
    const fe = await start(['', ''], [f('f1', 0)]);
    delete fe.handle.fillForm;
    write('f1', '가');
    await st().fillFields(['f1']);
    expect(st().fill.records).toHaveLength(0);
    expect(st().fill.working).toBe(false);
  });

  describe('표의 행 넣기와 지우기(셋째 묶음)', () => {
    /** 표 1 의 1~3행(칸이 하나씩, 문단 0~2)과 표 밖 "합계" 문단이 있는 문서. 행을 넣으면 그 아래에 빈 문단이 생긴다. */
    const rowDoc = () => ['', '', '', '합계'];
    const rowFields = () => [1, 2, 3].map((n) => f(`f${n}`, n - 1, { row: { table: 1, row: n } }));
    const cellAt = (row: number) => st().form.analysis!.fields.find((x) => x.cell?.table === 1 && x.cell.row === row)!;

    async function startRows() {
      const fe = await start(rowDoc(), rowFields());
      const calls = { add: 0, undo: 0 };
      let failAdd: string | null = null;
      fe.handle.addRow = async (at) => {
        calls.add++;
        useEditor.getState().markDocChanged();
        if (failAdd) return { ok: false, reason: 'unsupported', message: failAdd };
        const newRow = at.row + 1;
        const idx = newRow - 1;
        fe.doc.splice(idx, 0, '');
        const field: FormField = { id: 'tmp', kind: 'empty', label: '', current: '', paragraphs: [idx], guides: [], cell: { table: at.table, row: newRow, col: 2, depth: 1 } };
        return { ok: true, table: at.table, row: newRow, paragraphs: [idx], shifts: [{ from: idx, delta: 1 }], undo: { paragraphs: [idx], data: {} }, fields: [field] };
      };
      fe.handle.undoRow = async (undo): Promise<UndoResult> => {
        calls.undo++;
        useEditor.getState().markDocChanged();
        const idx = undo.paragraphs[0] ?? -1;
        if (fe.doc[idx] !== '') return { ok: false, reason: 'stale', message: '그 사이 표가 바뀌어 지울 수 없어요.' };
        fe.doc.splice(idx, 1);
        return { ok: true, shifts: [{ from: idx + 1, delta: -1 }] };
      };
      return { ...fe, calls, failWith: (m: string | null) => (failAdd = m) };
    }

    it('행을 넣으면 문서·목록·행 번호·다른 기록이 함께 옮겨지고 낡은 표시는 붙지 않는다', async () => {
      const fe = await startRows();
      write('f3', '가');
      await st().fillFields(['f3']);
      const before = st().fill.records[0]!.undo.paragraphs;
      expect(before).toEqual([2]);
      await st().addRow(1, 2);
      expect(fe.doc).toEqual(['', '', '', '가', '합계']);
      const fields = st().form.analysis!.fields;
      expect(fields.map((x) => x.paragraphs[0])).toEqual([0, 1, 2, 3]);
      expect(fields.map((x) => x.row?.row)).toEqual([1, 2, 3, 4]);
      expect(fields.map((x) => x.cell?.row)).toEqual([1, 2, 3, 4]);
      expect(fields.map((x) => x.id).slice(0, 2)).toEqual(['f1', 'f2']);
      expect(fields[3]?.id).toBe('f3'); // 기존 id 는 그대로
      expect(fields[2]?.id).not.toBe('tmp');
      expect(st().fill.records[0]?.undo.paragraphs).toEqual([3]);
      expect(st().fill.rows).toHaveLength(1);
      expect(st().fill.rows[0]).toMatchObject({ table: 1, row: 3, status: 'done', message: null });
      expect(st().form.stale).toBe(false);
      expect(st().fill.working).toBe(false);
      expect(useToasts.getState().items.at(-1)?.kind).not.toBe('error');
    });

    it('기준 행에 글을 넣은 뒤 행을 넣어도(새 분석이 새 칸을 내지 않아도) 새 행의 칸이 목록에 나온다', async () => {
      const fe = await start(rowDoc(), [1, 2, 3].map((n) => f(`f${n}`, n - 1, { row: { table: 1, row: n }, cell: { table: 1, row: n, col: 2, depth: 1 }, label: `칸${n}`, section: '1. 인력' })));
      fe.handle.addRow = async (at) => {
        useEditor.getState().markDocChanged();
        const newRow = at.row + 1;
        const idx = newRow - 1;
        fe.doc.splice(idx, 0, '');
        // 새 분석이 새 칸을 채울 곳으로 내지 않은 경우: fields 는 없고 칸 목록만 있다
        return { ok: true, table: at.table, row: newRow, paragraphs: [idx], shifts: [{ from: idx, delta: 1 }], undo: { paragraphs: [idx], data: {} }, cells: [{ paragraph: idx, cell: { table: at.table, row: newRow, col: 2, depth: 1 } }] };
      };
      write('f2', '홍길동');
      await st().fillFields(['f2']);
      await st().addRow(1, 2);
      const fresh = st().form.analysis!.fields.find((x) => x.cell?.table === 1 && x.cell.row === 3);
      expect(fresh).toMatchObject({ kind: 'empty', label: '칸2', paragraphs: [2], row: { table: 1, row: 3 }, section: '1. 인력' });
      expect(st().form.analysis!.fields.map((x) => x.paragraphs[0])).toEqual([0, 1, 2, 3]);
      write(fresh!.id, '새 글');
      await st().fillFields([fresh!.id]);
      expect(fe.doc[2]).toBe('새 글');
    });

    it('위쪽에 행을 또 넣으면 먼저 넣은 행의 번호가 하나 늘어난다', async () => {
      await startRows();
      await st().addRow(1, 2);
      await st().addRow(1, 1);
      expect(st().fill.rows.map((r) => r.row)).toEqual([4, 2]);
      expect(st().fill.rows[0]?.undo.paragraphs).toEqual([3]);
    });

    it('넣은 행을 지우면 문서와 목록이 처음으로 돌아오고 기록이 사라진다', async () => {
      const fe = await startRows();
      const first = JSON.stringify(st().form.analysis!.fields);
      await st().addRow(1, 2);
      await st().undoRow(st().fill.rows[0]!.id);
      expect(fe.doc).toEqual(rowDoc());
      expect(st().fill.rows).toHaveLength(0);
      expect(JSON.stringify(st().form.analysis!.fields)).toBe(first);
      expect(st().form.stale).toBe(false);
    });

    it('그 행에 넣은 글이 있으면 엔진을 부르지 않고 먼저 되돌리라고 알리며, 되돌린 뒤에는 지워진다', async () => {
      const fe = await startRows();
      await st().addRow(1, 2);
      const fresh = cellAt(3);
      write(fresh.id, '홍길동');
      await st().fillFields([fresh.id]);
      expect(fe.doc[2]).toBe('홍길동');
      await st().undoRow(st().fill.rows[0]!.id);
      expect(fe.calls.undo).toBe(0);
      expect(st().fill.rows[0]?.message).toBe('이 행에 넣은 글을 먼저 되돌려 주세요.');
      expect(useToasts.getState().items.at(-1)).toMatchObject({ message: '이 행에 넣은 글을 먼저 되돌려 주세요.', kind: 'error' });
      expect(fe.doc[2]).toBe('홍길동');
      await st().undoFill(st().fill.records[0]!.id);
      await st().undoRow(st().fill.rows[0]!.id);
      expect(fe.calls.undo).toBe(1);
      expect(fe.doc).toEqual(rowDoc());
      expect(st().fill.rows).toHaveLength(0);
      // 되돌려서 입력칸에 돌아온 글은 행과 함께 없어지므로 말없이 버리지 않고 자리를 잃은 글로 간다
      expect(st().fill.orphans.map((o) => o.text)).toEqual(['홍길동']);
    });

    it('넣지 않고 쓰던 글이 든 행을 지우면 그 글은 자리를 잃은 글로 가고 입력 상태는 지워진다', async () => {
      await startRows();
      await st().addRow(1, 2);
      const fresh = cellAt(3);
      write(fresh.id, '쓰던 글');
      expect(selectWrittenCount(st())).toBe(1);
      await st().undoRow(st().fill.rows[0]!.id);
      expect(st().fill.orphans).toHaveLength(1);
      expect(st().fill.orphans[0]).toMatchObject({ text: '쓰던 글' });
      expect(st().fill.drafts[fresh.id]).toBeUndefined();
      expect(selectWrittenCount(st())).toBe(0);
    });

    it('엔진이 거절하면 목록과 문서는 그대로이고 이유를 알린다', async () => {
      const fe = await startRows();
      fe.failWith('표 안의 표에는 행을 넣을 수 없어요.');
      const first = JSON.stringify(st().form.analysis);
      await st().addRow(1, 2);
      expect(fe.doc).toEqual(rowDoc());
      expect(JSON.stringify(st().form.analysis)).toBe(first);
      expect(st().fill.rows).toHaveLength(0);
      expect(st().fill.rowFailures['1:2']).toBe('표 안의 표에는 행을 넣을 수 없어요.');
      expect(st().fill.working).toBe(false);
      expect(useToasts.getState().items.at(-1)).toMatchObject({ message: '표 안의 표에는 행을 넣을 수 없어요.', kind: 'error' });
    });

    it('엔진이 예외를 던져도 상태는 그대로이고 다시 시도할 수 있다', async () => {
      const fe = await startRows();
      const real = fe.handle.addRow!;
      fe.handle.addRow = async () => {
        throw new Error('연결이 끊겼어요.');
      };
      await st().addRow(1, 2);
      expect(st().fill.working).toBe(false);
      expect(st().fill.rows).toHaveLength(0);
      expect(st().fill.rowFailures['1:2']).toBe('연결이 끊겼어요.');
      fe.handle.addRow = real;
      await st().addRow(1, 2);
      expect(st().fill.rows).toHaveLength(1);
      expect(st().fill.rowFailures).toEqual({});
    });

    it('지우기가 실패하면 기록과 이유가 남고 다시 시도할 수 있다', async () => {
      const fe = await startRows();
      await st().addRow(1, 2);
      fe.doc[2] = '직접 쓴 글';
      await st().undoRow(st().fill.rows[0]!.id);
      expect(st().fill.rows).toHaveLength(1);
      expect(st().fill.rows[0]).toMatchObject({ status: 'done', message: '그 사이 표가 바뀌어 지울 수 없어요.' });
      expect(st().fill.working).toBe(false);
    });

    it('낡은 분석 결과에서는 행을 넣지 않고, 행 넣기를 지원하지 않는 편집기에서는 아무 일도 하지 않는다', async () => {
      const fe = await startRows();
      st().markDocChanged();
      expect(st().form.stale).toBe(true);
      await st().addRow(1, 2);
      expect(fe.calls.add).toBe(0);
      delete fe.handle.addRow;
      await st().runFormAnalysis();
      await st().addRow(1, 2);
      expect(fe.calls.add).toBe(0);
      expect(st().fill.rows).toHaveLength(0);
    });

    it('다시 분석해도 넣은 행의 기록은 남는다', async () => {
      await startRows();
      await st().addRow(1, 2);
      await st().runFormAnalysis();
      expect(st().fill.rows).toHaveLength(1);
      expect(st().fill.rows[0]).toMatchObject({ table: 1, row: 3 });
    });

    it('문서를 직접 고쳐 행이 어긋났으면, 다시 분석할 때 넣은 행의 기록을 버린다(다른 행을 지우지 않게)', async () => {
      const fe = await startRows();
      await st().addRow(1, 2);
      expect(st().fill.rows[0]!.undo.paragraphs).toEqual([2]);
      // 편집기에서 표 위쪽에 행을 하나 더 넣었다: 3행의 칸이 문단 3 으로 밀렸다.
      fe.handle.analyzeForm = async () => ({ fields: [f('g1', 0), f('g2', 1), f('g3', 3, { cell: { table: 1, row: 3, col: 2, depth: 1 }, row: { table: 1, row: 3 } })], guides: [], rules: [] });
      st().markDocChanged();
      await st().runFormAnalysis();
      expect(st().fill.rows).toHaveLength(0);
      expect(fe.calls.undo).toBe(0);
    });

    it('넣은 행을 모두 채워 목록에 그 행의 칸이 없어도, 넣은 글의 기록이 있으면 행의 기록은 남는다', async () => {
      const fe = await startRows();
      await st().addRow(1, 2);
      const added = cellAt(3);
      write(added.id, '가');
      await st().fillFields([added.id]);
      fe.handle.analyzeForm = async () => ({ fields: [f('g1', 0), f('g2', 1)], guides: [], rules: [] });
      await st().runFormAnalysis();
      expect(st().fill.rows).toHaveLength(1);
    });
  });
});
