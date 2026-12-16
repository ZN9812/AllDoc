// 양식 분석(docs/WORKFLOW.md W1): 엔진이 읽어 준 사실(FormFacts)만 보고 채울 곳·작성요령·규격을 찾는다. 문서를 바꾸지 않고, AI 도 부르지 않는다.
//
// 판단 규칙(특정 양식의 제목·문장·표 번호에 맞춘 규칙은 두지 않는다):
// - 작성요령: ※·☞ 로 시작하는 문단. 그 바로 뒤에 같은 칸(또는 본문)에 이어지는 색 글씨 문단(*, - 로 시작하는 덧붙임 줄 등)은 같은 작성요령에 붙인다.
//   색 글씨이고 * 로 시작하는 문단도 작성요령이다. 파란 글씨라도 ※ 로 시작하면 예시가 아니라 작성요령이다.
// - 예시 글: 표 칸에서는 글자의 절반 이상이 파랑 계열이거나, 예시 모양(OO, ○○, 00.00, 0000원, 20XX)이 글의 40% 이상인 문단.
//   본문에서는 파랑 계열이면서 기울임이거나 예시 모양이 든 문단만(본문의 파란 제목을 예시로 보지 않으려고). "이곳에 … 넣으세요" 같은 자리 표시 문구도 예시다.
// - 채울 곳 네 갈래:
//   example 예시 글이 든 칸(또는 본문 줄) · bullet 글머리 기호만 있는 줄(" ◦ ", "  - ") ·
//   image 그림 자리(그 칸의 이름이나 칸 안 작성요령이 사진·이미지·그림을 넣으라고 하는 빈 칸, 그림을 넣으라는 자리 표시 문구) · empty 이름이 붙은 빈 칸.
// - 채울 곳으로 세지 않는 것: 항목 이름 칸(검정 글씨의 짧은 글, 배경색이 있는 칸), 글이 이미 든 칸, 그림·양식 개체가 이미 든 칸, 배경색이 있는 빈 칸,
//   이름(행·열)을 찾지 못한 빈 칸(제목 막대 옆 빈 칸 등. 한 칸짜리 표는 예외), 아주 좁거나 낮은 빈 칸(간격용), 목차·차례 표 전체(작성 뒤 지우고 내는 쪽).
// - 이름: 같은 행에서 왼쪽으로 가장 가까운 이름 칸(행 이름)과 같은 열에서 위로 가장 가까운 이름 칸(열 이름)을 " · " 로 잇는다.
//   가는 길의 채울 곳 후보와 간격용 빈 칸(좁거나 낮은 칸)은 건너뛰고, 자료 값 칸이나 그 밖의 칸(배경색이 있는 빈 칸 등)을 만나면 멈춘다. 없으면 빈 글.
// - 큰 제목(section): 본문 문단이나 한 행짜리 표(제목 막대)의 칸에 든 "1. …", "□ …", "Ⅱ. …" 모양의 짧은 글.
// - 작성요령과 채울 곳의 연결: 칸 안(칸 안에 놓인 안내 표 포함)의 작성요령, 그리고 본문이나 안내 상자(작성요령만 든 표)에 있던 바로 앞의 작성요령
//   (다음 큰 제목이나 다음 안내가 나올 때까지).
// - 되풀이 행: 이름 칸이 없고 칸 모양이 같은 행이 둘 이상 이어지면, 그 행의 칸에 표 번호와 행 번호를 붙인다.
import type { FormAnalysis, FormField, FormFieldKind, FormGuide, FormRule } from '@alldoc/shared';
import type { FormFacts, FormParagraph, FormTable, FormTableCell } from './facts';
import { readRules, type RuleSource } from './rules';
import {
  cleanLabel,
  colorShare,
  GUIDE_CONTINUE,
  GUIDE_START,
  IMAGE_WORDS,
  INSERT_WORDS,
  isBlue,
  isBulletOnly,
  isColored,
  isHeadingText,
  isPlaceholderPhrase,
  placeholderShare,
  squash,
} from './text';

type Role = 'empty' | 'host' | 'guide' | 'example' | 'bullet' | 'heading' | 'input' | 'text';

