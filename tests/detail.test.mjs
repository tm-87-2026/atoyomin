import { test } from "node:test";
import assert from "node:assert/strict";
import { detailFields } from "../src/features/articles/detail.ts";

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
