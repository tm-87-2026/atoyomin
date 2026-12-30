import { test } from "node:test";
import { deepStrictEqual } from "node:assert";
import { observe } from "./observation.mjs";

const url = "https://example.invalid/article";
const event = (text) => ({
  type: "message",
  source: { type: "user", userId: "private-id" },
  message: { type: "text", text },
  replyToken: "private-token",
});
test("限定URLを含む本文から固定分類だけを出す", () => {
  const records = [];
  observe(event(`提供元：架空\n${url}`), url, (value) => records.push(value));
  deepStrictEqual(records, [
    {
      kind: "temporary_share_observation",
      event: "user_text",
      urlCount: "one",
      before: true,
      after: false,
      newline: true,
      providerLabel: true,
    },
  ]);
});
test("非対象、空設定、URLの部分一致、非テキストは出力しない", () => {
  const records = [];
  const emit = (value) => records.push(value);
  observe(event("private text"), url, emit);
  observe(event(url), "", emit);
  observe(event(`${url}?tracking=1`), url, emit);
  observe({ ...event(url), source: { type: "group" } }, url, emit);
  observe({ ...event(url), message: { type: "image" } }, url, emit);
  deepStrictEqual(records, []);
});
test("複数URLを分類し、観測出力の失敗は伝播しない", () => {
  const records = [];
  observe(event(`${url} https://example.invalid/other`), url, (value) =>
    records.push(value),
  );
  deepStrictEqual(records[0].urlCount, "multiple");
  observe(event(url), url, () => {
    throw new Error("private");
  });
});
