import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FormField, FormRule } from '@alldoc/shared';
import { applyChoices, BRACKET_MARK, DEFAULT_BOX_MARK, readChoices, type Choice } from '../forms/choices';
import { isAiKind } from '../forms/aifill';
import { isFillable } from '../forms/fill';
import { isBulletKeep } from '../forms/text';
import { toast } from '../state/toast';
import { AiBlankNote, AiNotes } from './AiNotes';
import AiFillBox from './AiFillBox';
import { cellGuidesOf, draftText, valuePart, writtenText } from './formFill';
import { FORM_KIND_NAME, clip, fieldPlace, fieldTitle, formCounts, groupFields, initialOpenSections, isEmptyAnalysis, kindSummary, limitLabel, pagesNote, sameNote, sectionFieldCount, type FieldSection } from './formView';
import { rowKey, selectWrittenCount, useEditor, type FillRecord } from './store';

/**
 * 양식 탭(docs/WORKFLOW.md W1·W2): 채울 곳·작성요령·규격을 찾아 보여 주고, 채울 곳에 글을 직접 써서 문서에 넣는다(엔진이 지원할 때).
 * 분석은 문서를 바꾸지 않고 AI 도 부르지 않는다. 문서는 "넣기"를 눌렀을 때만 바뀐다.
 */
