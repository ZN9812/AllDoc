import { areaLabel, placeLabel, type FormAnalysis, type FormField, type FormFieldKind, type FormRule } from '@alldoc/shared';

// 양식 탭(FormPane)이 쓰는 순수 함수: 묶기와 문구 만들기. 화면과 store 에 기대지 않는다.

export const FORM_KIND_NAME: Record<FormFieldKind, string> = { empty: '빈 칸', example: '예시', bullet: '글머리 줄', image: '그림 자리', format: '형식 칸', check: '고르는 칸', narrative: '서술형' };
export const UNNAMED_FIELD = '이름을 찾지 못한 칸';
export const NO_SECTION = '큰 제목을 찾지 못한 곳';

export const fieldTitle = (f: Pick<FormField, 'label'>): string => (f.label.trim() === '' ? UNNAMED_FIELD : f.label.trim());

/** 위치 문구. 표 칸·영역이 아니면 본문 */
export const fieldPlace = (f: Pick<FormField, 'cell' | 'area'>): string => (f.cell ? placeLabel(f.cell) : f.area ? areaLabel(f.area) : '본문');

/** 한 줄로 줄인 글(공백을 한 칸으로 합치고, 코드 포인트 기준으로 자른다) */
export function clip(text: string, max = 40): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const chars = Array.from(flat);
  return chars.length <= max ? flat : `${chars.slice(0, max).join('')}…`;
}

export type FieldEntry = { type: 'field'; field: FormField } | { type: 'row'; key: string; title: string; fields: FormField[] };
export interface FieldSection {
  /** 큰 제목. 없으면 빈 글 */
  section: string;
  title: string;
  entries: FieldEntry[];
}

/**
 * 채울 곳을 큰 제목(section)별로, 같은 표의 같은 행인 것(둘 이상)은 "표 N · M행"으로 묶는다.
 * 순서는 처음 나온 순서(문서 순서)를 지킨다.
 */
export function groupFields(fields: FormField[]): FieldSection[] {
  const sections: FieldSection[] = [];
  const bySection = new Map<string, FieldSection>();
  const rowGroups = new Map<string, Extract<FieldEntry, { type: 'row' }>>();
  for (const f of fields) {
    const name = f.section ?? '';
    let sec = bySection.get(name);
    if (!sec) {
      sec = { section: name, title: name === '' ? NO_SECTION : name, entries: [] };
      bySection.set(name, sec);
      sections.push(sec);
    }
    if (f.row) {
      const key = `${name}\u0000${f.row.table}:${f.row.row}`;
      const existing = rowGroups.get(key);
      if (existing) {
        existing.fields.push(f);
        continue;
      }
      const group: Extract<FieldEntry, { type: 'row' }> = { type: 'row', key, title: `표 ${f.row.table} · ${f.row.row}행`, fields: [f] };
      rowGroups.set(key, group);
      sec.entries.push(group);
    } else sec.entries.push({ type: 'field', field: f });
  }
  // 하나뿐인 행 묶음은 풀어서 항목으로 보여 준다.
  for (const sec of sections) sec.entries = sec.entries.map((e) => (e.type === 'row' && e.fields.length === 1 && e.fields[0] ? { type: 'field' as const, field: e.fields[0] } : e));
  return sections;
}

export interface FormCounts {
  fields: number;
  guides: number;
  rules: number;
  pages: number | undefined;
}
export const formCounts = (a: FormAnalysis): FormCounts => ({ fields: a.fields.length, guides: a.guides.length, rules: a.rules.length, pages: a.pageCount });

/** 같은 이름이 또 있을 때 어느 것인지. 예: "2번째 / 3곳". 없으면 undefined */
export const sameNote = (f: Pick<FormField, 'same'>): string | undefined => (f.same ? `${f.same.index}번째 / ${f.same.count}곳` : undefined);

/** 갈래마다 몇 곳인지(FORM_KIND_NAME 순서, 있는 갈래만) */
export function kindCounts(fields: Pick<FormField, 'kind'>[]): { kind: FormFieldKind; name: string; count: number }[] {
  const n = new Map<FormFieldKind, number>();
  for (const f of fields) n.set(f.kind, (n.get(f.kind) ?? 0) + 1);
  return (Object.keys(FORM_KIND_NAME) as FormFieldKind[]).filter((k) => n.has(k)).map((kind) => ({ kind, name: FORM_KIND_NAME[kind], count: n.get(kind) ?? 0 }));
}

