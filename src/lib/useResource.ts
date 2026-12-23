import { useEffect, useState, useSyncExternalStore } from "react";
import type { Access } from "./access";
import { createResource } from "./resource";

// 呼出側は検索条件と画面の世代をkeyに含め、変更時に前の結果を破棄する。
export function useResource<T>(
  access: Access,
  read: (signal: AbortSignal) => Promise<T>,
) {
  const [resource] = useState(() =>
    createResource(access.signal, access.verify, read),
  );
  const state = useSyncExternalStore(resource.subscribe, resource.getState);
  useEffect(() => {
    void resource.load();
    return resource.cancel;
  }, [resource]);
  return { state, retry: resource.load };
}