export default function FormPane() {
  const engine = useEditor((s) => s.engine);
  const form = useEditor((s) => s.form);
  const run = useEditor((s) => s.runFormAnalysis);
  const flash = useEditor((s) => s.flash);
  const running = form.status === 'running';
  const supported = !!engine?.analyzeForm;
  const canFill = !!engine?.fillForm;
  const canRows = !!engine?.addRow;
  const working = useEditor((s) => s.fill.working);
  const written = useEditor(selectWrittenCount);
  const fillAll = useEditor((s) => s.fillAll);
  const orphans = useEditor((s) => s.fill.orphans);
  const records = useEditor((s) => s.fill.records);
  const left = useEditor((s) => s.fill.left !== null);
  const analysis = form.analysis;
  const stale = form.stale;
  /** 문서가 바뀌었거나 다시 분석하는 중이면 지금 보이는 목록의 문단 번호를 믿을 수 없다 */
  const locked = stale || running || working;

  // 문서가 바뀐 뒤에는 문단 번호가 어긋날 수 있으니 누르지 못하게 한다.
  const reveal = useCallback(
    (paragraphs: number[]) => {
      if (locked || paragraphs.length === 0) return;
      flash(paragraphs.map((paragraph) => ({ paragraph })));
    },
    [locked, flash],
  );

  if (!analysis) {
    return (
      <div className="pane" id="pane-form" role="tabpanel" aria-labelledby="tab-form" data-testid="form-pane">
        <p className="fm-intro">채울 곳, 작성요령, 규격을 찾아 보여 줘요. 분석은 문서를 바꾸지 않고, 이 기기 안에서만 읽으며 AI 사용 횟수를 쓰지 않아요.{supported && canFill ? ' 찾은 곳에는 글을 직접 써서 문서에 넣을 수 있어요.' : ''}</p>
        <button type="button" className="btn primary" disabled={running || !supported} onClick={() => void run()} data-testid="form-analyze">
          양식 분석
        </button>
        {running && (
          <p className="empty" role="status" data-testid="form-running">
            문서를 읽는 중…
          </p>
        )}
        {left && (
          <p className="quota" data-testid="form-left">
            전에 쓰고 넣지 않은 글이 있어요. 양식 분석을 누르면 같은 칸으로 이어 줘요.
          </p>
        )}
        {orphans.length > 0 && <Orphans orphans={orphans} />}
        {form.error && !running && (
          <p className="quota" role="alert" data-testid="form-error">
            {form.error}
          </p>
        )}
      </div>
    );
  }

  const counts = formCounts(analysis);
  const kinds = kindSummary(analysis.fields);

  return (
    <div className="pane" id="pane-form" role="tabpanel" aria-labelledby="tab-form" data-testid="form-pane">
      {stale && (
        <div className="fm-stale" role="alert" data-testid="form-stale">
          <span>분석한 뒤 문서가 바뀌었어요. 다시 분석해 주세요.</span>
          {written > 0 && <span className="fm-sub">쓴 글은 다시 분석해도 같은 칸으로 이어 줘요.</span>}
          <button type="button" className="btn primary sm" disabled={running} onClick={() => void run()} data-testid="form-reanalyze">
            양식 분석
          </button>
        </div>
      )}

      <ul className="fm-sum" data-testid="form-summary">
        <li>
          <b data-testid="form-count-fields">{counts.fields}</b>
          <span>채울 곳</span>
        </li>
        <li>
          <b data-testid="form-count-guides">{counts.guides}</b>
          <span>작성요령</span>
        </li>
        <li>
          <b data-testid="form-count-rules">{counts.rules}</b>
          <span>규격</span>
        </li>
        <li>
          <b data-testid="form-count-pages">{counts.pages ?? '-'}</b>
          <span>지금 쪽수</span>
        </li>
      </ul>
      {kinds !== '' && (
        <p className="fm-kinds" data-testid="form-kinds">
          {kinds}
        </p>
      )}

      {!stale && (
        <div>
          <button type="button" className="btn ghost sm" disabled={running} onClick={() => void run()} data-testid="form-reanalyze">
            다시 분석
          </button>
        </div>
      )}
      {running && (
        <p className="empty" role="status" data-testid="form-running">
          문서를 읽는 중…
        </p>
      )}
      {form.error && !running && (
        <p className="quota" role="alert" data-testid="form-error">
          {form.error}
        </p>
      )}

      {isEmptyAnalysis(analysis) && (
        <p className="empty" data-testid="form-none">
          채울 곳을 찾지 못했어요. 양식이 아닌 문서일 수 있어요.
        </p>
      )}

      {canFill && analysis.fields.some(isAiKind) && <AiFillBox locked={locked} />}

      {canFill && analysis.fields.some(isFillable) && (
        <div className="fm-fillbar" data-testid="form-fillbar">
          <button type="button" className="btn primary sm" disabled={locked || written === 0} onClick={() => void fillAll()} data-testid="form-fill-all">
            {written > 0 ? `쓴 글 ${written}곳 모두 넣기` : '쓴 글 모두 넣기'}
          </button>
          <p className="quota" data-testid="form-fill-hint">
            칸마다 글을 쓰고 넣기를 누르면 문서에 들어가요. 여러 줄을 쓰면 문단이 늘어나고, 글머리 줄은 줄마다 글머리가 붙어요. 고르는 칸은 보기를 눌러 고르고, 넣은 것은 되돌릴 수 있어요.{canRows ? ' 표의 되풀이 행은 "아래에 행 추가"로 같은 모양의 빈 행을 더할 수 있어요.' : ''}
          </p>
        </div>
      )}

      {orphans.length > 0 && <Orphans orphans={orphans} />}
      {records.some((r) => r.fieldId === null) && <Detached records={records.filter((r) => r.fieldId === null)} />}

      {analysis.fields.length > 0 && <FieldSections fields={analysis.fields} locked={locked} reveal={reveal} canFill={canFill} />}

      {analysis.guides.length > 0 && (
        <section className="fm-group" aria-label="작성요령" data-testid="form-guides">
          <h3>작성요령</h3>
          <ul className="fm-list">
            {analysis.guides.map((g) => (
              <li key={g.id}>
                <TextButton text={g.text} sub={g.section} disabled={locked} onPick={() => reveal(g.paragraphs)} testid="form-guide" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {analysis.rules.length > 0 && (
        <section className="fm-group" aria-label="규격" data-testid="form-rules">
          <h3>규격</h3>
          <ul className="fm-list">
            {analysis.rules.map((r) => (
              <li key={r.id}>
                <RuleButton rule={r} pageCount={analysis.pageCount} disabled={locked} onPick={() => reveal(r.paragraphs)} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="quota" data-testid="form-caveat">
        글의 색과 표 모양을 보고 찾은 것이라 빠지거나 잘못 잡힌 칸이 있을 수 있어요.
      </p>
    </div>
  );
}

/** 문단 번호만 다르고 같은 채울 곳들인가 */
const sameFields = (a: FormField[], b: FormField[]): boolean => a.length === b.length && a.every((f, i) => f.id === b[i]?.id && f.label === b[i]?.label && f.section === b[i]?.section);

/** 채울 곳을 큰 제목별로 접고 펼친다. 접힌 제목 아래는 그리지 않는다(양식 하나에 2,000곳이 넘을 수 있다). 새 분석 결과가 오면 처음 상태로 돌아간다. */
function FieldSections({ fields, locked, reveal, canFill }: { fields: FormField[]; locked: boolean; reveal: (paragraphs: number[]) => void; canFill: boolean }) {
  const [state, setState] = useState(() => {
    const sections = groupFields(fields);
    return { src: fields, sections, open: initialOpenSections(sections) };
  });
  let cur = state;
  if (state.src !== fields) {
    const sections = groupFields(fields);
    // 글을 넣거나 되돌려 문단 번호만 옮겨진 목록이면 펼쳐 둔 제목을 그대로 둔다.
    cur = { src: fields, sections, open: sameFields(state.src, fields) ? state.open : initialOpenSections(sections) };
    setState(cur);
  }
  const toggle = (name: string) =>
    setState((prev) => {
      const open = new Set(prev.open);
      if (!open.delete(name)) open.add(name);
      return { ...prev, open };
    });

  return (
    <section className="fm-group" aria-label="채울 곳" data-testid="form-fields">
      <h3>채울 곳</h3>
      {cur.sections.map((sec, i) => (
        <SectionBlock key={sec.section || '_none'} sec={sec} index={i} open={cur.open.has(sec.section)} onToggle={() => toggle(sec.section)} locked={locked} reveal={reveal} canFill={canFill} />
      ))}
    </section>
  );
}

function SectionBlock({ sec, index, open, onToggle, locked, reveal, canFill }: { sec: FieldSection; index: number; open: boolean; onToggle: () => void; locked: boolean; reveal: (paragraphs: number[]) => void; canFill: boolean }) {
  const listId = `fm-sec-${index}`;
  const aiCount = useEditor((s) => aiSuggestionCount(s.fill.drafts, sectionFields(sec)));
  return (
    <div className="fm-sec" data-testid="form-section">
      <h4>
        <button type="button" className="fm-sec-btn" aria-expanded={open} aria-controls={listId} onClick={onToggle} data-testid="form-section-toggle">
          <span className="fm-caret" aria-hidden="true">
            {open ? '▾' : '▸'}
          </span>
          <span className="fm-sec-name">{sec.title}</span>
          <small>{sectionFieldCount(sec)}칸</small>
          {aiCount > 0 && (
            <em className="fm-kind fm-ai-badge" data-testid="form-section-ai">
              AI 제안 {aiCount}
            </em>
          )}
        </button>
      </h4>
      <div id={listId} hidden={!open}>
        {open && (
          <ul className="fm-list">
            {sec.entries.map((e) =>
              e.type === 'field' ? (
                <li key={e.field.id}>
                  <FieldCard field={e.field} locked={locked} reveal={reveal} canFill={canFill} />
                  {e.field.row && <RowTools table={e.field.row.table} row={e.field.row.row} locked={locked} />}
                </li>
              ) : (
                // 행을 넣거나 지워도 같은 행이 같은 칸 상태를 쓰도록, 행 번호가 아니라 첫 칸의 번호로 구분한다.
                <li key={e.fields[0]?.id ?? e.key}>
                  <RowGroup title={e.title} fields={e.fields} locked={locked} reveal={reveal} canFill={canFill} />
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

/** 같은 표의 같은 행 묶음. 닫혀 있는 동안은 안쪽 단추를 그리지 않는다. 넣은 행은 처음부터 펼쳐 보인다. */
function RowGroup({ title, fields, locked, reveal, canFill }: { title: string; fields: FormField[]; locked: boolean; reveal: (paragraphs: number[]) => void; canFill: boolean }) {
  const at = fields[0]?.row;
  const added = useEditor((s) => (at ? s.fill.rows.some((r) => r.table === at.table && r.row === at.row) : false));
  const aiCount = useEditor((s) => aiSuggestionCount(s.fill.drafts, fields));
  const [open, setOpen] = useState(added || aiCount > 0);
  // AI 제안이 새로 생기면 닫힌 행 묶음을 펼쳐 찾을 수 있게 한다.
  useEffect(() => {
    if (aiCount > 0) setOpen(true);
  }, [aiCount]);
  const sample = fields[0];
  return (
    <details className="fm-row" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="form-row-group">
      <summary>
        {title} <small>{fields.length}칸</small>
        {added && <em className="fm-kind fm-ok fm-rowtag">넣은 행</em>}
      </summary>
      {open && (
        <>
          <ul className="fm-list">
            {fields.map((f) => (
              <li key={f.id}>
                <FieldCard field={f} locked={locked} reveal={reveal} canFill={canFill} />
              </li>
            ))}
          </ul>
          {at && sample && <RowTools table={at.table} row={at.row} locked={locked} />}
        </>
      )}
    </details>
  );
}

/**
 * 행 아래에 행 추가 단추와, 넣은 행이면 "행 지우기". 엔진이 행 넣기를 지원하지 않으면 아무것도 그리지 않고,
 * 본문 표(깊이 1)가 아니면 단추 대신 안내를 보인다. 목록이 잠긴 동안에는 누를 수 없다.
 */
function RowTools({ table, row, locked }: { table: number; row: number; locked: boolean }) {
  const canAdd = useEditor((s) => !!s.engine?.addRow);
  const rec = useEditor((s) => s.fill.rows.find((r) => r.table === table && r.row === row));
  const addFailure = useEditor((s) => s.fill.rowFailures[rowKey(table, row)]);
  const addRow = useEditor((s) => s.addRow);
  const undoRow = useEditor((s) => s.undoRow);
  if (!canAdd) return null;
  return (
    <div className="fm-rowtools">
      {rec && (
        <div className="fm-rowadded" data-testid="form-row-added">
          <em className="fm-kind fm-ok">넣은 행</em>
          {rec.status === 'undoing' && <span className="quota">지우는 중…</span>}
          <button type="button" className="btn ghost sm" disabled={locked || rec.status !== 'done'} onClick={() => void undoRow(rec.id)} data-testid="form-row-undo">
            행 지우기
          </button>
          {rec.message && (
            <p className="fm-fail" role="alert" data-testid="form-row-error">
              {rec.message}
            </p>
          )}
        </div>
      )}
      <button type="button" className="btn ghost sm" disabled={locked} onClick={() => void addRow(table, row)} data-testid="form-row-add">
        아래에 행 추가
      </button>
      {addFailure && (
        <p className="fm-fail" role="alert" data-testid="form-row-add-error">
          {addFailure}
        </p>
      )}
    </div>
  );
}

/** 칸들 가운데 쓰는 글에 AI 제안이 든 칸 수 */
const aiSuggestionCount = (drafts: Record<string, { ai?: unknown }>, fields: readonly FormField[]): number => fields.reduce((n, f) => (drafts[f.id]?.ai ? n + 1 : n), 0);
const sectionFields = (sec: FieldSection): FormField[] => sec.entries.flatMap((e) => (e.type === 'row' ? e.fields : [e.field]));

const FieldCard = memo(function FieldCard({ field, locked, reveal, canFill }: { field: FormField; locked: boolean; reveal: (paragraphs: number[]) => void; canFill: boolean }) {
  // 카드마다 자기 글·기록만 구독해서, 한 칸에 글을 쓸 때 다른 카드가 다시 그려지지 않는다.
  const record = useEditor((s) => s.fill.records.find((r) => r.fieldId === field.id));
  const fillable = canFill && isFillable(field);
  return (
    <div className="fm-card" data-testid="form-card">
      <FieldButton field={field} disabled={locked} onPick={reveal} paragraphs={record?.undo.paragraphs} />
      {fillable && (record ? <Filled record={record} /> : <FillBox field={field} locked={locked} />)}
    </div>
  );
});

/** 입력칸과 넣기 단추 */
function FillBox({ field, locked }: { field: FormField; locked: boolean }) {
  const draft = useEditor((s) => s.fill.drafts[field.id]);
  const failure = useEditor((s) => s.fill.failures[field.id]);
  const working = useEditor((s) => s.fill.working);
  const setDraft = useEditor((s) => s.setDraft);
  const fillFields = useEditor((s) => s.fillFields);
  const blank = useEditor((s) => s.aiFill.blanks[field.id]);
  const value = draftText(field, draft);
  const guides = cellGuidesOf(field).length;
  const ready = writtenText(field, draft) !== null;
  const named = field.label.trim() !== '';
  const place = fieldPlace(field);
  const area = useRef<HTMLTextAreaElement>(null);
  // 글에 맞춰 높이를 늘린다
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  const hint = field.kind === 'bullet' || (field.kind === 'example' && field.keep !== undefined && isBulletKeep(field.keep)) ? '글머리는 줄마다 붙어요. 줄을 나누면 문단이 늘어나요.' : undefined;
  return (
    <div className="fm-fill">
      {field.keep && field.keep.trim() !== '' && (
        <p className="fm-keep" data-testid="form-keep">
          <span>앞에 남는 글</span> <b>{field.keep.trim()}</b>
        </p>
      )}
      {field.kind === 'check' ? (
        <Choices field={field} name={named ? `${fieldTitle(field)} (${place})` : place} />
      ) : (
        <textarea
          ref={area}
          className="fm-in"
          rows={1}
          value={value}
          readOnly={working}
          placeholder={field.kind === 'example' ? valuePart(field).trim() || undefined : undefined}
          aria-label={named ? `${fieldTitle(field)} (${place})에 넣을 글` : `${place}에 넣을 글`}
          title={hint}
          onChange={(e) => setDraft(field, { text: e.target.value })}
          data-testid="form-input"
        />
      )}
      {draft?.ai && <AiNotes ai={draft.ai} text={draft.text} />}
      {!draft?.ai && blank && <AiBlankNote note={blank.note} />}
      {guides > 0 && (
        <label className="fm-chk">
          <input type="checkbox" checked={draft?.removeGuide ?? false} onChange={(e) => setDraft(field, { removeGuide: e.target.checked })} data-testid="form-remove-guide" />
          <span>작성요령 지우기</span>
        </label>
      )}
      {failure && (
        <p className="fm-fail" role="alert" data-testid="form-fill-error">
          {failure}
        </p>
      )}
      <div className="fm-act">
        <button type="button" className="btn ghost sm" disabled={locked || working || !ready} onClick={() => void fillFields([field.id])} data-testid="form-fill">
          넣기
        </button>
      </div>
    </div>
  );
}

/** 고르는 칸의 보기: 네모와 네모 괄호는 눌러서 표시하고(여러 개를 골라도 막지 않는다), 둥근 괄호는 안에 넣을 글을 직접 적는다. */
function Choices({ field, name }: { field: FormField; name: string }) {
  const chosen = useEditor((s) => s.fill.drafts[field.id]?.choices);
  const working = useEditor((s) => s.fill.working);
  const setDraft = useEditor((s) => s.setDraft);
  const choices = useMemo(() => readChoices(field.current), [field.current]);
  const put = (i: number, value: string) => {
    const next = { ...chosen, [i]: value };
    setDraft(field, { choices: next, text: applyChoices(field.current, next) });
  };
  const markOf = (c: Choice): string => c.value || (c.shape === 'box' ? (field.mark ?? DEFAULT_BOX_MARK) : BRACKET_MARK);
  return (
    <div className="fm-opts" role="group" aria-label={`${name}에서 고르기`} data-testid="form-choices">
      {choices.map((c, i) => {
        const value = chosen?.[i] ?? c.value;
        const label = c.label || `${i + 1}번째 보기`;
        if (c.shape !== 'paren') {
          return (
            <label key={i} className="fm-chk">
              <input type="checkbox" checked={value !== ''} disabled={working} onChange={(e) => put(i, e.target.checked ? markOf(c) : '')} data-testid="form-choice" />
              <span>{label}</span>
            </label>
          );
        }
        return (
          <div key={i} className="fm-paren">
            <label>
              <span>{label}</span>
              <input type="text" className="fm-in" value={value} readOnly={working} placeholder="괄호 안에 넣을 글" onChange={(e) => put(i, e.target.value)} data-testid="form-choice-text" />
            </label>
            {['√', '○'].map((m) => (
              <button key={m} type="button" className="btn ghost sm" disabled={working} aria-pressed={value === m} aria-label={`${label}에 ${m} 넣기`} onClick={() => put(i, value === m ? '' : m)}>
                {m}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** 넣은 글과 되돌리기 */
function Filled({ record }: { record: FillRecord }) {
  const undo = useEditor((s) => s.undoFill);
  const working = useEditor((s) => s.fill.working);
  const running = useEditor((s) => s.form.status === 'running');
  return (
    <div className="fm-done" data-testid="form-filled">
      <div className="fm-top">
        <em className="fm-kind fm-ok">넣음</em>
        {record.status === 'undoing' && <span className="quota">되돌리는 중…</span>}
      </div>
      <p className="fm-given">{record.text}</p>
      {record.draft.ai && <AiNotes ai={record.draft.ai} text={record.text} />}
      {record.message && (
        <p className="fm-fail" role="alert" data-testid="form-undo-error">
          {record.message}
        </p>
      )}
      <div className="fm-act">
        <button type="button" className="btn ghost sm" disabled={working || running || record.status !== 'done'} onClick={() => void undo(record.id)} data-testid="form-undo">
          되돌리기
        </button>
      </div>
    </div>
  );
}

/** 다시 분석한 뒤 채울 곳 목록에 없는, 이미 넣은 글. 여기서도 되돌릴 수 있다. */
function Detached({ records }: { records: FillRecord[] }) {
  return (
    <section className="fm-group" aria-label="넣은 글" data-testid="form-detached">
      <h3>넣은 글 {records.length}곳</h3>
      <ul className="fm-list">
        {records.map((r) => (
          <li key={r.id} className="fm-card">
            <div className="fm-top fm-pad">
              <b>{r.label}</b>
              <small>{r.place}</small>
            </div>
            <Filled record={r} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 다시 분석했을 때 같은 칸을 하나로 정하지 못한 글. 말없이 버리지 않고 복사하거나 지우게 한다. */
function Orphans({ orphans }: { orphans: Array<{ id: string; label: string; place: string; text: string }> }) {
  const remove = useEditor((s) => s.removeOrphan);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('복사했어요.');
    } catch {
      toast('복사하지 못했어요. 글을 직접 선택해서 복사해 주세요.', 'error');
    }
  };
  return (
    <section className="fm-group fm-orphans" aria-label="자리를 찾지 못한 글" data-testid="form-orphans">
      <h3>자리를 찾지 못한 글 {orphans.length}곳</h3>
      <p className="quota">다시 분석한 양식에서 같은 칸을 하나로 정하지 못했어요. 복사해 두거나, 필요 없으면 지워 주세요.</p>
      <ul className="fm-list">
        {orphans.map((o) => (
          <li key={o.id} className="fm-card">
            <div className="fm-top fm-pad">
              <b>{o.label}</b>
              <small>{o.place}</small>
            </div>
            <div className="fm-fill">
              <textarea className="fm-in" rows={3} readOnly value={o.text} aria-label={`${o.label} (${o.place})에 쓰던 글`} data-testid="form-orphan-text" />
              <div className="fm-act">
                <button type="button" className="btn ghost sm" onClick={() => void copy(o.text)} data-testid="form-orphan-copy">
                  복사
                </button>
                <button type="button" className="btn ghost sm" onClick={() => remove(o.id)} data-testid="form-orphan-remove">
                  지우기
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function FieldButton({ field, disabled, onPick, paragraphs }: { field: FormField; disabled: boolean; onPick: (paragraphs: number[]) => void; paragraphs?: number[] | undefined }) {
  const named = field.label.trim() !== '';
  const same = sameNote(field);
  return (
    <button type="button" className="fm-item" disabled={disabled} onClick={() => onPick(paragraphs ?? field.paragraphs)} data-testid="form-field" data-kind={field.kind}>
      <span className="fm-top">
        <b className={named ? undefined : 'fm-unnamed'}>{fieldTitle(field)}</b>
        <em className="fm-kind">{FORM_KIND_NAME[field.kind]}</em>
        {same && <em className="fm-kind fm-same">{same}</em>}
      </span>
      {field.current.trim() !== '' && <span className="fm-cur">{clip(field.current)}</span>}
      <small>{fieldPlace(field)}</small>
    </button>
  );
}

function TextButton({ text, sub, disabled, onPick, testid }: { text: string; sub?: string | undefined; disabled: boolean; onPick: () => void; testid: string }) {
  return (
    <button type="button" className="fm-item" disabled={disabled} onClick={onPick} data-testid={testid}>
      <span className="fm-text">{text}</span>
      {sub && <small>{sub}</small>}
    </button>
  );
}

function RuleButton({ rule, pageCount, disabled, onPick }: { rule: FormRule; pageCount: number | undefined; disabled: boolean; onPick: () => void }) {
  const limit = limitLabel(rule.limit);
  const now = pagesNote(rule, pageCount);
  return (
    <button type="button" className="fm-item" disabled={disabled} onClick={onPick} data-testid="form-rule" data-kind={rule.kind}>
      <span className="fm-text">{rule.text}</span>
      {(limit || now) && (
        <span className="fm-meta">
          {limit && <em className="fm-kind">{limit}</em>}
          {now && <em className="fm-kind">{now}</em>}
        </span>
      )}
      {rule.section && <small>{rule.section}</small>}
    </button>
  );
}
