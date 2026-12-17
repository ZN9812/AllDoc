// @vitest-environment node
// 양식 분석(W1): 진짜 코어로 양식 모양의 문서를 만들어 내보냈다 다시 연 뒤, formFacts()(엔진이 읽은 사실)와 analyzeForm()(판단)을 함께 본다.
import { describe, expect, it } from 'vitest';
import type { HwpDocument } from '@rhwp/core';
import type { FormAnalysis, FormField } from '@alldoc/shared';
import { analyzeForm } from '../../forms/analyze';
import { openSample, openTableSample, type TableSampleSpec } from './testing';

/** 새로 만든 표 칸은 높이가 1mm 로 적혀 꾸밈 칸처럼 보이므로, 한컴오피스가 저장한 양식처럼 한 줄 높이(약 6mm)를 적어 둔다. */
const ROW_HEIGHT = 1700;

/** 바깥 표의 자리: 놓인 본문 문단과 그 문단 안 컨트롤 번호(첫 문단에는 구역 설정 컨트롤이 앞에 있다) */
interface TableAt {
  host: number;
  control: number;
}

function findTable(d: HwpDocument): TableAt {
  for (let host = 0; host < d.getParagraphCount(0); host++) {
    for (let control = 0; control < 4; control++) {
      try {
        JSON.parse(d.getTableDimensions(0, host, control));
        return { host, control };
      } catch {
        // 표가 아닌 컨트롤
      }
    }
  }
  throw new Error('표를 찾지 못했다');
}

function setCell(d: HwpDocument, t: TableAt, cell: number, props: Record<string, unknown>): void {
  const w = (JSON.parse(d.getCellProperties(0, t.host, t.control, cell)) as { width: number }).width;
  d.setCellProperties(0, t.host, t.control, cell, JSON.stringify({ width: w, height: ROW_HEIGHT, ...props }));
}

/** 칸 글 전체에 글자 모양을 입힌다(셀 번호는 병합 전 행 × 열 수 + 열). */
function paintCell(d: HwpDocument, t: TableAt, cell: number, props: Record<string, unknown>): void {
  const len = d.getCellParagraphLength(0, t.host, t.control, cell, 0);
  if (len > 0) d.applyCharFormatInCell(0, t.host, t.control, cell, 0, 0, len, JSON.stringify(props));
}

/** 표 하나짜리 양식을 만든다. 칸 높이를 적은 뒤, 내보내기 전에 tweak 를 부른다. */
function openForm(spec: TableSampleSpec, tweak?: (d: HwpDocument, t: TableAt, cols: number) => void) {
  const cols = Math.max(...spec.cells.map((r) => r.length));
  const opened = openTableSample(spec, 'hwp', (d) => {
    const t = findTable(d);
    for (let i = 0; i < spec.cells.length * cols; i++) setCell(d, t, i, {});
    tweak?.(d, t, cols);
  });
  return { ...opened, result: analyzeForm(opened.model.formFacts()) };
}

const byCell = (a: FormAnalysis, row: number, col: number, depth = 1): FormField | undefined =>
  a.fields.find((f) => f.cell?.row === row && f.cell.col === col && f.cell.depth === depth);

describe('양식 분석 — 엔진이 읽는 사실', () => {
  it('코어로 입힌 글자색·기울임과 칸 배경색·병합을 다시 연 문서에서 읽는다', () => {
    const { model } = openForm({ cells: [['이름', 'OO기술'], ['', '']] }, (d, t, cols) => {
      paintCell(d, t, 1, { textColor: '#001aff', italic: true });
      setCell(d, t, 0, { fillType: 'solid', fillColor: '#d8d8d8' });
      d.mergeTableCells(0, t.host, t.control, 1, 0, 1, cols - 1);
    });
    const facts = model.formFacts();
    const example = facts.paragraphs.find((p) => p.text === 'OO기술');
    expect(example?.runs).toEqual([{ start: 0, end: 4, color: '#001aff', italic: true, bold: false }]);
    expect(example?.cell).toMatchObject({ table: 1, row: 1, col: 2, depth: 1 });
    const table = facts.tables[0];
    expect(table).toMatchObject({ number: 1, depth: 1, rows: 2, cols: 2 });
    expect(table?.cells[0]?.fill).toBe('#d8d8d8');
    expect(table?.cells.find((c) => c.row === 1)).toMatchObject({ col: 0, colSpan: 2 });
  });

  it('빈 문단도 문단 칸 번호를 가지며, 요약(summarize)과 같은 번호를 쓴다', () => {
    const { model } = openSample(['첫 줄', '', '셋째 줄']);
    const facts = model.formFacts();
    expect(facts.paragraphs.map((p) => [p.index, p.text])).toEqual([
      [0, '첫 줄'],
      [1, ''],
      [2, '셋째 줄'],
    ]);
    const summary = model.summarize();
    for (const p of summary.paragraphs) expect(facts.paragraphs[p.index]?.text).toBe(p.text);
  });

  it('분석은 문서를 바꾸지 않는다', () => {
    const { model } = openForm({ before: ['□ 일반 현황'], cells: [['성명', ''], ['연락처', '']] });
    const before = JSON.stringify(model.summarize());
    model.formFacts();
    model.formFacts();
    expect(JSON.stringify(model.summarize())).toBe(before);
  });
});

