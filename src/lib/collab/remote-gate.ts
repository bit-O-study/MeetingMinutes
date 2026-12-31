/**
 * 한글을 조합하는 동안 상대의 변경을 잠깐 붙잡아 두는 문.
 *
 * ── 왜 필요한가 ─────────────────────────────────────────────
 * 한글은 'ㅇ→아→안'처럼 아직 끝나지 않은 글자를 키보드(IME)가 계속 바꿔 쓴다.
 * 그 사이 상대가 같은 글줄을 고치면 에디터가 그 줄을 다시 그리고, 키보드는 자기가
 * 바꾸던 글자를 잃어버려 처음부터 한 번 더 넣는다. '안녕'이 'ㅇ안ㄴ녕'이 되어
 * 치지 않은 글자가 생겼다.
 *
 * 붙잡는 동안에도 내 입력은 그대로 나간다. Yjs는 늦게 받은 변경도 같은 결과로
 * 합치므로 순서만 지키면 잃는 것이 없다.
 */

/** 조합이 끝나고 에디터가 마지막 글자를 읽어 갈 때까지 기다리는 시간. */
export const SETTLE_MS = 40;
/**
 * 윈도우 한글 입력기는 손을 멈춰도 마지막 글자를 조합 중으로 둔다.
 * 이만큼 입력이 없으면 글자를 확정하고 상대 변경을 보여 준다.
 */
export const IDLE_MS = 1000;
const POLL_MS = 20;

export type CompositionSource = {
  isComposing: () => boolean;
  /** 마지막 조합 이벤트(시작·변경·끝) 시각 */
  lastEventAt: () => number;
  /** 조합 중인 글자를 확정한다. */
  commit: () => void;
  /** 상대 변경을 반영하는 순간을 감싼다. 앞뒤를 비교해 뒷정리할 때 쓴다. */
  around?: (apply: () => void) => void;
};

export function createRemoteGate(now: () => number = Date.now) {
  let source: CompositionSource | null = null;
  let jobs: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let committedAt: number | null = null;

  const apply = (work: () => void) => { if (source?.around) source.around(work); else work(); };

  function flush() {
    if (timer) clearTimeout(timer);
    timer = null;
    committedAt = null;
    const ready = jobs;
    jobs = [];
    if (ready.length) apply(() => { for (const job of ready) job(); });
  }

  function mustWait(): boolean {
    if (!source) return false;
    const quiet = now() - source.lastEventAt();
    if (!source.isComposing()) return quiet < SETTLE_MS;
    // 확정을 부탁했는데도 조합이 안 끝나는 브라우저에서 영영 막히지 않게 한다.
    if (committedAt !== null) return now() - committedAt < SETTLE_MS;
    if (quiet >= IDLE_MS && jobs.length) {
      committedAt = now();
      source.commit();
    }
    return true;
  }

  function tick() {
    timer = null;
    if (!jobs.length) return;
    if (mustWait()) timer = setTimeout(tick, POLL_MS);
    else flush();
  }

  return {
    /** 순서를 지켜 실행한다. 앞에 밀린 것이 있으면 그 뒤에 선다. */
    run(job: () => void) {
      if (!jobs.length && !mustWait()) { apply(job); return; }
      jobs.push(job);
      timer ??= setTimeout(tick, POLL_MS);
    },
    /** 에디터가 생기면 연결하고, 사라지면 null로 푼다(밀린 변경은 바로 반영). */
    attach(next: CompositionSource | null) {
      source = next;
      committedAt = null;
      if (!next) flush();
    },
    clear() {
      jobs = [];
      source = null;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

export type RemoteGate = ReturnType<typeof createRemoteGate>;
