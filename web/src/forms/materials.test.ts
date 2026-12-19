import { MAX_FILL_MATERIALS, MAX_MATERIAL_PARAGRAPHS } from '@alldoc/shared';
import { describe, expect, it } from 'vitest';
import { chunkText, fileMaterial, makeMaterial, materialKind, materialLimitMessage, MAX_PARAGRAPH_CHARS, pastedMaterial, splitPasted, summaryMaterial, UNREADABLE_MATERIAL } from './materials';

/** jsdom 의 Blob 은 text() 가 없을 수 있어, 읽는 데 필요한 것만 흉내 낸 파일 */
const fakeFile = (name: string, body: string) => ({ name, size: body.length, text: async () => body }) as unknown as File;

describe('자료: 붙여넣은 글', () => {
  it('줄바꿈으로 문단을 나누고 빈 줄과 앞뒤 공백은 뺀다', () => {
    expect(splitPasted('  첫 문단 \r\n\r\n둘째\n   \n셋째\r넷째')).toEqual(['첫 문단', '둘째', '셋째', '넷째']);
  });

  it('글자 수는 문단 글자 수의 합이다', () => {
    const r = pastedMaterial('m1', '붙여넣은 글 1', '가나다\n라마');
    expect(r).toEqual({ ok: true, material: { id: 'm1', name: '붙여넣은 글 1', paragraphs: ['가나다', '라마'], chars: 5 } });
  });

  it('빈 글은 거절한다', () => {
    const r = pastedMaterial('m1', 'x', ' \n \r\n');
    expect(r.ok).toBe(false);
  });
});

describe('자료: 긴 문단과 상한', () => {
  it('문단 하나가 20,000자를 넘으면 20,000자씩 나눈다', () => {
    expect(MAX_PARAGRAPH_CHARS).toBe(20_000);
    const r = pastedMaterial('m1', 'x', '가'.repeat(45_000));
    expect(r.ok && r.material.paragraphs.map((p) => p.length)).toEqual([20_000, 20_000, 5_000]);
    expect(r.ok && r.material.chars).toBe(45_000);
  });

  it('서로게이트 쌍은 가운데에서 자르지 않는다', () => {
    const text = `${'a'.repeat(19_999)}😀${'b'.repeat(10)}`;
    const parts = chunkText(text);
    expect(parts.map((p) => p.length)).toEqual([19_999, 12]);
    expect(parts.join('')).toBe(text);
  });

  it('문단이 4,000개를 넘으면 거절한다', () => {
    const many = Array.from({ length: MAX_MATERIAL_PARAGRAPHS + 1 }, (_, i) => `줄 ${i}`);
    const r = makeMaterial('m1', 'x', many);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toContain('4,000');
    expect(makeMaterial('m1', 'x', many.slice(0, MAX_MATERIAL_PARAGRAPHS)).ok).toBe(true);
  });

  it('자료는 10개까지다', () => {
    expect(materialLimitMessage(MAX_FILL_MATERIALS - 1)).toBeNull();
    expect(materialLimitMessage(MAX_FILL_MATERIALS)).toContain('10개');
  });
});

describe('자료: 파일', () => {
  it('확장자로 읽을 수 있는 형식을 가린다', () => {
    expect(materialKind('a.TXT')).toEqual({ ok: true, kind: 'txt' });
    expect(materialKind('a.md')).toEqual({ ok: true, kind: 'md' });
    expect(materialKind('a.hwpx')).toEqual({ ok: true, kind: 'hwpx' });
    for (const bad of ['a.pdf', 'a.xlsx', 'a.tex', '이름만']) expect(materialKind(bad)).toEqual({ ok: false, message: UNREADABLE_MATERIAL });
    expect(UNREADABLE_MATERIAL).toContain('아직 자료로 읽을 수 없는 형식이에요');
  });

  it('PDF 는 파일 이름을 앞에 붙여 거절한다', async () => {
    const r = await fileMaterial('m1', fakeFile('참고.pdf', 'x'));
    expect(r).toEqual({ ok: false, message: `참고.pdf: ${UNREADABLE_MATERIAL}` });
  });

  it('TXT 는 문단의 글만 문서 순서로 읽는다', async () => {
    const r = await fileMaterial('m2', fakeFile('메모.txt', '대표자: 홍길동\n\n연락처: 010\n'));
    expect(r).toEqual({ ok: true, material: { id: 'm2', name: '메모.txt', paragraphs: ['대표자: 홍길동', '연락처: 010'], chars: 16 } });
  });

  it('빈 파일과 글이 없는 파일은 거절한다', async () => {
    expect((await fileMaterial('m1', fakeFile('빈.txt', ''))).ok).toBe(false);
    const blank = await fileMaterial('m1', fakeFile('공백.txt', '  \n \n'));
    expect(blank.ok).toBe(false);
    expect(!blank.ok && blank.message).toContain('공백.txt');
  });

  it('읽기에 실패하면 그 메시지를 보여 준다', async () => {
    const broken = { name: '깨짐.txt', size: 5, text: async () => Promise.reject(new Error('읽다가 멈췄어요')) } as unknown as File;
    expect(await fileMaterial('m1', broken)).toEqual({ ok: false, message: '깨짐.txt: 읽다가 멈췄어요' });
  });

  it('문서 요약에서는 빈 글을 빼고 문단 번호 순으로 뽑는다', () => {
    const para = (index: number, text: string) => ({ index, text, char: {}, para: {} });
    const r = summaryMaterial('m1', 'a.hwp', { paragraphs: [para(2, '셋째'), para(0, '첫째'), para(1, '  ')] });
    expect(r.ok && r.material.paragraphs).toEqual(['첫째', '셋째']);
  });
});
