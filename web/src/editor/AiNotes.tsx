import { useState } from 'react';
import { aiEdited, type AiSuggestion } from './formFill';

/** 근거가 많거나 길면 처음에는 접어 둔다 */
const evidenceFolded = (ai: AiSuggestion): boolean => ai.evidence.length > 2 || ai.evidence.reduce((n, e) => n + e.quote.length, 0) > 240;

/**
 * 칸 카드에 붙는 AI 제안 표시(W3): "AI 제안"(고쳤으면 "AI 제안을 고침"), 근거(자료 이름과 따온 글), 확인 필요.
 * text 는 지금 칸에 쓴 글(또는 문서에 넣은 글)이다. AI 가 준 원문과 다르면 고친 것이다.
 */
export function AiNotes({ ai, text }: { ai: AiSuggestion; text: string }) {
  const [open, setOpen] = useState(() => !evidenceFolded(ai));
  const edited = aiEdited(ai, text);
  return (
    <div className="fm-aid">
      <div className="fm-aid-top">
        <em className="fm-kind fm-ai-badge" data-testid="form-ai-badge">
          {edited ? 'AI 제안을 고침' : 'AI 제안'}
        </em>
      </div>
      {ai.checks.map((c, i) => (
        <p key={i} className="fm-ai-check" data-testid="form-ai-check">
          <b>확인 필요</b> {c}
        </p>
      ))}
      <details className="fm-ai-ev" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>근거 {ai.evidence.length}곳</summary>
        <ul>
          {ai.evidence.map((e, i) => (
            <li key={i} data-testid="form-ai-evidence">
              <span className="fm-ai-src">
                {e.materialName} · 문단 {e.paragraph + 1}
              </span>
              <q>{e.quote}</q>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** 못 채운 칸의 알림. 문서의 그 칸은 비워 둔 채 화면에서만 알린다. */
export function AiBlankNote({ note }: { note: string }) {
  return (
    <p className="fm-ai-blank" data-testid="form-ai-blank">
      못 채움: {note}
    </p>
  );
}
