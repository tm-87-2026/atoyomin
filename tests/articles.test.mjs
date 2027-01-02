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

test("検索RPCは条件を正規化し、指定した境界だけを送る", async () => {
  const calls = [];
  const client = {
    rpc(name, args) {
      calls.push([name, args]);
      return {
        abortSignal(requestSignal) {
          assert.equal(requestSignal, signal);
          return Promise.resolve({ data: { items: [], total: 0 } });
        },
      };
    },
  };
  process.env.TZ = "America/New_York";
  await loadArticles(client, signal, 1, true, { query: " \t　" });
  await loadArticles(client, signal, 2, false, {
    query: "  Foo%_\\  ",
    from: "2026-03-08",
  });
  await loadArticles(client, signal, 1, true, { until: "2026-12-31" });
  assert.deepEqual(calls, [
    ["list_my_articles", { p_page: 1, p_ascending: true }],
    [
      "search_my_articles",
      {
        p_page: 2,
        p_ascending: false,
        p_query: "Foo%_\\",
        p_from: "2026-03-08T05:00:00.000Z",
      },
    ],
    [
      "search_my_articles",
      { p_page: 1, p_ascending: true, p_until: "2027-01-01T05:00:00.000Z" },
    ],
  ]);
});

test("端末の暦日で夏時間の開始・終了を含む期間を計算する", async () => {
  process.env.TZ = "America/New_York";
  const client = {
    rpc(name, { p_from, p_until }) {
      assert.equal(name, "search_my_articles");
      assert.equal(p_from, "2026-03-08T05:00:00.000Z");
      assert.equal(p_until, "2026-03-09T04:00:00.000Z");
      return { abortSignal: async () => ({ data: { items: [], total: 0 } }) };
    },
  };
  await loadArticles(client, signal, 1, false, {
    from: "2026-03-08",
    until: "2026-03-08",
  });
  await loadArticles(
    {
      rpc(name, { p_from, p_until }) {
        assert.equal(name, "search_my_articles");
        assert.equal(p_from, "2026-11-01T04:00:00.000Z");
        assert.equal(p_until, "2026-11-02T05:00:00.000Z");
        return { abortSignal: async () => ({ data: { items: [], total: 0 } }) };
      },
    },
    signal,
    1,
    false,
    { from: "2026-11-01", until: "2026-11-01" },
  );
});

test("逆転または存在しない日付は取得前に拒否し、検索応答も一覧と同じように検証する", async () => {
  for (const input of [
    { from: "2026-03-09", until: "2026-03-08" },
    { from: "2026-02-29" },
    { until: "2026-01" },
    { from: "0000-01-01" },
    { from: "10000-01-01" },
    { until: "02026-01-01" },
  ]) {
    let called = false;
    await assert.rejects(
      loadArticles(
        {
          rpc() {
            called = true;
            throw Error();
          },
        },
        signal,
        1,
        false,
        input,
      ),
    );
    assert.equal(called, false);
  }
  await assert.rejects(
    loadArticles(response({ items: [], total: 1 }), signal, 1, false, {
      query: "target",
    }),
  );
});

test("指定できる年の両端でPostgreSQLが受け取れる境界を送る", async () => {
  process.env.TZ = "Asia/Tokyo";
  await loadArticles(
    {
      rpc(name, { p_from }) {
        assert.equal(name, "search_my_articles");
        assert.equal(p_from, "0001-12-31 14:41:01.000Z BC");
        return response({ items: [], total: 0 }).rpc();
      },
    },
    signal,
    1,
    false,
    { from: "0001-01-01" },
  );
  process.env.TZ = "America/New_York";
  await loadArticles(
    {
      rpc(name, { p_until }) {
        assert.equal(name, "search_my_articles");
        assert.equal(p_until, "10000-01-01T05:00:00.000Z");
        return response({ items: [], total: 0 }).rpc();
      },
    },
    signal,
    1,
    false,
    { until: "9999-12-31" },
  );
});
