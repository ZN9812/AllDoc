import { describe, expect, it } from 'vitest';
import { readRules } from './rules';

const read = (text: string, guide = true) => readRules([{ index: 0, text, guide }]).map((r) => [r.kind, r.limit]);

describe('규격 읽기', () => {
  it('방향 말(이내·이상·내외·최대)이 붙은 숫자만 기준으로 읽는다', () => {
    expect(read('※ 목차(1페이지)를 제외하고 15페이지 이내로 작성')).toEqual([['pages', { max: 15, unit: 'page' }]]);
    expect(read('※ 최대 3쪽 분량')).toEqual([['pages', { max: 3, unit: 'page' }]]);
    expect(read('※ 사업비 20백만원 내외')).toEqual([['amount', { about: 20_000_000, unit: 'won' }]]);
    expect(read('※ 매출 1억원 이상인 기업')).toEqual([['amount', { min: 100_000_000, unit: 'won' }]]);
    expect(read('※ 요약은 300자 이내')).toEqual([['chars', { max: 300, unit: 'char' }]]);
  });

  it('숫자가 확실하지 않으면 기준 숫자를 넣지 않는다', () => {
    expect(read('※ 페이지 수는 적당히 조절')).toEqual([['pages', undefined]]);
    expect(read('※ 2페이지 분량의 그림')).toEqual([['pages', undefined]]);
  });

  it('그림·첨부물의 장수를 쪽수로 읽지 않는다(장·매 는 분량을 말할 때만)', () => {
    expect(read('※ 사진은 3장 이내로 첨부')).toEqual([]);
    expect(read('※ 200자 원고지 10매 이내')).toEqual([]);
    expect(read('※ A4 용지 5매 이내')).toEqual([['pages', { max: 5, unit: 'page' }]]);
    expect(read('※ 분량은 10장 이내')).toEqual([['pages', { max: 10, unit: 'page' }]]);
  });

  it('"대표자"의 표, "수행"의 행을 양식 구조로 읽지 않는다', () => {
    expect(read('※ 대표자는 신청 후 변경할 수 없음')).toEqual([]);
    expect(read('※ 수행 기관은 변경 불가')).toEqual([['other', undefined]]);
    expect(read('※ 표 안의 행은 추가 가능')).toEqual([['structure', undefined]]);
  });

  it('글자 크기와 줄 간격을 읽는다', () => {
    expect(read('※ 글자 크기는 11pt, 줄 간격 160%')).toEqual([
      ['fontSize', { min: 11, max: 11, unit: 'pt' }],
      ['lineSpacing', { min: 160, max: 160, unit: 'percent' }],
    ]);
  });

  it('지우고 낼 것·개인정보·양식 구조 지시를 가른다', () => {
    expect(read('※ 파란색 안내 문구는 삭제하고 검정색으로 작성')).toEqual([['remove', undefined]]);
    expect(read('※ 성명, 생년월일 등 개인정보는 삭제 또는 마스킹')).toEqual([['privacy', undefined]]);
    expect(read('※ 양식의 목차와 표는 변경할 수 없음')).toEqual([['structure', undefined]]);
  });

  it('작성요령이 아닌 일반 문장에서는 숫자 기준이 있는 것만 규격으로 본다', () => {
    expect(read('제안서는 200페이지 이내로 작성한다', false)).toEqual([['pages', { max: 200, unit: 'page' }]]);
    expect(read('개인정보를 삭제하고 제출한다', false)).toEqual([]);
    expect(read('작년에 3페이지를 썼다', false)).toEqual([]);
  });
});

describe('규격 읽기 — 조건을 말하는 금액', () => {
  it('"이상인 경우", "[… 이하 사업]"처럼 조건을 말하는 금액은 금액 기준이 아니다', () => {
    expect(read('※ 매출이 3천만원 이상인 경우 증빙을 붙인다')).not.toContainEqual(['amount', expect.anything()]);
    expect(read('[500만원 이하 사업] 결과를 요약한다')).not.toContainEqual(['amount', expect.anything()]);
    expect(read('※ 사업비는 500만원 이하로 작성')).toEqual([['amount', { max: 5_000_000, unit: 'won' }]]);
  });
});

describe('규격 읽기 — 매수와 벌칙', () => {
  it('"1매(Page)로 작성"은 최대 1쪽, "1매로 하되 … 2매까지 가능"은 최대 2쪽이다', () => {
    expect(read('※ 반드시 1매(Page)로 작성')).toEqual([['pages', { max: 1, unit: 'page' }]]);
    expect(read('※ 가급적 1매로 하되, 내용에 따라 2매까지 가능')).toEqual([['pages', { max: 2, unit: 'page' }]]);
    expect(read('※ 계획서는 10쪽으로 작성')).toEqual([['pages', { max: 10, unit: 'page' }]]);
  });

  it('사진·첨부물·신청서 부수의 장수는 쪽수가 아니다', () => {
    expect(read('※ 현장 사진은 2매 이내로 작성하여 첨부')).toEqual([]);
    expect(read('※ 신청서 2매를 작성하여 제출')).toEqual([]);
    expect(read('※ 영수증 사본은 3매 이내로 작성')).toEqual([]);
  });

  it('제출하라는 말이 함께 있어도 글의 분량은 쪽수로 읽는다', () => {
    expect(read('※ 사업계획서는 A4 5매 이내로 작성하여 제출')).toEqual([['pages', { max: 5, unit: 'page' }]]);
    expect(read('※ 신청서는 2매 이내로 작성')).toEqual([['pages', { max: 2, unit: 'page' }]]);
  });

  it('벌칙 조문의 벌금·과태료 금액은 금액 규격이 아니다', () => {
    expect(read('제37조(벌칙) 다음 각 호의 어느 하나에 해당하는 자는 10년 이하의 징역 또는 1억원 이하의 벌금에 처한다.', false)).toEqual([]);
    expect(read('※ 위반하면 500만원 이하의 과태료를 부과한다')).not.toContainEqual(['amount', expect.anything()]);
    expect(read('※ 사업비는 500만원 이하로 작성')).toEqual([['amount', { max: 5_000_000, unit: 'won' }]]);
  });
});
