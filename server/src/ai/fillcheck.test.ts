import { AiFillRequestSchema, type AiFillRequest, type AiFillRequestInput } from '@alldoc/shared';
import { describe, expect, it } from 'vitest';
import { checkFills, clip, FILL_NOTES, normalizeSpace, numbersIn } from './fillcheck';
import type { RawFillAnswer } from './schema';

const request = (over: Partial<AiFillRequestInput> = {}): AiFillRequest =>
  AiFillRequestSchema.parse({
    fields: [
      { id: 'f1', kind: 'empty', label: '기업명', current: '', guides: [] },
      { id: 'f2', kind: 'narrative', label: '사업 개요', current: '', guides: [] },
      { id: 'f3', kind: 'format', label: '교부신청액', current: '(          )원', keep: '2. 교부신청액 : ', guides: [] },
    ],
    materials: [
      { id: 'm1', name: '회사 소개.txt', paragraphs: ['회사 소개', '기업명: 주식회사  한빛\n소재', '설립 2019년, 직원 12명', '매출액은 1,500,000원이다.'] },
      { id: 'm2', name: '붙여넣은 글 1', paragraphs: ['교부신청액 3,000,000원'] },
    ],
    ...over,
  });

const ans = (field: string, text: string | null, evidence: RawFillAnswer['evidence'] = [], note: string | null = null): RawFillAnswer => ({ field, text, evidence, note });

