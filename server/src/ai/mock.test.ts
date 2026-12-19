import { AiFillRequestSchema, type AiFillRequestInput, type AiRequest } from '@alldoc/shared';
import { describe, expect, it } from 'vitest';
import { toProposals } from './convert';
import { checkFills } from './fillcheck';
import { fillKeyOf, MockProvider } from './mock';

const req = (over: Partial<AiRequest> & Pick<AiRequest, 'document'>): AiRequest => ({ mode: 'chat', instruction: '맞춤법', ...over });

describe('데모 AI', () => {
  const mock = new MockProvider();

  it('데모임을 스스로 밝히고, 미리 정한 오탈자를 찾는다', async () => {
    expect(mock.demo).toBe(true);
    const r = await mock.propose({
      request: req({ document: { kind: 'txt', paragraphs: [{ index: 0, text: '그럴려고 몇일 걸려요. 할려고 했어요.', char: {}, para: {} }, { index: 2, text: '내일 되요', char: {}, para: {} }] } }),
    });
    expect(r.reply).toContain('데모');
    const titles = r.proposals.map((p) => p.title);
    expect(titles).toEqual(expect.arrayContaining(['"몇일" 고치기', '"할려고" 고치기', '"되요" 고치기']));
  });

  it('만든 제안은 모두 서버 검증을 통과한다(문서에 실제로 있는 글만 가리킨다)', async () => {
    const document = { kind: 'docx' as const, paragraphs: [{ index: 1, text: '몇일  뒤에  만나요', char: {}, para: {} }] };
    const r = await mock.propose({ request: req({ document }) });
    const checked = toProposals(r.proposals, document);
    expect(checked.dropped).toBe(0);
    expect(checked.proposals.length).toBe(r.proposals.length);
    expect(r.proposals.some((p) => p.title.includes('띄어쓰기'))).toBe(true);
  });

  it('고칠 곳이 없으면 제안 없이 그렇게 답한다', async () => {
    const r = await mock.propose({ request: req({ document: { kind: 'txt', paragraphs: [{ index: 0, text: '문제없는 문장입니다.', char: {}, para: {} }] } }) });
    expect(r.proposals).toEqual([]);
    expect(r.reply).toContain('찾지 못했어요');
  });

  it('서식 점검(내 규칙): 글꼴·크기·줄 간격이 다른 문단을 맞추는 제안을 만든다', async () => {
    const document = {
      kind: 'hwpx' as const,
      paragraphs: [
        { index: 0, text: '가', char: { fontFamily: '굴림', fontSizePt: 10 }, para: { lineSpacingPct: 130 } },
        { index: 1, text: '나', char: { fontFamily: '맑은 고딕', fontSizePt: 11 }, para: { lineSpacingPct: 160 } },
      ],
    };
    const r = await mock.propose({ request: req({ mode: 'format_check', instruction: '', criteria: 'rules', rulesText: '본문은 맑은 고딕 11pt, 줄 간격 160%', document }) });
    expect(r.proposals.map((p) => p.after)).toEqual(['맑은 고딕', '11pt', '160%']);
    expect(r.proposals.every((p) => p.ops.every((o) => o.paragraph === 0))).toBe(true);
    expect(toProposals(r.proposals, document).dropped).toBe(0);
  });

  it('서식을 못 바꾸는 형식은 서식 점검을 하지 않는다', async () => {
    const r = await mock.propose({ request: req({ mode: 'format_check', instruction: '', criteria: 'rules', rulesText: '11pt', document: { kind: 'txt', paragraphs: [] } }) });
    expect(r.proposals).toEqual([]);
    expect(r.reply).toContain('서식을 바꿀 수 없어요');
  });
});

describe('데모 AI와 표 칸 안의 글', () => {
  const mock = new MockProvider();
  const cell = { table: 1, row: 1, col: 1, depth: 1 };
  const document = {
    kind: 'hwp' as const,
    paragraphs: [
      { index: 0, text: '본문 몇일 뒤', char: { fontFamily: '굴림', fontSizePt: 12 }, para: { lineSpacingPct: 150 } },
      { index: 3, text: '표 칸 몇일 뒤', char: { fontFamily: '굴림', fontSizePt: 12 }, para: { lineSpacingPct: 150 }, cell },
    ],
  };

  it('맞춤법은 표 칸 안의 글에도 적용한다', async () => {
    const r = await mock.propose({ request: req({ document }) });
    const typo = r.proposals.find((p) => p.title === '"몇일" 고치기');
    expect(typo?.ops.map((o) => o.paragraph)).toEqual([0, 3]);
  });

  it('서식 규칙(내 규칙)은 표 밖 문단에만 적용한다', async () => {
    const r = await mock.propose({ request: req({ mode: 'format_check', criteria: 'rules', rulesText: '본문은 맑은 고딕 11pt, 줄 간격 160%', document }) });
    expect(r.proposals.length).toBe(3); // 글꼴, 크기, 줄 간격
    for (const p of r.proposals) expect(p.ops.map((o) => o.paragraph)).toEqual([0]);
  });

  it('규칙에 "표"가 적혀 있으면 표 칸 안의 문단에도 서식 규칙을 적용한다', async () => {
    const r = await mock.propose({ request: req({ mode: 'format_check', criteria: 'rules', rulesText: '표 안의 글도 맑은 고딕 11pt, 줄 간격 160%', document }) });
    expect(r.proposals.length).toBe(3);
    for (const p of r.proposals) expect(p.ops.map((o) => o.paragraph)).toEqual([0, 3]);
  });
});

