import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loadArticles,
  safeArticleUrl,
} from "../src/features/articles/articles.ts";
import { sampleArticles } from "./fixtures/sampleArticles.ts";
import { createResource } from "../src/lib/resource.ts";

const rows = sampleArticles.map((item) => ({
  id: item.id,
  created_at: item.createdAt,
  title: item.title,
  url: item.url,
}));
const signal = new AbortController().signal;
function response(data, error = null) {
  return {
    rpc() {
      return { abortSignal: async () => ({ data, error }) };
    },
  };
}

test("1ページだけを要求し、日付順と同日時の順序はDBの返却結果を保つ", async () => {
  const calls = [];
  const client = {
    rpc(name, args) {
      calls.push([name, args]);
      const source = args.p_ascending ? rows : [...rows].reverse();
      const start = (args.p_page - 1) * 20;
      return {
        abortSignal: async () => ({
          data: { total: 23, items: source.slice(start, start + 20) },
        }),
      };
    },
  };
  const first = await loadArticles(client, signal, 1, false);
  assert.equal(first.items.length, 20);
  assert.equal(first.total, 23);
  assert.equal(first.items[0].id, rows[22].id);
  const last = await loadArticles(client, signal, 2, false);
  assert.equal(last.items.length, 3);
  assert.equal(last.items[2].title, null);
  const ordered = await loadArticles(client, signal, 1, true);
  assert.equal(ordered.items[0].createdAt, ordered.items[1].createdAt);
  assert.deepEqual(
    ordered.items.map((item) => item.id),
    rows.slice(0, 20).map((item) => item.id),
  );
  assert.deepEqual(calls, [
    ["list_my_articles", { p_page: 1, p_ascending: false }],
    ["list_my_articles", { p_page: 2, p_ascending: false }],
    ["list_my_articles", { p_page: 1, p_ascending: true }],
  ]);
});

test("空の結果と取得失敗、件数不整合、日時や型の異常を区別する", async () => {
  const empty = { total: 0, items: [] };
  assert.deepEqual(
    await loadArticles(response(empty), signal, 1, false),
    empty,
  );
  await assert.rejects(loadArticles(response(empty, {}), signal, 1, false));
  for (const data of [
    null,
    {},
    { total: 1, items: [] },
    { total: 23, items: rows },
    { total: 1, items: [{ ...rows[0], created_at: "bad" }] },
    { total: 1, items: [{ ...rows[0], title: 3 }] },
  ]) {
    await assert.rejects(loadArticles(response(data), signal, 1, false));
  }
});

test("読み込み中、失敗、再試行、画面離脱後の遅い応答の破棄", async () => {
  const pending = [];
  const view = new AbortController();
  const resource = createResource(
    view.signal,
    async () => true,
    () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  );
  const notifications = [];
  const unsubscribe = resource.subscribe(() =>
    notifications.push(resource.getState().kind),
  );
  const first = resource.load();
  pending[0].reject(Error());
  await first;
  const second = resource.load();
  pending[1].resolve(rows);
  await second;
  assert.deepEqual(notifications, ["loading", "error", "loading", "success"]);
  unsubscribe();
  const late = resource.load();
  view.abort();
  pending[2].resolve(rows);
  await late;
  assert.notEqual(resource.getState().kind, "success");
  assert.equal(notifications.length, 4);
});

test("安全なhttp URLのみリンクにする", () => {
  for (const url of [
    "javascript:alert(1)",
    "https://user:pass@example.com",
    "https://user@example.com",
    "https://:pass@example.com",
    "/relative",
    "not a url",
  ])
    assert.equal(safeArticleUrl(url), undefined);
  for (const url of ["http://example.com/a", "https://example.com"])
    assert.equal(safeArticleUrl(url), url);
});

test("架空の記事には空のURLとリンクにできないURLを含む", () => {
  assert.equal(sampleArticles.find((item) => item.id === "sample-02").url, "");
  assert.equal(
    sampleArticles.find((item) => item.id === "sample-03").url,
    "javascript:alert(1)",
  );
  assert.ok(
    sampleArticles
      .filter((item) => !["sample-02", "sample-03"].includes(item.id))
      .every((item) => new URL(item.url).hostname === "example.com"),
  );
});
