import test from "node:test";
import assert from "node:assert/strict";
import {
  loadAccounts,
  removeLink,
  readStatus,
} from "../src/features/admin/admin.ts";
import { createResource, exclusiveAction } from "../src/lib/resource.ts";

test("一覧は未紐付けも表示し、解除時に選択した利用者と元のIDだけを渡す", async () => {
  const calls = [];
  const signal = new AbortController().signal;
  const rows = [
    { user_id: "a", display_name: "A", link_id: "old" },
    { user_id: "b", display_name: "B", link_id: null },
  ];
  const client = {
    rpc(name, args) {
      calls.push([name, args]);
      return {
        abortSignal: async () => ({
          data:
            name === "list_line_accounts" ? { items: rows, total: 2 } : true,
        }),
      };
    },
  };
  const result = await loadAccounts(client, signal, 1);
  assert.equal(result.items[1].linkId, null);
  await removeLink(client, signal, result.items[0]);
  await assert.rejects(removeLink(client, signal, result.items[1]));
  assert.deepEqual(calls, [
    ["list_line_accounts", { p_page: 1 }],
    ["admin_unlink_line", { p_user_id: "a", p_link_id: "old" }],
  ]);
});

test("0件と通信失敗の扱い、二重実行の拒否", async () => {
  for (const data of [false, null]) {
    let calls = 0;
    const client = {
      rpc() {
        calls++;
        return {
          abortSignal: async () => ({ data, error: data === null ? {} : null }),
        };
      },
    };
    const run = exclusiveAction();
    const submit = () =>
      run(() =>
        removeLink(client, new AbortController().signal, {
          id: "a",
          linkId: "old",
        }),
      );
    const a = submit(),
      b = submit();
    await assert.rejects(a);
    await b;
    assert.equal(calls, 1);
  }
});

test("再取得、古い応答破棄、照合拒否、失敗と再試行", async () => {
  const requests = [];
  let allowed = true;
  const signal = new AbortController();
  const resource = createResource(
    signal.signal,
    async () => allowed,
    (request) =>
      new Promise((resolve, reject) =>
        requests.push({ request, resolve, reject }),
      ),
  );
  const a = resource.load();
  assert.equal(resource.getState().kind, "loading");
  const b = resource.load();
  assert.ok(requests[0].request.aborted);
  requests[1].reject(Error());
  await b;
  assert.equal(resource.getState().kind, "error");
  requests[0].resolve("old");
  await a;
  assert.equal(resource.getState().kind, "error");
  const c = resource.load();
  requests[2].resolve("ok");
  await c;
  assert.deepEqual(resource.getState(), { kind: "success", data: "ok" });
  allowed = false;
  const d = resource.load();
  requests[3].resolve("unauthorized");
  await d;
  assert.notEqual(resource.getState().kind, "success");
  const e = resource.load();
  allowed = true;
  signal.abort();
  requests[4].resolve("old");
  await e;
  assert.notEqual(resource.getState().kind, "success");
});

test("接続確認はメッセージと更新日時を検査する", async () => {
  const row = { message: "接続成功", updated_at: "2026-12-01T00:00:00Z" };
  const mock = {
    select: () => mock,
    eq: () => mock,
    abortSignal: () => mock,
    single: async () => ({ data: row }),
  };
  const read = () =>
    readStatus({ from: () => mock }, new AbortController().signal);
  assert.equal((await read()).message, row.message);
  row.updated_at = "invalid";
  await assert.rejects(read());
});
