import { describe, expect, it } from 'vitest';
import { isFillable, rebaseAnalysis, rebaseUndo, shiftParagraph } from './fill';

describe('문단 번호 옮기기', () => {
  it('늘어난 자리 앞은 그대로, 그 자리부터는 밀린다', () => {
    expect([3, 4, 5].map((p) => shiftParagraph(p, [{ from: 4, delta: 2 }]))).toEqual([3, 6, 7]);
  });

  it('줄어든 문단은 null 이고 그 뒤는 당겨진다', () => {
    expect([2, 3, 4, 5].map((p) => shiftParagraph(p, [{ from: 5, delta: -2 }]))).toEqual([2, null, null, 3]);
  });

  it('여러 번 바뀐 것은 일어난 순서대로 따른다', () => {
    expect(shiftParagraph(10, [{ from: 8, delta: 1 }, { from: 2, delta: 3 }])).toBe(14);
    expect(shiftParagraph(4, [{ from: 4, delta: 2 }, { from: 6, delta: -2 }])).toBe(4);
  });

  it('되돌리기와 분석 결과의 번호를 함께 옮긴다', () => {
    const shifts = [{ from: 2, delta: 1 }];
    expect(rebaseUndo({ paragraphs: [1, 2], data: { a: 1 } }, shifts)).toEqual({ paragraphs: [1, 3], data: { a: 1 } });
    const moved = rebaseAnalysis(
      { fields: [{ id: 'f1', kind: 'empty', label: '성명', current: '', paragraphs: [2], guides: [] }], guides: [{ id: 'g1', text: '※', paragraphs: [0] }], rules: [{ id: 'r1', kind: 'other', text: '', paragraphs: [5] }] },
      shifts,
    );
    expect([moved.fields[0]?.paragraphs, moved.guides[0]?.paragraphs, moved.rules[0]?.paragraphs]).toEqual([[3], [0], [6]]);
  });

  it('칸 안 작성요령 문단 번호도 옮기고, 모두 없어지면 필드를 뺀다', () => {
    const field = { id: 'f1', kind: 'empty' as const, label: '성명', current: '', paragraphs: [4], guides: ['g1'], cellGuides: [3] };
    const a = { fields: [field], guides: [], rules: [] };
    expect(rebaseAnalysis(a, [{ from: 2, delta: 1 }]).fields[0]?.cellGuides).toEqual([4]);
    expect(rebaseAnalysis(a, [{ from: 4, delta: -1 }]).fields[0]).not.toHaveProperty('cellGuides');
  });

  it('그림 자리와 고르는 칸에는 글을 넣지 않는다', () => {
    expect((['empty', 'example', 'bullet', 'format', 'narrative', 'image', 'check'] as const).filter((kind) => !isFillable({ kind }))).toEqual(['image', 'check']);
  });
});
