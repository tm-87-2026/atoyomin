import type { Client } from "../lib/supabase";
export type Account = {
  id: string;
  version: number;
  name: string;
  admin: boolean;
  linkId: string | null;
};

export function resolvePage(path: string, account: Account | null) {
  if (!account) return "/login";
  if (path === "/account") return path;
  if (account.admin && (path === "/admin/links" || path === "/admin/status"))
    return path;
  return "/";
}

export class Reauthenticate extends Error {}
export class MissingSession extends Error {}
export type Ready = {
  kind: "ready";
  account: Account;
  signal: AbortSignal;
  revision: number;
  path: string;
};
type State =
  | Ready
  | { kind: "checking" | "error" | "loggingOut" }
  | { kind: "logoutFailed"; retry: boolean }
  | { kind: "login"; expired: boolean };

type Access = {
  identify: (signal: AbortSignal) => Promise<Account | null>;
  logout: () => Promise<void>;
};

function unchanged(a: Account, b: Account) {
  return (
    a.id === b.id &&
    a.version === b.version &&
    a.admin === b.admin &&
    a.name === b.name &&
    a.linkId === b.linkId
  );
}

export function createSession(
  access: Access,
  lifecycle: (event: "suspend" | "end") => void = () => {},
) {
  let state: State = { kind: "checking" };
  let revision = 0;
  let current = new AbortController();
  let pending: Promise<boolean> | undefined;
  const listeners = new Set<() => void>();
  function publish(next: State) {
    state = next;
    listeners.forEach((listener) => listener());
  }
  function reset(next: State) {
    lifecycle(
      next.kind === "checking" || next.kind === "error" ? "suspend" : "end",
    );
    revision++;
    current.abort();
    current = new AbortController();
    pending = undefined;
    publish(next);
  }
  function exiting() {
    return state.kind === "loggingOut" || state.kind === "logoutFailed";
  }

  async function identify(path: string, previous?: Ready) {
    const version = revision;
    const signal = AbortSignal.any([current.signal, AbortSignal.timeout(5000)]);
    try {
      const account = await Promise.race([
        access.identify(signal),
        new Promise<never>((_, reject) =>
          signal.addEventListener("abort", () => reject(Error()), {
            once: true,
          }),
        ),
      ]);
      if (version !== revision) return false;
      if (!account) {
        reset({ kind: "login", expired: !!previous });
        return false;
      }
      if (previous && unchanged(previous.account, account)) return true;
      if (previous) reset({ kind: "checking" });
      publish({
        kind: "ready",
        account,
        path: resolvePage(path, account),
        signal: current.signal,
        revision,
      });
    } catch (error) {
      if (version === revision)
        reset(
          error instanceof Reauthenticate
            ? { kind: "login", expired: true }
            : { kind: "error" },
        );
    }
    return false;
  }

  // 取得後の照合は、既に進行中の照合より後に必ず開始する。
  async function check(view: Ready) {
    while (pending && view === state) await pending;
    if (view !== state) return false;
    const result = identify(view.path, view);
    pending = result;
    try {
      return await result;
    } finally {
      if (pending === result) pending = undefined;
    }
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open(path: string) {
      if (exiting()) return;
      reset({ kind: "checking" });
      return identify(path);
    },
    hide() {
      if (!exiting() && state.kind !== "login") reset({ kind: "checking" });
    },
    expire() {
      if (!exiting()) reset({ kind: "login", expired: true });
    },
    check,
    async logout() {
      if (state.kind === "loggingOut") return;
      reset({ kind: "loggingOut" });
      try {
        await access.logout();
        reset({ kind: "login", expired: false });
      } catch (error) {
        reset({
          kind: "logoutFailed",
          retry: !(error instanceof MissingSession),
        });
      }
    },
  };
}

export function createAccess(client: Client): Access {
  let lastToken: string | undefined;
  let version = 0;
  return {
    async identify(signal) {
      const {
        data: { session },
        error,
      } = await client.auth.getSession();
      if (error) throw new Reauthenticate();
      if (!session) return null;
      if (!session.expires_at || session.expires_at * 1000 <= Date.now())
        throw new Reauthenticate();
      signal.throwIfAborted();
      const {
        data: { user },
        error: userError,
      } = await client.auth.getUser(session.access_token);
      if (userError && userError.status !== 401 && userError.status !== 403)
        throw Error();
      if (!user || user.id !== session.user.id) throw new Reauthenticate();
      signal.throwIfAborted();
      const { data, error: dbError } = await client
        .rpc("get_my_account")
        .abortSignal(signal);
      if (dbError || !data || data.length !== 1) throw Error();
      const row = data[0];
      if (
        typeof row.display_name !== "string" ||
        typeof row.is_admin !== "boolean" ||
        (row.link_id !== null &&
          (typeof row.link_id !== "string" || !row.link_id))
      )
        throw Error();
      const current = await client.auth.getSession();
      signal.throwIfAborted();
      if (
        current.error ||
        current.data.session?.access_token !== session.access_token ||
        session.expires_at * 1000 <= Date.now()
      )
        throw new Reauthenticate();
      if (session.access_token !== lastToken) {
        lastToken = session.access_token;
        version++;
      }
      return {
        id: user.id,
        version,
        name: row.display_name,
        admin: row.is_admin,
        linkId: row.link_id,
      };
    },
    async logout() {
      const before = await client.auth.getSession();
      if (!before.data.session) throw new MissingSession();
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) {
        if (!(await client.auth.getSession()).data.session)
          throw new MissingSession();
        throw Error();
      }
      lastToken = undefined;
    },
  };
}
