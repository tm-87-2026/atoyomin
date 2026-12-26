import type { Access } from "../../lib/access";
import {
  memoRequest,
  validMemoBody,
  type Memo,
  type MemoOperation,
  type MemoResult,
} from "./memos.ts";

type Operation =
  | "idle"
  | "saving"
  | "deleting"
  | "saved"
  | "deleted"
  | "saveFailed"
  | "deleteFailed"
  | "invalid"
  | "unknown";
type State = {
  selectedId: string | null;
  page: number;
  ascending: boolean;
  visible: boolean;
  loading: boolean;
  loadFailed: boolean;
  saved: Memo;
  draft: string;
  editing: boolean;
  operation: Operation;
  conflict: Memo | null;
};
type Pending = { operation: "save" | "delete"; body: string; revision: string };
type Request = (
  operation: MemoOperation,
  id: string,
  revision: string,
  body: string,
  access: Access,
) => Promise<MemoResult>;
const initial = (): State => ({
  selectedId: null,
  page: 1,
  ascending: false,
  visible: false,
  loading: false,
  loadFailed: false,
  saved: { body: null, revision: "0" },
  draft: "",
  editing: false,
  operation: "idle",
  conflict: null,
});

// 本文はこのページ内だけに保持する。接続先・本人・紐付けの一致なしには再表示しない。
export function createArticleMemory(
  request: Request = (operation, id, revision, body, access) =>
    memoRequest(access.client, access.signal, operation, id, revision, body),
) {
  let state = initial();
  let identity = "";
  let generation = 0;
  let access: Access | undefined;
  let pending: Pending | undefined;
  const listeners = new Set<() => void>();
  const update = (patch: Partial<State>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const busy = () =>
    state.loading ||
    state.operation === "saving" ||
    state.operation === "deleting";
  const needsWarning = () =>
    state.draft !== (state.saved.body ?? "") ||
    !!pending ||
    ["saving", "deleting", "unknown"].includes(state.operation);
  const discard = () => {
    generation++;
    access = undefined;
    pending = undefined;
    state = initial();
    listeners.forEach((listener) => listener());
  };
  function suspend() {
    generation++;
    access = undefined;
    update({
      visible: false,
      loading: false,
      ...(["saving", "deleting"].includes(state.operation)
        ? { operation: "unknown" as const }
        : {}),
    });
  }
  async function call(
    operation: MemoOperation,
    revision = "0",
    body = "",
  ): Promise<MemoResult | undefined> {
    const current = access,
      id = state.selectedId,
      version = generation;
    if (!current || !id || current.signal.aborted) return;
    const result = await request(operation, id, revision, body, current);
    if (version !== generation || current.signal.aborted) return;
    if (result.kind === "denied") {
      discard();
      return;
    }
    if (
      !(await current.verify()) ||
      version !== generation ||
      current.signal.aborted
    )
      return;
    return result;
  }
  function accept(memo: Memo, operation: Operation = "idle") {
    pending = undefined;
    update({
      saved: { body: memo.body, revision: memo.revision },
      draft: memo.body ?? "",
      editing: false,
      conflict: null,
      operation,
      visible: true,
      loading: false,
      loadFailed: false,
    });
  }
  function compare(memo: Memo) {
    if (!state.editing && !pending) accept(memo);
    else
      update({
        visible: true,
        loading: false,
        loadFailed: false,
        conflict:
          memo.revision !== state.saved.revision ? memo : state.conflict,
      });
  }
  async function reconcile(operation: "save" | "delete"): Promise<boolean> {
    if (!pending) return true;
    const sent = pending;
    const result = await call("get");
    if (!result) return false;
    if (result.kind !== "ok") {
      update({ operation: "unknown" });
      return false;
    }
    if (
      (sent.operation === "delete" && result.body === null) ||
      (sent.operation === "save" && result.body === sent.body)
    ) {
      if (
        (sent.operation === "delete" &&
          (operation === "delete" || !state.editing)) ||
        state.draft === result.body
      )
        accept(result, sent.operation === "delete" ? "deleted" : "saved");
      else {
        pending = undefined;
        update({
          saved: { body: result.body, revision: result.revision },
          conflict: result,
          operation: "idle",
        });
      }
      return false;
    }
    if (result.revision !== sent.revision) {
      pending = undefined;
      update({
        conflict: result,
        operation: sent.operation === "delete" ? "deleteFailed" : "saveFailed",
      });
      return false;
    }
    pending = undefined;
    return true;
  }
  async function mutate(operation: "save" | "delete", latest = false) {
    if (
      busy() ||
      !access ||
      !state.visible ||
      (operation === "save" && !state.editing)
    )
      return;
    if (operation === "save" && !validMemoBody(state.draft)) {
      update({ operation: "invalid" });
      return;
    }
    const hadPending = !!pending;
    if (hadPending) {
      update({ loading: true });
      const canContinue = await reconcile(operation);
      update({ loading: false });
      if (!canContinue || !access) return;
    }
    if (state.conflict && !latest) return;
    const revision =
      latest && state.conflict ? state.conflict.revision : state.saved.revision;
    const body = state.draft;
    pending = { operation, revision, body };
    update({ operation: operation === "save" ? "saving" : "deleting" });
    const result = await call(operation, revision, body);
    if (!result) return;
    if (result.kind === "ok" || result.kind === "unchanged") {
      accept(result, operation === "save" ? "saved" : "deleted");
      return;
    }
    if (result.kind === "unknown") {
      update({ operation: "unknown" });
      return;
    }
    pending = undefined;
    update({
      operation:
        result.kind === "invalid"
          ? "invalid"
          : operation === "save"
            ? "saveFailed"
            : "deleteFailed",
      conflict: result.kind === "conflict" ? result : state.conflict,
    });
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    needsWarning,
    uncertainOperation: () => pending?.operation,
    discard,
    suspend,
    identify(endpoint: string, userId: string, linkId: string | null) {
      const next = JSON.stringify([endpoint, userId, linkId]);
      if (next !== identity) {
        discard();
        identity = next;
      }
    },
    select(id: string | null) {
      generation++;
      pending = undefined;
      const { page, ascending } = state;
      state = { ...initial(), page, ascending, selectedId: id };
      listeners.forEach((listener) => listener());
    },
    page(page: number, ascending = state.ascending) {
      generation++;
      pending = undefined;
      state = { ...initial(), page, ascending };
      listeners.forEach((listener) => listener());
    },
    async connect(next: Access) {
      generation++;
      access = next;
      next.signal.addEventListener(
        "abort",
        () => {
          if (access === next) suspend();
        },
        { once: true },
      );
      update({ loading: true, visible: false, loadFailed: false });
      const result = await call("get");
      if (!result) return;
      if (result.kind !== "ok") {
        update({ loading: false, loadFailed: true });
        return;
      }
      compare(result);
    },
    edit() {
      if (!busy() && state.visible)
        update({
          editing: true,
          draft: state.saved.body ?? "",
          operation: pending ? "unknown" : "idle",
        });
    },
    input(draft: string) {
      if (state.editing && !busy()) update({ draft });
    },
    save: (latest = false) => mutate("save", latest),
    remove: (latest = false) => mutate("delete", latest),
    useSaved() {
      if (state.conflict) accept(state.conflict);
    },
  };
}
export type ArticleMemory = ReturnType<typeof createArticleMemory>;
