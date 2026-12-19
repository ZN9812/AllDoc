// @vitest-environment node
// 실제 한글 문서(rhwp 저장소가 예제로 두는 파일들)로 읽기·고치기·되돌리기·내보내기를 시험한다.
// 파일은 한글 편집기를 빌드할 때 .cache/rhwp-studio 에 받아진다. 없으면(받지 않은 환경) 건너뛴다.
// 다만 REQUIRE_HWP_SAMPLES=1 이면(CI) 건너뛰지 않고 실패한다. 조용히 빠진 채로 통과하지 않게 하려는 것이다.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { textGuard, type Op, type ParagraphInfo } from '@alldoc/shared';
import { describe, expect, it } from 'vitest';
import { analyzeConsistency } from '../../ai/consistency';
import { analyzeForm } from '../../forms/analyze';
import { HwpModel, type HwpFormat } from './model';
import { loadNodeCore } from './testing';

// RHWP_SAMPLES_DIR 로 예제 폴더를 바꿀 수 있다(없는 폴더를 가리켜 "예제 없음" 상황을 시험할 때도 쓴다).
const DIR = process.env.RHWP_SAMPLES_DIR || join(__dirname, '../../../../.cache/rhwp-studio/src/rhwp-studio/public/samples');
const REQUIRED = process.env.REQUIRE_HWP_SAMPLES === '1';
const files = existsSync(DIR) ? readdirSync(DIR).filter((n) => /\.(hwp|hwpx)$/i.test(n)).sort() : [];

/** 가장 바깥 표 하나에 문단이 1,588개 든 문서(칸 하나에 약 1,300개). 표 안의 글을 편집기에서 선택해 보여 주는 데 13초가 걸린다. */
const GIANT = 'issue1949_giant_cell_nested_tables_perf.hwp';

const kindOf = (name: string): HwpFormat => (name.toLowerCase().endsWith('x') ? 'hwpx' : 'hwp');
const texts = (m: HwpModel): string[] => m.summarize().paragraphs.map((p) => p.text);

