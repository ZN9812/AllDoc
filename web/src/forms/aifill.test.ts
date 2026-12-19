import type { FormField } from '@alldoc/shared';
import { describe, expect, it } from 'vitest';
import { cut, formNotes, mergeAiResponse, pickAiTargets, toFillField } from './aifill';

const f = (id: string, extra: Partial<FormField> = {}): FormField => ({ id, kind: 'empty', label: id, current: '', paragraphs: [0], guides: [], ...extra });

describe('AI 에 보낼 칸', () => {
  it('길이 상한으로 자르고 작성요령은 5개까지만 담는다', () => {
    const guides = new Map(Array.from({ length: 8 }, (_, i) => [`g${i}`, 'ㄱ'.repeat(1500)] as const));
    const out = toFillField(f('f1', { label: 'ㄴ'.repeat(500), current: 'ㄷ'.repeat(3000), keep: 'ㄹ'.repeat(300), guides: [...guides.keys()] }), guides);
    expect(out.label).toHaveLength(400);
    expect(out.current).toHaveLength(2000);
    expect(out.keep).toHaveLength(200);
    expect(out.guides).toHaveLength(5);
    expect(out.guides.every((g) => g.length === 1000)).toBe(true);
  });

  it('서로게이트 쌍을 가운데에서 자르지 않는다', () => {
    expect(cut('ab😀', 3)).toBe('ab');
  });

  it('쓴 글이 있거나 넣은 칸이면 대상이 아니고, 전에 못 채운 칸은 뒤로 보낸다', () => {
    const fields = [f('f1'), f('f2'), f('f3'), f('f4', { kind: 'check', current: '□' })];
    const t = pickAiTargets({ fields }, { f2: { text: '씀', removeGuide: false } }, new Set(['f3']), { f1: { reason: 'no_source', note: '' } });
    expect(t.batch.map((x) => x.id)).toEqual(['f1']);
    expect(t.remaining).toBe(0);
    expect(t.total).toBe(1);
  });
});

describe('양식 전체의 안내문', () => {
  it('규격과 칸에 묶이지 않은 작성요령을 담고, 같은 글은 한 번만 담는다', () => {
    const notes = formNotes({
      fields: [f('f1', { guides: ['g1'] })],
      guides: [
        { id: 'g1', text: '칸에 묶인 요령', paragraphs: [1] },
        { id: 'g2', text: '※ 10쪽 이내로 작성', paragraphs: [2] },
        { id: 'g3', text: ' ※ 개인정보는 가려서 작성 ', paragraphs: [9] },
      ],
      rules: [
        { id: 'r1', kind: 'pages', text: '※ 10쪽 이내로 작성', paragraphs: [2] },
        { id: 'r2', kind: 'privacy', text: '※ 개인정보는 가려서 작성', paragraphs: [3] },
      ],
    });
    expect(notes).toEqual(['※ 10쪽 이내로 작성', '※ 개인정보는 가려서 작성']);
  });
});

describe('응답 합치기', () => {
  const base = { materials: [{ id: 'm1', name: '자료.txt' }], filledIds: new Set<string>(), blanks: {} };
  it('근거의 자료 번호를 자료 이름으로 바꾼다', () => {
    const r = mergeAiResponse({ ...base, res: { fills: [{ field: 'f1', text: 'a', evidence: [{ material: 'm1', paragraph: 2, quote: 'q' }], checks: [] }], blanks: [] }, asked: new Set(['f1']), fields: [f('f1')], drafts: {} });
    expect(r.drafts.f1?.ai?.evidence).toEqual([{ materialName: '자료.txt', paragraph: 2, quote: 'q' }]);
  });
  it('이미 넣은 칸은 덮지 않는다', () => {
    const r = mergeAiResponse({ ...base, filledIds: new Set(['f1']), res: { fills: [{ field: 'f1', text: 'a', evidence: [{ material: 'm1', paragraph: 0, quote: 'q' }], checks: [] }], blanks: [] }, asked: new Set(['f1']), fields: [f('f1')], drafts: {} });
    expect(r.suggested).toBe(0);
  });
});