describe('양식 분석 — 채울 곳 네 갈래', () => {
  it('이름이 붙은 빈 칸은 empty, 이름 칸·글이 든 칸은 채울 곳이 아니다', () => {
    const { result } = openForm({ cells: [['성명', '', '연락처', ''], ['주소', '서울시', '비고', '']] });
    expect(result.fields.map((f) => [f.kind, f.label, f.cell?.row, f.cell?.col])).toEqual([
      ['empty', '성명', 1, 2],
      ['empty', '연락처', 1, 4],
      ['empty', '비고', 2, 4],
    ]);
  });

  it('파랑 계열 세 가지(#0000ff·#3366ff·#0070c0)로 쓴 글은 example, 빨강·검정 글은 아니다', () => {
    const { result } = openForm({ cells: [['가', '예시 하나', '나', '예시 둘'], ['다', '예시 셋', '라', '빨간 글']] }, (d, t) => {
      paintCell(d, t, 1, { textColor: '#0000ff' });
      paintCell(d, t, 3, { textColor: '#3366ff' });
      paintCell(d, t, 5, { textColor: '#0070c0' });
      paintCell(d, t, 7, { textColor: '#ff0000' });
    });
    expect(result.fields.map((f) => [f.kind, f.label, f.current])).toEqual([
      ['example', '가', '예시 하나'],
      ['example', '나', '예시 둘'],
      ['example', '다', '예시 셋'],
    ]);
  });

  it('검정 글이라도 예시 모양(00.00, 0000원, ○○, 줄임표)이 대부분이면 example 이다', () => {
    const { result } = openForm({ cells: [['기간', '00.00 ~ 00.00'], ['금액', '0000원'], ['기관', '○○기관'], ['비고', '…'], ['실적', '3건'], ['연도', '2000']] });
    expect(result.fields.map((f) => [f.kind, f.label])).toEqual([
      ['example', '기간'],
      ['example', '금액'],
      ['example', '기관'],
      ['example', '비고'],
    ]);
  });

  it('글머리 기호만 있는 본문 줄은 bullet, 그 앞의 ※ 안내는 작성요령으로 이어 붙는다', () => {
    const { model } = openSample(['1. 문제 인식', '※ 개발 배경과 필요성을 적는다', '◦ ', '  - ', '보통 문장입니다.']);
    const result = analyzeForm(model.formFacts());
    expect(result.fields.map((f) => [f.kind, f.current, f.section, f.paragraphs])).toEqual([
      ['bullet', '◦', '1. 문제 인식', [2]],
      ['bullet', '-', '1. 문제 인식', [3]],
    ]);
    expect(result.guides).toEqual([{ id: 'g1', text: '※ 개발 배경과 필요성을 적는다', paragraphs: [1], section: '1. 문제 인식' }]);
    expect(result.fields.every((f) => f.guides.includes('g1'))).toBe(true);
  });

  it('이름이 사진·이미지를 말하는 빈 칸은 image 다', () => {
    const { result } = openForm({ cells: [['제품 이미지', ''], ['제품명', '']] });
    expect(result.fields.map((f) => [f.kind, f.label])).toEqual([
      ['image', '제품 이미지'],
      ['empty', '제품명'],
    ]);
  });
});

