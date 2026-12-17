import { useEffect, useState } from 'react';
import { useLocation, type Location } from 'react-router-dom';

// 편집 화면을 떠나기 전에 저장을 끝내기 위한 약속.
// 한글 편집기는 별도 화면(iframe)이라서 화면이 바뀌면 바로 사라지고, 그 뒤에는 파일을 받을 수 없다. 그래서 주소가 바뀌어도 저장이 끝날 때까지 지금 화면을 그대로 둔다.

let finish: (() => Promise<void>) | null = null;

/** 떠나기 전에 끝낼 일을 맡긴다. 돌려준 함수를 부르면 그만둔다. */
export function beforeLeaving(run: () => Promise<void>): () => void {
  finish = run;
  return () => {
    if (finish === run) finish = null;
  };
}

/** 지금 그릴 주소. 떠나기 전에 끝낼 일이 있으면 그 일이 끝난 뒤에 새 주소로 바뀐다(실패해도 바뀐다). */
export function useSettledLocation(): Location {
  const now = useLocation();
  const [shown, setShown] = useState(now);
  const waiting = now.pathname !== shown.pathname && finish !== null;
  useEffect(() => {
    if (!waiting || !finish) {
      setShown(now);
      return;
    }
    let alive = true;
    const go = (): void => {
      if (alive) setShown(now);
    };
    finish().then(go, go);
    return () => {
      alive = false;
    };
  }, [now, waiting]);
  return waiting ? shown : now;
}