describe('데모 AI와 머리말·꼬리말·각주 안의 글', () => {
  const mock = new MockProvider();
  const document = {
    kind: 'hwp' as const,
    paragraphs: [
      { index: 0, text: '머리말 몇일', char: { fontFamily: '굴림', fontSizePt: 9 }, para: { lineSpacingPct: 100 }, area: { kind: 'header' as const, pages: 'both' as const } },
      { index: 1, text: '본문 몇일 뒤', char: { fontFamily: '굴림', fontSizePt: 12 }, para: { lineSpacingPct: 150 } },
      { index: 2, text: '각주 몇일', char: {}, para: { lineSpacingPct: 130 }, area: { kind: 'footnote' as const, number: 1 } },
    ],
  };

  it('맞춤법은 머리말·각주 안의 글에도 적용한다', async () => {
    const r = await mock.propose({ request: req({ document }) });
    const typo = r.proposals.find((p) => p.title === '"몇일" 고치기');
    expect(typo?.ops.map((o) => o.paragraph)).toEqual([0, 1, 2]);
  });

  it('서식 규칙은 본문에만 적용하고, 규칙에 머리말·각주가 적혀 있으면 그곳도 포함한다', async () => {
    const only = await mock.propose({ request: req({ mode: 'format_check', criteria: 'rules', rulesText: '본문은 맑은 고딕 11pt', document }) });
    for (const p of only.proposals) expect(p.ops.map((o) => o.paragraph)).toEqual([1]);
    const header = await mock.propose({ request: req({ mode: 'format_check', criteria: 'rules', rulesText: '머리말도 맑은 고딕 11pt', document }) });
    for (const p of header.proposals) expect(p.ops.map((o) => o.paragraph)).toEqual([0, 1]);
    const note = await mock.propose({ request: req({ mode: 'format_check', criteria: 'rules', rulesText: '각주는 줄 간격 160%', document }) });
    for (const p of note.proposals) expect(p.ops.map((o) => o.paragraph)).toEqual([1, 2]);
  });

  it('글상자 안의 글도 맞춤법은 적용하고, 서식 규칙은 "글상자"가 적혀 있을 때만 포함한다', async () => {
    const withBox = {
      kind: 'docx' as const,
      paragraphs: [
        { index: 0, text: '본문 몇일 뒤', char: { fontFamily: '굴림', fontSizePt: 12 }, para: {} },
        { index: 1, text: '글상자 몇일', char: { fontFamily: '굴림', fontSizePt: 20 }, para: {}, area: { kind: 'textbox' as const, number: 1 } },
      ],
    };
    const typo = (await mock.propose({ request: req({ document: withBox }) })).proposals.find((p) => p.title === '"몇일" 고치기');
    expect(typo?.ops.map((o) => o.paragraph)).toEqual([0, 1]);
    const plain = await mock.propose({ request: req({ mode: 'format_check', criteria: 'rules', rulesText: '본문은 10pt', document: withBox }) });
    for (const p of plain.proposals) expect(p.ops.map((o) => o.paragraph)).toEqual([0]);
    const named = await mock.propose({ request: req({ mode: 'format_check', criteria: 'rules', rulesText: '글상자도 10pt', document: withBox }) });
    for (const p of named.proposals) expect(p.ops.map((o) => o.paragraph)).toEqual([0, 1]);
  });

  it('캡션 안의 글도 맞춤법은 적용하고, 서식 규칙은 "캡션"이 적혀 있을 때만 포함한다(번호 자리 표지는 건드리지 않는다)', async () => {
    const withCaption = {
      kind: 'hwp' as const,
      paragraphs: [
        { index: 0, text: '본문 몇일 뒤', char: { fontFamily: '굴림', fontSizePt: 12 }, para: {} },
        { index: 1, text: '그림 № 시스템  몇일 구성도', char: { fontFamily: '굴림', fontSizePt: 9 }, para: {}, area: { kind: 'caption' as const, of: 'picture' as const, number: 1 } },
      ],
    };
    const proposals = (await mock.propose({ request: req({ document: withCaption }) })).proposals;
    expect(proposals.find((p) => p.title === '"몇일" 고치기')?.ops.map((o) => o.paragraph)).toEqual([0, 1]);
    const plain = await mock.propose({ request: req({ mode: 'format_check', criteria: 'rules', rulesText: '본문은 10pt', document: withCaption }) });
    for (const p of plain.proposals) expect(p.ops.map((o) => o.paragraph)).toEqual([0]);
    const named = await mock.propose({ request: req({ mode: 'format_check', criteria: 'rules', rulesText: '캡션은 10pt', document: withCaption }) });
    for (const p of named.proposals) expect(p.ops.map((o) => o.paragraph)).toEqual([0, 1]);
  });
});