describe('양식 분석 — 표 구조', () => {
  it('병합된 행 이름은 아래 행의 칸에도 붙고, 열 이름과 " · " 로 잇는다', () => {
    const { result } = openForm({ cells: [['구분', '2025년', '2026년'], ['매출', '', ''], ['', '', '']] }, (d, t) => {
      d.mergeTableCells(0, t.host, t.control, 1, 0, 2, 0);
    });
    expect(result.fields.map((f) => [f.label, f.cell?.row, f.cell?.col])).toEqual([
      ['매출 · 2025년', 2, 2],
      ['매출 · 2026년', 2, 3],
      ['매출 · 2025년', 3, 2],
      ['매출 · 2026년', 3, 3],
    ]);
  });

  it('이름 칸 없이 같은 모양으로 되풀이되는 행에는 표·행 번호를 붙인다', () => {
    const { result } = openForm({ cells: [['순번', '추진 내용', '추진 기간'], ['1', '시제품 개발', '00.00 ~ 00.00'], ['…', '', '']] }, (d, t) => {
      paintCell(d, t, 3, { textColor: '#0000ff' });
      paintCell(d, t, 4, { textColor: '#0000ff' });
      paintCell(d, t, 5, { textColor: '#0000ff' });
    });
    expect(result.fields.map((f) => [f.kind, f.label, f.row])).toEqual([
      ['example', '순번', { table: 1, row: 2 }],
      ['example', '추진 내용', { table: 1, row: 2 }],
      ['example', '추진 기간', { table: 1, row: 2 }],
      ['example', '순번', { table: 1, row: 3 }],
      ['empty', '추진 내용', { table: 1, row: 3 }],
      ['empty', '추진 기간', { table: 1, row: 3 }],
    ]);
  });

  it('표 안의 표에 있는 빈 칸도 이름과 함께 찾는다', () => {
    const { result } = openForm({ before: ['□ 신청 내용'], cells: [['세부 내역'], ['']], nested: { at: [1, 0], cells: [['과제명', ''], ['기간', '']] } });
    expect(result.fields.map((f) => [f.kind, f.label, f.cell?.depth])).toEqual([
      ['empty', '과제명', 2],
      ['empty', '기간', 2],
    ]);
    expect(byCell(result, 1, 2, 2)?.section).toBe('□ 신청 내용');
  });

  it('제목 막대 옆 좁은 빈 칸과 간격용 낮은 행은 채울 곳이 아니고, 간격 행 너머의 열 이름은 그대로 찾는다', () => {
    const bar = openForm({ cells: [['', '일반 현황', '']] }, (d, t) => {
      for (const i of [0, 2]) setCell(d, t, i, { width: 800 });
    });
    expect(bar.result.fields).toEqual([]);

    const spacer = openForm({ cells: [['성명', '소속'], ['', ''], ['', '']] }, (d, t) => {
      for (const i of [2, 3]) setCell(d, t, i, { height: 400 });
    });
    expect(spacer.result.fields.map((f) => [f.label, f.cell?.row])).toEqual([
      ['성명', 3],
      ['소속', 3],
    ]);
  });

  it('이름을 찾지 못한 빈 칸은 세지 않는다(지어내지 않는다)', () => {
    const { result } = openForm({ cells: [['', ''], ['', '']] });
    expect(result.fields).toEqual([]);
  });

  it('칸 안의 작성요령이 사진을 넣으라고 하면 그 칸은 image 이고 작성요령이 연결된다', () => {
    const { result } = openForm({ cells: [['구성도', '※ 시스템 구성 사진을 넣는다']] }, (d, t) => {
      d.splitParagraphInCell(0, t.host, t.control, 1, 0, d.getCellParagraphLength(0, t.host, t.control, 1, 0));
    });
    expect(result.guides.map((g) => [g.id, g.text])).toEqual([['g1', '※ 시스템 구성 사진을 넣는다']]);
    expect(result.fields.map((f) => [f.kind, f.label, f.guides])).toEqual([['image', '구성도', ['g1']]]);
  });

  it('목차 표는 통째로 건너뛴다', () => {
    const { result } = openForm({ cells: [['목 차'], ['1. 일반 현황'], [''], ['2. 사업 계획'], ['']] });
    expect(result.fields).toEqual([]);
  });

  it('"목차"가 항목 이름일 뿐인 표는 건너뛰지 않는다(논문 목차를 적는 칸 등)', () => {
    const { result } = openForm({ cells: [['과제명', ''], ['논문 목차', ''], ['연구 기간', '']] });
    expect(result.fields.map((f) => f.label)).toEqual(['과제명', '논문 목차', '연구 기간']);
  });

  it('보통 문서(글과 숫자 표)에서는 채울 곳을 거의 찾지 않는다', () => {
    const { result } = openForm(
      {
        before: ['연간 실적 보고', '올해 매출은 지난해보다 늘었다.'],
        cells: [['연도', '매출', '이익', '비고'], ['2024', '120', '12', ''], ['2025', '150', '15', ''], ['합계', '270', '27', '']],
        after: ['다음 해 계획은 별도 문서로 정리한다.'],
      },
    );
    expect(result.fields).toEqual([]);
    expect(result.rules).toEqual([]);
  });
});

describe('양식 분석 — 규격 읽기', () => {
  it('작성요령 문장에서 쪽수·금액·글자 수 기준을 읽는다', () => {
    const { model } = openSample([
      '※ 본문은 목차(1페이지)를 제외하고 10페이지 이내로 작성',
      '※ 사업비는 20백만원 내외로 작성',
      '※ 요약은 500자 이내로 작성',
      '일반 문장에 적힌 3페이지는 규격이 아니다',
    ]);
    const result = analyzeForm(model.formFacts());
    expect(result.rules.map((r) => [r.id, r.kind, r.limit, r.paragraphs])).toEqual([
      ['r1', 'pages', { max: 10, unit: 'page' }, [0]],
      ['r2', 'amount', { about: 20_000_000, unit: 'won' }, [1]],
      ['r3', 'chars', { max: 500, unit: 'char' }, [2]],
    ]);
  });
});

/** 칸 하나에 여러 문단을 넣는다(첫 문단은 이미 있고, 나머지는 문단 나누기로 늘린다). */
function cellLines(d: HwpDocument, t: TableAt, cell: number, lines: string[]): void {
  lines.forEach((line, q) => {
    if (q > 0) d.splitParagraphInCell(0, t.host, t.control, cell, q - 1, d.getCellParagraphLength(0, t.host, t.control, cell, q - 1));
    if (line) d.insertTextInCell(0, t.host, t.control, cell, q, 0, line);
  });
}

const fieldsOf = (lines: string[]) => analyzeForm(openSample(lines).model.formFacts()).fields;

