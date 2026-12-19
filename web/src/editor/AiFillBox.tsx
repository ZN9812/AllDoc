import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MAX_FILL_MATERIALS } from '@alldoc/shared';
import LoginLink from '../components/LoginLink';
import { MATERIAL_ACCEPT } from '../forms/materials';
import { aiAvailability, useAuth } from '../state/auth';
import { useSettings } from '../state/settings';
import { useTerms } from '../state/terms';
import { useEditor } from './store';

/**
 * 양식 탭의 "AI 로 채우기"(docs/WORKFLOW.md W3 첫 묶음): 자료를 주면 AI 가 빈 칸마다 넣을 글과 근거를 제안한다.
 * 제안은 칸의 입력칸에 채워지기만 하고, 문서는 사용자가 "넣기"를 눌러야 바뀐다. 자료는 이 화면(브라우저 메모리)에만 두고 서버에 보관하지 않는다.
 */
export default function AiFillBox({ locked }: { locked: boolean }) {
  const materials = useEditor((s) => s.materials);
  const ai = useEditor((s) => s.aiFill);
  const addPasted = useEditor((s) => s.addPastedMaterial);
  const addFile = useEditor((s) => s.addMaterialFile);
  const remove = useEditor((s) => s.removeMaterial);
  const run = useEditor((s) => s.runAiFill);
  const me = useAuth((s) => s.me);
  const aiEnabled = useSettings((s) => s.aiEnabled);
  const loc = useLocation();
  const [open, setOpen] = useState(true);
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const avail = aiAvailability(me, aiEnabled);
  const full = materials.length >= MAX_FILL_MATERIALS;

  const onFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setReading(true);
    try {
      for (const f of files) await addFile(f); // 하나씩 읽는다(한글 해석기는 한 번에 하나)
    } finally {
      setReading(false);
    }
  };

  return (
    <details className="fm-ai" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="form-ai">
      <summary>AI 로 채우기</summary>
      {open && (
        <div className="fm-ai-body">
          <p className="quota">자료와 채울 곳 목록을 AI 에 보내요. 자료는 서버에 보관하지 않고, 이 문서를 떠나면 지워져요.</p>
          <p className="quota">AI 는 자료에 있는 내용만 제안해요. 자료에 없는 칸은 비워 두고 알려 줘요.</p>

          {materials.length > 0 && (
            <ul className="fm-mats" aria-label="자료 목록">
              {materials.map((m) => (
                <li key={m.id} className="fm-mat" data-testid="form-material">
                  <span className="fm-mat-name">{m.name}</span>
                  <small>{m.chars.toLocaleString('ko-KR')}자</small>
                  <button type="button" className="btn ghost sm" disabled={ai.busy} aria-label={`${m.name} 지우기`} onClick={() => remove(m.id)} data-testid="form-material-remove">
                    지우기
                  </button>
                </li>
              ))}
            </ul>
          )}

          <textarea
            className="fm-in fm-paste"
            rows={3}
            value={text}
            placeholder="자료로 쓸 글을 붙여넣어 주세요. 줄바꿈마다 문단이 돼요."
            aria-label="자료로 붙여넣을 글"
            disabled={ai.busy}
            onChange={(e) => setText(e.target.value)}
            data-testid="form-material-paste"
          />
          <div className="fm-act">
            <button
              type="button"
              className="btn ghost sm"
              disabled={ai.busy || full || text.trim() === ''}
              onClick={() => {
                if (addPasted(text)) setText('');
              }}
              data-testid="form-material-add"
            >
              자료로 추가
            </button>
            <button type="button" className="btn ghost sm" disabled={ai.busy || full || reading} onClick={() => file.current?.click()}>
              {reading ? '파일을 읽는 중…' : '파일로 추가'}
            </button>
            <input
              ref={file}
              type="file"
              hidden
              multiple
              accept={MATERIAL_ACCEPT}
              aria-label="자료 파일 고르기"
              data-testid="form-material-file"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                void onFiles(files);
              }}
            />
          </div>
          <p className="quota">붙여넣은 글과 TXT·MD·한글 파일{MATERIAL_ACCEPT.includes('docx') ? '·Word 파일' : ''}을 자료로 쓸 수 있어요. 자료는 {MAX_FILL_MATERIALS}개까지예요.</p>

          {(ai.demo || me?.ai.demo) && (
            <p className="demo-note" data-testid="form-ai-demo">
              데모 AI 의 예시 응답이에요. 실제 AI 가 아니라 정해 둔 규칙으로 만든 제안이라, 쓰기 전에 꼭 확인해 주세요.
            </p>
          )}

          {avail.ok ? (
            <>
              <div className="fm-act">
                <button
                  type="button"
                  className="btn primary sm"
                  disabled={locked || ai.busy || materials.length === 0}
                  aria-busy={ai.busy}
                  onClick={() => void run()}
                  data-testid="form-ai-fill"
                >
                  {ai.busy ? 'AI 가 채우는 중…' : 'AI 로 채우기'}
                </button>
              </div>
              {me?.quota && (
                <p className="quota">
                  오늘 남은 AI 사용 횟수 {me.quota.remaining}/{me.quota.limit}
                </p>
              )}
            </>
          ) : (
            <div className="gate fm-ai-gate" data-testid={avail.reason === 'login' ? 'form-ai-login' : 'form-ai-unavailable'}>
              <p>
                <b>{avail.message}</b>
              </p>
              {avail.reason === 'login' && (
                <LoginLink className="btn primary sm" next={loc.pathname + loc.search}>
                  {me?.authMode === 'dev' ? '로그인(개발용)' : '구글로 로그인'}
                </LoginLink>
              )}
              {avail.reason === 'agreement' && (
                <button type="button" className="btn primary sm" onClick={() => useTerms.getState().show()}>
                  약관 보고 동의하기
                </button>
              )}
              {avail.reason === 'off' && (
                <Link className="btn primary sm" to="/settings">
                  설정에서 켜기
                </Link>
              )}
            </div>
          )}

          {ai.busy && (
            <p className="empty" role="status">
              자료를 살펴보는 중이에요…
            </p>
          )}
          {ai.error && (
            <p className="fm-fail" role="alert" data-testid="form-ai-error">
              {ai.error}
            </p>
          )}
          {ai.notice && (
            <p className="quota" role="status" data-testid="form-ai-notice">
              {ai.notice}
            </p>
          )}
          {ai.lastRun && !ai.busy && (
            <div className="fm-ai-result">
              <p role="status" data-testid="form-ai-result">
                AI 가 {ai.lastRun.suggested}곳을 제안했고 {ai.lastRun.blank}곳은 못 채웠어요. 제안은 칸마다 확인하고 넣어 주세요.
              </p>
              {ai.lastRun.remaining > 0 && <p className="quota">채울 곳이 {ai.lastRun.remaining}곳 더 남았어요. 다시 누르면 이어서 채워요.</p>}
              {/* 데모 답변은 위 결과 줄과 데모 안내를 되풀이하므로 보이지 않는다 */}
              {ai.lastReply && !ai.demo && <p className="quota">{ai.lastReply}</p>}
            </div>
          )}
        </div>
      )}
    </details>
  );
}