describe.skipIf(files.length === 0 && !REQUIRED)('실제 한글 문서(예제 파일)', () => {
  it('예제 문서가 준비되어 있다', () => {
    expect(files.length, `예제 한글 문서를 찾지 못했어요(${DIR}). 한글 편집기를 먼저 빌드하세요(npm run build).`).toBeGreaterThan(0);
  });

  const open = (name: string) => {
    const Doc = loadNodeCore();
    return { Doc, bytes: new Uint8Array(readFileSync(join(DIR, name))), kind: kindOf(name) };
  };

  it.each(files)('%s: 열고, 편집 없이 내보냈다가 다시 읽어도 글이 같다(손실 없음, 표 안의 글 포함)', (name) => {
    const { Doc, bytes, kind } = open(name);
    const model = new HwpModel(new Doc(bytes), kind);
    const out = model.exportBytes();
    expect(out.lossCount).toBe(0);
    expect(texts(new HwpModel(new Doc(out.bytes), kind))).toEqual(texts(model));
  });

  // 코어를 직접 걸으며(모델과 따로 만든 코드로) 표와 글상자를 센다. 코어의 컨트롤 목록(getControls)은 쓰지 않는다:
  // 구역이 둘 이상인 문서에서는 둘째 구역부터의 표 칸·글상자 안 컨트롤이 그 목록에서 빠진다(실제 예제 문서에서 확인했다).
  // 글 캡션이 달린 그림도 경로 함수로는 글상자처럼 문단이 읽히므로, 개체의 갈래를 복사 함수가 알려 주는 이름("[도형]", "[그림]")으로 가려 센다.
  // boxTexts 는 글상자 안 문단의 글을 문서 순서대로 모은 것이다. 글상자 안에 놓인 표의 칸 문단도 글상자의 글로 센다(모델이 그렇게 담는다).
  // captionTexts 는 캡션 문단의 글(코어가 주는 그대로)이다: 글 캡션이 달린 그림(어느 깊이든)과 본문 문단에 바로 놓인 표(칸 번호 65534)의 것.
  const walkCore = (
    doc: InstanceType<ReturnType<typeof loadNodeCore>>,
  ): { tables: number; boxes: number; bodyBoxes: number; boxTexts: string[]; pictureCaptions: number; tableCaptions: number; captionTexts: string[] } => {
    type Step = { controlIndex: number; cellIndex: number; cellParaIndex: number };
    const count = { tables: 0, boxes: 0, bodyBoxes: 0, boxTexts: [] as string[], pictureCaptions: 0, tableCaptions: 0, captionTexts: [] as string[] };
    const J = (path: Step[]): string => JSON.stringify(path);
    const textAt = (sec: number, host: number, path: Step[]): string => {
      const len = doc.getCellParagraphLengthByPath(sec, host, J(path));
      return len > 0 ? doc.getTextInCellByPath(sec, host, J(path), 0, len) : '';
    };
    const follow = (sec: number, host: number, para: Step[], j: number, inBox: boolean): void => {
      const probe: Step[] = [...para, { controlIndex: j, cellIndex: 0, cellParaIndex: 0 }];
      let dim: { cellCount: number } | null = null;
      try {
        dim = JSON.parse(para.length === 0 ? doc.getTableDimensions(sec, host, j) : doc.getTableDimensionsByPath(sec, host, J(probe))) as { cellCount: number };
      } catch {
        dim = null;
      }
      if (dim) {
        count.tables++;
        if (para.length === 0) {
          let n = 0;
          try {
            n = doc.getCellParagraphCount(sec, host, j, 65534);
          } catch {
            n = 0; // 캡션이 없는 표
          }
          if (n > 0) count.tableCaptions++;
          for (let q = 0; q < n; q++) {
            const len = doc.getCellParagraphLength(sec, host, j, 65534, q);
            count.captionTexts.push(len > 0 ? doc.getTextInCell(sec, host, j, 65534, q, 0, len) : '');
          }
        }
        for (let k = 0; k < dim.cellCount; k++) {
          const n = doc.getCellParagraphCountByPath(sec, host, J([...para, { controlIndex: j, cellIndex: k, cellParaIndex: 0 }]));
          for (let q = 0; q < n; q++) {
            const inner: Step[] = [...para, { controlIndex: j, cellIndex: k, cellParaIndex: q }];
            if (inBox) count.boxTexts.push(textAt(sec, host, inner));
            walk(sec, host, inner, inBox);
          }
        }
        return;
      }
      let n: number;
      try {
        n = doc.getCellParagraphCountByPath(sec, host, J(probe));
      } catch {
        return;
      }
      const label = (JSON.parse(doc.copyControl(sec, host, para.length === 0 ? '' : J(para), j)) as { text?: string }).text;
      if (label === '[그림]') {
        count.pictureCaptions++;
        for (let q = 0; q < n; q++) count.captionTexts.push(textAt(sec, host, [...para, { controlIndex: j, cellIndex: 0, cellParaIndex: q }]));
        return;
      }
      if (label !== '[도형]') return;
      count.boxes++;
      if (para.length === 0) count.bodyBoxes++;
      for (let q = 0; q < n; q++) {
        const inner: Step[] = [...para, { controlIndex: j, cellIndex: 0, cellParaIndex: q }];
        count.boxTexts.push(textAt(sec, host, inner));
        walk(sec, host, inner, true);
      }
    };
    const walk = (sec: number, host: number, path: Step[], inBox: boolean): void => {
      for (let j = 0; j < 64; j++) {
        try {
          doc.getTableDimensionsByPath(sec, host, J([...path, { controlIndex: j, cellIndex: 0, cellParaIndex: 0 }]));
        } catch (e) {
          if (!/표가 아닙니다/.test(e instanceof Error ? e.message : String(e))) break; // 컨트롤이 더 없다
        }
        follow(sec, host, path, j, inBox);
      }
    };
    for (let sec = 0; sec < doc.getSectionCount(); sec++) {
      for (let p = 0; p < doc.getParagraphCount(sec); p++) {
        const positions = JSON.parse(doc.getControlTextPositions(sec, p)) as unknown[];
        for (let c = 0; c < positions.length; c++) follow(sec, p, [], c, false);
      }
    }
    return count;
  };

  it.each(files)('%s: 표와 글상자를 빠짐없이 찾고 글상자의 글을 그대로 읽는다(코어를 직접 걸으며 읽은 것과 같다)', (name) => {
    const { Doc, bytes, kind } = open(name);
    const model = new HwpModel(new Doc(bytes), kind);
    const st = model.describeStructure();
    const walked = walkCore(new Doc(bytes));
    expect({ tables: st.tables, boxes: st.boxes, bodyBoxes: st.bodyBoxes }).toEqual({ tables: walked.tables, boxes: walked.boxes, bodyBoxes: walked.bodyBoxes });
    expect(model.summarize().paragraphs.filter((p) => p.area?.kind === 'textbox').map((p) => p.text)).toEqual(walked.boxTexts.filter((t) => t.trim() !== ''));
  });

  // 캡션: 그림 캡션과 표 캡션을 빠짐없이 찾고 글이 코어의 글과 같다(번호 자리 표지만 공백 한 글자로 되돌려 견준다. 순서는 표 캡션이 표 위냐 아래냐에 따라 달라서 정렬해 견준다).
  it.each(files)('%s: 그림·표 캡션을 빠짐없이 찾고 글을 그대로 읽는다(코어를 직접 걸으며 읽은 것과 같다)', (name) => {
    const { Doc, bytes, kind } = open(name);
    const model = new HwpModel(new Doc(bytes), kind);
    const st = model.describeStructure();
    const walked = walkCore(new Doc(bytes));
    expect({ pictureCaptions: st.pictureCaptions, tableCaptions: st.tableCaptions }).toEqual({ pictureCaptions: walked.pictureCaptions, tableCaptions: walked.tableCaptions });
    const plain = (t: string): string => t.replaceAll('№', ' ');
    const read = model.summarize().paragraphs.filter((p) => p.area?.kind === 'caption');
    expect(read.map((p) => plain(p.text)).sort()).toEqual(walked.captionTexts.filter((t) => t.trim() !== '').map(plain).sort());
    // 위치: 번호는 문서 순서로 1부터 이어지고, 그림 캡션과 표 캡션의 갈래가 붙는다.
    for (const p of read) expect(p.area?.of === 'picture' || p.area?.of === 'table').toBe(true);
    const picNumbers = [...new Set(read.filter((p) => p.area?.of === 'picture').map((p) => p.area?.number))];
    expect(picNumbers).toEqual([...picNumbers].sort((a, b) => (a as number) - (b as number)));
  });

  // 글상자가 있는 예제 문서: 글상자 개수를 문서에서 직접 확인한 값과 맞춘다.
  // read 는 글이 있어 읽는 글상자 문단 수다. 코어 0.9.2 는 문서를 열 때 아직 채우지 않은 누름틀(수정 표시가 없고 값이 안내문과 같은 것)의 글을
  // 빈 값으로 바꾸고 안내문으로만 보여 준다(코어 소스 document/initial_fields.rs. 저장하면 파일에는 그 글이 그대로 남는 것을 0.8.6 으로 다시 열어 확인했다).
  // 그래서 0.8.6 에서 글로 읽히던 누름틀 안내문("03  목차 입력"의 "목차 입력", "이곳에 책 표지 그림을 넣으세요.")은 이제 읽지 않는다.
  const BOXES: Record<string, { boxes: number; bodyBoxes: number; read: number; texts: string[] }> = {
    'kps-ai.hwp': { boxes: 3, bodyBoxes: 3, read: 1, texts: ['붙임'] }, // 글상자 셋 중 글이 있는 것은 하나
    'field-01.hwp': { boxes: 6, bodyBoxes: 6, read: 6, texts: ['목  차', '01', '03'] }, // 구역이 셋. 둘째 구역에 글상자 여섯, 모두 번호 글이 있다(다섯은 뒤에 채우지 않은 누름틀이 있다)
    'BlogForm_BookReview.hwp': { boxes: 1, bodyBoxes: 0, read: 0, texts: [] }, // 표 칸 안에 놓인 글상자 하나. 든 것은 채우지 않은 누름틀뿐이라 읽을 글이 없다
  };
  it.each(Object.keys(BOXES).filter((n) => files.includes(n)))('%s: 글상자를 읽는다(개수와 글, 위치)', (name) => {
    const { Doc, bytes, kind } = open(name);
    const model = new HwpModel(new Doc(bytes), kind);
    const want = BOXES[name] as { boxes: number; bodyBoxes: number; read: number; texts: string[] };
    expect(model.describeStructure()).toMatchObject({ boxes: want.boxes, bodyBoxes: want.bodyBoxes });
    const read = model.summarize().paragraphs.filter((p) => p.area?.kind === 'textbox');
    expect(read.length).toBe(want.read);
    expect(read.every((p) => p.area && (p.area.number ?? 0) >= 1 && p.cell === undefined && p.text.trim().length > 0)).toBe(true);
    for (const text of want.texts) expect(read.map((p) => p.text.trim())).toContain(text);
  });

  // 누름틀(입력 칸)이 든 실제 글상자: field-01.hwp 의 둘째 구역 글상자 다섯 개에는 번호 글 뒤에 누름틀이 있다("03  " 다음이 누름틀).
  // 예제 파일의 누름틀은 모두 채우지 않은 것이라(코어 0.9.2 는 값을 비워 보여 준다), 셋은 코어의 누름틀 값 넣기(setFieldValue)로 "목차 입력"을 채워 쓴다
  // (그러면 수정 표시가 붙어 값이 글로 읽히고, 내보냈다 다시 열어도 남는 것을 확인했다).
  // 누름틀 안, 누름틀 시작을 걸치는 것, 값 전체, 누름틀 앞을 바꿔도 글이 맞게 바뀌고, 누름틀이 남고, 내보냈다 다시 읽어도 같고, 되돌리면 처음과 같다.
  // 채우지 않은 누름틀보다 앞의 글을 바꾸는 것도 같다(안내문은 글이 아니라서 그대로 안내문으로 남는다).
  const FIELD_DOC = 'field-01.hwp';
  const FIELD_BOX_EDITS: Array<[string, string, string, string]> = [
    ['03  목차 입력', '목차', '차례', '03  차례 입력'],
    ['03  목차 입력', '03  목차', '3 차례', '3 차례 입력'],
    ['04  목차 입력', '목차 입력', '제목', '04  제목'],
    ['05  목차 입력', '  ', ' ', '05 목차 입력'],
    ['01  ', '01', '1', '1  '], // 채우지 않은 누름틀 앞
  ];
  // 하지 않는 것: 채우지 않은(값이 빈) 누름틀 바로 앞에서 끝나는 글을 바꾸면 새 글이 누름틀 값으로 들어간다("02  "의 "  "를 " "로 바꾸면 누름틀 값이 " "이 된다).
  // 표 칸·글상자의 글 바꾸기가 "새 글을 옛 글 바로 뒤에 넣고 옛 글을 지우는" 방식이라 생기는 일이고 코어 0.8.6 에서도 같았다(아직 고치지 않은 한계).
  /** field-01.hwp 의 둘째 구역 글상자 03·04·05 의 누름틀(컨트롤 4·5·6 번 글상자 안)을 "목차 입력"으로 채운 파일 */
  const filledFieldDoc = (Doc: ReturnType<typeof loadNodeCore>, bytes: Uint8Array): Uint8Array => {
    const d = new Doc(bytes);
    const fields = JSON.parse(d.getFieldList()) as Array<{ fieldId: number; name: string; location: { path?: Array<{ controlIndex: number }> } }>;
    for (const f of fields) if (f.name === '목차1' && [4, 5, 6].includes(f.location.path?.[0]?.controlIndex ?? -1)) d.setFieldValue(f.fieldId, '목차 입력');
    return new Uint8Array(d.exportHwp());
  };
  it.skipIf(!files.includes(FIELD_DOC)).each(FIELD_BOX_EDITS)('누름틀이 든 글상자 "%s"에서 "%s"를 "%s"로 바꾼다', async (text, find, replace, want) => {
    const { Doc, bytes: original, kind } = open(FIELD_DOC);
    const bytes = filledFieldDoc(Doc, original);
    const fieldCount = (d: InstanceType<typeof Doc>): number => (JSON.parse(d.getFieldList()) as Array<{ name: string }>).filter((f) => f.name === '목차1').length;
    const fieldValues = (d: InstanceType<typeof Doc>): string[] => (JSON.parse(d.getFieldList()) as Array<{ name: string; value: string }>).filter((f) => f.name === '목차1').map((f) => f.value);
    const model = new HwpModel(new Doc(bytes), kind);
    const before = model.summarize().paragraphs;
    const found = before.find((p) => p.text === text);
    expect(found?.area?.kind, `글상자 글을 찾지 못했어요: ${text}`).toBe('textbox');
    const r = await model.apply([{ type: 'replaceText', paragraph: (found as ParagraphInfo).index, find, replace, guard: textGuard(text) }]);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(model.summarize().paragraphs.find((p) => p.index === (found as ParagraphInfo).index)?.text).toBe(want);

    const out = model.exportBytes();
    expect(out.lossCount).toBe(0);
    const reopened = new Doc(out.bytes);
    expect(new HwpModel(reopened, kind).summarize().paragraphs.find((p) => p.index === (found as ParagraphInfo).index)?.text).toBe(want);
    expect(fieldCount(reopened), '누름틀 수').toBe(fieldCount(new Doc(bytes)));
    // 누름틀 앞을 바꾼 경우 누름틀 값은 그대로다(채우지 않은 누름틀은 빈 값 그대로, 채운 누름틀은 "목차 입력" 그대로).
    if (!text.endsWith('목차 입력') || !find.includes('목차')) expect(fieldValues(reopened)).toEqual(fieldValues(new Doc(bytes)));

    expect((await model.apply(r.inverse)).ok).toBe(true);
    expect(model.summarize().paragraphs).toEqual(before);
  });

  // 글이 전부 표 안에 있는 양식 문서들: 예전에는 읽을 문단이 0개였다.
  const FORMS = ['BlogForm_BookReview.hwp', 'form-002.hwpx', 'issue1949_giant_cell_nested_tables_perf.hwp'].filter((n) => files.includes(n));
  it.each(FORMS)('%s: 표 안의 글을 읽는다(글이 있는 표 칸 문단이 있고, 위치 정보를 가진다)', (name) => {
    const { Doc, bytes, kind } = open(name);
    const s = new HwpModel(new Doc(bytes), kind).summarize();
    const cells = s.paragraphs.filter((p) => p.cell);
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((p) => p.text.trim().length > 0 && p.cell && p.cell.row >= 1 && p.cell.col >= 1 && p.cell.table >= 1)).toBe(true);
  });

  it.each(files)('%s: 서식 점검의 제안을 모두 적용하고, 되돌리면 처음 모습이고, 적용한 채 내보내도 글이 같다', async (name) => {
    const { Doc, bytes, kind } = open(name);
    const model = new HwpModel(new Doc(bytes), kind);
    const before = model.summarize();
    const ops = analyzeConsistency(before).findings.flatMap((f) => f.proposal.ops);

    const applied = await model.apply(ops);
    expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true });
    if (!applied.ok) return;

    // 적용한 채 내보내고 다시 읽는다: 손실이 없고 글이 같다.
    const edited = texts(model);
    const out = model.exportBytes();
    expect(out.lossCount).toBe(0);
    expect(texts(new HwpModel(new Doc(out.bytes), kind))).toEqual(edited);

    // 되돌리면 문단의 글과 서식이 처음과 같다. (쪽 수는 비교하지 않는다: 시험 환경(Node)에는 글자 폭을 재는 캔버스가 없어, 고친 뒤 다시 계산하면 근삿값 때문에 달라진다.)
    const back = await model.apply(applied.inverse);
    expect(back.ok).toBe(true);
    expect(model.summarize().paragraphs).toEqual(before.paragraphs);
  }, 60_000);

  /** 표 칸 문단을 깊이별로 고르게 고른다(깊이마다 최대 perDepth 개, 문서 전체에 걸쳐 고르게). */
  const pickCells = (paragraphs: ParagraphInfo[], perDepth: number): ParagraphInfo[] => {
    const byDepth = new Map<number, ParagraphInfo[]>();
    for (const p of paragraphs) {
      if (!p.cell || [...p.text].length < 4) continue;
      byDepth.set(p.cell.depth, [...(byDepth.get(p.cell.depth) ?? []), p]);
    }
    return [...byDepth.values()].flatMap((list) => {
      const step = Math.max(1, Math.floor(list.length / perDepth));
      return list.filter((_, i) => i % step === 0).slice(0, perDepth);
    });
  };

  /** 고를 문단마다 하는 변경: 글 앞 두 글자 바꾸기, 글자 크기 바꾸기, (본문에 놓인 표의 칸이면) 가운데 정렬을 돌아가며 */
  const opsFor = (picked: ParagraphInfo[]): Op[] =>
    picked.map((p, i): Op => {
      const kind = i % 3;
      if (kind === 0) return { type: 'replaceText', paragraph: p.index, find: [...p.text].slice(0, 2).join(''), replace: 'ZZ', at: 0 };
      if (kind === 1 || p.cell?.depth !== 1) return { type: 'setCharStyle', paragraph: p.index, style: { fontSizePt: 9 } };
      return { type: 'setParaStyle', paragraph: p.index, style: { align: 'center' } };
    });

  it.each(files)('%s: 표 안의 글을 고치고 내보내도 글과 서식이 같고, 되돌리면 처음과 같다', async (name) => {
    const { Doc, bytes, kind } = open(name);
    const model = new HwpModel(new Doc(bytes), kind);
    const before = model.summarize();
    const picked = pickCells(before.paragraphs, 12);
    if (picked.length === 0) return; // 표 안에 글이 없는 문서
    const ops = opsFor(picked);

    const applied = await model.apply(ops);
    expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true });
    if (!applied.ok) return;

    // 고친 모습이 요약에 반영된다.
    const edited = model.summarize();
    for (const p of picked) {
      const now = edited.paragraphs.find((x) => x.index === p.index);
      expect(now, `문단 ${p.index} 가 사라졌어요`).toBeDefined();
      expect(now?.cell).toEqual(p.cell);
    }
    // 파일로 내보내고 다시 읽어도 같다: 손실이 없고, 글·위치·서식이 그대로다.
    const out = model.exportBytes();
    expect(out.lossCount).toBe(0);
    const reopened = new HwpModel(new Doc(out.bytes), kind).summarize();
    expect(reopened.paragraphs).toEqual(edited.paragraphs);

    // 되돌리면 처음과 같다(쪽 수는 비교하지 않는다: 위 시험과 같은 이유).
    const back = await model.apply(applied.inverse);
    expect(back.ok).toBe(true);
    expect(model.summarize().paragraphs).toEqual(before.paragraphs);
  }, 120_000);

  // 머리말·꼬리말과 각주·미주: 모델이 센 것을 코어를 직접 훑어 센 것(독립된 경로)과 맞춰 본다.
  it.each(files)('%s: 머리말·꼬리말·각주·미주 문단을 빠짐없이 센다(코어를 직접 훑어 센 것과 같다)', (name) => {
    const { Doc, bytes, kind } = open(name);
    const doc = new Doc(bytes);
    const model = new HwpModel(doc, kind);
    const st = model.describeStructure();

    // 머리말·꼬리말: 목록의 각 항목이 담은 문단 수의 합
    const items = (JSON.parse(doc.getHeaderFooterList(0, true, 0)) as { items?: Array<{ sectionIdx: number; isHeader: boolean; applyTo: number }> }).items ?? [];
    const hf = items.reduce((n, it) => n + ((JSON.parse(doc.getHeaderFooter(it.sectionIdx, it.isHeader, it.applyTo)) as { paraCount?: number }).paraCount ?? 0), 0);
    expect(st.headerFooterParagraphs, '머리말·꼬리말 문단 수').toBe(hf);

    // 각주·미주: 모든 본문 문단의 모든 컨트롤을 찔러 보며 센다. 표 안에 달린 것은 getControls() 의 목록 번호(list)가 0 이 아니다.
    let notes = 0;
    for (let sec = 0; sec < doc.getSectionCount(); sec++) {
      for (let p = 0; p < doc.getParagraphCount(sec); p++) {
        const positions = JSON.parse(doc.getControlTextPositions(sec, p)) as unknown[];
        for (let c = 0; c < positions.length; c++) {
          try {
            // 각주 정보(JSON)는 글 속의 탭을 이스케이프하지 않아 깨져 있을 수 있어서(모델은 그것을 고쳐 읽는다), 모델과 따로 문단 수만 글 그대로에서 뽑는다.
            notes += Number(/"paraCount":(\d+)/.exec(doc.getFootnoteInfo(sec, p, c))?.[1] ?? 0);
          } catch {
            // 각주·미주가 아닌 컨트롤
          }
        }
      }
    }
    expect(st.noteParagraphs, '각주·미주 문단 수').toBe(notes);
    const inCells = (JSON.parse(doc.getControls()) as Array<{ ctrlId: string; list: number }>).filter((c) => ['fn', 'en'].includes(c.ctrlId.trim()) && c.list !== 0).length;
    expect(st.unreadableNotes, '읽지 못하는(표 안에 달린) 각주·미주 수').toBe(inCells);
  });

  // 코어의 전체 글 읽기(getScanItems)는 본문·표 칸 안의 글을 항목으로 낸다. 모델과 따로 만든 경로라서, 모델이 놓친 글이 없는지 대조한다.
  // 항목의 글이 모델이 읽은 글 안에 들어 있어야 한다. 단, 누름틀(빈 입력 칸)의 안내문("이곳에 … 입력하세요")은 문서에 저장된 글이 아니라 자리 표시라서
  // 모델이 읽지 않으므로, 코어가 누름틀 목록(getFieldList)으로 알려 주는 안내문이 든 항목은 건너뛴다.
  // 반대 방향(모델이 읽은 글이 전부 그 안에 있는지)은 확인하지 않는다: 이 항목들은 글상자 안의 글을 빠뜨리는 문서가 있다
  // (field-01.hwp 의 둘째 구역 글상자 여섯 개는 글이 있는데도 빈 항목으로 나온다). 글상자 글은 위 시험이 코어를 직접 걸으며 대조한다.
  const squashAll = (t: string): string => t.replace(/[\s\u0000-\u001f\u00a0\u3000\ufffc]+/g, '');
  it.each(files)('%s: 코어의 전체 글 읽기가 내놓는 글을 모두 읽는다(누름틀 안내문 제외)', (name) => {
    const { Doc, bytes, kind } = open(name);
    const doc = new Doc(bytes);
    const read = new HwpModel(doc, kind).summarize().paragraphs.map((p) => squashAll(p.text)).join('\u0001');
    const items = (JSON.parse(doc.getScanItems()) as Array<{ text: string }>).map((i) => i.text.replace(/\r\n$/, ''));
    const guides = (JSON.parse(doc.getFieldList()) as Array<{ guide?: string }>).map((f) => squashAll(f.guide ?? '')).filter((g) => g !== '');
    const missing = items.filter((t) => squashAll(t) !== '' && !read.includes(squashAll(t)) && !guides.some((g) => squashAll(t).includes(g)));
    expect(missing, `읽지 못한 글: ${JSON.stringify(missing.slice(0, 3))}`).toEqual([]);
  });

  const NOTES = 'footnote-01.hwp';
  it.skipIf(!files.includes(NOTES))('각주가 든 문서: 본문에 단 각주 8개를 읽고(표 안의 1개는 못 읽는다), 고쳐 내보내도 같고, 되돌리면 처음과 같다', async () => {
    const { Doc, bytes, kind } = open(NOTES);
    const model = new HwpModel(new Doc(bytes), kind);
    const before = model.summarize();
    const notes = before.paragraphs.filter((p) => p.area?.kind === 'footnote');
    expect(notes.map((p) => p.area?.number)).toEqual([1, 2, 4, 5, 6, 7, 8, 9]); // 3번은 표 칸 안에 달려 있다
    expect(model.describeStructure()).toMatchObject({ noteParagraphs: 8, unreadableNotes: 1 });

    const ops: Op[] = notes.map((p) => ({ type: 'replaceText', paragraph: p.index, find: [...p.text.trim()].slice(0, 2).join(''), replace: 'ZZ', guard: textGuard(p.text) }));
    const applied = await model.apply(ops);
    expect(applied, JSON.stringify(applied)).toMatchObject({ ok: true });
    if (!applied.ok) return;
    const edited = model.summarize();
    const editedNotes = edited.paragraphs.filter((p) => p.area?.kind === 'footnote');
    expect(editedNotes.every((p) => p.text.trimStart().startsWith('ZZ'))).toBe(true);
    expect(editedNotes.map((p) => p.area?.number)).toEqual([1, 2, 4, 5, 6, 7, 8, 9]); // 번호는 그대로

    const out = model.exportBytes();
    expect(out.lossCount).toBe(0);
    expect(new HwpModel(new Doc(out.bytes), kind).summarize().paragraphs).toEqual(edited.paragraphs);

    expect((await model.apply(applied.inverse)).ok).toBe(true);
    expect(model.summarize().paragraphs).toEqual(before.paragraphs);
  });

  // 구역이 셋인 문서(본문 문단 번호를 구역을 이어 붙여 센다)에서 둘째·셋째 구역에 각주와 머리말을 달아, 구역을 맞게 가리키는지 본다.
  const SECTIONS = 'field-01.hwp';
  it.skipIf(!files.includes(SECTIONS))('구역이 여럿인 문서: 둘째 구역의 각주와 셋째 구역의 머리말도 구역을 맞게 가리켜 읽고 고친다', async () => {
    const { Doc, bytes, kind } = open(SECTIONS);
    const built = new Doc(bytes);
    expect(built.getSectionCount()).toBe(3);
    const note = JSON.parse(built.insertFootnote(1, 0, 0)) as { paraIdx: number; controlIdx: number };
    built.insertTextInFootnote(1, note.paraIdx, note.controlIdx, 0, 2, '둘째 구역 각주 몇일');
    built.createHeaderFooter(2, true, 0);
    built.insertTextInHeaderFooter(2, true, 0, 0, 0, '셋째 구역 머리말 오랫만');
    const reopened = new Doc(new Uint8Array(built.exportHwp()));

    const model = new HwpModel(reopened, kind);
    const s = model.summarize();
    const n = s.paragraphs.find((p) => p.text.includes('둘째 구역 각주'));
    const h = s.paragraphs.find((p) => p.text.includes('셋째 구역 머리말'));
    expect(n?.area).toMatchObject({ kind: 'footnote', section: 2 });
    expect(h?.area).toMatchObject({ kind: 'header', section: 3 });

    const r = await model.apply([
      { type: 'replaceText', paragraph: (n as { index: number }).index, find: '몇일', replace: '며칠', guard: textGuard((n as { text: string }).text) },
      { type: 'replaceText', paragraph: (h as { index: number }).index, find: '오랫만', replace: '오랜만', guard: textGuard((h as { text: string }).text) },
    ]);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    // 코어를 직접 읽어, 맞는 구역의 글이 고쳐졌는지 확인한다.
    expect((JSON.parse(reopened.getFootnoteInfo(1, note.paraIdx, note.controlIdx)) as { texts: string[] }).texts[0]).toContain('며칠');
    expect((JSON.parse(reopened.getHeaderFooterParaInfo(2, true, 0, 0)) as { text: string }).text).toBe('셋째 구역 머리말 오랜만');
  });

  // 구역이 여럿인 문서에서 둘째 구역의 표 안의 표와 표 칸 안의 글상자도 읽고 고친다. 코어의 컨트롤 목록(getControls)은 둘째 구역부터의 안쪽 컨트롤을 빠뜨려서,
  // 그 목록으로 안쪽 표·글상자가 있는지 미리 가리면 이런 글을 읽지 못했다(구역이 둘 이상인 예제 64개 중 7개에서 표 안의 표·글상자 안 글이 빠지는 것을 확인하고 고쳤다).
  it.skipIf(!files.includes(SECTIONS))('구역이 여럿인 문서: 둘째 구역의 표 안의 표와 표 칸 안의 글상자도 읽고 고친다', async () => {
    const { Doc, bytes, kind } = open(SECTIONS);
    const built = new Doc(bytes);
    expect(built.getSectionCount()).toBe(3);
    const sec = 1;
    const last = built.getParagraphCount(sec) - 1;
    // 둘째 구역 끝에 임시 개체를 놓을 문단을 하나 더 둔다.
    built.splitParagraph(sec, last, built.getParagraphLength(sec, last));
    const tmpPara = last + 1;
    const outer = JSON.parse(built.createTable(sec, 0, 0, 1, 2)) as { paraIdx: number; controlIdx: number };
    built.insertTextInCell(sec, outer.paraIdx, outer.controlIdx, 0, 0, 0, '둘째 구역 바깥 표 몇일');
    // 안쪽 표: 임시 표를 만들어 복사한 뒤 오른쪽 칸에 붙이고 임시 표는 지운다.
    const innerTable = JSON.parse(built.createTable(sec, tmpPara, 0, 1, 1)) as { paraIdx: number; controlIdx: number };
    built.insertTextInCell(sec, innerTable.paraIdx, innerTable.controlIdx, 0, 0, 0, '둘째 구역 안쪽 표 할려고');
    built.copyControl(sec, innerTable.paraIdx, '', innerTable.controlIdx);
    built.pasteInternalInCell(sec, outer.paraIdx, outer.controlIdx, 1, 0, 0);
    built.deleteTableControl(sec, innerTable.paraIdx, innerTable.controlIdx);
    // 글상자: 임시 글상자를 만들어 복사한 뒤 왼쪽 칸에 붙이고 임시 글상자는 지운다.
    const box = JSON.parse(built.createShapeControl(JSON.stringify({ sectionIdx: sec, paraIdx: tmpPara, charOffset: 0, width: 9000, height: 3000, shapeType: 'textbox', treatAsChar: false }))) as { paraIdx: number; controlIdx: number };
    built.insertTextInCellByPath(sec, box.paraIdx, JSON.stringify([{ controlIndex: box.controlIdx, cellIndex: 0, cellParaIndex: 0 }]), 0, '둘째 구역 표 칸 안 글상자 되요');
    built.copyControl(sec, box.paraIdx, '', box.controlIdx);
    built.pasteInternalInCell(sec, outer.paraIdx, outer.controlIdx, 0, 0, 0);
    built.deleteShapeControl(sec, box.paraIdx, box.controlIdx);
    const reopened = new Doc(new Uint8Array(built.exportHwp()));

    const model = new HwpModel(reopened, kind);
    const s = model.summarize();
    const find = (text: string) => s.paragraphs.find((p) => p.text === text);
    expect(find('둘째 구역 바깥 표 몇일')?.cell).toMatchObject({ depth: 1 });
    expect(find('둘째 구역 안쪽 표 할려고')?.cell).toMatchObject({ depth: 2 }); // 표 안의 표
    expect(find('둘째 구역 표 칸 안 글상자 되요')?.area).toMatchObject({ kind: 'textbox' }); // 표 칸 안의 글상자
    const idx = (text: string): number => (find(text) as { index: number }).index;

    const r = await model.apply([
      { type: 'replaceText', paragraph: idx('둘째 구역 바깥 표 몇일'), find: '몇일', replace: '며칠', guard: textGuard('둘째 구역 바깥 표 몇일') },
      { type: 'replaceText', paragraph: idx('둘째 구역 안쪽 표 할려고'), find: '할려고', replace: '하려고', guard: textGuard('둘째 구역 안쪽 표 할려고') },
      { type: 'replaceText', paragraph: idx('둘째 구역 표 칸 안 글상자 되요'), find: '되요', replace: '돼요', guard: textGuard('둘째 구역 표 칸 안 글상자 되요') },
    ]);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    const out = model.exportBytes();
    expect(out.lossCount).toBe(0);
    const again = new HwpModel(new Doc(out.bytes), kind).summarize().paragraphs.map((p) => p.text);
    expect(again).toEqual(expect.arrayContaining(['둘째 구역 바깥 표 며칠', '둘째 구역 안쪽 표 하려고', '둘째 구역 표 칸 안 글상자 돼요']));
  });

  // 편집기를 표 칸으로 이동시키는 데 걸리는 시간은 가장 바깥 표의 크기에 달려 있다. 실제 편집기(브라우저)에서 재어 보니
  // 이 문서만(가장 바깥 표 하나에 문단 1,588개) 선택하면 13초, 캐럿만 옮겨도 칸에 따라 8초가 걸렸고, 나머지 문서는 표마다 3~22ms 였다. 그 기준이 문서마다 맞게 적용되는지 본다.
  it.each(files)('%s: 표 칸으로 이동하는 위치를 주고, 아주 큰 표에서만 이동하지 않도록 알린다', (name) => {
    const { Doc, bytes, kind } = open(name);
    const model = new HwpModel(new Doc(bytes), kind);
    const picked = pickCells(model.summarize().paragraphs, 6);
    for (const p of picked) {
      const find = [...p.text].slice(1, 4).join('');
      const f = model.cellFocus(p.index, find);
      expect(f, `문단 ${p.index} 의 이동 위치가 없어요`).not.toBeNull();
      expect(f?.position.cellPath === undefined, '안쪽 표 경로는 깊이 2 부터 있다').toBe((p.cell?.depth ?? 0) === 1);
      expect(f?.tooBig === true, `${name} 문단 ${p.index}`).toBe(name === GIANT);
    }
  });

  // 표 하나가 문단 2500개짜리 칸을 가진 문서. 변경마다 쪽 나누기를 다시 계산하면 한 건에 약 0.45초가 걸려 150건이면 70초가 넘는다.
  // 묶음 모드로 끝에 한 번만 계산하면 1초 안팎이다. 느린 환경에서도 구분되도록 넉넉하게 20초를 상한으로 둔다.
  // 양식 분석(W1)은 문서를 읽기만 한다. 어느 예제에서나 오류 없이 끝나고, 찾은 문단 번호가 문서 안에 있으며, 분석 앞뒤로 내보낸 파일이 같아야 한다.
  it.each(files)('%s: 양식 분석이 오류 없이 끝나고, 문단 번호가 문서 안에 있으며, 문서를 바꾸지 않는다', (name) => {
    const { Doc, bytes, kind } = open(name);
    const model = new HwpModel(new Doc(bytes), kind);
    const before = model.exportBytes().bytes;
    const facts = model.formFacts();
    const result = analyzeForm(facts);
    const count = facts.paragraphs.length;
    expect(facts.paragraphs.map((p) => p.index)).toEqual([...Array(count).keys()]);
    // 요약에 든 문단은 모두 같은 번호·같은 글로 사실 목록에도 있다(요약은 빈 문단을 뺀다).
    for (const p of model.summarize().paragraphs) expect(facts.paragraphs[p.index]?.text).toBe(p.text);
    const inDoc = (i: number): boolean => Number.isInteger(i) && i >= 0 && i < count;
    for (const f of result.fields) {
      expect(f.paragraphs.length).toBeGreaterThan(0);
      expect(f.paragraphs.every(inDoc), `${f.id} ${JSON.stringify(f.paragraphs)}`).toBe(true);
      for (const g of f.guides) expect(result.guides.some((x) => x.id === g)).toBe(true);
    }
    for (const x of [...result.guides, ...result.rules]) expect(x.paragraphs.every(inDoc)).toBe(true);
    expect(Buffer.from(model.exportBytes().bytes).equals(Buffer.from(before))).toBe(true);
  }, 60_000);

  // 행 추가(W2 셋째 묶음): 본문에 놓인 표와 표 안의 표의 첫 행·마지막 행 아래에 행을 넣고 지운다(문서마다 본문 표 셋, 표 안의 표 셋까지).
  // 넣으면 그 표의 행이 하나 늘고, 새 칸은 모두 비어 있고, 모델이 기억하는 것이 문서를 새로 읽은 것과 같고, 저장해도 빠지는 것이 없다.
  // 표 안의 표에 넣으면 본문 문단 수는 그대로다. 지우면 처음과 같다. 넣지 못한 표는 문서가 그대로여야 한다. 글상자 안의 표는 넣지 않고 그대로 둔다.
  it.each(files)('%s: 본문 표와 표 안의 표에 행을 넣고 지우면 처음과 같고, 넣지 못하는 표는 건드리지 않는다', (name) => {
    const { Doc, bytes, kind } = open(name);
    const doc = new Doc(bytes);
    const model = new HwpModel(doc, kind);
    const first = model.formFacts();
    const dump = JSON.stringify(model.shapeDump());
    const same = (): void => {
      expect(JSON.stringify(model.shapeDump())).toBe(dump);
      expect(model.formFacts()).toEqual(first);
    };
    const bodyCount = first.paragraphs.filter((p) => p.place === 'body').length;
    const tables = [...first.tables.filter((t) => t.depth === 1 && !t.inBox).slice(0, 3), ...first.tables.filter((t) => t.depth > 1 && !t.inBox).slice(0, 3)];
    for (const t of tables) {
      for (const row of [...new Set([1, t.rows])]) {
        const added = model.addRow({ table: t.number, row });
        if (!added.ok) {
          same();
          continue;
        }
        const now = model.formFacts();
        expect(now.tables.find((x) => x.number === t.number)?.rows, `${name} 표 ${t.number} ${row}행`).toBe(t.rows + 1);
        expect(added.paragraphs.map((p) => now.paragraphs[p]?.text)).toEqual(added.paragraphs.map(() => ''));
        expect(now.paragraphs.length).toBe(first.paragraphs.length + added.paragraphs.length);
        expect(now.paragraphs.filter((p) => p.place === 'body').length).toBe(bodyCount);
        expect(now).toEqual(new HwpModel(doc, kind).formFacts());
        expect(model.exportBytes().lossCount).toBe(0);
        const undone = model.undoRow(added.undo);
        expect(undone.ok, `${name} 표 ${t.number} ${row}행 지우기: ${undone.ok ? '' : undone.message}`).toBe(true);
        same();
      }
    }
    const boxed = first.tables.find((t) => t.inBox);
    if (boxed) {
      const r = model.addRow({ table: boxed.number, row: 1 });
      expect(r.ok ? 'ok' : r.reason).toBe('unsupported');
      same();
    }
  }, 120_000);

  it.skipIf(!files.includes(GIANT))('거대한 표 문서에서도 표 안의 글 150곳을 한 묶음으로 빠르게 고친다', async () => {
    const { Doc, bytes, kind } = open(GIANT);
    const model = new HwpModel(new Doc(bytes), kind);
    const picked = model
      .summarize()
      .paragraphs.filter((p) => p.cell && [...p.text].length >= 4)
      .slice(0, 150);
    expect(picked.length).toBe(150);
    const ops: Op[] = picked.map((p) => ({ type: 'replaceText', paragraph: p.index, find: [...p.text].slice(0, 2).join(''), replace: 'ZZ', at: 0 }));
    const started = performance.now();
    const applied = await model.apply(ops);
    const seconds = (performance.now() - started) / 1000;
    expect(applied.ok).toBe(true);
    expect(seconds, `150건 적용에 ${seconds.toFixed(1)}초 걸렸어요`).toBeLessThan(20);
  }, 120_000);
});
