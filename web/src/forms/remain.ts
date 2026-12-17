// 채우다 만 양식을 다시 분석할 때 쓴다. 많이 채운 표는 "이미 채운 자료 표"로 보여서(analyze.ts) 남은 빈 칸이 목록에서 빠지고, 채운 값이 이름에 섞인다.
// 그래서 처음 연 원본의 분석 결과를 기준으로, 원본의 채울 곳 가운데 지금 문서에서 글이 그대로인 곳을 "아직 안 채운 곳"으로 이어 쓴다.
//
// 원본과 지금 문서를 맞추는 법(추측하지 않는다. 글이 같은 것만 짝짓고, 짝이 없으면 지금 문서의 분석만 쓴다):
// - 문단 목록(본문, 표 칸)은 글과 놓인 표의 열 수가 같은 문단을 순서대로 짝짓는다(가장 긴 공통 부분).
// - 짝지은 문단에 놓인 표끼리, 행은 "칸 나눔이 같고 채울 곳이 아닌 칸의 글이 같은" 행을 순서대로 짝짓는다(행을 더하거나 지운 표도 된다).
// - 머리말·글상자 같은 영역 안의 채울 곳은 맞추지 않는다(지금 문서의 분석을 그대로 쓴다).
import type { FormAnalysis, FormField } from '@alldoc/shared';
import type { FormFacts, FormTable, FormTableCell } from './facts';
import { squash } from './text';

/** 문서 하나를 읽은 사실과 그 분석 결과 */
export interface Analyzed {
  facts: FormFacts;
  analysis: FormAnalysis;
}

/** 이보다 긴 두 목록은 맞추지 않는다(칸 수가 곱으로 늘어 느려진다) */
const MAX_PRODUCT = 25_000_000;