describe('양식 분석 — 서술형 자리', () => {
  it('제목 줄 바로 아래 이어진 빈 문단은 한 덩어리 서술형 자리이고, 이름은 바로 위 제목이다', () => {
    const fields = fieldsOf(['1. 사업 개요', '', '', '2. 추진 계획', '※ 단계별로 적는다', '']);
    expect(fields.map((f) => [f.kind, f.label, f.paragraphs])).toEqual([
      ['narrative', '1. 사업 개요', [1, 2]],
      ['narrative', '2. 추진 계획', [5]],
    ]);
    expect(fields[1]?.guides).toEqual(['g1']);
  });

  it('쪽을 감싼 큰 칸 안의 제목 아래 빈 문단도 서술형 자리다', () => {
    const { result } = openForm({ cells: [['']] }, (d, t) => cellLines(d, t, 0, ['1. 과제 목표', '', '2. 추진 방법', '', '']));
    expect(result.fields.map((f) => [f.kind, f.label, f.paragraphs.length, f.cell?.depth])).toEqual([
      ['narrative', '1. 과제 목표', 1, 1],
      ['narrative', '2. 추진 방법', 2, 1],
    ]);
  });

  it('보통 문서의 제목 아래 간격용 빈 줄은 서술형 자리가 아니다', () => {
    // 다음에 본문 글이 오는 빈 줄
    expect(fieldsOf(['1. 개요', '', '올해 사업은 예정대로 끝났다.', '2. 결과', '', '매출이 늘었다.'])).toEqual([]);
    // 글로 채워진 목록 끝의 빈 줄
    expect(fieldsOf(['1. 추진 배경', '가. 첫째 배경', '나. 둘째 배경', '다. 셋째 배경', '', '2. 사업 범위', '본문이 이어진다.'])).toEqual([]);
    // 끝에 탭과 쪽 번호가 붙은 목차 줄
    expect(fieldsOf(['1. 일반 현황\t3', '', '2. 사업 계획\t5', ''])).toEqual([]);
  });
});

describe('양식 분석 — 형식 칸과 고르는 칸', () => {
  it('작성 형식만 든 칸은 format 이고 그 글을 current 에 담는다', () => {
    const { result } = openForm({ cells: [['작성일', 'YYYY. MM. DD'], ['참여율', '   %'], ['사업비', '총     천원'], ['주소', '(우      )'], ['참여 기관', '기관명:     (역할:     )']] });
    expect(result.fields.map((f) => [f.kind, f.label, f.current])).toEqual([
      ['format', '작성일', 'YYYY. MM. DD'],
      ['format', '참여율', '%'],
      ['format', '사업비', '총     천원'],
      ['format', '주소', '(우      )'],
      ['format', '참여 기관', '기관명:     (역할:     )'],
    ]);
  });

  it('본문 줄의 형식도 찾고, 문장 속 숫자·단위나 글자를 벌려 쓴 이름은 형식이 아니다', () => {
    const fields = fieldsOf(['연구 기간 :     년   월   일 ~     년   월   일', '참여율은 50% 이상인 기관만 신청한다.', '사업비 총액은 3천만원이다.']);
    expect(fields.map((f) => [f.kind, f.label])).toEqual([['format', '연구 기간']]);
    const { result } = openForm({ cells: [['회     사     명', ''], ['대  표  자', '']] });
    expect(result.fields.map((f) => f.kind)).toEqual(['empty', 'empty']);
  });

  it('고르는 칸·줄("기초[  ] 응용[  ]", □ 여러 개)은 check 다', () => {
    const { result } = openForm({ cells: [['연구 단계', '기초[  ] 응용[  ] 개발[  ]'], ['동의 여부', '□ 동의함 □ 동의하지 않음']] });
    expect(result.fields.map((f) => [f.kind, f.label, f.current])).toEqual([
      ['check', '연구 단계', '기초[  ] 응용[  ] 개발[  ]'],
      ['check', '동의 여부', '□ 동의함 □ 동의하지 않음'],
    ]);
    // 미리 표시해 둔 보기가 섞여도 찾고, 모두 표시된 제목(■)은 고르는 줄이 아니다
    expect(fieldsOf(['보유 기간 : ☑ 3년 □ 5년']).map((f) => f.kind)).toEqual(['check']);
    expect(fieldsOf(['■ 일반 현황 ■ 추진 내용', '사업을 소개한다.'])).toEqual([]);
    // □ 하나로 시작하는 제목은 고르는 줄이 아니다
    expect(fieldsOf(['□ 일반 현황', '사업을 소개한다.'])).toEqual([]);
  });
});

