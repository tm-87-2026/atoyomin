import test from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  resolvePage,
  Reauthenticate,
} from "../src/app/session.ts";
import { tabAuthOptions, validateCredentials } from "../src/lib/tabAuth.ts";

const account = {
  id: "one",
  version: 1,
  name: "利用者",
  admin: false,
  linkId: "first",
};
function setup() {
  let read = async () => account;
  let logout = async () => undefined;
  const store = createSession({
    identify: (signal) => read(signal),
    logout: () => logout(),
  });
  return {
    store,
    useRead(fn) {
      read = fn;
    },
    useLogout(fn) {
      logout = fn;
    },
  };
}

test("未認証、一般、管理者で直接アクセスと戻る操作を同じ規則で判定", () => {
  for (const path of [
    "/",
    "/login",
    "/admin/status",
    "/admin/links",
    "/account",
    "/unknown",
  ])
    assert.equal(resolvePage(path, null), "/login");
  for (const path of ["/admin/status", "/admin/links"]) {
    assert.equal(resolvePage(path, account), "/");
    assert.equal(resolvePage(path, { ...account, admin: true }), path);
  }
  assert.equal(resolvePage("/login", account), "/");
  assert.equal(resolvePage("/unknown", account), "/");
  assert.equal(resolvePage("/account", account), "/account");
});

test("復元時、権限確認中、非表示時は保護画面を隠し古い応答を破棄", async () => {
  const { store, useRead } = setup();
  await store.open("/");
  const old = store.getState();
  let finish;
  useRead(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = store.open("/admin/links");
  assert.equal(store.getState().kind, "checking");
  assert.equal(old.signal.aborted, true);
  store.hide();
  useRead(async () => ({ ...account, id: "second" }));
  await store.open("/account");
  finish({ ...account, admin: true });
  await pending;
  assert.equal(store.getState().account.id, "second");
  assert.equal(store.getState().path, "/account");
});

test("定期確認で変更があれば古い操作を取り消し、照合失敗時は再試行まで非表示", async () => {
  const { store, useRead } = setup();
  await store.open("/");
  const first = store.getState();
  await store.check(first);
  assert.equal(store.getState(), first);
  useRead(async () => ({ ...account, linkId: null }));
  assert.equal(await store.check(first), false);
  assert.equal(first.signal.aborted, true);
  useRead(async () => {
    throw Error();
  });
  await store.check(store.getState());
  assert.equal(store.getState().kind, "error");
  useRead(async () => {
    throw new Reauthenticate();
  });
  await store.open("/");
  assert.equal(store.getState().kind, "login");
  assert.equal(store.getState().expired, true);
});

test("セッション更新時の古い応答、失効後の応答は表示しない", async () => {
  const { store, useRead } = setup();
  await store.open("/");
  let release;
  useRead(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const first = store.getState();
  const check = store.check(first);
  useRead(async () => ({ ...account, version: 2 }));
  await store.open("/");
  release(account);
  assert.equal(await check, false);
  assert.equal(store.getState().account.version, 2);
  useRead(async () => null);
  await store.check(store.getState());
  assert.equal(store.getState().kind, "login");
});

test("ログアウト中と失敗時は再表示せず、再試行でログインへ戻る", async () => {
  const { store, useLogout } = setup();
  await store.open("/");
  const old = store.getState();
  useLogout(async () => {
    throw Error();
  });
  const pending = store.logout();
  assert.ok(old.signal.aborted);
  await pending;
  await store.open("/");
  assert.equal(store.getState().kind, "logoutFailed");
  useLogout(async () => undefined);
  await store.logout();
  assert.equal(store.getState().kind, "login");
});

test("タブごとの通知先を分離し再読込時だけ同じタブ内の保存を使う", () => {
  const data = new Map();
  const storage = {
    setItem: (k, v) => data.set(k, v),
    getItem: (k) => data.get(k) ?? null,
    removeItem: (k) => data.delete(k),
  };
  const a = tabAuthOptions(storage, "dev");
  a.storage.setItem(a.storageKey, "local");
  const b = tabAuthOptions(storage, "dev");
  assert.notEqual(a.storageKey, b.storageKey);
  assert.equal(b.storage.getItem(b.storageKey), "local");
  assert.equal(b.detectSessionInUrl, false);
  assert.equal(b.autoRefreshToken, true);
  assert.throws(() =>
    tabAuthOptions(
      {
        ...storage,
        setItem() {
          throw Error();
        },
      },
      "dev",
    ),
  );
  assert.equal(
    validateCredentials("http://example.org", "sb_publishable_test"),
    false,
  );
  assert.equal(
    validateCredentials("https://example.supabase.co", "sb_secret_test"),
    false,
  );
  assert.equal(
    validateCredentials("https://example.supabase.co", "sb_publishable_test"),
    true,
  );
});

test("本人照合に失敗すると拒否し、更新と有効期限を判定、ログアウトは現在だけ", async () => {
  const { createAccess } = await import("../src/app/session.ts");
  let session = {
    user: { id: "a" },
    access_token: "one",
    expires_at: Date.now() / 1000 + 3600,
  };
  let userId = "a";
  let role = false;
  let scope;
  const access = createAccess({
    auth: {
      getSession: async () => ({ data: { session } }),
      getUser: async () => ({ data: { user: { id: userId } } }),
      signOut: async (options) => {
        scope = options.scope;
        return { error: null };
      },
    },
    rpc: () => ({
      abortSignal: () => ({
        data: [{ display_name: "A", is_admin: role, link_id: null }],
      }),
    }),
  });
  const signal = new AbortController().signal;
  const initial = await access.identify(signal);
  assert.equal(initial.linkId, null);
  session = { ...session, access_token: "two" };
  const updated = await access.identify(signal);
  assert.notEqual(initial.version, updated.version);
  role = "true";
  await assert.rejects(access.identify(signal));
  role = false;
  userId = "b";
  await assert.rejects(access.identify(signal), Reauthenticate);
  session = { ...session, expires_at: 1 };
  await assert.rejects(access.identify(signal), Reauthenticate);
  await access.logout();
  assert.equal(scope, "local");
});
