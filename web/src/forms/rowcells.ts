// 행을 넣은 뒤 새 행의 칸 목록(RowCell)을 만든다. 편집기 연결부(HwpEngine)와 시험이 함께 쓰는 순수 함수다.
import type { FormFacts } from './facts';
import type { RowCell } from './fill';

/**
 * 새로 읽은 양식 사실에서 표 table 의 row 행(1부터, 새 행의 번호)에서 시작하는 칸마다 첫 문단 번호와 칸 위치를 낸다.
 * 칸 위치는 양식 분석이 채울 곳의 cell 로 쓰는 값(그 칸 첫 문단의 cell)과 같다. 칸에 문단이 없거나 칸 위치를 읽지 못한 칸(글상자 안의 표)은 뺀다.
 */
export function newRowCells(facts: FormFacts, table: number, row: number): RowCell[] {
  const t = facts.tables.find((x) => x.number === table);
  if (!t) return [];
  const byIndex = new Map(facts.paragraphs.map((p) => [p.index, p]));
  const out: RowCell[] = [];
  for (const c of t.cells) {
    if (c.row !== row - 1) continue;
    const paragraph = c.paragraphs[0];
    const cell = paragraph === undefined ? undefined : byIndex.get(paragraph)?.cell;
    if (paragraph !== undefined && cell) out.push({ paragraph, cell });
  }
  return out;
}