describe('양식 분석 — 여러 단계 머리글과 같은 이름', () => {
  it('여러 단계 머리글은 바깥 단계부터 행 이름·열 이름을 " · " 로 잇는다', () => {
    const { result } = openForm({ cells: [['구분', '1차년도', ''], ['', '인건비', '장비비'], ['정부', '', ''], ['민간', '', '']] }, (d, t) => {
      d.mergeTableCells(0, t.host, t.control, 0, 1, 0, 2);
      d.mergeTableCells(0, t.host, t.control, 0, 0, 1, 0);
    });
    expect(result.fields.map((f) => f.label)).toEqual(['정부 · 1차년도 · 인건비', '정부 · 1차년도 · 장비비', '민간 · 1차년도 · 인건비', '민간 · 1차년도 · 장비비']);
  });

  it('윗행에서 자기 오른쪽 칸을 가리키는 이름은 아래 칸의 열 머리글로 붙이지 않는다', () => {
    const { result } = openForm({ cells: [['본사 주소', '', ''], ['부채 비율', '', ''], ['유동 비율', '', '']] }, (d, t) => d.mergeTableCells(0, t.host, t.control, 0, 0, 0, 1));
    expect(result.fields.map((f) => f.label)).toEqual(['본사 주소', '부채 비율', '부채 비율', '유동 비율', '유동 비율']);
  });

  it('고르는 칸 위의 이름을 그 아래의 다른 칸에 붙이지 않는다', () => {
    const { result } = openForm({ cells: [['신청서', '공개 여부'], ['구분', '공개[  ] 비공개[  ]'], ['사업명', '']] });
    expect(result.fields.map((f) => [f.kind, f.label])).toEqual([
      ['check', '구분 · 공개 여부'],
      ['empty', '사업명'],
    ]);
  });

  it('한 표에서 이름이 같은 칸에는 몇 번째인지(same)를 붙인다', () => {
    const { result } = openForm({ cells: [['핵심어', '', '', ''], ['성명', '', '', '']] });
    expect(result.fields.map((f) => [f.label, f.same])).toEqual([
      ['핵심어', { index: 1, count: 3 }],
      ['핵심어', { index: 2, count: 3 }],
      ['핵심어', { index: 3, count: 3 }],
      ['성명', { index: 1, count: 3 }],
      ['성명', { index: 2, count: 3 }],
      ['성명', { index: 3, count: 3 }],
    ]);
  });
});

describe('양식 분석 — 큰 칸 안의 제목과 안내', () => {
  it('큰 칸 안의 제목을 구역으로 읽고, 법령 서식 표시는 제목이 아니다', () => {
    const { result } = openForm({
      before: ['■ 연구관리 규정 시행규칙 [별지 제1호서식]'],
      cells: [['1. 신청 기관 현황'], ['위와 같이 신청합니다.']],
      nested: { at: [0, 0], cells: [['기관명', ''], ['대표자', '']] },
    });
    expect(result.fields.map((f) => [f.label, f.section])).toEqual([
      ['기관명', '1. 신청 기관 현황'],
      ['대표자', '1. 신청 기관 현황'],
    ]);
    const mark = analyzeForm(openSample(['■ 연구관리 규정 시행규칙 [별지 제1호서식]', '작성일 : YYYY. MM. DD']).model.formFacts());
    expect(mark.fields.map((f) => f.section)).toEqual([undefined]);
  });

  it('끝에 긴 괄호 덧말이 붙은 제목도 큰 제목으로 읽는다', () => {
    const title = '2. 사업화 전략 (해당하는 때에만 작성하며, 과제의 성격에 따라 필요한 항목을 골라 쓸 수 있습니다)';
    const { model } = openSample(['1. 개발 목표', '', title, '1) 시장 현황', '', '2) 투자 계획', '']);
    expect(analyzeForm(model.formFacts()).fields.map((f) => [f.label, f.section])).toEqual([
      ['1. 개발 목표', '1. 개발 목표'],
      ['1) 시장 현황', title],
      ['2) 투자 계획', title],
    ]);
  });

  it('"작성 요령" 제목이 붙은 표와 • 로 시작하는 안내 상자는 작성요령이고 채울 곳이 아니다', () => {
    const titled = openForm({ cells: [['작성 요령'], ['1. 과제명은 공고와 같게 적는다.'], ['2. 금액은 천원 단위로 적는다.']] });
    expect(titled.result.fields).toEqual([]);
    expect(titled.result.guides.map((g) => g.text)).toEqual(['1. 과제명은 공고와 같게 적는다.', '2. 금액은 천원 단위로 적는다.']);

    const box = openForm({ before: ['1. 사업 목적'], cells: [['']], after: ['', ''] }, (d, t) => cellLines(d, t, 0, ['• 사업을 하려는 까닭을 적는다', '• 기대 효과도 함께 적는다']));
    expect(box.result.guides.map((g) => g.text)).toEqual(['• 사업을 하려는 까닭을 적는다', '• 기대 효과도 함께 적는다']);
    expect(box.result.fields.map((f) => [f.kind, f.label, f.guides])).toEqual([['narrative', '1. 사업 목적', ['g1', 'g2']]]);
  });
});

describe('양식 분석 — 좁은 칸과 색칠된 칸', () => {
  it('좁은 칸이 한 행에 줄지어 있는 일정표의 빈 칸도 센다', () => {
    const { result } = openForm({ cells: [['구분', '1월', '2월', '3월'], ['설계', '', '', ''], ['시험', '', '', '']] }, (d, t) => {
      for (const i of [1, 2, 3, 5, 6, 7, 9, 10, 11]) setCell(d, t, i, { width: 1500 });
    });
    expect(result.fields.map((f) => f.label)).toEqual(['설계 · 1월', '설계 · 2월', '설계 · 3월', '시험 · 1월', '시험 · 2월', '시험 · 3월']);
  });

  it('좁고 낮은 꾸밈 격자는 세지 않는다', () => {
    const { result } = openForm({ cells: [['구분', '1월', '2월', '3월'], ['설계', '', '', '']] }, (d, t) => {
      for (const i of [5, 6, 7]) setCell(d, t, i, { width: 1500, height: 400 });
    });
    expect(result.fields).toEqual([]);
  });

  it('배경색이 있는 합계 칸도 행·열 이름이 있고 같은 열에 채울 칸이 있으면 센다', () => {
    const { result } = openForm({ cells: [['구분', '2025년', '2026년'], ['매출', '', ''], ['합계', '', '']] }, (d, t) => {
      for (const i of [7, 8]) setCell(d, t, i, { fillType: 'solid', fillColor: '#e0e0e0' });
    });
    expect(result.fields.map((f) => f.label)).toEqual(['매출 · 2025년', '매출 · 2026년', '합계 · 2025년', '합계 · 2026년']);
  });
});

