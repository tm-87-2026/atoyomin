import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detailFields,
  createMemoController,
} from "../src/features/articles/detail.ts";
import { fetchSampleMemos } from "./fixtures/sampleMemos.ts";

test("詳細の欠損値と安全な URL を扱う", () => {
  assert.deepEqual(
    detailFields({ id: "1", title: null, createdAt: null, url: null }),
    { title: "タイトルなし", date: "不明", url: { kind: "missing" } },
  );
  assert.deepEqual(
    detailFields({
      id: "1",
      title: "記事",
      createdAt: null,
      url: "https://example.com/path",
    }).url,
    { kind: "safe", href: "https://example.com/path", domain: "example.com" },
  );
  assert.deepEqual(
    detailFields({
      id: "1",
      title: "",
      createdAt: null,
      url: "javascript:alert(1)",
    }).url,
    { kind: "unsafe" },
  );
});

test("記事ごとに異なる架空メモと空を返す", async () => {
  assert.notDeepEqual(
    await fetchSampleMemos("sample-01"),
    await fetchSampleMemos("sample-02"),
  );
  assert.deepEqual(await fetchSampleMemos("unknown"), []);
});

test("メモの失敗と再試行、キャンセル後の古い応答を扱う", async () => {
  const pending = [];
  const controller = createMemoController(
    (id) =>
      new Promise((resolve, reject) => pending.push({ id, resolve, reject })),
  );
  const first = controller.load("a");
  controller.cancel();
  const second = controller.load("b");
  pending[1].reject(new Error());
  await second;
  assert.equal(controller.getState().kind, "error");
  pending[0].resolve(["古いメモ"]);
  await first;
  assert.equal(controller.getState().kind, "error");
  const retry = controller.load("b");
  assert.equal(controller.getState().kind, "loading");
  pending[2].resolve(["メモ"]);
  await retry;
  assert.deepEqual(controller.getState(), { kind: "success", memos: ["メモ"] });
});
