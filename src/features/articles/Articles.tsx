import { ArticleDetail } from "./ArticleDetail";
import { Button, Group, Stack, Table, Text, Title } from "@mantine/core";
import {
  Component,
  type ReactNode,
  useState,
  useSyncExternalStore,
} from "react";
import type { ArticleMemory } from "./memoController";
import type { Access } from "../../lib/access";
import { useResource } from "../../lib/useResource";
import { loadArticles, safeArticleUrl } from "./articles";

class ArticleBoundary extends Component<{
  children: ReactNode;
  retry: () => void;
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <>
        <Text role="alert">記事を表示できませんでした。</Text>
        <Button onClick={this.props.retry}>再試行</Button>
      </>
    ) : (
      this.props.children
    );
  }
}

type PageProps = {
  access: Access;
  memory: ArticleMemory;
  leave: (action: () => void) => void;
  page: number;
  ascending: boolean;
  change: (n: number) => void;
  sort: () => void;
};

const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "medium",
  timeStyle: "short",
});

function ArticlePage({
  access,
  memory,
  leave,
  page,
  ascending,
  change,
  sort,
}: PageProps) {
  const { state, retry } = useResource(access, (signal) =>
    loadArticles(access.client, signal, page, ascending),
  );
  const { selectedId } = useSyncExternalStore(
    memory.subscribe,
    memory.getState,
  );
  if (state.kind === "success" && selectedId !== null)
    return (
      <ArticleDetail
        article={state.data.items.find((item) => item.id === selectedId)}
        memory={memory}
        access={access}
        onBack={() => leave(() => memory.select(null))}
      />
    );
  return (
    <>
      <Title order={1}>記事一覧</Title>
      {state.kind !== "success" || !state.data.total ? (
        <ArticleStatus state={state} onRetry={() => void retry()} />
      ) : (
        <ArticleTable
          {...state.data}
          page={page}
          ascending={ascending}
          change={change}
          sort={sort}
          select={(id) => leave(() => memory.select(id))}
        />
      )}
    </>
  );
}

type PageData = Awaited<ReturnType<typeof loadArticles>>;
export function ArticleStatus({
  state,
  onRetry,
}: {
  state:
    | { kind: "loading" }
    | { kind: "error" }
    | { kind: "success"; data: PageData };
  onRetry: () => void;
}) {
  if (state.kind === "loading")
    return <Text role="status">記事を読み込んでいます。</Text>;
  if (state.kind === "error")
    return (
      <>
        <Text role="alert">
          記事を取得できませんでした。もう一度お試しください。
        </Text>
        <Button onClick={() => onRetry()}>再試行</Button>
      </>
    );
  const { total } = state.data;
  if (!total)
    return (
      <Text role="status">
        記事はまだありません。LINEのトークに保存したい記事のURLを送ってください。
      </Text>
    );
  return null;
}

function ArticleTable({
  items,
  total,
  page,
  ascending,
  change,
  sort,
  select,
}: PageData &
  Omit<PageProps, "access" | "memory" | "leave"> & {
    select: (id: string) => void;
  }) {
  if (!items.length)
    return <Button onClick={() => change(1)}>最初のページに戻る</Button>;
  return (
    <Stack>
      <Group justify="space-between">
        <Text role="status">
          全{total}件中 {(page - 1) * 20 + 1}–{(page - 1) * 20 + items.length}件
        </Text>
        <Button className="sort-button" variant="light" onClick={sort}>
          保存日: {ascending ? "古い順" : "新しい順"}（切り替え）
        </Button>
      </Group>
      <Table.ScrollContainer minWidth={600} className="table-container">
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">タイトル</Table.Th>
              <Table.Th scope="col">保存日付</Table.Th>
              <Table.Th scope="col">URL</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {items.map((article) => {
              const url = safeArticleUrl(article.url);
              return (
                <Table.Tr key={article.id}>
                  <Table.Td>
                    <button
                      className="article-title"
                      onClick={() => select(article.id)}
                    >
                      {article.title || "タイトルなし"}
                    </button>
                  </Table.Td>
                  <Table.Td>
                    <time dateTime={article.createdAt}>
                      {dateFormat.format(new Date(article.createdAt))}
                    </time>
                  </Table.Td>
                  <Table.Td className="article-url">
                    {url ? (
                      <a href={url} rel="noreferrer">
                        {article.url}
                      </a>
                    ) : (
                      article.url
                    )}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Group justify="space-between">
        <Button
          variant="default"
          disabled={page === 1}
          onClick={() => change(page - 1)}
        >
          前へ
        </Button>
        <Button
          variant="default"
          disabled={page * 20 >= total}
          onClick={() => change(page + 1)}
        >
          次へ
        </Button>
      </Group>
    </Stack>
  );
}

export function Articles({
  access,
  memory,
  leave,
}: {
  access: Access;
  memory: ArticleMemory;
  leave: (action: () => void) => void;
}) {
  const { page, ascending } = useSyncExternalStore(
    memory.subscribe,
    memory.getState,
  );
  const [attempt, setAttempt] = useState(0);
  return (
    <ArticleBoundary key={attempt} retry={() => setAttempt((n) => n + 1)}>
      <ArticlePage
        key={page + "-" + ascending}
        access={access}
        memory={memory}
        leave={leave}
        page={page}
        ascending={ascending}
        change={(next) => leave(() => memory.page(next))}
        sort={() => leave(() => memory.page(1, !ascending))}
      />
    </ArticleBoundary>
  );
}