describe('양식 분석 — 잘못 읽기 막기', () => {
  it('괄호 속 "사진"이나 좁은 칸은 사진 자리가 아니다', () => {
    const { result } = openForm({ cells: [['증빙 제출 여부(사진 자료 포함)', ''], ['현장 사진', '']] }, (d, t) => setCell(d, t, 3, { width: 3000 }));
    expect(result.fields.map((f) => [f.kind, f.label])).toEqual([
      ['empty', '증빙 제출 여부(사진 자료 포함)'],
      ['empty', '현장 사진'],
    ]);
  });
});

/** 본문 문단 하나의 [start, end) 글자에 글자 모양을 입힌다(끝을 빼면 문단 끝까지). */
function paintLine(d: HwpDocument, para: number, props: Record<string, unknown>, start = 0, end?: number): void {
  d.applyCharFormat(0, para, start, end ?? d.getParagraphLength(0, para), JSON.stringify(props));
}
const GRAY = { textColor: '#7f7f7f' };

describe('양식 분석 — 회색 보기 값', () => {
  it('표 칸의 회색 값은 모양과 무관하게 example 이고, 자료 값으로 세지 않아 같은 표의 빈 칸을 지우지 않는다', () => {
    const { result } = openForm({ cells: [['구분', '총사업비', '교부액', '비고'], ['계', '10,000,000', '3,000,000', '']] }, (d, t) => {
      paintCell(d, t, 5, GRAY);
      paintCell(d, t, 6, GRAY);
    });
    expect(result.fields.map((f) => [f.kind, f.label, f.current])).toEqual([
      ['example', '계 · 총사업비', '10,000,000'],
      ['example', '계 · 교부액', '3,000,000'],
      ['empty', '계 · 비고', ''],
    ]);
  });

  it('글씨가 모두 회색인 보통 표와 배경색 있는 회색 이름 칸은 예시로 보지 않는다', () => {
    const plain = openForm({ cells: [['연도', '매출', '비고'], ['2024', '120', '안정'], ['2025', '150', '증가']] }, (d, t) => {
      for (let i = 0; i < 9; i++) paintCell(d, t, i, GRAY);
    });
    expect(plain.result.fields).toEqual([]);

    const filled = openForm({ cells: [['구분', '성명'], ['대표자', '']] }, (d, t) => {
      paintCell(d, t, 2, GRAY);
      setCell(d, t, 2, { fillType: 'solid', fillColor: '#d6d6d6' });
    });
    expect(filled.result.fields.map((f) => [f.kind, f.label])).toEqual([['empty', '대표자 · 성명']]);
  });

  it('숫자 이름 옆의 회색 "사진설명"은 아래 큰 사진 상자의 이름으로 남고, 회색 "○" 하나는 글머리가 아니다', () => {
    const photo = openForm({ cells: [['1', '사진설명'], ['', '']] }, (d, t) => {
      paintCell(d, t, 1, { textColor: '#5d5d5d' });
      d.mergeTableCells(0, t.host, t.control, 1, 0, 1, 1);
      setCell(d, t, 2, { height: 8000 });
    });
    expect(photo.result.fields.map((f) => [f.kind, f.label])).toEqual([['image', '1 사진설명']]);

    const plan = openForm({ cells: [['구분', '1월', '2월', '3월'], ['계획', '○', '', '']] }, (d, t) => {
      for (const i of [1, 2, 3, 5, 6, 7]) setCell(d, t, i, { width: 1500 });
      paintCell(d, t, 5, { textColor: '#bbbbbb' });
    });
    expect(plan.result.fields.map((f) => [f.kind, f.label])).toEqual([
      ['example', '계획 · 1월'],
      ['empty', '계획 · 2월'],
      ['empty', '계획 · 3월'],
    ]);
  });

  it('본문의 "검정 이름·쌍점·글머리 + 회색 값" 줄과 그 뒤에 이어지는 회색 줄은 example 이다', () => {
    const { model } = openSample(['2. 교부신청액 : 금4,000,000원', '○ 시민 안전 의식 고취에 기여', '  ⇒ 행사 장소는 무상으로 빌린다', '3. 사업 기간'], 'hwp', (d) => {
      paintLine(d, 0, GRAY, 11);
      paintLine(d, 1, GRAY, 2);
      paintLine(d, 2, GRAY);
    });
    expect(analyzeForm(model.formFacts()).fields.map((f) => [f.kind, f.paragraphs])).toEqual([
      ['example', [0]],
      ['example', [1]],
      ['example', [2]],
    ]);
  });

  it('모두 회색인 본문 줄, 회색 작성요령 뒤의 회색 덧붙임 줄은 예시가 아니다', () => {
    const { model } = openSample(['2. 교부신청액 : 금4,000,000원', '※ 사업 목적을 설정한다', '서술식이나 개조식으로 적는다'], 'hwp', (d) => {
      for (const p of [0, 1, 2]) paintLine(d, p, GRAY);
    });
    expect(analyzeForm(model.formFacts()).fields).toEqual([]);
  });
});