/** 간격·꾸밈용으로 보는 빈 칸의 크기(HWPUNIT, 1mm ≈ 283): 너비 약 9mm, 높이 약 4mm 미만. 글 두세 글자, 한 줄이 들어가지 않는 칸이다. */
const NARROW_CELL = 2500;
const LOW_CELL = 1200;
/** 항목 이름으로 보는 글의 최대 길이 */
const MAX_LABEL = 60;
/** 목차·차례 표를 알아보는 글(그 표의 첫 행 전체를 덮는 제목에 든다) */
const TOC_WORDS = /(목\s*차|차\s*례|contents)/iu;
/** 숫자·기호뿐인 글(표의 자료 값이지 항목 이름이 아니다) */
const NUMERIC = /^[\d\s.,:;%~\-+()/·]+$/u;

interface CellInfo {
  table: FormTable;
  cell: FormTableCell;
  paras: FormParagraph[];
  /** 채울 곳 후보의 갈래(아니면 null) */
  kind: FormFieldKind | null;
  /** 항목 이름 칸인가 */
  label: boolean;
  /** 자료 값이 든 칸인가(이름도 채울 곳도 아닌 글) */
  data: boolean;
  /** 아무것도 없는 좁거나 낮은 칸(간격·꾸밈용). 이름을 찾아갈 때 건너뛴다. */
  spacer: boolean;
  /** 이 칸의 글(이름으로 쓸 때) */
  text: string;
}

const isWhite = (fill: string | undefined): boolean => fill === undefined || fill === '#ffffff';

/** 문단이 든 곳(같은 칸·같은 글상자·본문). 작성요령의 덧붙임 줄을 같은 곳에서만 잇는 데 쓴다. */
const containerOf = (p: FormParagraph): string =>
  p.cell ? `c${p.cell.table}:${p.cell.row}:${p.cell.col}` : p.area ? `a${p.area.kind}:${p.area.number ?? 0}:${p.area.of ?? ''}` : 'body';

/** 예시 글인가(채울 자리에 든 보기) */
function isExample(p: FormParagraph): boolean {
  if (isPlaceholderPhrase(p.text)) return true;
  const blue = colorShare(p, (r) => isBlue(r.color));
  if (p.place === 'body') {
    const italic = colorShare(p, (r) => r.italic);
    return blue >= 0.5 && (italic >= 0.5 || placeholderShare(p.text) > 0);
  }
  return blue >= 0.5 || placeholderShare(p.text) >= 0.4;
}

/** 누름틀 수를 뺀 개체 수(누름틀은 채울 자리라서 "이미 든 개체"로 세지 않는다) */
const otherObjects = (p: FormParagraph): number => Math.max(0, p.objects - (p.inputs?.length ?? 0));

/** 그림을 넣으라는 글인가 */
const asksImage = (s: string): boolean => IMAGE_WORDS.test(s) && INSERT_WORDS.test(s);

