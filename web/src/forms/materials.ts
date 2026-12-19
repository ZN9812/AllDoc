import { kindFromName, MAX_FILE_BYTES, MAX_FILL_MATERIALS, MAX_MATERIAL_PARAGRAPHS, type DocKind, type DocSummary } from '@alldoc/shared';
import { summarizeBlob } from '../engines/headless';
import { DOCX_ENABLED } from '../lib/features';

// AI 로 채우기(W3)의 근거 자료. 붙여넣은 글과 문서 파일을 문단 목록으로 바꾼다.
// 자료는 브라우저 메모리에만 두고, AI 에 요청할 때만 서버로 보낸다(서버는 보관하지 않는다). 순수 함수 위주이고 화면과 store 에 기대지 않는다.

/** 문단 하나의 상한(shared 의 FillMaterialSchema 와 같다). 넘으면 이 길이로 나눈다. */
export const MAX_PARAGRAPH_CHARS = 20_000;

export interface Material {
  /** "m1", "m2", … (지워도 다시 쓰지 않는다) */
  id: string;
  /** 사용자에게 보이는 이름(파일 이름 또는 "붙여넣은 글 1") */
  name: string;
  paragraphs: string[];
  /** 문단 글자 수의 합 */
  chars: number;
}

export type MaterialResult = { ok: true; material: Material } | { ok: false; message: string };

const fail = (message: string): MaterialResult => ({ ok: false, message });

/** 자료로 읽을 수 있는 형식(Word 는 끈 빌드에서 뺀다) */
export const MATERIAL_KINDS: readonly DocKind[] = DOCX_ENABLED ? ['txt', 'md', 'hwp', 'hwpx', 'docx'] : ['txt', 'md', 'hwp', 'hwpx'];
/** 파일 고르기 창에 보일 확장자 */
export const MATERIAL_ACCEPT = DOCX_ENABLED ? '.txt,.md,.markdown,.hwp,.hwpx,.docx' : '.txt,.md,.markdown,.hwp,.hwpx';
export const UNREADABLE_MATERIAL = `아직 자료로 읽을 수 없는 형식이에요(${DOCX_ENABLED ? 'TXT·MD·한글·Word' : 'TXT·MD·한글'} 만 돼요).`;

/** 글 하나를 maxLen 글자(UTF-16 단위)씩 나눈다. 서로게이트 쌍은 가운데에서 자르지 않는다. */
export function chunkText(text: string, maxLen: number = MAX_PARAGRAPH_CHARS): string[] {
  if (text.length <= maxLen) return [text];
  const out: string[] = [];
  let at = 0;
  while (at < text.length) {
    let end = Math.min(at + maxLen, text.length);
    if (end < text.length) {
      const last = text.charCodeAt(end - 1);
      if (last >= 0xd800 && last <= 0xdbff) end -= 1;
    }
    out.push(text.slice(at, end));
    at = end;
  }
  return out;
}

/** 문단 글들에서 빈 글을 빼고(앞뒤 공백도 뺀다) 너무 긴 문단을 나눈다 */
export function toParagraphs(texts: readonly string[]): string[] {
  return texts.flatMap((t) => {
    const s = t.trim();
    return s === '' ? [] : chunkText(s);
  });
}

/** 붙여넣은 글을 줄바꿈으로 나눠 빈 줄을 뺀 문단 목록으로 */
export const splitPasted = (text: string): string[] => toParagraphs(text.split(/\r\n|\r|\n/));

export const countChars = (paragraphs: readonly string[]): number => paragraphs.reduce((n, p) => n + p.length, 0);

/** 문단 목록으로 자료를 만든다. 비었거나 문단이 너무 많으면 거절한다. */
export function makeMaterial(id: string, name: string, paragraphs: string[]): MaterialResult {
  if (paragraphs.length === 0) return fail('읽을 수 있는 글이 없어요.');
  if (paragraphs.length > MAX_MATERIAL_PARAGRAPHS) {
    return fail(`문단이 ${MAX_MATERIAL_PARAGRAPHS.toLocaleString('ko-KR')}개를 넘어 자료로 쓸 수 없어요(${paragraphs.length.toLocaleString('ko-KR')}개). 나누어 올려 주세요.`);
  }
  return { ok: true, material: { id, name, paragraphs, chars: countChars(paragraphs) } };
}

export const pastedMaterial = (id: string, name: string, text: string): MaterialResult => makeMaterial(id, name, splitPasted(text));

/** 문서 요약에서 문단 글만(빈 글 제외) 문서 순서로 뽑아 자료로 만든다 */
export const summaryMaterial = (id: string, name: string, summary: Pick<DocSummary, 'paragraphs'>): MaterialResult =>
  makeMaterial(id, name, toParagraphs([...summary.paragraphs].sort((a, b) => a.index - b.index).map((p) => p.text)));

/** 자료를 더 받을 수 있는가 */
export const materialLimitMessage = (count: number): string | null =>
  count >= MAX_FILL_MATERIALS ? `자료는 ${MAX_FILL_MATERIALS}개까지 쓸 수 있어요. 안 쓰는 자료를 지우고 추가해 주세요.` : null;

/** 파일 이름으로 자료로 읽을 형식을 정한다. 읽을 수 없으면 사용자에게 보일 문장 */
export function materialKind(name: string): { ok: true; kind: DocKind } | { ok: false; message: string } {
  const kind = kindFromName(name);
  if (!kind || !MATERIAL_KINDS.includes(kind)) return { ok: false, message: UNREADABLE_MATERIAL };
  return { ok: true, kind };
}

/** 파일을 편집기 없이 읽어 자료로 만든다. 실패하면 그 까닭을 문장으로 돌려준다. */
export async function fileMaterial(id: string, file: Pick<File, 'name' | 'size'> & Blob): Promise<MaterialResult> {
  const k = materialKind(file.name);
  if (!k.ok) return fail(`${file.name}: ${k.message}`);
  if (file.size === 0) return fail(`${file.name}: 빈 파일이에요.`);
  if (file.size > MAX_FILE_BYTES) return fail(`${file.name}: 파일이 너무 커요. ${Math.floor(MAX_FILE_BYTES / 1024 / 1024)}MB 이하만 읽을 수 있어요.`);
  let summary: DocSummary;
  try {
    summary = await summarizeBlob(k.kind, file);
  } catch (e) {
    return fail(`${file.name}: ${e instanceof Error && e.message ? e.message : '파일을 읽지 못했어요.'}`);
  }
  const made = summaryMaterial(id, file.name, summary);
  return made.ok ? made : fail(`${file.name}: ${made.message}`);
}
