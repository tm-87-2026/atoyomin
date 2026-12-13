import test from "node:test";
import assert from "node:assert/strict";
import {
  captureLink,
  hashToken,
  lineConfirmation,
  friendUrl,
  unlinkMyAccount,
  beginLink,
  linkMessage,
  checkToken,
  continueLink,
} from "../src/features/account/link.ts";

test("受け取ったトークンは履歴から消し、照合用ハッシュだけをDBに渡す", async () => {
  const url = new URL("https://app.invalid/account#linkToken=test%2Btoken");
  let clean;
  const token = captureLink(url, (path) => {
    clean = path;
  });
  assert.equal(clean, "/account");
  assert.equal(token, "test+token");
  assert.equal(
    captureLink(new URL("https://app.invalid/#linkToken=x"), () => {}),
    null,
  );
  const hash = await hashToken(token);
  assert.match(hash, /^[a-f0-9]{64}$/);
  const requests = [];
  const client = {
    rpc(name, args) {
      requests.push([name, args]);
      return {
        abortSignal: async () => ({
          data: name === "check_line_token" ? "id" : "a".repeat(43) + "=",
        }),
      };
    },
  };
  const signal = new AbortController().signal;
  const id = await checkToken(client, signal, token);
  const result = await continueLink(client, signal, id, token);
  assert.deepEqual(requests, [
    ["check_line_token", { p_token_hash: hash }],
    ["confirm_line_link", { p_attempt_id: "id", p_token_hash: hash }],
  ]);
  assert.equal(result.origin, "https://access.line.me");
  assert.equal(result.pathname, "/dialog/bot/accountLink");
  assert.equal(result.searchParams.get("linkToken"), token);
  assert.equal(result.searchParams.get("nonce"), "a".repeat(43) + "=");
  assert.throws(() => lineConfirmation(token, "bad"));
});

test("別人・期限切れ・使用済みでは続行せず、リンク先をLINEに限定", async () => {
  const client = {
    rpc() {
      return { abortSignal: async () => ({ data: null }) };
    },
  };
  const signal = new AbortController().signal;
  await assert.rejects(checkToken(client, signal, "x"));
  await assert.rejects(continueLink(client, signal, "id", "x"));
  await assert.rejects(beginLink(client, signal));
  for (const bad of [
    undefined,
    "http://lin.ee/test",
    "https://lin.ee.evil.invalid/",
    "https://line.me@evil.invalid",
    "javascript:alert(1)",
  ])
    assert.equal(friendUrl(bad), undefined);
  assert.equal(friendUrl("https://lin.ee/test"), "https://lin.ee/test");
});

test("本人用解除は利用者IDを渡さず、0件・通信失敗は再送しない", async () => {
  for (const data of [true, false, null]) {
    let count = 0;
    const client = {
      rpc(name, args) {
        assert.equal(name, "unlink_my_line");
        assert.deepEqual(args, { p_link_id: "old" });
        count++;
        return {
          abortSignal: async () => ({ data, error: data === null ? {} : null }),
        };
      },
    };
    const pending = unlinkMyAccount(
      client,
      new AbortController().signal,
      "old",
    );
    if (data === true) await pending;
    else await assert.rejects(pending);
    assert.equal(count, 1);
  }
});

test("同じアカウント画面のフラグメント遷移でも履歴から取り除き一度だけ照合する", async () => {
  const { watchHistory } = await import("../src/features/account/link.ts");
  const browser = new EventTarget();
  browser.location = new URL("https://app.invalid/account");
  browser.history = {
    replaceState(_, __, path) {
      browser.location = new URL(path, browser.location);
    },
  };
  const received = [];
  const stop = watchHistory(browser, (value) => received.push(value));
  browser.location.hash = "linkToken=a%2Bb";
  browser.dispatchEvent(new Event("popstate"));
  browser.dispatchEvent(new Event("hashchange"));
  assert.equal(browser.location.hash, "");
  assert.deepEqual(received, ["a+b"]);
  browser.location.hash = "linkToken=c";
  browser.dispatchEvent(new Event("hashchange"));
  assert.equal(browser.location.hash, "");
  assert.deepEqual(received, ["a+b", "c"]);
  stop();
});

test("表示とコピーに使うLINEの連携指示は半角スペースと開始番号を含む1行", () => {
  const code = "0123456789abcdef".repeat(2);
  assert.equal(linkMessage(code), "連携 0123456789abcdef0123456789abcdef");
});