/** a 와 b 에서 same 인 것을 순서대로 짝지은 가장 긴 공통 부분. 앞뒤의 같은 부분은 먼저 덜어 낸다. */
export function pairUp(n: number, m: number, same: (i: number, j: number) => boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let start = 0;
  while (start < n && start < m && same(start, start)) out.push([start, start++]);
  let endA = n;
  let endB = m;
  const tail: Array<[number, number]> = [];
  while (endA > start && endB > start && same(endA - 1, endB - 1)) tail.push([--endA, --endB]);
  const h = endA - start;
  const w = endB - start;
  if (h > 0 && w > 0 && h * w <= MAX_PRODUCT) {
    const best = new Uint32Array((h + 1) * (w + 1));
    const at = (i: number, j: number): number => best[i * (w + 1) + j] as number;
    for (let i = h - 1; i >= 0; i--) {
      for (let j = w - 1; j >= 0; j--) best[i * (w + 1) + j] = same(start + i, start + j) ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
    for (let i = 0, j = 0; i < h && j < w; ) {
      if (same(start + i, start + j)) out.push([start + i++, start + j++]);
      else if (at(i + 1, j) >= at(i, j + 1)) i++;
      else j++;
    }
  }
  return [...out, ...tail.reverse()];
}

const cellKey = (c: { table: number; row: number; col: number }): string => `${c.table}:${c.row}:${c.col}`;

/** 원본(base)의 채울 곳 가운데 아직 그대로인 곳을 지금 문서(now)의 분석에 이어 붙인다. */
export function keepRemaining(base: Analyzed, now: Analyzed): FormAnalysis {
  const bp = base.facts.paragraphs;
  const np = now.facts.paragraphs;
  const bTables = new Map(base.facts.tables.map((t) => [t.number, t]));
  const nTables = new Map(now.facts.tables.map((t) => [t.number, t]));
  const bText = bp.map((p) => squash(p.text));
  const nText = np.map((p) => squash(p.text));
  const fieldAt = new Set(base.analysis.fields.flatMap((f) => f.paragraphs));

  /** 원본 문단 칸 → 지금 문단 칸(글이 같은 것만) */
  const moved = new Map<number, number>();
  /** 짝지은 표 칸: 지금 칸의 첫 문단이 든 칸 → 원본 칸 */
  const cellPairs: Array<[FormTableCell, FormTableCell]> = [];

  const pairList = (a: readonly number[], b: readonly number[]): void => {
    const cols = (list: readonly number[] | undefined, tables: Map<number, FormTable>): string => (list ?? []).map((n) => tables.get(n)?.cols).join();
    const same = (i: number, j: number): boolean => {
      const x = a[i] as number;
      const y = b[j] as number;
      return bText[x] === nText[y] && cols(bp[x]?.tables, bTables) === cols(np[y]?.tables, nTables);
    };
    for (const [i, j] of pairUp(a.length, b.length, same)) {
      const x = a[i] as number;
      const y = b[j] as number;
      moved.set(x, y);
      bp[x]?.tables.forEach((n, k) => {
        const s = bTables.get(n);
        const t = nTables.get(np[y]?.tables[k] ?? -1);
        if (s && t) pairTable(s, t);
      });
    }
  };

  const rowsOf = (t: FormTable): FormTableCell[][] => {
    const rows: FormTableCell[][] = Array.from({ length: t.rows }, () => []);
    for (const c of t.cells) rows[c.row]?.push(c);
    return rows;
  };
  const pairTable = (s: FormTable, t: FormTable): void => {
    const a = rowsOf(s);
    const b = rowsOf(t);
    const same = (i: number, j: number): boolean => {
      const x = a[i] as FormTableCell[];
      const y = b[j] as FormTableCell[];
      return (
        x.length === y.length &&
        x.every((c, k) => {
          const d = y[k] as FormTableCell;
          if (c.col !== d.col || c.colSpan !== d.colSpan) return false;
          // 채울 곳이 든 칸과 안쪽 표가 든 칸은 글이 달라도 된다(안에서 다시 맞춘다).
          if (c.paragraphs.some((p) => fieldAt.has(p) || (bp[p]?.tables.length ?? 0) > 0)) return true;
          return c.paragraphs.length === d.paragraphs.length && c.paragraphs.every((p, q) => bText[p] === nText[d.paragraphs[q] as number]);
        })
      );
    };
    for (const [i, j] of pairUp(a.length, b.length, same)) {
      (a[i] as FormTableCell[]).forEach((c, k) => {
        const d = (b[j] as FormTableCell[])[k] as FormTableCell;
        cellPairs.push([c, d]);
        pairList(c.paragraphs, d.paragraphs);
      });
    }
  };

  const body = (ps: FormFacts['paragraphs']): number[] => ps.flatMap((p) => (p.place === 'body' ? [p.index] : []));
  pairList(body(bp), body(np));

  // 한 칸에 채울 곳이 하나면 칸의 글이 모두 그대로여야 아직 안 채운 것이다(작성요령 뒤에 글을 더한 칸을 빈 칸으로 보지 않으려고).
  const fieldsIn = new Map<string, number>();
  for (const f of base.analysis.fields) if (f.cell) fieldsIn.set(cellKey(f.cell), (fieldsIn.get(cellKey(f.cell)) ?? 0) + 1);
  const pairOf = new Map<number, [FormTableCell, FormTableCell]>();
  for (const pair of cellPairs) for (const p of pair[0].paragraphs) pairOf.set(p, pair);

  const guideOf = (id: string): string | undefined => {
    const first = base.analysis.guides.find((g) => g.id === id)?.paragraphs[0];
    const to = first === undefined ? undefined : moved.get(first);
    return to === undefined ? undefined : now.analysis.guides.find((g) => g.paragraphs.includes(to))?.id;
  };

  const kept: FormField[] = [];
  /** 원본의 채울 곳이었는데 글이 바뀐 자리의 지금 문단(채운 값이 예시·형식처럼 보여도 다시 세지 않는다) */
  const done = new Set<number>();
  for (const f of base.analysis.fields) {
    const pair = pairOf.get(f.paragraphs[0] as number);
    const to = f.paragraphs.map((p) => moved.get(p));
    const alone = f.cell !== undefined && fieldsIn.get(cellKey(f.cell)) === 1;
    const whole = !alone || (pair !== undefined && pair[0].paragraphs.length === pair[1].paragraphs.length && pair[0].paragraphs.every((p) => moved.has(p)));
    if (!whole || to.some((p) => p === undefined)) {
      if (alone && pair) for (const p of pair[1].paragraphs) done.add(p);
      continue;
    }
    const paragraphs = to as number[];
    const { row: _row, cell: _cell, cellGuides: _guides, ...rest } = f;
    const cell = np[paragraphs[0] as number]?.cell;
    const cellGuides = (f.cellGuides ?? []).flatMap((p) => moved.get(p) ?? []);
    kept.push({
      ...rest,
      paragraphs,
      guides: f.guides.flatMap((g) => guideOf(g) ?? []),
      ...(cell ? { cell } : {}),
      ...(cellGuides.length > 0 ? { cellGuides } : {}),
      ...(f.row && cell ? { row: { table: cell.table, row: cell.row } } : {}),
      origin: f.id,
    });
  }

  const taken = new Set(kept.flatMap((f) => f.paragraphs));
  const fresh = now.analysis.fields.filter((f) => !f.paragraphs.some((p) => taken.has(p)) && !((f.kind === 'example' || f.kind === 'format' || f.kind === 'check') && f.paragraphs.some((p) => done.has(p))));
  const fields = [...kept, ...fresh].sort((x, y) => (x.paragraphs[0] as number) - (y.paragraphs[0] as number)).map((f, i) => ({ ...f, id: `f${i + 1}` }));
  return { ...now.analysis, fields };
}
