import { ActionIcon, Button, Group, Title } from "@mantine/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  createMemoController,
  detailFields,
  type DetailArticle,
} from "./detail";

export function ArticleDetail({
  article,
  onBack,
  loadMemos,
}: {
  article?: DetailArticle;
  loadMemos?: (id: string) => Promise<string[]>;
  onBack: () => void;
}) {
  if (!article)
    return (
      <div className="detail-main">
        <section>
          <p>記事が見つかりません。</p>
          <Button onClick={onBack}>記事一覧に戻る</Button>
        </section>
      </div>
    );
  const fields = detailFields(article);
  return (
    <div className="detail-main">
      <section className="detail-card">
        <div className="detail-top">
          <Title order={1}>{fields.title}</Title>
          <Group gap="xs" className="detail-actions">
            <span title="タイトルを編集">
              <ActionIcon
                variant="subtle"
                size={44}
                disabled
                aria-label="タイトルを編集"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 20h4l11-11-4-4L4 16v4Z" />
                  <path d="m13 7 4 4" />
                </svg>
              </ActionIcon>
            </span>
            <span title="お気に入りに追加">
              <ActionIcon
                variant="subtle"
                size={44}
                disabled
                aria-label="お気に入りに追加"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z" />
                </svg>
              </ActionIcon>
            </span>
            <span title="記事を削除">
              <ActionIcon
                variant="subtle"
                size={44}
                disabled
                aria-label="記事を削除"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
                </svg>
              </ActionIcon>
            </span>
          </Group>
        </div>
        <div className="article-overview">
          {fields.url.kind === "safe" && (
            <a
              className="open-article"
              href={fields.url.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              元記事を開く {fields.url.domain} ↗
            </a>
          )}
          {fields.url.kind !== "safe" && (
            <span className="url-warning">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3 2.5 20h19L12 3Z" />
                <path d="M12 9v5m0 3h.01" />
              </svg>
              {fields.url.kind === "missing"
                ? "URLがありません。"
                : "URLを開けません。"}
            </span>
          )}
          <span className="article-meta">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="2" />
              <path d="M7 3v4m10-4v4M3 10h18" />
            </svg>
            <span>保存日時</span>
            <time
              dateTime={article.createdAt ?? undefined}
              className={article.createdAt ? undefined : "date-unknown"}
            >
              {fields.date}
            </time>
          </span>
        </div>
        <section className="summary-panel" aria-labelledby="summary-heading">
          <h2 id="summary-heading">記事の要約</h2>
          <Button variant="default" disabled>
            要約を生成
          </Button>
        </section>
        <section className="memo-panel" aria-labelledby="memo-heading">
          <h2 id="memo-heading">メモ</h2>
          {loadMemos ? (
            <Memos key={article.id} id={article.id} loadMemos={loadMemos} />
          ) : (
            <p>メモの表示は準備中です。</p>
          )}
        </section>
        <div className="detail-footer">
          <Button variant="subtle" onClick={onBack}>
            ← 記事一覧に戻る
          </Button>
        </div>
      </section>
    </div>
  );
}

export function MemoStatus({
  state,
  onRetry,
}: {
  state: import("./detail").MemoState;
  onRetry: () => void;
}) {
  if (state.kind === "loading")
    return <p role="status">メモを読み込んでいます。</p>;
  if (state.kind === "error")
    return (
      <div role="alert">
        <p>メモを取得できませんでした。もう一度お試しください。</p>
        <Button onClick={onRetry}>再試行</Button>
      </div>
    );
  return state.memos.length ? (
    state.memos.map((memo, index) => <p key={index}>{memo}</p>)
  ) : (
    <p>メモがありません。</p>
  );
}

function Memos({
  id,
  loadMemos,
}: {
  id: string;
  loadMemos: (id: string) => Promise<string[]>;
}) {
  const [controller] = useState(() => createMemoController(loadMemos));
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );
  useEffect(() => {
    void controller.load(id);
    return controller.cancel;
  }, [id, controller]);
  return <MemoStatus state={state} onRetry={() => void controller.load(id)} />;
}
