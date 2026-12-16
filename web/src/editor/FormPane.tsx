import { useState } from 'react';
import type { FormField, FormRule } from '@alldoc/shared';
import { FORM_KIND_NAME, clip, fieldPlace, fieldTitle, formCounts, groupFields, initialOpenSections, isEmptyAnalysis, kindSummary, limitLabel, pagesNote, sameNote, sectionFieldCount, type FieldSection } from './formView';
import { useEditor } from './store';

/** 양식 탭(docs/WORKFLOW.md W1): 채울 곳·작성요령·규격을 찾아 보여 준다. 문서를 바꾸지 않고 AI 도 부르지 않는다. */
export default function FormPane() {
  const engine = useEditor((s) => s.engine);
  const form = useEditor((s) => s.form);
  const run = useEditor((s) => s.runFormAnalysis);
  const flash = useEditor((s) => s.flash);
  const running = form.status === 'running';
  const supported = !!engine?.analyzeForm;
  const analysis = form.analysis;
  const stale = form.stale;
  /** 문서가 바뀌었거나 다시 분석하는 중이면 지금 보이는 목록의 문단 번호를 믿을 수 없다 */
  const locked = stale || running;

  // 문서가 바뀐 뒤에는 문단 번호가 어긋날 수 있으니 누르지 못하게 한다.
  const reveal = (paragraphs: number[]) => {
    if (locked || paragraphs.length === 0) return;
    flash(paragraphs.map((paragraph) => ({ paragraph })));
  };

  if (!analysis) {
    return (
      <div className="pane" id="pane-form" role="tabpanel" aria-labelledby="tab-form" data-testid="form-pane">
        <p className="fm-intro">채울 곳, 작성요령, 규격을 찾아 보여 줘요. 문서는 바꾸지 않고, 이 기기 안에서만 읽으며 AI 사용 횟수를 쓰지 않아요.</p>
        <button type="button" className="btn primary" disabled={running || !supported} onClick={() => void run()} data-testid="form-analyze">
          양식 분석
        </button>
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

      {analysis.fields.length > 0 && <FieldSections fields={analysis.fields} locked={locked} reveal={reveal} />}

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

/** 채울 곳을 큰 제목별로 접고 펼친다. 접힌 제목 아래는 그리지 않는다(양식 하나에 2,000곳이 넘을 수 있다). 새 분석 결과가 오면 처음 상태로 돌아간다. */
function FieldSections({ fields, locked, reveal }: { fields: FormField[]; locked: boolean; reveal: (paragraphs: number[]) => void }) {
  const [state, setState] = useState(() => {
    const sections = groupFields(fields);
    return { src: fields, sections, open: initialOpenSections(sections) };
  });
  let cur = state;
  if (state.src !== fields) {
    const sections = groupFields(fields);
    cur = { src: fields, sections, open: initialOpenSections(sections) };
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
        <SectionBlock key={sec.section || '_none'} sec={sec} index={i} open={cur.open.has(sec.section)} onToggle={() => toggle(sec.section)} locked={locked} reveal={reveal} />
      ))}
    </section>
  );
}

function SectionBlock({ sec, index, open, onToggle, locked, reveal }: { sec: FieldSection; index: number; open: boolean; onToggle: () => void; locked: boolean; reveal: (paragraphs: number[]) => void }) {
  const listId = `fm-sec-${index}`;
  return (
    <div className="fm-sec" data-testid="form-section">
      <h4>
        <button type="button" className="fm-sec-btn" aria-expanded={open} aria-controls={listId} onClick={onToggle} data-testid="form-section-toggle">
          <span className="fm-caret" aria-hidden="true">
            {open ? '▾' : '▸'}
          </span>
          <span className="fm-sec-name">{sec.title}</span>
          <small>{sectionFieldCount(sec)}칸</small>
        </button>
      </h4>
      <div id={listId} hidden={!open}>
        {open && (
          <ul className="fm-list">
            {sec.entries.map((e) =>
              e.type === 'field' ? (
                <li key={e.field.id}>
                  <FieldButton field={e.field} disabled={locked} onPick={reveal} />
                </li>
              ) : (
                <li key={e.key}>
                  <RowGroup title={e.title} fields={e.fields} locked={locked} reveal={reveal} />
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

/** 같은 표의 같은 행 묶음. 닫혀 있는 동안은 안쪽 단추를 그리지 않는다. */
function RowGroup({ title, fields, locked, reveal }: { title: string; fields: FormField[]; locked: boolean; reveal: (paragraphs: number[]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="fm-row" data-testid="form-row-group" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {title} <small>{fields.length}칸</small>
      </summary>
      {open && (
        <ul className="fm-list">
          {fields.map((f) => (
            <li key={f.id}>
              <FieldButton field={f} disabled={locked} onPick={reveal} />
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function FieldButton({ field, disabled, onPick }: { field: FormField; disabled: boolean; onPick: (paragraphs: number[]) => void }) {
  const named = field.label.trim() !== '';
  const same = sameNote(field);
  return (
    <button type="button" className="fm-item" disabled={disabled} onClick={() => onPick(field.paragraphs)} data-testid="form-field" data-kind={field.kind}>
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
