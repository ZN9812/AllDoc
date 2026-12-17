import { describe, expect, it } from 'vitest';
import { applyChoices, boxMark, choiceEdits, readChoices } from './choices';

const labels = (text: string) => readChoices(text).map((c) => `${c.shape}:${c.label}${c.value ? `=${c.value}` : ''}`);

describe('고르는 칸의 보기 나누기', () => {
  it('네모 보기: 이름은 다음 보기나 넓은 빈자리 앞까지다', () => {
    expect(labels('□ 서식간소화 □ 우리말 서식  □ 이용방식 개선(디지털 전환 등) □ 기타')).toEqual(['box:서식간소화', 'box:우리말 서식', 'box:이용방식 개선(디지털 전환 등)', 'box:기타']);
    expect(labels('     □ 동의                      □ 동의하지 않음')).toEqual(['box:동의', 'box:동의하지 않음']);
    expect(labels('일 자 : 20   년    월    일            □ 동의함       □ 동의하지 않음')).toEqual(['box:동의함', 'box:동의하지 않음']);
  });

  it('이미 표시된 보기를 읽는다', () => {
    expect(labels('□ 1년  ☑ 3년  □ 5년\n□ 기타(                 )')).toEqual(['box:1년', 'box:3년=☑', 'box:5년', 'box:기타', 'paren:기타']);
    expect(labels('기초[√] 응용[  ]')).toEqual(['bracket:기초=√', 'bracket:응용']);
  });

  it('네모 괄호 보기: 이름은 앞에, 줄이 괄호로 시작하면 뒤에 있다', () => {
    expect(labels('일반[  ], 민감[  ], 보안[  ]')).toEqual(['bracket:일반', 'bracket:민감', 'bracket:보안']);
    expect(labels('기초[  ] 응용[  ] 개발[  ] \n기타(위 3가지에 해당되지 않는 경우)[ ] ')).toEqual(['bracket:기초', 'bracket:응용', 'bracket:개발', 'bracket:기타(위 3가지에 해당되지 않는 경우)']);
    expect(labels(' 공모:  지정공모[  ]  품목공모[  ]')).toEqual(['bracket:지정공모', 'bracket:품목공모']);
    expect(labels('[  ] 신청용 \n[  ] 협약용')).toEqual(['bracket:신청용', 'bracket:협약용']);
  });

  it('둥근 괄호 보기는 공백만 든 것이다', () => {
    expect(labels('소프트웨어개발 (   )\n컨설팅 (    )')).toEqual(['paren:소프트웨어개발', 'paren:컨설팅']);
    expect(labels('착수시점 기준(   )  ')).toEqual(['paren:착수시점 기준']);
    expect(labels('성 명 :          (서명) ()')).toEqual([]);
  });

  it('가린 이름과 서식 번호는 보기가 아니다', () => {
    expect(labels('사무국장 이△△  단체장(회장) 박□□')).toEqual([]);
    expect(labels('[별지 제1호서식] □')).toEqual([]);
  });

  it('고른 자리만 바꾸고, 괄호는 안쪽만 바꾼다', () => {
    expect(applyChoices('□ 동의      □ 동의하지 않음', { 0: '■' })).toBe('■ 동의      □ 동의하지 않음');
    expect(applyChoices('기초[  ] 응용[  ] 개발[  ]', { 1: '√' })).toBe('기초[  ] 응용[√] 개발[  ]');
    expect(applyChoices('착수시점 기준(   )\n종료시점 목표(   )', { 0: ' 3 ', 1: '5' })).toBe('착수시점 기준(3)\n종료시점 목표(5)');
    expect(applyChoices('□ 기타(      )', { 0: '■', 1: '자문(온라인)' })).toBe('■ 기타(자문(온라인))');
  });

  it('표시를 지우면 빈 네모와 빈 괄호로 돌아가고, 바뀌지 않는 보기는 고치지 않는다', () => {
    expect(applyChoices('□ 1년 ☑ 3년', { 0: '☑', 1: '' })).toBe('☑ 1년 □ 3년');
    expect(applyChoices('기초[√]', { 0: '' })).toBe('기초[  ]');
    expect(choiceEdits(readChoices('☐ 가 ☑ 나 ( )'), { 0: '', 1: '☑', 2: '' })).toEqual([]);
  });

  it('문단마다 따로 읽어도 번호만 이으면 이어 붙인 글과 같다', () => {
    const lines = ['□ 1년  □ 기타(    )', '[  ] 신청용', '응용[  ]'];
    const whole = readChoices(lines.join('\n')).map((c) => [c.shape, c.label]);
    expect(lines.flatMap((l) => readChoices(l)).map((c) => [c.shape, c.label])).toEqual(whole);
    expect(choiceEdits(readChoices(lines[1] as string), { 3: '√' }, 3)).toEqual([{ start: 1, end: 3, text: '√' }]);
  });

  it('네모에 쓸 글자: 이미 표시된 글자, 작성요령의 글자, 없으면 null', () => {
    expect(boxMark('□ 1년 ☑ 3년', ['■ 체크'])).toBe('☑');
    expect(boxMark('□ 가 □ 나', ['※ 안내', '(※ 해당되는 분야에 ■ 체크)'])).toBe('■');
    expect(boxMark('□ 가 □ 나', ['해당하는 곳에 ‘√’ 표시'])).toBe('☑');
    expect(boxMark('□ 가 □ 나', ['해당란에 체크(☑)'])).toBe('☑');
    expect(boxMark('□ 가 □ 나', ['■ 작성 안내\n빠짐없이 씁니다'])).toBeNull();
    expect(boxMark('기초[  ]', ['■ 체크'])).toBeNull();
  });
});
