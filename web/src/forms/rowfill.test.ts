// @vitest-environment node
// 이미 채운 표에 행을 넣어도 새 행의 칸이 양식 목록에 채울 곳으로 나온다(W2 셋째 묶음). 진짜 코어로 문서를 만들어 확인한다.
// 다른 행을 채운 표는 새 분석이 "이미 채워진 자료 표"로 보아 새 빈 칸을 채울 곳으로 내지 않으므로, 기준 행의 채울 곳을 본뜨는 처리가 필요하다.
import { describe, expect, it } from 'vitest';
import type { FormField } from '@alldoc/shared';
import { HwpModel } from '../engines/hwp/model';
import { openNestedTableSample, openTableSample } from '../engines/hwp/testing';
import { analyzeForm } from './analyze';
import { rebaseAfterRowAdd, rebaseAnalysis, type FieldFill, type RowAddResult } from './fill';
import { newRowCells } from './rowcells';

const fillOf = (field: FormField, text: string): FieldFill => ({ field, text, removeGuide: false });
const textOf = (model: HwpModel, index: number): string | undefined => model.formFacts().paragraphs.find((p) => p.index === index)?.text;

/** 되풀이 칸을 모두 채우고 마지막 되풀이 행 아래에 행을 넣은 뒤, 화면과 같은 방식으로 목록을 잇는다. */
function fillThenAdd(model: HwpModel, table: number) {
  let analysis = analyzeForm(model.formFacts());
  const repeated = analysis.fields.filter((f) => f.row?.table === table && f.cell && f.kind === 'empty');
  expect(repeated.length).toBeGreaterThanOrEqual(4);
  const filled = model.fillForm(repeated.map((f, i) => fillOf(f, `값${i}`)));
  if (!filled.ok) throw new Error(filled.message);
  expect(filled.results.every((r) => r.ok)).toBe(true);
  analysis = rebaseAnalysis(analysis, filled.shifts);
  const last = Math.max(...repeated.map((f) => f.row!.row));
  const added: RowAddResult = model.addRow({ table, row: last });
  if (!added.ok) throw new Error(added.message);
  const facts = model.formFacts();
  const inRow = new Set(added.paragraphs);
  const fresh = analyzeForm(facts).fields.filter((f) => f.paragraphs.every((p) => inRow.has(p)));
  const cells = newRowCells(facts, table, added.row);
  const next = rebaseAfterRowAdd(analysis, { table, row: added.row, shifts: added.shifts, fields: fresh, cells });
  return { added, fresh, cells, next, repeated, last };
}

describe('채운 표에 행을 넣어도 새 행의 칸이 채울 곳으로 나온다', () => {
  it('본문 표: 새 행의 모든 칸이 채울 곳으로 있고, 글을 넣으면 문서의 새 칸에 들어간다', () => {
    // 코어로 새로 만든 표는 칸 높이가 최소값이라 간격용 칸으로 읽히므로, 한컴오피스에서 저장한 표처럼 높이를 준다.
    const { model } = openTableSample({ before: ['□ 참여 인력'], cells: [['성명', '소속', '역할'], ['', '', ''], ['', '', ''], ['', '', '']] }, 'hwp', (d) => {
      for (let host = 0; host < d.getParagraphCount(0); host++) {
        try {
          JSON.parse(d.getTableDimensions(0, host, 0));
        } catch {
          continue;
        }
        for (let cell = 0; cell < 12; cell++) {
          const w = (JSON.parse(d.getCellProperties(0, host, 0, cell)) as { width: number }).width;
          d.setCellProperties(0, host, 0, cell, JSON.stringify({ width: w, height: 1700 }));
        }
        break;
      }
    });
    const { added, cells, next, last } = fillThenAdd(model, 1);
    expect(cells).toHaveLength(3);
    const row = next.fields.filter((f) => f.row?.table === 1 && f.row.row === added.row);
    expect(row.map((f) => f.paragraphs[0])).toEqual(added.paragraphs);
    expect(row.map((f) => f.label)).toEqual(next.fields.filter((f) => f.row?.row === last).map((f) => f.label));
    expect(new Set(next.fields.map((f) => f.id)).size).toBe(next.fields.length);
    const r = model.fillForm(row.map((f, i) => fillOf(f, `새${i}`)));
    expect(r.ok && r.results.every((x) => x.ok)).toBe(true);
    expect(added.paragraphs.map((p) => textOf(model, p))).toEqual(['새0', '새1', '새2']);
  });

  it('표 안의 표: 같은 방식으로 새 행의 칸이 나오고 글이 들어간다', () => {
    const { model } = openNestedTableSample({ before: ['□ 참여 인력'], cells: [['구분', '내용'], ['인력', ''], ['비고', '없음']], at: [1, 1], inner: [['성명', '소속', '역할'], ['', '', ''], ['', '', ''], ['', '', '']] });
    const inner = analyzeForm(model.formFacts()).fields.find((f) => f.row && f.cell?.depth === 2);
    expect(inner).toBeDefined();
    const { added, next } = fillThenAdd(model, inner!.row!.table);
    const row = next.fields.filter((f) => f.row?.table === inner!.row!.table && f.row.row === added.row);
    expect(row.map((f) => f.paragraphs[0])).toEqual(added.paragraphs);
    const r = model.fillForm(row.map((f, i) => fillOf(f, `안${i}`)));
    expect(r.ok && r.results.every((x) => x.ok)).toBe(true);
    expect(added.paragraphs.map((p) => textOf(model, p))).toEqual(['안0', '안1', '안2']);
  });
});
