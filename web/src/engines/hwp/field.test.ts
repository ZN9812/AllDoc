// 누름틀(입력 칸)에 바로 붙은 글을 바꿀 때 새 글이 누름틀 값으로 들어가지 않게 하는 보호 장치 시험.
// 코어(@rhwp/core)는 빈 누름틀의 자리에 글을 넣으면 그 글을 누름틀 값으로 넣는다. planReplace 는 그런 자리를 피하는 방법을 고른다.
import { describe, expect, it } from 'vitest';
import { textGuard } from '@alldoc/shared';
import type { HwpDocument } from '@rhwp/core';
import { HwpModel, planReplace, type HwpFormat } from './model';
import { loadNodeCore, openSample, openTableSample } from './testing';

const Doc = loadNodeCore();

interface FieldInfo {
  name: string;
  value: string;
  start: number;
  end: number;
  inCell: boolean;
  para: number;
}

/** 문서의 누름틀 목록(코어의 getFieldList 를 읽기 쉽게 줄인 것) */
function fieldsOf(doc: HwpDocument): FieldInfo[] {
  const list = JSON.parse(doc.getFieldList()) as Array<{ name: string; value: string; startCharIdx: number; endCharIdx: number; location: { paraIndex: number; path?: unknown[] } }>;
  return list.map((f) => ({ name: f.name, value: f.value, start: f.startCharIdx, end: f.endCharIdx, inCell: !!f.location.path, para: f.location.paraIndex }));
}

describe('planReplace: 누름틀 둘레의 글을 바꿀 방법', () => {
  const empty = (at: number) => ({ start: at, end: at });
  it.each([
    ['누름틀이 없으면 core', 3, 2, 2, [], 'core'],
    ['지우기만(added 0)이면 core', 4, 2, 0, [empty(6)], 'core'],
    ['떨어진 누름틀이면 core', 0, 2, 2, [empty(6)], 'core'],
    ['바로 뒤 빈 누름틀 + 길이 2 면 inner', 4, 2, 1, [empty(6)], 'inner'],
    ['바로 뒤 빈 누름틀 + 길이 1 이면 before', 5, 1, 2, [empty(6)], 'before'],
    ['길이 1 이고 앞뒤 모두 누름틀이면 null', 5, 1, 1, [empty(5), empty(6)], null],
    ['길이 0(끼워 넣기)이 빈 누름틀 자리면 null', 6, 0, 1, [empty(6)], null],
    ['바로 앞에서 끝나는 누름틀만 있으면 after', 4, 2, 2, [empty(4)], 'after'],
    ['누름틀 값 안의 글(겹침)이면 core', 7, 2, 2, [{ start: 6, end: 10 }], 'core'],
    ['누름틀에 걸친 글이면 core', 4, 4, 2, [{ start: 6, end: 10 }], 'core'],
  ] as const)('%s', (_name, start, length, added, fields, want) => {
    expect(planReplace(start, length, added, fields)).toBe(want);
  });
});

const FORMATS: HwpFormat[] = ['hwp', 'hwpx'];

