import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createArticleController,
  getPage,
  safeArticleUrl,
} from "../src/articles/articles.ts";
import {
  sampleArticles,
  fetchSampleArticles,
} from "../src/articles/sampleArticles.ts";

const article = (id, createdAt, title = id, url = "https://example.com") => ({
  id,
  createdAt,
  title,
  url,
});

test("架空データは21件以上で同日時とタイトルなしを含む", async () => {
  const articles = await fetchSampleArticles();
  assert.ok(articles.length >= 21);
  assert.ok(articles.some((item) => !item.title));
  assert.ok(
    new Set(articles.map((item) => item.createdAt)).size < articles.length,
  );
  assert.equal(articles.find((item) => item.id === "sample-02").url, "");
  assert.equal(
    articles.find((item) => item.id === "sample-03").url,
    "javascript:alert(1)",
  );
  assert.ok(
    articles
      .filter((item) => !["sample-02", "sample-03"].includes(item.id))
      .every((item) => new URL(item.url).hostname === "example.com"),
  );
  assert.equal(articles.length, sampleArticles.length);
});

test("日時で昇降順に並べ同日時はID昇順、20件ずつ移動する", () => {
  const data = Array.from({ length: 22 }, (_, index) =>
    article(
      String(index).padStart(2, "0"),
      `2026-01-${String(Math.floor(index / 2) + 1).padStart(2, "0")}T00:00:00Z`,
    ),
  );
  const desc = getPage(data, "desc", 0);
  assert.equal(desc.items.length, 20);
  assert.equal(desc.total, 22);
  assert.deepEqual(
    desc.items.slice(0, 2).map((item) => item.id),
    ["20", "21"],
  );
  assert.deepEqual(
    getPage(data, "desc", 1).items.map((item) => item.id),
    ["00", "01"],
  );
  assert.deepEqual(
    getPage(data, "asc", 0)
      .items.slice(0, 2)
      .map((item) => item.id),
    ["00", "01"],
  );
});

test("並べ替えても入力配列の順序を変えない", () => {
  const data = [
    article("new", "2026-01-02T00:00:00Z"),
    article("old", "2026-01-01T00:00:00Z"),
  ];
  const original = [...data];
  assert.deepEqual(getPage(data, "asc", 0).items, [data[1], data[0]]);
  assert.deepEqual(data, original);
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

test("購読者に取得中と非空の取得結果を通知し、解除後は通知しない", async () => {
  let resolve;
  const controller = createArticleController(
    () => new Promise((done) => (resolve = done)),
  );
  const states = [];
  const unsubscribe = controller.subscribe(() =>
    states.push(controller.getState()),
  );
  const loading = controller.load();
  const articles = [article("saved", "2026-01-01T00:00:00Z")];
  resolve(articles);
  await loading;
  assert.deepEqual(states, [
    { kind: "loading" },
    { kind: "success", articles },
  ]);
  unsubscribe();
  const next = controller.load();
  resolve([]);
  await next;
  assert.equal(states.length, 2);
});

test("キャンセル直後に古い応答が届いても状態を更新しない", async () => {
  let resolve;
  const controller = createArticleController(
    () => new Promise((done) => (resolve = done)),
  );
  const states = [];
  controller.subscribe(() => states.push(controller.getState()));
  const loading = controller.load();
  controller.cancel();
  resolve([article("old", "2026-01-01T00:00:00Z")]);
  await loading;
  assert.deepEqual(controller.getState(), { kind: "loading" });
  assert.deepEqual(states, [{ kind: "loading" }]);
});

test("取得中、空、失敗、再試行と古い応答を区別する", async () => {
  const pending = [];
  const controller = createArticleController(
    () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  );
  const first = controller.load();
  assert.equal(controller.getState().kind, "loading");
  const duplicate = controller.load();
  assert.equal(pending.length, 1);
  await duplicate;
  controller.cancel();
  const second = controller.load();
  pending[1].reject(new Error("詳細を表示しない"));
  await second;
  assert.equal(controller.getState().kind, "error");
  pending[0].resolve([article("old", "2026-01-01T00:00:00Z")]);
  await first;
  assert.equal(controller.getState().kind, "error");
  const retry = controller.load();
  assert.equal(controller.getState().kind, "loading");
  pending[2].resolve([]);
  await retry;
  assert.deepEqual(controller.getState(), { kind: "success", articles: [] });
});