export function analyzeForm(facts: FormFacts): FormAnalysis {
  const paras = facts.paragraphs;
  const byIndex = new Map<number, FormParagraph>(paras.map((p) => [p.index, p]));
  const tables = new Map<number, FormTable>(facts.tables.map((t) => [t.number, t]));
  const parasOf = (list: number[]): FormParagraph[] => list.flatMap((i) => (byIndex.has(i) ? [byIndex.get(i) as FormParagraph] : []));

  // 문단 → 그 문단이 바로 든 표 칸
  const cellOfPara = new Map<number, { table: FormTable; cell: FormTableCell }>();
  for (const t of facts.tables) for (const c of t.cells) for (const i of c.paragraphs) cellOfPara.set(i, { table: t, cell: c });
  const singleRow = (p: FormParagraph): boolean => cellOfPara.get(p.index)?.table.rows === 1;

  // ① 문단의 역할(작성요령의 덧붙임 줄은 ②에서)
  const role = new Map<number, Role>();
  for (const p of paras) {
    const t = p.text.trim();
    const inputs = p.inputs ?? [];
    let r: Role;
    if (p.place === 'area' && p.area?.kind !== 'textbox') r = t === '' ? 'empty' : GUIDE_START.test(t) ? 'guide' : 'text';
    else if (inputs.some((x) => x.value === '')) r = 'input';
    else if (inputs.some((x) => x.value !== '' && x.value === x.guide)) r = 'example'; // 안내 문구가 값으로 남아 있는 누름틀
    else if (t === '') r = p.pictures + otherObjects(p) + p.tables.length > 0 ? 'host' : 'empty';
    else if (GUIDE_START.test(t)) r = 'guide';
    else if (isBulletOnly(t)) r = 'bullet';
    else if (isExample(p)) r = 'example';
    else if ((p.place === 'body' || singleRow(p)) && isHeadingText(t) && colorShare(p, (x) => isBlue(x.color)) < 0.5) r = 'heading';
    else r = 'text';
    role.set(p.index, r);
  }
  const roleOf = (p: FormParagraph): Role => role.get(p.index) as Role;

  // ② 작성요령 묶기: ※ 로 시작하는 문단마다 새 작성요령. 같은 곳에서 바로 뒤에 이어지는 색 글씨 문단은 덧붙인다.
  //    누름틀의 안내 문구(비어 있을 때 보이는 글)도 그 칸의 작성요령으로 둔다.
  const guideOf = new Map<number, number[]>(); // 문단 → 작성요령 순번들
  const guideTexts: Array<{ paragraphs: number[]; lines: string[] }> = [];
  const addGuide = (index: number, line: string): number => {
    const g = guideTexts.push({ paragraphs: [index], lines: [line] }) - 1;
    guideOf.set(index, [...(guideOf.get(index) ?? []), g]);
    return g;
  };
  let prev = null as { container: string; guide: number | null } | null;
  for (const p of paras) {
    const r = roleOf(p);
    for (const x of p.inputs ?? []) if (x.guide.trim() !== '' && (r === 'input' || r === 'example')) addGuide(p.index, x.guide.trim());
    if (r === 'empty' || r === 'host' || r === 'input') continue;
    const container = containerOf(p);
    const colored = colorShare(p, (x) => isColored(x.color)) >= 0.5;
    const last: { container: string; guide: number | null } | null = prev;
    let g: number | null = null;
    if (r === 'guide') {
      g = addGuide(p.index, p.text.trim());
    } else if (colored && last !== null && last.container === container && last.guide !== null && (r === 'text' || r === 'bullet' || r === 'example') && GUIDE_CONTINUE.test(p.text)) {
      g = last.guide;
      const entry = guideTexts[g] as { paragraphs: number[]; lines: string[] };
      entry.paragraphs.push(p.index);
      entry.lines.push(p.text.trim());
      guideOf.set(p.index, [g]);
      role.set(p.index, 'guide');
    } else if (colored && r === 'text' && /^\s*[*＊]/u.test(p.text)) {
      g = addGuide(p.index, p.text.trim());
      role.set(p.index, 'guide');
    }
    prev = { container, guide: g };
  }

  // ③ 표: 지우고 낼 표(목차·차례), 안내만 든 표
  const excluded = new Set<number>();
  const guideOnly = new Set<number>();
  const allParasOf = (t: FormTable): FormParagraph[] =>
    t.cells.flatMap((c) => parasOf(c.paragraphs).flatMap((p) => [p, ...p.tables.flatMap((n) => (tables.has(n) ? allParasOf(tables.get(n) as FormTable) : []))]));
  for (const t of facts.tables) {
    // 첫 행 전체를 덮는 제목에 "목차"가 있을 때만. 항목 이름에 든 "논문 목차" 같은 칸 때문에 표 전체를 빼지 않는다.
    const title = t.cells.find((c) => c.row === 0 && c.col === 0 && c.colSpan >= t.cols);
    const own = title ? squash(parasOf(title.paragraphs).map((p) => p.text).join(' ')) : '';
    if (own.length > 0 && own.length <= 50 && TOC_WORDS.test(own)) excluded.add(t.number);
    const all = allParasOf(t);
    if (all.some((p) => roleOf(p) === 'guide') && all.every((p) => ['guide', 'empty', 'host'].includes(roleOf(p)) && p.pictures === 0 && otherObjects(p) === 0)) guideOnly.add(t.number);
  }
  // 지우고 낼 표 안의 표도 뺀다(바깥 표가 번호가 앞선다).
  for (const t of facts.tables) {
    const outer = cellOfPara.get(t.paragraph);
    if (outer && excluded.has(outer.table.number)) excluded.add(t.number);
  }

  // ④ 칸의 쓰임: 채울 곳 후보, 항목 이름, 자료 값
  const cellInfo = new Map<FormTableCell, CellInfo>();
  for (const t of facts.tables) {
    for (const c of t.cells) {
      const ps = parasOf(c.paragraphs);
      const has = (r: Role): boolean => ps.some((p) => roleOf(p) === r);
      const texts = ps.filter((p) => roleOf(p) === 'text' || roleOf(p) === 'heading');
      const nestedContent = ps.some((p) => p.tables.some((n) => !guideOnly.has(n)));
      const pictures = ps.reduce((n, p) => n + p.pictures, 0);
      const objects = ps.reduce((n, p) => n + otherObjects(p), 0);
      const tiny = (c.width !== undefined && c.width < NARROW_CELL) || (c.height !== undefined && c.height < LOW_CELL);
      let kind: FormFieldKind | null = null;
      if (!excluded.has(t.number)) {
        // 검정 글(자료·설명)과 섞인 색 글씨는 강조일 뿐 예시로 보지 않는다(글이 이미 든 칸이다). 누름틀은 그래도 채울 곳이다.
        if (has('input')) kind = has('example') ? 'example' : 'empty';
        else if (has('example') && texts.length === 0) kind = 'example';
        else if (texts.length === 0 && !nestedContent && pictures === 0 && objects === 0 && isWhite(c.fill) && !tiny) {
          if (has('bullet')) kind = 'bullet';
          else if (has('empty') || has('host')) kind = 'empty';
        }
      }
      const spacer = tiny && ps.every((p) => p.text.trim() === '' && p.tables.length === 0) && pictures === 0 && objects === 0;
      cellInfo.set(c, { table: t, cell: c, paras: ps, kind, label: false, data: false, spacer, text: texts.map((p) => p.text).join(' ') });
    }
  }
  // 항목 이름 칸: 짧은 글(숫자뿐인 글·제목 제외)이 든 칸 중 배경색이 있거나, 첫 행·첫 열이거나, ":" 로 끝나거나, 바로 오른쪽·바로 아래 칸이 채울 곳 후보인 칸.
  // 그 밖의 글 칸은 자료 값이다.
  for (const info of cellInfo.values()) {
    const { table: t, cell: c } = info;
    const plain = squash(info.text);
    if (plain === '' || info.kind !== null) continue;
    const heading = info.paras.some((p) => roleOf(p) === 'heading');
    const nested = info.paras.some((p) => p.tables.some((n) => !guideOnly.has(n)));
    const right = t.cells.find((x) => x.row === c.row && x.col === c.col + c.colSpan);
    const below = t.cells.find((x) => x.col === c.col && x.row === c.row + c.rowSpan);
    const candidateNext = [right, below].some((x) => x !== undefined && cellInfo.get(x)?.kind !== null);
    const labelLike = !heading && !nested && plain.length <= MAX_LABEL && !NUMERIC.test(plain);
    if (labelLike && (!isWhite(c.fill) || c.row === 0 || c.col === 0 || /[:：]$/u.test(plain) || candidateNext)) info.label = true;
    else if (!heading) info.data = true;
  }
  // 자료 표: 자료 값 칸이 빈 칸 후보보다 많으면 이미 채워진 표다. 그 표의 빈 칸·글머리 후보는 빈자리일 뿐 채울 곳이 아니다(예시·누름틀은 그대로 둔다).
  for (const t of facts.tables) {
    const infos = t.cells.map((c) => cellInfo.get(c) as CellInfo);
    const data = infos.filter((i) => i.data).length;
    const blanks = infos.filter((i) => (i.kind === 'empty' || i.kind === 'bullet') && !i.paras.some((p) => roleOf(p) === 'input'));
    if (data >= 2 && data >= blanks.length) for (const i of blanks) i.kind = null;
  }

  // ⑤ 이름(행 이름·열 이름): 같은 행 왼쪽·같은 열 위쪽으로 가며 채울 곳 후보·간격용 칸은 건너뛰고, 자료 값 칸을 만나면 멈춘다.
  const overlaps = (a0: number, a1: number, b0: number, b1: number): boolean => a0 < b1 && b0 < a1;
  const nearest = (list: FormTableCell[]): string => {
    for (const x of list) {
      const info = cellInfo.get(x) as CellInfo;
      if (info.label) return cleanLabel(info.text);
      if (info.spacer) continue;
      if (info.data || info.kind === null) return '';
    }
    return '';
  };
  const labelOf = (t: FormTable, c: FormTableCell): string => {
    const left = t.cells.filter((x) => x.col + x.colSpan <= c.col && overlaps(x.row, x.row + x.rowSpan, c.row, c.row + c.rowSpan)).sort((a, b) => b.col - a.col);
    const above = t.cells.filter((x) => x.row + x.rowSpan <= c.row && x.col <= c.col && x.col + x.colSpan >= c.col + c.colSpan).sort((a, b) => b.row - a.row);
    return [...new Set([nearest(left), nearest(above)].filter((s) => s !== ''))].join(' · ');
  };

  // ⑥ 되풀이 행: 이름 칸이 없고 칸 모양(덮는 칸들의 열·너비)이 같은 행이 둘 이상 이어진 곳
  const repeated = new Map<number, Set<number>>(); // 표 번호 → 행(0부터)
  for (const t of facts.tables) {
    if (t.cols < 2 || excluded.has(t.number)) continue;
    const shape = (r: number): string =>
      t.cells
        .filter((x) => x.row <= r && r < x.row + x.rowSpan)
        .sort((a, b) => a.col - b.col)
        .map((x) => `${x.col}:${x.colSpan}`)
        .join(',');
    const eligible = (r: number): boolean => {
      const starting = t.cells.filter((x) => x.row === r).map((x) => cellInfo.get(x) as CellInfo);
      return starting.length > 0 && starting.every((i) => !i.label) && starting.some((i) => i.kind !== null);
    };
    const rows = new Set<number>();
    let r = 0;
    while (r < t.rows) {
      if (!eligible(r)) {
        r++;
        continue;
      }
      let end = r + 1;
      while (end < t.rows && eligible(end) && shape(end) === shape(r)) end++;
      if (end - r >= 2) for (let k = r; k < end; k++) rows.add(k);
      r = end;
    }
    if (rows.size > 0) repeated.set(t.number, rows);
  }

  // ⑦ 칸마다 채울 곳 확정(이름이 없는 빈 칸은 뺀다. 한 칸짜리 표와 누름틀은 예외)
  /** 이 칸 안(칸 안에 놓인 안내 표 포함)의 작성요령 순번 */
  const localGuides = (ps: FormParagraph[]): number[] => {
    const out: number[] = [];
    const visit = (list: FormParagraph[]): void => {
      for (const p of list) {
        for (const g of guideOf.get(p.index) ?? []) if (!out.includes(g)) out.push(g);
        for (const n of p.tables) {
          const inner = tables.get(n);
          if (inner && guideOnly.has(n)) visit(inner.cells.flatMap((c) => parasOf(c.paragraphs)));
        }
      }
    };
    visit(ps);
    return out;
  };
  const guideText = (gs: number[]): string => gs.map((g) => (guideTexts[g] as { lines: string[] }).lines.join(' ')).join(' ');
  interface Pending {
    first: number;
    kind: FormFieldKind;
    label: string;
    current: string;
    paragraphs: number[];
    place: Pick<FormField, 'cell' | 'area'>;
    local: number[];
    row?: FormField['row'];
  }
  const pending: Pending[] = [];
  /** 채울 곳에 딸린 작성요령(앞 작성요령으로 퍼뜨리지 않는다) */
  const ownedGuides = new Set<number>();
  for (const info of cellInfo.values()) {
    if (!info.kind) continue;
    const { table: t, cell: c } = info;
    const label = labelOf(t, c);
    const ofRole = (r: Role): FormParagraph[] => info.paras.filter((p) => roleOf(p) === r);
    const inputs = ofRole('input');
    if (info.kind === 'empty' && inputs.length === 0 && label === '' && !(t.rows === 1 && t.cols === 1)) continue;
    const local = localGuides(info.paras);
    const examples = ofRole('example');
    let kind: FormFieldKind = info.kind;
    let chosen: FormParagraph[];
    if (kind === 'example') {
      chosen = examples;
      if (examples.every((p) => isPlaceholderPhrase(p.text) && asksImage(p.text))) kind = 'image';
    } else if (kind === 'bullet') {
      chosen = ofRole('bullet');
    } else {
      if (IMAGE_WORDS.test(label) || asksImage(guideText(local))) kind = 'image';
      chosen = inputs.length > 0 ? inputs : ofRole('empty');
      if (chosen.length === 0) chosen = ofRole('host');
    }
    if (chosen.length === 0) chosen = info.paras;
    if (chosen.length === 0) continue;
    for (const g of local) ownedGuides.add(g);
    const first = chosen[0] as FormParagraph;
    const rows = repeated.get(t.number);
    pending.push({
      first: Math.min(...info.paras.map((p) => p.index)),
      kind,
      label,
      current: examples.length > 0 || kind === 'bullet' ? chosen.map((p) => p.text.trim()).join('\n') : '',
      paragraphs: chosen.map((p) => p.index),
      place: first.cell ? { cell: first.cell } : first.area ? { area: first.area } : {},
      local,
      ...(rows?.has(c.row) ? { row: { table: t.number, row: c.row + 1 } } : {}),
    });
  }
  // 본문(과 글상자)의 줄: 글머리만 있는 줄, 예시 글, 빈 누름틀
  for (const p of paras) {
    if (p.place === 'cell' || (p.place === 'area' && p.area?.kind !== 'textbox') || cellOfPara.has(p.index)) continue;
    const r = roleOf(p);
    if (r !== 'bullet' && r !== 'example' && r !== 'input') continue;
    const local = localGuides([p]);
    for (const g of local) ownedGuides.add(g);
    let kind: FormFieldKind = r === 'bullet' ? 'bullet' : r === 'input' ? 'empty' : 'example';
    if (kind !== 'bullet' && (asksImage(p.text) || asksImage(guideText(local)))) kind = 'image';
    // 본문 줄의 이름: 누름틀 앞에 적힌 글("회사명 :")
    const label = r === 'input' ? cleanLabel(p.text.replace(/[:：]\s*$/u, '')) : '';
    pending.push({ first: p.index, kind, label, current: r === 'input' ? '' : p.text.trim(), paragraphs: [p.index], place: p.area ? { area: p.area } : {}, local });
  }
  pending.sort((a, b) => a.first - b.first);

  // ⑧ 문서 순서로 걸으며 큰 제목과 앞 작성요령을 정하고, id 를 붙인다.
  const sectionAt = new Map<number, string | undefined>();
  const fieldsAt = new Map<number, Pending[]>();
  for (const f of pending) fieldsAt.set(f.first, [...(fieldsAt.get(f.first) ?? []), f]);
  const fields: FormField[] = [];
  let section: string | undefined;
  let ambient: number[] = [];
  let fieldSinceAmbient = true;
  const seenGuide = new Set<number>();
  for (const p of paras) {
    const r = roleOf(p);
    const inExcluded = (() => {
      const at = cellOfPara.get(p.index);
      return at !== undefined && excluded.has(at.table.number);
    })();
    if (r === 'heading' && !inExcluded) {
      section = cleanLabel(p.text);
      ambient = [];
      fieldSinceAmbient = true;
    }
    sectionAt.set(p.index, section);
    for (const g of guideOf.get(p.index) ?? []) {
      if (seenGuide.has(g)) continue;
      seenGuide.add(g);
      const at = cellOfPara.get(p.index);
      const standalone = !ownedGuides.has(g) && !inExcluded && (p.place === 'body' || (at !== undefined && at.table.depth === 1 && guideOnly.has(at.table.number)));
      if (standalone) {
        if (fieldSinceAmbient) ambient = [];
        ambient.push(g);
        fieldSinceAmbient = false;
      }
    }
    for (const f of fieldsAt.get(p.index) ?? []) {
      const guides = [...new Set([...f.local, ...ambient])].sort((a, b) => a - b).map((n) => `g${n + 1}`);
      fields.push({
        id: `f${fields.length + 1}`,
        kind: f.kind,
        label: f.label,
        ...(section ? { section } : {}),
        current: f.current,
        paragraphs: f.paragraphs,
        ...f.place,
        guides,
        ...(f.row ? { row: f.row } : {}),
      });
      fieldSinceAmbient = true;
    }
  }

  const guides: FormGuide[] = guideTexts.map((g, n) => {
    const sec = sectionAt.get(g.paragraphs[0] as number);
    return { id: `g${n + 1}`, text: g.lines.join('\n'), paragraphs: g.paragraphs, ...(sec ? { section: sec } : {}) };
  });

  // ⑨ 규격: 작성요령의 문장과, 채울 곳이 아닌 일반 문장(숫자 기준이 확실한 것만)
  const sources: RuleSource[] = [];
  for (const p of paras) {
    const r = roleOf(p);
    const at = cellOfPara.get(p.index);
    if (at && excluded.has(at.table.number)) continue;
    if (p.place === 'area' && p.area?.kind !== 'textbox') continue;
    if (r === 'guide') sources.push({ index: p.index, text: p.text, guide: true, section: sectionAt.get(p.index) });
    else if (r === 'text') sources.push({ index: p.index, text: p.text, guide: false, section: sectionAt.get(p.index) });
  }
  const rules: FormRule[] = readRules(sources).map((r, n) => ({ id: `r${n + 1}`, ...r }));

  return { fields, guides, rules, ...(facts.pageCount !== undefined ? { pageCount: facts.pageCount } : {}) };
}
