type State<T> =
  { kind: "loading" } | { kind: "error" } | { kind: "success"; data: T };

// 同じ画面内で読み込み直した場合も、最後の要求と本人確認の双方が有効な場合だけ反映する。
export function createResource<T>(
  view: AbortSignal,
  verify: () => Promise<boolean>,
  read: (signal: AbortSignal) => Promise<T>,
) {
  let request: AbortController | undefined;
  let state: State<T> = { kind: "loading" };
  const listeners = new Set<() => void>();
  function publish(next: State<T>) {
    state = next;
    listeners.forEach((listener) => listener());
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    cancel: () => request?.abort(),
    async load() {
      request?.abort();
      request = new AbortController();
      const signal = AbortSignal.any([view, request.signal]);
      if (signal.aborted) return;
      publish({ kind: "loading" });
      try {
        const data = await read(signal);
        if (!signal.aborted && (await verify()) && !signal.aborted)
          publish({ kind: "success", data });
      } catch {
        if (!signal.aborted) publish({ kind: "error" });
      }
    },
  };
}

export function exclusiveAction() {
  let active = false;
  return async (task: () => Promise<void>) => {
    if (active) return;
    active = true;
    try {
      await task();
    } finally {
      active = false;
    }
  };
}
