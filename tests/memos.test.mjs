import { test } from "node:test";
import assert from "node:assert/strict";
import {
  memoRequest,
  validMemoBody,
  validRevision,
} from "../src/features/articles/memos.ts";
const signal = new AbortController().signal;
const client = (data, error) => ({
  rpc: () => ({ abortSignal: async () => ({ data, error }) }),
});
test("本文を変更せず、JSの空白集合だけの本文を拒否する", () => {
  for (const body of [
    "",
    " \n\t\r\v\f\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff",
  ])
    assert.equal(validMemoBody(body), false);
  assert.equal(validMemoBody("  日本語\n本文  "), true);
  assert.equal(validMemoBody("a".repeat(100000)), true);
});
test("版はbigint範囲の正確な文字列だけを受け付ける", () => {
  for (const revision of ["0", "1", "9223372036854775807"])
    assert.ok(validRevision(revision));
  for (const revision of [0, "01", "-1", "1.1", "9223372036854775808"])
    assert.equal(validRevision(revision), false);
});
test("取得なし、取得失敗、成功と競合、応答不明を区別する", async () => {
  const memo = { body: " 改行\n本文 ", revision: "9007199254740993" };
  assert.deepEqual(
    await memoRequest(client({ status: "ok", ...memo }), signal, "get", "a"),
    { kind: "ok", ...memo },
  );
  assert.equal(
    (
      await memoRequest(
        client({ status: "ok", body: null, revision: "0" }),
        signal,
        "get",
        "a",
      )
    ).body,
    null,
  );
  assert.equal(
    (
      await memoRequest(
        client({ status: "conflict", ...memo }),
        signal,
        "save",
        "a",
        "0",
        "入力",
      )
    ).kind,
    "conflict",
  );
  for (const data of [
    null,
    {},
    { status: "ok", body: "", revision: "1" },
    { status: "ok", body: null, revision: 2 },
  ])
    assert.equal(
      (await memoRequest(client(data), signal, "save", "a", "0", "入力")).kind,
      "unknown",
    );
  assert.equal(
    (await memoRequest(client(null, { code: "42501" }), signal, "get", "a"))
      .kind,
    "denied",
  );
  assert.equal(
    (
      await memoRequest(
        client(null, { code: "22023" }),
        signal,
        "save",
        "a",
        "0",
        "入力",
      )
    ).kind,
    "invalid",
  );
  assert.equal(
    (await memoRequest(client(null, {}), signal, "save", "a", "0", "入力"))
      .kind,
    "unknown",
  );
  assert.equal(
    (
      await memoRequest(
        {
          rpc() {
            throw Error();
          },
        },
        signal,
        "delete",
        "a",
        "1",
      )
    ).kind,
    "unknown",
  );
});

test("中断・タイムアウトした要求、不正な成功本文を保存済みとしない", async () => {
  const controller = new AbortController();
  controller.abort();
  assert.equal(
    (
      await memoRequest(
        client({ status: "ok", body: "入力", revision: "1" }),
        controller.signal,
        "save",
        "a",
        "0",
        "入力",
      )
    ).kind,
    "unknown",
  );
  for (const data of [
    { status: "ok", body: "別の本文", revision: "1" },
    { status: "ok", body: null, revision: "1" },
    { status: "unchanged", body: "入力", revision: "0" },
  ])
    assert.equal(
      (await memoRequest(client(data), signal, "save", "a", "0", "入力")).kind,
      "unknown",
    );
});

test(
  "応答のない要求を有限時間で結果未確認にする",
  { timeout: 12000 },
  async () => {
    const keepAlive = setInterval(() => {}, 1000);
    try {
      const result = await memoRequest(
        { rpc: () => ({ abortSignal: () => new Promise(() => {}) }) },
        signal,
        "save",
        "a",
        "0",
        "本文",
      );
      assert.equal(result.kind, "unknown");
    } finally {
      clearInterval(keepAlive);
    }
  },
);