describe('양식 채우기 답 검증(fillcheck)', () => {
  it('근거가 자료의 그 문단에 글자 그대로(공백 정리 뒤) 있으면 채운 칸으로 돌려준다', () => {
    const r = checkFills([ans('f1', '주식회사 한빛', [{ material: 'm1', paragraph: 1, quote: '기업명:  주식회사 한빛 ' }])], request());
    expect(r.fills).toEqual([{ field: 'f1', text: '주식회사 한빛', evidence: [{ material: 'm1', paragraph: 1, quote: '기업명: 주식회사 한빛' }], checks: [] }]);
  });

  it('자료에 없는 근거(지어낸 글)만 붙은 값은 버리고 unverified 로 돌려준다', () => {
    const r = checkFills([ans('f1', '주식회사 한빛', [{ material: 'm1', paragraph: 1, quote: '기업명: 주식회사 두빛' }])], request());
    expect(r.fills).toEqual([]);
    expect(r.blanks[0]).toEqual({ field: 'f1', reason: 'unverified', note: FILL_NOTES.unverified });
    expect(r.dropped).toBe(1);
    expect(r.blankCounts.unverified).toBe(1);
  });

  it('값은 있는데 근거가 하나도 없으면 unverified 다(근거 없는 값은 버린다)', () => {
    const r = checkFills([ans('f1', '주식회사 한빛', [])], request());
    expect(r.blanks[0]?.reason).toBe('unverified');
    expect(r.fills).toHaveLength(0);
  });

  it('근거 번호가 틀리면 같은 자료에서 찾아 번호를 바로잡는다', () => {
    const r = checkFills([ans('f1', '주식회사 한빛', [{ material: 'm1', paragraph: 3, quote: '주식회사 한빛' }])], request());
    expect(r.fills[0]?.evidence).toEqual([{ material: 'm1', paragraph: 1, quote: '주식회사 한빛' }]);
    // 없는 번호(범위 밖)도 같은 자료에서 찾는다
    const far = checkFills([ans('f1', '주식회사 한빛', [{ material: 'm1', paragraph: 99, quote: '주식회사 한빛' }])], request());
    expect(far.fills[0]?.evidence[0]?.paragraph).toBe(1);
  });

  it('자료 id 가 틀리면 다른 자료에서 찾지 않는다', () => {
    const r = checkFills([ans('f3', '3,000,000', [{ material: 'm1', paragraph: 0, quote: '교부신청액 3,000,000원' }])], request());
    expect(r.blanks.find((b) => b.field === 'f3')).toMatchObject({ reason: 'unverified' });
    const none = checkFills([ans('f3', '3,000,000', [{ material: 'm9', paragraph: 0, quote: '교부신청액 3,000,000원' }])], request());
    expect(none.blanks.find((b) => b.field === 'f3')).toMatchObject({ reason: 'unverified' });
  });

  it('공백 정리 뒤 2자 미만인 근거는 무효다', () => {
    const r = checkFills([ans('f1', '한', [{ material: 'm1', paragraph: 1, quote: ' 한 ' }])], request());
    expect(r.blanks[0]?.reason).toBe('unverified');
  });

  it('확인된 근거만 남기고(겹친 것 하나로), 5개까지', () => {
    const ev = [
      { material: 'm1', paragraph: 2, quote: '설립 2019년' },
      { material: 'm1', paragraph: 2, quote: '설립 2019년' },
      { material: 'm1', paragraph: 2, quote: '없는 글' },
      ...Array.from({ length: 6 }, (_, i) => ({ material: 'm1', paragraph: 2, quote: `직원 12명`.slice(0, 4 + (i % 2)) })),
      { material: 'm1', paragraph: 0, quote: '회사 소개' },
      { material: 'm1', paragraph: 3, quote: '매출액은' },
      { material: 'm1', paragraph: 1, quote: '소재' },
    ];
    const r = checkFills([ans('f2', '2019년 설립', ev)], request());
    const got = r.fills[0]?.evidence ?? [];
    expect(got).toHaveLength(5);
    expect(got.map((e) => e.quote)).toEqual(['설립 2019년', '직원 1', '직원 12', '회사 소개', '매출액은']);
  });

  it('근거 글이 300자를 넘으면 앞 300자만 돌려준다(그래도 자료에 있는 글이다)', () => {
    const long = '가'.repeat(400);
    const req = request({ materials: [{ id: 'm1', name: 'a', paragraphs: [long] }] });
    const r = checkFills([ans('f2', '가가가', [{ material: 'm1', paragraph: 0, quote: long }])], req);
    expect(r.fills[0]?.evidence[0]?.quote).toHaveLength(300);
  });

  it('요청에 없는 칸과 같은 칸의 두 번째 답은 버리고, 요청한 칸은 모두 정확히 한 번 요청 순서대로 나온다', () => {
    const good = [{ material: 'm1', paragraph: 1, quote: '주식회사 한빛' }];
    const r = checkFills([ans('zz', '아무 글', good), ans('f2', null, [], '자료에 사업 개요가 없음'), ans('f1', '주식회사 한빛', good), ans('f1', '두 번째 답', good)], request());
    expect(r.fills).toHaveLength(1);
    expect(r.fills[0]?.text).toBe('주식회사 한빛');
    const ids = [...r.fills.map((f) => f.field), ...r.blanks.map((b) => b.field)].sort();
    expect(ids).toEqual(['f1', 'f2', 'f3']);
    expect(r.blanks).toEqual([
      { field: 'f2', reason: 'no_source', note: '자료에 사업 개요가 없음' },
      { field: 'f3', reason: 'missing', note: FILL_NOTES.missing },
    ]);
    expect(r.dropped).toBe(2);
  });

  it('첫 답이 못 채움이면 같은 칸의 두 번째 답(값)은 받지 않는다', () => {
    const r = checkFills([ans('f1', null, [], '없음'), ans('f1', '주식회사 한빛', [{ material: 'm1', paragraph: 1, quote: '주식회사 한빛' }])], request());
    expect(r.fills).toHaveLength(0);
    expect(r.blanks[0]).toMatchObject({ field: 'f1', reason: 'no_source' });
  });

  it('빈 값: 까닭이 있으면 no_source(300자로 자름), 없으면 missing', () => {
    const r = checkFills([ans('f1', '  ', [], `  ${'왜'.repeat(400)} `), ans('f2', null, [], null)], request());
    expect(r.blanks[0]?.reason).toBe('no_source');
    expect(r.blanks[0]?.note).toHaveLength(300);
    expect(r.blanks[1]).toEqual({ field: 'f2', reason: 'missing', note: FILL_NOTES.missing });
  });

  it('4,000자가 넘는 값은 버리고 길이를 알린다', () => {
    const r = checkFills([ans('f2', '한빛'.repeat(2001), [{ material: 'm1', paragraph: 1, quote: '한빛' }])], request());
    expect(r.blanks.find((b) => b.field === 'f2')).toEqual({ field: 'f2', reason: 'unverified', note: FILL_NOTES.tooLong(4002) });
    expect(r.dropped).toBe(1);
  });

  it('keep 글로 시작하는 값은 그 앞부분을 떼어 낸다', () => {
    const ev = [{ material: 'm2', paragraph: 0, quote: '교부신청액 3,000,000원' }];
    expect(checkFills([ans('f3', '2. 교부신청액 : (3,000,000)원', ev)], request()).fills[0]?.text).toBe('(3,000,000)원');
    expect(checkFills([ans('f3', '  2. 교부신청액 :(3,000,000)원', ev)], request()).fills[0]?.text).toBe('(3,000,000)원');
    // keep 만 다시 쓴 값은 빈 값이다
    expect(checkFills([ans('f3', '2. 교부신청액 : ', ev)], request()).blanks.find((b) => b.field === 'f3')?.reason).toBe('missing');
  });

  it('줄바꿈은 \\n 으로 맞추고 앞뒤 공백을 지운다', () => {
    const r = checkFills([ans('f2', '\n 첫째\r\n둘째 \n', [{ material: 'm1', paragraph: 2, quote: '직원 12명' }])], request());
    expect(r.fills[0]?.text).toBe('첫째\n둘째');
  });

  it('넣을 글의 숫자가 확인된 근거 글에 없으면 확인 필요를 붙인다(버리지 않음). 쉼표·칸에 이미 있는 숫자는 감안한다', () => {
    const ev = [{ material: 'm1', paragraph: 3, quote: '매출액은 1,500,000원' }];
    const r = checkFills([ans('f2', '매출 1500000원, 직원 13명, 2019년 설립, 1개 사업장', ev)], request());
    expect(r.fills[0]?.checks).toEqual(['넣을 글의 숫자 13이 근거 글에 없어요. 확인해 주세요.', '넣을 글의 숫자 2019가 근거 글에 없어요. 확인해 주세요.']);
    // 칸의 current·keep·label 에 있는 숫자는 묻지 않는다
    const req = request({ fields: [{ id: 'f1', kind: 'format', label: '2. 기간', current: '2025년  월', keep: '(10)', guides: [] }] });
    const ok = checkFills([ans('f1', '2025년 10월, 매출 1,500,000원', ev)], req);
    expect(ok.fills[0]?.checks).toEqual([]);
  });

  it('확인 필요는 5개까지', () => {
    const ev = [{ material: 'm1', paragraph: 2, quote: '직원 12명' }];
    const r = checkFills([ans('f2', '10 11 13 14 15 16 17', ev)], request());
    expect(r.fills[0]?.checks).toHaveLength(5);
  });
});

describe('fillcheck 도움 함수', () => {
  it('공백 정리는 NFC 로 맞추고 연속 공백·줄바꿈을 한 칸으로 줄인다', () => {
    const decomposed = '한'.normalize('NFD');
    expect(normalizeSpace(` ${decomposed}\u3000\n\t빛  `)).toBe('한 빛');
  });

  it('자르기는 대리 쌍을 가르지 않는다', () => {
    expect(clip('가😀', 2)).toBe('가');
    expect(clip('가나', 5)).toBe('가나');
  });

  it('숫자는 쉼표를 빼고 2자리 이상만 센다', () => {
    expect([...numbersIn('1,500원과 7개, 2019년, 1,500').entries()]).toEqual([
      ['1500', '1,500'],
      ['2019', '2019'],
    ]);
  });
});
