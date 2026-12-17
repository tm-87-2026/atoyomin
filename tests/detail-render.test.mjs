import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MantineProvider } from "@mantine/core";
import { createServer } from "vite";

test("詳細コンポーネントは欠損と不正URLを画面に表示する", async () => {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
  });
  try {
    const { ArticleDetail } = await server.ssrLoadModule(
      "/src/features/articles/ArticleDetail.tsx",
    );
    const render = (article) =>
      renderToStaticMarkup(
        React.createElement(
          MantineProvider,
          null,
          React.createElement(ArticleDetail, {
            article,
            onBack() {},
            loadMemos: async () => [],
          }),
        ),
      );
    const missing = render({
      id: "1",
      title: null,
      createdAt: null,
      url: null,
    });
    assert.match(missing, /タイトルなし/);
    assert.match(missing, /class="url-warning"/);
    assert.match(missing, /URLがありません。/);
    assert.match(
      missing,
      /保存日時<\/span><time class="date-unknown">不明<\/time>/,
    );
    assert.doesNotMatch(missing, /元記事を開く/);
    assert.match(missing, /メモを読み込んでいます/);
    for (const label of ["タイトルを編集", "お気に入りに追加", "記事を削除"]) {
      assert.ok(missing.includes(`<span title="${label}">`));
      assert.match(
        missing,
        new RegExp(
          `<button[^>]*(?=[^>]*disabled)(?=[^>]*aria-label="${label}")[^>]*>`,
        ),
      );
    }
    assert.match(missing, /<button[^>]*disabled[^>]*>.*?要約を生成/);
    assert.doesNotMatch(missing, /要約を再生成|要約を削除/);
    const unsafe = render({
      id: "1",
      title: "記事",
      createdAt: null,
      url: "javascript:alert(1)",
    });
    assert.match(unsafe, /class="url-warning"/);
    assert.match(unsafe, /URLを開けません。/);
    assert.doesNotMatch(unsafe, /href="javascript:/);
  } finally {
    await server.close();
  }
});

test("一覧とメモの取得状態を表示する", async () => {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
  });
  try {
    const { ArticleStatus } = await server.ssrLoadModule(
      "/src/features/articles/Articles.tsx",
    );
    const { MemoStatus } = await server.ssrLoadModule(
      "/src/features/articles/ArticleDetail.tsx",
    );
    const render = (Component, state) =>
      renderToStaticMarkup(
        React.createElement(
          MantineProvider,
          null,
          React.createElement(Component, { state, onRetry() {} }),
        ),
      );
    for (const [Component, states] of [
      [
        ArticleStatus,
        [
          [{ kind: "loading" }, /記事を読み込んでいます/],
          [{ kind: "error" }, /記事を取得できませんでした/],
          [
            { kind: "success", data: { items: [], total: 0 } },
            /記事はまだありません/,
          ],
        ],
      ],
      [
        MemoStatus,
        [
          [{ kind: "loading" }, /メモを読み込んでいます/],
          [{ kind: "error" }, /メモを取得できませんでした/],
          [{ kind: "success", memos: [] }, /メモがありません/],
        ],
      ],
    ]) {
      for (const [state, expected] of states) {
        const html = render(Component, state);
        assert.match(html, expected);
        if (state.kind === "error") assert.match(html, /再試行<\/span>/);
      }
    }
  } finally {
    await server.close();
  }
});