describe('양식 분석 — 검정 보기 값', () => {
  it('띄워 쓴 동그라미, 가린 글자가 든 칸은 example 이고 그 값은 옆 칸 이름에 섞이지 않는다', () => {
    const { result } = openForm({ cells: [['성 명', '○ ○ ○', '연락처', '010-0000-0000'], ['사업장소', '00구, 00구', '예산과목', '0 0 비']] });
    expect(result.fields.map((f) => [f.kind, f.label])).toEqual([
      ['example', '성명'],
      ['example', '연락처'],
      ['example', '사업장소'],
      ['example', '예산과목'],
    ]);
  });

  it('가린 이름이 둘 이상인 줄, 제목 아래 글머리 뒤 "(예)" 줄은 example 이다', () => {
    const fields = fieldsOf(['담당자 김○○      사무국장 이△△', '□ 주요 변경사항', ' ㅇ (예) 주민등록번호 기재란 삭제', ' ㅇ (예) 한자어를 쉬운 말로 변경']);
    expect(fields.map((f) => [f.kind, f.paragraphs])).toEqual([
      ['example', [0]],
      ['example', [2]],
      ['example', [3]],
    ]);
  });

  it('설명 뒤의 "(예)" 줄, 가린 글자가 든 안내 문장, 가린 글자가 조금 든 이름은 채울 곳이 아니다', () => {
    expect(fieldsOf(['5. 공동수급체는 구성원 점수에 지분율을 곱해 합산한다.', '   (예) (A사 점수×A사 지분율)+(B사 점수×B사 지분율)'])).toEqual([]);
    expect(fieldsOf(['이 연구 결과는 ○○부의 ○○사업으로 수행한 것임을 밝혀야 한다.'])).toEqual([]);
    const { result } = openForm({ cells: [['과제명', 'OO대학교 사업단 홈페이지 구축 사업']] });
    expect(result.fields).toEqual([]);
  });
});

describe('양식 분석 — 작성요령만 든 칸', () => {
  it('이름 옆의 "※ … 기재" 칸은 empty 이고 그 작성요령과 이어진다', () => {
    const { result } = openForm({ cells: [['현행 서식명', '※ 개선 대상 서식의 정확한 명칭 기재'], ['관계법령', '※ 관련 법령·조례 기재']] });
    expect(result.fields.map((f) => [f.kind, f.label, f.current, f.guides])).toEqual([
      ['empty', '현행 서식명', '', ['g1']],
      ['empty', '관계법령', '', ['g2']],
    ]);
  });

  it('표 끝의 전체 너비 참고 줄은 채울 곳이 아니다', () => {
    const { result } = openForm({ cells: [['성명', ''], ['참고 사항', ''], ['※ 해당 사항만 기재', '']] }, (d, t) => {
      d.mergeTableCells(0, t.host, t.control, 1, 0, 1, 1);
      d.mergeTableCells(0, t.host, t.control, 2, 0, 2, 1);
    });
    expect(result.fields.map((f) => [f.kind, f.label])).toEqual([['empty', '성명']]);
  });

  it('"(※ … 체크)" 안내가 함께 든 □ 칸은 고르는 칸이고, 그 안내는 아래 칸 이름에 섞이지 않는다', () => {
    const { result } = openForm({ cells: [['응모과제', ''], ['제목', '']] }, (d, t) => cellLines(d, t, 1, ['□ 서식간소화 □ 우리말 서식 □ 기타', ' (※ 해당되는 분야에 ■ 체크)']));
    expect(result.fields.map((f) => [f.kind, f.label])).toEqual([
      ['check', '응모과제'],
      ['empty', '제목'],
    ]);
    expect(result.guides.map((g) => g.text)).toEqual(['(※ 해당되는 분야에 ■ 체크)']);
  });
});