describe.each(FORMATS)('누름틀 옆 글 바꾸기 (%s, 진짜 코어)', (format) => {
  const BODY = '회사명 : ';
  /** "회사명 : " 문단 끝에 빈 누름틀을 넣은 문서 */
  const openBody = () =>
    openSample([BODY, '이름:  귀하', '다음'], format, (d) => {
      d.insertClickHereField(0, 0, 6, '회사명을 입력하세요', '', '회사', true);
      d.insertClickHereField(0, 1, 4, '이름을 입력하세요', '', '이름', true);
    });
  const text = (m: HwpModel, i: number) => m.summarize().paragraphs.find((p) => p.index === i)?.text;
  const reopen = (m: HwpModel) => {
    const out = m.exportBytes();
    expect(out.lossCount).toBe(0);
    return { doc: new Doc(out.bytes), model: new HwpModel(new Doc(out.bytes), format) };
  };

  it('만든 문서를 다시 열면 누름틀 둘이 빈 값으로 제자리에 있다', () => {
    const { doc } = openBody();
    expect(fieldsOf(doc)).toEqual([
      { name: '회사', value: '', start: 6, end: 6, inCell: false, para: 0 },
      { name: '이름', value: '', start: 4, end: 4, inCell: false, para: 1 },
    ]);
  });

  it.each([
    ['(a) 앞 두 글자 ": " 를 ":" 로 (inner)', ': ', ':', undefined, '회사명 :'],
    ['(b) 바로 앞 한 글자 " " 를 두 글자로 (before)', ' ', '  ', 5, '회사명 :  '],
  ] as const)('%s: 글만 바뀌고 누름틀 값은 빈 값 그대로이며 되돌려진다', async (_name, find, replace, at, want) => {
    const { doc, model } = openBody();
    const before = fieldsOf(doc);
    const r = await model.apply([{ type: 'replaceText', paragraph: 0, find, replace, ...(at === undefined ? {} : { at }), guard: textGuard(BODY) }]);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(text(model, 0)).toBe(want);
    expect(fieldsOf(doc).map((f) => f.value)).toEqual(['', '']);
    expect(fieldsOf(doc).length).toBe(before.length);

    const re = reopen(model);
    expect(text(re.model, 0)).toBe(want);
    expect(fieldsOf(re.doc).map((f) => f.value)).toEqual(['', '']);
    expect(fieldsOf(re.doc).length).toBe(before.length);

    expect((await model.apply(r.inverse)).ok).toBe(true);
    expect(text(model, 0)).toBe(BODY);
    expect(fieldsOf(doc)).toEqual(before);
  });

  it('(c) 빈 누름틀 바로 앞 글자만 지우면 unsupported 이고 문서는 그대로다', async () => {
    const { doc, model } = openBody();
    const before = fieldsOf(doc);
    const r = await model.apply([{ type: 'replaceText', paragraph: 0, find: ' ', replace: '', at: 5, guard: textGuard(BODY) }]);
    expect(r).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(text(model, 0)).toBe(BODY);
    expect(fieldsOf(doc)).toEqual(before);
  });

  it('(d) 누름틀 자리에 글만 끼워 넣으면 unsupported 이고 문서는 그대로다', async () => {
    const { doc, model } = openBody();
    const before = fieldsOf(doc);
    const r = await model.apply([{ type: 'replaceText', paragraph: 0, find: '', replace: '귀사', at: 6, guard: textGuard(BODY) }]);
    expect(r).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(text(model, 0)).toBe(BODY);
    expect(fieldsOf(doc)).toEqual(before);
  });

  it('(e) 누름틀에서 떨어진 글은 평소처럼 바뀌고 누름틀 값은 그대로다', async () => {
    const { doc, model } = openBody();
    const r = await model.apply([{ type: 'replaceText', paragraph: 0, find: '회사', replace: '업체', guard: textGuard(BODY) }]);
    expect(r).toMatchObject({ ok: true });
    expect(text(model, 0)).toBe('업체명 : ');
    expect(fieldsOf(doc).map((f) => f.value)).toEqual(['', '']);
    expect(fieldsOf(doc)[0]).toMatchObject({ start: 6, end: 6 });
    expect(fieldsOf(reopen(model).doc).map((f) => f.value)).toEqual(['', '']);
  });

  it('(f) 누름틀 뒤에 글이 이어지는 문단에서 누름틀 바로 뒤 글을 바꿔도 누름틀 값은 그대로다', async () => {
    const line = '이름:  귀하';
    const { doc, model } = openBody();
    const r = await model.apply([{ type: 'replaceText', paragraph: 1, find: ' 귀하', replace: ' 귀중', guard: textGuard(line) }]);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(text(model, 1)).toBe('이름:  귀중');
    expect(fieldsOf(doc).map((f) => f.value)).toEqual(['', '']);
    const re = reopen(model);
    expect(text(re.model, 1)).toBe('이름:  귀중');
    expect(fieldsOf(re.doc).map((f) => f.value)).toEqual(['', '']);
    expect((await model.apply(r.inverse)).ok).toBe(true);
    expect(text(model, 1)).toBe(line);
    expect(fieldsOf(doc).map((f) => f.value)).toEqual(['', '']);
  });

  it('표 칸: 칸 글 "성명 : " 뒤의 빈 누름틀 앞 글을 바꿔도 누름틀 값이 비어 있고 되돌려진다', async () => {
    const { doc, model } = openTableSample({ cells: [['성명 : ', '값']] }, format, (d) => {
      d.insertClickHereFieldByPath(0, 0, JSON.stringify([{ controlIndex: 2, cellIndex: 0, cellParaIndex: 0 }]), 5, '성명을 입력하세요', '', '성명', true);
    });
    const cell = (m: HwpModel) => m.summarize().paragraphs.find((p) => p.cell && p.text.startsWith('성명'));
    const first = cell(model);
    expect(first?.text).toBe('성명 : ');
    const idx = first!.index;
    expect(fieldsOf(doc)).toEqual([{ name: '성명', value: '', start: 5, end: 5, inCell: true, para: 0 }]);

    const r = await model.apply([{ type: 'replaceText', paragraph: idx, find: ': ', replace: ':', guard: textGuard('성명 : ') }]);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(cell(model)?.text).toBe('성명 :');
    expect(fieldsOf(doc).map((f) => f.value)).toEqual(['']);

    const re = reopen(model);
    expect(re.model.summarize().paragraphs.find((p) => p.cell && p.text.startsWith('성명'))?.text).toBe('성명 :');
    expect(fieldsOf(re.doc)).toHaveLength(1);
    expect(fieldsOf(re.doc)[0]?.value).toBe('');

    expect((await model.apply(r.inverse)).ok).toBe(true);
    expect(cell(model)?.text).toBe('성명 : ');
    expect(fieldsOf(doc)).toEqual([{ name: '성명', value: '', start: 5, end: 5, inCell: true, para: 0 }]);
  });

  it('값이 채워진 누름틀의 값 안 글을 바꾸면 예전 방식 그대로 되고 누름틀 값이 바뀐다', async () => {
    const { doc, model } = openSample([BODY], format, (d) => {
      d.insertClickHereField(0, 0, 6, '회사명을 입력하세요', '', '회사', true);
      d.setFieldValue(1, '홍길동');
    });
    const full = text(model, 0)!;
    expect(full).toBe('회사명 : 홍길동');
    expect(fieldsOf(doc)[0]).toMatchObject({ value: '홍길동', start: 6, end: 9 });
    const r = await model.apply([{ type: 'replaceText', paragraph: 0, find: '길동', replace: '철수', guard: textGuard(full) }]);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(text(model, 0)).toBe('회사명 : 홍철수');
    expect(fieldsOf(doc)[0]?.value).toBe('홍철수');
    expect(fieldsOf(reopen(model).doc)[0]?.value).toBe('홍철수');
    expect((await model.apply(r.inverse)).ok).toBe(true);
    expect(fieldsOf(doc)[0]?.value).toBe('홍길동');
  });
});