/** 요약 아래 한 줄. 예: "빈 칸 120 · 서술형 24 · 형식 칸 8" */
export const kindSummary = (fields: Pick<FormField, 'kind'>[]): string => kindCounts(fields).map((k) => `${k.name} ${k.count}`).join(' · ');

/** 채울 곳이 이만큼 이하이면 처음에 모든 큰 제목을 펼친다 */
export const OPEN_ALL_LIMIT = 60;

/** 처음에 펼쳐 둘 큰 제목(section 값). 채울 곳이 OPEN_ALL_LIMIT 이하이면 모두, 아니면 첫 제목만 */
export function initialOpenSections(sections: Pick<FieldSection, 'section' | 'entries'>[]): Set<string> {
  const total = sections.reduce((sum, s) => sum + s.entries.reduce((n, e) => n + (e.type === 'row' ? e.fields.length : 1), 0), 0);
  if (total <= OPEN_ALL_LIMIT) return new Set(sections.map((s) => s.section));
  const first = sections[0];
  return new Set(first ? [first.section] : []);
}

/** 큰 제목 하나에 든 채울 곳 수(행 묶음 안의 칸 포함) */
export const sectionFieldCount = (sec: Pick<FieldSection, 'entries'>): number => sec.entries.reduce((n, e) => n + (e.type === 'row' ? e.fields.length : 1), 0);

export const isEmptyAnalysis = (a: FormAnalysis): boolean => a.fields.length === 0;

const withCommas = (n: number): string => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** 금액을 읽기 쉽게: 20000000 -> "2,000만 원", 150000000 -> "1억 5,000만 원", 3000 -> "3,000원" */
export function formatWon(n: number): string {
  if (n >= 10000) {
    const eok = Math.floor(n / 100000000);
    const man = Math.floor((n % 100000000) / 10000);
    const rest = n % 10000;
    const parts: string[] = [];
    if (eok > 0) parts.push(`${withCommas(eok)}억`);
    if (man > 0) parts.push(`${withCommas(man)}만`);
    return rest > 0 ? `${parts.join(' ')} ${withCommas(rest)}원` : `${parts.join(' ')} 원`;
  }
  return `${withCommas(n)}원`;
}

const UNIT_SUFFIX: Record<NonNullable<FormRule['limit']>['unit'], string> = { page: '쪽', char: '자', pt: 'pt', percent: '%', won: '' };

const amount = (n: number, unit: NonNullable<FormRule['limit']>['unit']): string => (unit === 'won' ? formatWon(n) : `${withCommas(n)}${UNIT_SUFFIX[unit]}`);

/** 읽은 기준을 짧게. 예: "최대 10쪽", "약 2,000만 원", "5~10쪽". 읽은 기준이 없으면 undefined */
export function limitLabel(limit: FormRule['limit']): string | undefined {
  if (!limit) return undefined;
  const { max, min, about, unit } = limit;
  if (min !== undefined && max !== undefined) return unit === 'won' ? `${formatWon(min)} ~ ${formatWon(max)}` : `${withCommas(min)}~${amount(max, unit)}`;
  if (max !== undefined) return `최대 ${amount(max, unit)}`;
  if (min !== undefined) return `최소 ${amount(min, unit)}`;
  if (about !== undefined) return `약 ${amount(about, unit)}`;
  return undefined;
}

/** 쪽수 규격 옆에 둘 "지금 N쪽". 판정하지 않는다(목차 제외 같은 조건은 계산하지 않는다). */
export function pagesNote(rule: Pick<FormRule, 'kind'>, pageCount: number | undefined): string | undefined {
  return rule.kind === 'pages' && pageCount !== undefined ? `지금 ${pageCount}쪽` : undefined;
}

export const RULE_KIND_NAME: Record<FormRule['kind'], string> = {
  pages: '쪽수',
  chars: '글자 수',
  fontSize: '글자 크기',
  lineSpacing: '줄 간격',
  amount: '금액',
  remove: '지울 것',
  privacy: '가릴 개인정보',
  structure: '양식 구조',
  other: '그 밖',
};
