import type { DocKind, DocSummary, FormAnalysis, Op } from '@alldoc/shared';
import type { FieldFill, FillResult, FillUndo, RowAdd, RowAddResult, UndoResult } from '../forms/fill';

/** 왼쪽 쪽 목록에 필요한 것. 엔진이 쪽을 알려 준다. */
export interface PagesApi {
  count: number;
  current: number;
  /** <img src> 에 넣을 주소(data: 또는 blob:). 못 만들면 null */
  thumb(index: number): Promise<string | null>;
  goTo(index: number): void;
}

/** 내려받기 선택지. run 은 파일을 만들어 돌려주고, action 은 파일 대신 편집기 기능을 연다(예: 인쇄 창에서 PDF 로 저장). */
export interface ExportOption {
  id: string;
  label: string;
  ext: string;
  run?(): Promise<Blob>;
  action?(): Promise<void>;
}

export type ApplyFailure = { ok: false; reason: 'stale' | 'unsupported' | 'failed'; message: string };
export type ApplyResult = { ok: true; inverse: Op[] } | ApplyFailure;

/** 문서 위에 "AI 가 고칠 곳"을 표시할 대상. find 가 있으면 그 글만, 없으면 문단 전체. */
export interface HighlightTarget {
  paragraph: number;
  find?: string;
}

export interface HighlightState {
  /** 아직 적용하지 않은 제안이 가리키는 곳(청록색으로 표시) */
  pending: HighlightTarget[];
  /** 지금 보고 있는 제안(카드에 마우스를 올린 것)이 가리키는 곳(더 진하게 표시) */
  focus: HighlightTarget[];
}

/** AI 에 보낼 범위(LaTeX 프로젝트만 쓴다). 다른 문서는 늘 문서 전체를 보낸다. */
export type TexScope = 'file' | 'selection' | 'project';

export interface SummarizeOptions {
  /** 지금 파일(기본) · 선택 영역 · 프로젝트 전체 */
  scope?: TexScope;
  /** 이 파일들과 주 파일만 보낸다(오류 고치기: 진단이 가리키는 파일). scope 보다 앞선다. */
  files?: string[];
}

/** 편집기 연결부(엔진)가 화면 쪽에 내주는 손잡이 */
export interface EngineHandle {
  readonly kind: DocKind;
  /** 서식 변경(setCharStyle, setParaStyle)을 지원하는지 */
  readonly canFormat: boolean;
  /** 지금 상태를 원본 형식의 파일로 */
  getBlob(): Promise<Blob>;
  /** 내려받기 선택지(원본 형식 + 다른 형식) */
  exportOptions(): ExportOption[];
  /** AI 와 서식 점검에 넘길 문서 요약. opts 는 LaTeX 프로젝트만 본다. */
  summarize(opts?: SummarizeOptions): Promise<DocSummary>;
  /** 양식 분석: 채울 곳·작성요령·규격을 찾는다. 문서를 바꾸지 않는다. 지원하지 않는 편집기에는 없다(지금은 한글만). */
  analyzeForm?(): Promise<FormAnalysis>;
  /** 양식 채우기: 채울 곳마다 글을 넣는다(여러 줄이면 문단을 늘린다). 한 곳은 전부 되거나 전혀 안 되고, 실패한 곳만 빼고 나머지를 넣는다. */
  fillForm?(fills: FieldFill[]): Promise<FillResult>;
  /** fillForm 으로 넣은 한 곳을 되돌린다. 그 뒤 그 자리를 고쳤으면 문서를 건드리지 않고 stale 로 알린다. */
  undoFill?(undo: FillUndo): Promise<UndoResult>;
  /** 표의 되풀이 행 아래에 같은 모양의 빈 행을 넣는다. 결과의 fields·cells 에 새 행의 채울 곳과 칸을 담아 준다. 본문에 놓인 표와 표 안의 표가 되고, 글상자 안의 표는 unsupported. */
  addRow?(at: RowAdd): Promise<RowAddResult>;
  /** addRow 로 넣은 행을 지운다. 그 행에 글이 들어 있거나 그 사이 표가 바뀌었으면 문서를 건드리지 않고 stale 로 알린다. */
  undoRow?(undo: FillUndo): Promise<UndoResult>;
  /** 변경을 한 묶음으로 적용한다. 하나라도 실패하면 모두 되돌리고 실패를 돌려준다. */
  apply(ops: Op[]): Promise<ApplyResult>;
  setHighlights(state: HighlightState): void;
  /** 문서에서 그 곳을 보여 준다(스크롤·커서 이동). 마우스를 올렸을 때가 아니라 사용자가 "문서에서 보기"나 점검 결과를 눌렀을 때만 부른다. 지원하지 않는 편집기는 없다. */
  reveal?(target: HighlightTarget): void;
  /** 방금 내려받은 저장본을 이 브라우저에 보관했음을 편집기에 알린다(편집기 안의 "저장 안 됨" 표시와 복구 임시본을 정리하는 데 쓴다). */
  markSaved?(): Promise<void>;
  /** 화면을 떠나기 직전에 부른다. 하던 변경(채우기·적용)이 끝나기를 기다리고, 아직 알리지 않은 변경이 있으면 onDirty 로 알린다. 변경을 바로 알리는 편집기는 없다. */
  settle?(): Promise<void>;
  /**
   * 자동 저장. 있으면 화면(EditorPage)이 getBlob + saveWorking 대신 이것을 부른다(LaTeX 프로젝트는 바뀐 파일만 저장한다).
   * 부르는 즉시 저장할 내용을 잡아 두어야 한다(엔진이 닫힌 뒤에도 저장되도록).
   */
  persist?(): Promise<{ updatedAt: number }>;
}

export interface LoadedDoc {
  id: string;
  name: string;
  kind: DocKind;
  blob: Blob;
  /** 처음 연 파일 그대로(채우다 만 양식을 다시 분석할 때 기준으로 쓴다) */
  original?: Blob;
}

export interface EngineProps {
  doc: LoadedDoc;
  /** 도구줄 칸. 엔진이 자기 도구줄을 여기에 그린다. 비어 있으면 도구줄이 숨는다. */
  toolsHost: HTMLElement | null;
  onReady(handle: EngineHandle): void;
  /** 사용자가 문서를 고쳤을 때(자동 저장 신호) */
  onDirty(): void;
  onPages(pages: PagesApi | null): void;
  onError(message: string): void;
  /** 사용자에게 잠깐 알릴 안내(예: "표 안의 글이라 그 표가 있는 곳으로 이동했어요"). 없어도 동작한다. */
  onNotice?(message: string): void;
}
