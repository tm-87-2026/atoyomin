import { captureLink } from "../features/account/link";
import { forgetLink, linkIntent } from "../features/account/linkIntent";
import type { Client } from "../lib/supabase";
import { createAccess, createSession } from "./session";
import { guardedHistory } from "./history";
import { createArticleMemory } from "../features/articles/memoController";

// アプリ起動時に1度だけ登録し、Reactの再描画で購読を増やさない。
export function startNavigation(
  client: Client,
  endpoint = import.meta.env.VITE_SUPABASE_URL,
) {
  const memory = createArticleMemory();
  const session = createSession(createAccess(client), (event) =>
    event === "end" ? memory.discard() : memory.suspend(),
  );
  const confirmLeave = (logout = false) => {
    if (!memory.needsWarning()) return true;
    const operation = memory.getState().operation;
    return window.confirm(
      `変更が保存されていません。破棄して${logout ? "ログアウト" : "移動"}しますか。${["saving", "deleting", "unknown"].includes(operation) ? "送信済みの処理は完了する場合があります。" : ""}`,
    );
  };
  const leave = (action: () => void) => {
    if (confirmLeave()) {
      memory.select(null);
      action();
    }
  };
  let warning = false;
  const beforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  };
  const stopMemory = memory.subscribe(() => {
    const next = memory.needsWarning();
    if (next === warning) return;
    warning = next;
    if (next) window.addEventListener("beforeunload", beforeUnload);
    else window.removeEventListener("beforeunload", beforeUnload);
  });
  let restoreOnVisible = false;
  const restore = () => {
    if (document.hidden) {
      restoreOnVisible = true;
      session.hide();
    } else {
      restoreOnVisible = false;
      void session.open(location.pathname);
    }
  };
  const move = (path: string) =>
    leave(() => {
      if (location.pathname !== path) entries.push(path);
      restore();
    });
  let interval: number | undefined;
  const unsubscribe = session.subscribe(() => {
    const state = session.getState();
    clearInterval(interval);
    if (
      state.kind === "loggingOut" ||
      (state.kind === "login" && state.expired)
    )
      forgetLink();
    if (state.kind === "ready" || state.kind === "login") {
      const path = state.kind === "ready" ? state.path : "/login";
      if (path !== location.pathname)
        history.replaceState(history.state, "", path);
    }
    if (state.kind === "ready") {
      memory.identify(endpoint, state.account.id, state.account.linkId);
      if (
        (linkIntent.owner && linkIntent.owner !== state.account.id) ||
        state.account.linkId
      )
        forgetLink();
      linkIntent.owner = state.account.id;
      interval = window.setInterval(() => void session.check(state), 5000);
    }
  });
  const {
    data: { subscription },
  } = client.auth.onAuthStateChange((event, current) => {
    if (event === "INITIAL_SESSION") return;
    if (event === "SIGNED_OUT") {
      session.expire();
      return;
    }
    if (
      event !== "SIGNED_IN" &&
      event !== "TOKEN_REFRESHED" &&
      event !== "USER_UPDATED"
    )
      return;
    const state = session.getState();
    if (
      event === "SIGNED_IN" &&
      state.kind === "ready" &&
      state.account.id === current?.user.id
    )
      return;
    session.hide();
    // Authの内部ロックが解放された後でセッションを読み直す。
    window.setTimeout(restore, 0);
  });
  const visibility = () => {
    if (document.hidden) session.hide();
    else if (restoreOnVisible || session.getState().kind !== "login") restore();
  };
  const show = (event: PageTransitionEvent) => {
    if (event.persisted) restore();
  };
  const capture = () => {
    const token = captureLink(new URL(location.href), (path) =>
      history.replaceState(history.state, "", path),
    );
    if (token) {
      forgetLink();
      linkIntent.token = token;
    }
  };
  const entries = guardedHistory(
    window,
    () => {
      if (!confirmLeave()) return false;
      memory.select(null);
      return true;
    },
    () => {
      capture();
      restore();
    },
  );
  capture();
  const pageHide = () => {
    memory.discard();
    session.hide();
  };
  window.addEventListener("pagehide", pageHide);
  window.addEventListener("pageshow", show);
  document.addEventListener("visibilitychange", visibility);
  restore();
  import.meta.hot?.dispose(() => {
    subscription.unsubscribe();
    unsubscribe();
    session.hide();
    clearInterval(interval);
    entries.stop();
    stopMemory();
    window.removeEventListener("beforeunload", beforeUnload);
    window.removeEventListener("pagehide", pageHide);
    window.removeEventListener("pageshow", show);
    document.removeEventListener("visibilitychange", visibility);
  });
  return {
    ...session,
    move,
    restore,
    memory,
    leave,
    logout: async () => {
      if (confirmLeave(true)) {
        memory.discard();
        await session.logout();
      }
    },
  };
}

export type Navigation = ReturnType<typeof startNavigation>;
