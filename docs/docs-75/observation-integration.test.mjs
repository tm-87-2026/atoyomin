import { strict as assert } from "node:assert";
import { createWebhook } from "../../supabase/functions/line-webhook/webhook.ts";
const body = JSON.stringify({
  events: [
    {
      type: "message",
      source: { type: "user", userId: "private-id" },
      message: {
        type: "text",
        text: "提供元：架空\nhttps://www.47news.jp/15321704.html",
      },
      replyToken: "private-token",
    },
  ],
});
const key = await crypto.subtle.importKey(
  "raw",
  new TextEncoder().encode("secret"),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign"],
);
const sig = btoa(
  String.fromCharCode(
    ...new Uint8Array(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)),
    ),
  ),
);
let calls = 0,
  logs = [];
const originalLog = console.log,
  originalNow = Date.now;
console.log = (...args) => logs.push(args);
const handler = createWebhook(
  { channelSecret: "secret", channelAccessToken: "token" },
  async (_url, init) => {
    calls++;
    assert.equal(
      JSON.parse(init.body).messages[0].text,
      "メッセージを受信しました。接続確認用の返信です。記事は保存していません。",
    );
    return new Response();
  },
);
const request = (signature) =>
  new Request("https://example.invalid", {
    method: "POST",
    body,
    headers: { "x-line-signature": signature },
  });
try {
  Date.now = () => Date.parse("2026-12-02T00:00:00Z");
  assert.equal((await handler(request("bad"))).status, 401);
  assert.equal(calls, 0);
  assert.equal(logs.length, 0);
  assert.equal((await handler(request(sig))).status, 200);
  assert.equal(calls, 1);
  assert.equal(logs.length, 1);
  assert.deepEqual(JSON.parse(logs[0][0]), {
    kind: "temporary_share_observation",
    event: "user_text",
    urlCount: "one",
    before: true,
    after: false,
    newline: true,
    providerLabel: true,
  });
  Date.now = () => Date.parse("2026-12-02T16:00:00Z");
  assert.equal((await handler(request(sig))).status, 200);
  assert.equal(calls, 2);
  assert.equal(logs.length, 1);
  console.log = () => {
    throw Error("private");
  };
  Date.now = () => Date.parse("2026-12-02T00:00:00Z");
  assert.equal((await handler(request(sig))).status, 200);
  assert.equal(calls, 3);
} finally {
  console.log = originalLog;
  Date.now = originalNow;
}
console.log("integration proposal passed");