describe('양식 분석 — 형식 줄', () => {
  it('이어진 "이름 :" 줄, 비워 둔 날짜, 서명 줄, 같은 갈래 제목 앞의 "□ 이름 :" 줄은 format 이다', () => {
    const fields = fieldsOf(['', '생년월일 :', '연 락 처 :', '2026.   00.   00.', '2026.    .    .', '단체명        대표        (서명)', '', '□ 사 업 명 :', '□ 사업개요', '사업을 소개한다.']);
    expect(fields.map((f) => [f.kind, f.label, f.paragraphs])).toEqual([
      ['format', '생년월일', [1]],
      ['format', '연락처', [2]],
      ['format', '', [3]],
      ['format', '', [4]],
      ['format', '단체명 대표', [5]],
      ['format', '사업명', [7]],
    ]);
  });

  it('글·목록을 여는 쌍점 줄과 문장으로 끝나는 쌍점 줄은 형식이 아니다', () => {
    expect(fieldsOf(['신청 방법:', '- 온라인 접수', '- 우편 접수', '', '제출 서류는 다음과 같습니다:', '사업자등록증 사본'])).toEqual([]);
    expect(fieldsOf(['2026. 6. 2. 시행', '대표이사 홍길동 (인)'])).toEqual([]);
  });

  it('표 칸의 "이름 :" 줄 묶음은 형식 칸이지만, 오른쪽 빈 칸의 이름 칸은 그대로 이름이다', () => {
    const slot = openForm({ cells: [['단위 사업명', '']] }, (d, t) => cellLines(d, t, 1, [' -일시(기간)/장소 :        /  ', ' -참여인원 : ', ' -사업내용 :']));
    expect(slot.result.fields.map((f) => [f.kind, f.label, f.paragraphs.length])).toEqual([['format', '단위 사업명', 3]]);
    const label = openForm({ cells: [['', '']] }, (d, t) => cellLines(d, t, 0, ['성명 :', '직위 :']));
    expect(label.result.fields.map((f) => [f.kind, f.label])).toEqual([['empty', '성명 : 직위']]);
  });
});

describe('양식 분석 — 이름에 섞이는 것', () => {
  it('표 제목(전체 너비)과 다른 이름의 보기 값은 행 이름이 있는 칸의 이름에 넣지 않는다', () => {
    const { result } = openForm({ cells: [['공모 신청서', '', '', ''], ['성명', '○ ○ ○', '연락처', '010-0000-0000'], ['이메일', '', '', '']] }, (d, t) => {
      d.mergeTableCells(0, t.host, t.control, 0, 0, 0, 3);
      d.mergeTableCells(0, t.host, t.control, 2, 1, 2, 3);
    });
    expect(result.fields.map((f) => [f.kind, f.label])).toEqual([
      ['example', '성명'],
      ['example', '연락처'],
      ['empty', '이메일'],
    ]);
  });

  it('소계 행의 이름은 그 아래 칸의 열 이름이 아니고, 합쳐진 소계 칸 너머의 열 머리글을 찾는다', () => {
    const { result } = openForm({ cells: [['사업명', '예산과목', '금액', '내역'], ['총계', '', '5,500', ''], ['', '', '1,500', '']] }, (d, t) => {
      paintCell(d, t, 6, GRAY);
      paintCell(d, t, 10, GRAY);
      d.mergeTableCells(0, t.host, t.control, 1, 0, 1, 1);
    });
    expect(result.fields.filter((f) => f.cell?.row === 3).map((f) => f.label)).toEqual(['사업명', '예산과목', '금액', '내역']);
  });

  it('합쳐진 빈 칸 아래의 칸도 자기 열의 머리글을 이름으로 쓴다', () => {
    const { result } = openForm({ cells: [['구분', '지출금액', '지출내역', '지출번호'], ['총계', '', '', ''], ['보조금', '', '', '']] }, (d, t) => {
      d.mergeTableCells(0, t.host, t.control, 1, 2, 1, 3);
    });
    expect(result.fields.filter((f) => f.cell?.row === 3).map((f) => f.label)).toEqual(['보조금 · 지출금액', '보조금 · 지출내역', '보조금 · 지출번호']);
  });

  it('이름과 값이 번갈아 놓인 표에서는 합쳐진 빈 칸 너머의 다른 이름을 가져오지 않는다', () => {
    const { result } = openForm({ cells: [['성명', '', '연락처', ''], ['주소', '', '', ''], ['이메일', '', '', '']] }, (d, t) => {
      d.mergeTableCells(0, t.host, t.control, 1, 1, 1, 3);
    });
    expect(result.fields.filter((f) => f.cell?.row === 3).map((f) => f.label)).toEqual(['이메일', '이메일', '이메일']);
  });

  it('행에 하나뿐인 이름 위에 다른 머리글이 없으면 그 이름을 아래 칸에도 쓴다(빈 칸을 잃지 않는다)', () => {
    const { result } = openForm({ cells: [['사업명', ''], ['', '']] });
    expect(result.fields.filter((f) => f.cell?.row === 2).map((f) => f.label)).toEqual(['사업명']);
  });

  it('쌍점이 있는 보기 줄은 쌍점 앞, 서명 줄은 서명 표시 앞의 글이 이름이다', () => {
    const { model } = openSample(['2. 교부신청액 : 금4,000,000원', '성    명            (인)'], 'hwp', (d) => paintLine(d, 0, GRAY, 11));
    expect(analyzeForm(model.formFacts()).fields.map((f) => [f.kind, f.label])).toEqual([
      ['example', '교부신청액'],
      ['format', '성명'],
    ]);
  });

  it('제목 줄 뒤에 붙은 "※ 반드시 1매(Page)로 작성"을 쪽수 규격으로 읽는다', () => {
    const { model } = openSample(['□ 사업개요(총괄)          ※ 반드시 1매(Page)로 작성', '']);
    expect(analyzeForm(model.formFacts()).rules.map((r) => [r.kind, r.limit, r.text])).toEqual([['pages', { max: 1, unit: 'page' }, '※ 반드시 1매(Page)로 작성']]);
  });
});