describe('데모 AI 양식 채우기', () => {
  const field = (id: string, label: string) => ({ id, kind: 'empty' as const, label, current: '', guides: [] });
  const fillReq = (over: Partial<AiFillRequestInput> = {}) =>
    AiFillRequestSchema.parse({
      fields: [field('f1', '기업 정보 · 기업명'), field('f2', '대표자'), field('f3', '참여 인력 · 성명'), field('f4', '참여 인력 · 성명'), field('f5', '참여 인력 · 성명'), field('f6', ''), field('f7', '연락처')],
      materials: [
        { id: 'm1', name: '자료 1', paragraphs: ['회사 소개', '  기업명 ： 주식회사   한빛  ', '성명: 김가나', '대표자:'] },
        { id: 'm2', name: '자료 2', paragraphs: ['성명 : 이다라', `대표자: ${'박'.repeat(5000)}`] },
      ],
      ...over,
    });

  it('열쇠는 label 을 " · " 로 나눈 마지막 조각이다', () => {
    expect(fillKeyOf('기업 정보 · 기업명 ')).toBe('기업명');
    expect(fillKeyOf('대표자')).toBe('대표자');
    expect(fillKeyOf('')).toBe('');
  });

  it('"열쇠: 값" 문단을 찾아 값과 그 문단을 근거로 낸다. 같은 열쇠의 칸은 차례로 다음 문단을 쓴다', async () => {
    const r = await new MockProvider().fill({ request: fillReq() });
    const by = new Map(r.answers.map((a) => [a.field, a]));
    expect(by.get('f1')).toEqual({ field: 'f1', text: '주식회사   한빛', evidence: [{ material: 'm1', paragraph: 1, quote: '기업명 ： 주식회사 한빛' }], note: null });
    expect(by.get('f3')).toMatchObject({ text: '김가나', evidence: [{ material: 'm1', paragraph: 2 }] });
    expect(by.get('f4')).toMatchObject({ text: '이다라', evidence: [{ material: 'm2', paragraph: 0, quote: '성명 : 이다라' }] });
    expect(by.get('f5')).toEqual({ field: 'f5', text: null, evidence: [], note: "자료에서 '성명'에 해당하는 내용을 찾지 못했어요." });
    expect(by.get('f6')?.text).toBeNull();
    expect(by.get('f7')?.note).toBe("자료에서 '연락처'에 해당하는 내용을 찾지 못했어요.");
    // "대표자:" 처럼 값이 없는 문단은 맞지 않고, 다음 문단의 값은 4,000자, 근거는 300자로 자른다
    expect(by.get('f2')?.text).toHaveLength(4000);
    expect(by.get('f2')?.evidence[0]).toMatchObject({ material: 'm2', paragraph: 1 });
    expect(by.get('f2')?.evidence[0]?.quote).toHaveLength(300);
    expect(r.reply).toContain('4곳을 제안했고 3곳은 못 채웠어요');
    expect(r.usage).toEqual({ modelRequested: 'mock', modelServed: 'mock', fallback: false, parts: [] });
  });

  it('데모 답은 서버 검증(fillcheck)을 그대로 통과한다', async () => {
    const req = fillReq();
    const r = await new MockProvider().fill({ request: req });
    const checked = checkFills(r.answers, req);
    expect(checked.fills.map((f) => f.field)).toEqual(['f1', 'f2', 'f3', 'f4']);
    expect(checked.blanks.map((b) => [b.field, b.reason])).toEqual([
      ['f5', 'no_source'],
      ['f6', 'no_source'],
      ['f7', 'no_source'],
    ]);
    expect(checked.dropped).toBe(0);
  });

  it('열쇠에 정규식 기호가 있어도 글자 그대로 찾는다', async () => {
    const req = fillReq({ fields: [field('f1', '금액(원)')], materials: [{ id: 'm1', name: 'a', paragraphs: ['금액원: 1', '금액(원): 3,000'] }] });
    const r = await new MockProvider().fill({ request: req });
    expect(r.answers[0]).toMatchObject({ text: '3,000', evidence: [{ paragraph: 1 }] });
  });
});
