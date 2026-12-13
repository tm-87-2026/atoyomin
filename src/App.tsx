import { Button, Group, Table, Text, Title } from "@mantine/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  createArticleController,
  getPage,
  safeArticleUrl,
} from "./articles/articles";
import { fetchSampleArticles } from "./articles/sampleArticles";
import { ArticleDetail } from "./articles/ArticleDetail";

function App() {
  const [controller] = useState(() =>
    createArticleController(fetchSampleArticles),
  );
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    void controller.load();
    return controller.cancel;
  }, [controller]);

  const changeOrder = () => {
    setOrder((current) => (current === "desc" ? "asc" : "desc"));
    setPage(0);
  };

  if (selectedId !== null) {
    const article =
      state.kind === "success"
        ? state.articles.find((item) => item.id === selectedId)
        : undefined;
    return (
      <ArticleDetail article={article} onBack={() => setSelectedId(null)} />
    );
  }

  return (
    <main>
      <section className="card" aria-labelledby="page-title">
        <Text className="eyebrow">atoyomin</Text>
        <Title id="page-title" order={1}>
          記事一覧
        </Title>
        <Text className="introduction">
          検証用の架空の記事を表示しています。
        </Text>
        <ArticleStatus state={state} onRetry={() => void controller.load()} />
        {state.kind === "success" &&
          state.articles.length > 0 &&
          (() => {
            const { items, total } = getPage(state.articles, order, page);
            return (
              <>
                <Button
                  className="sort-button"
                  variant="light"
                  onClick={changeOrder}
                >
                  保存日: {order === "desc" ? "新しい順" : "古い順"}（切り替え）
                </Button>
                <Table.ScrollContainer
                  minWidth={600}
                  className="table-container"
                >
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
                                onClick={() => setSelectedId(article.id)}
                              >
                                {article.title || "タイトルなし"}
                              </button>
                            </Table.Td>
                            <Table.Td>
                              {new Intl.DateTimeFormat("ja-JP", {
                                dateStyle: "medium",
                                timeStyle: "short",
                              }).format(new Date(article.createdAt))}
                            </Table.Td>
                            <Table.Td className="article-url">
                              {url ? (
                                <a href={url}>{article.url}</a>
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
                <Group justify="space-between" mt="md">
                  <Text role="status">
                    全{total}件中 {page * 20 + 1}–
                    {Math.min((page + 1) * 20, total)}件
                  </Text>
                  <Group>
                    <Button
                      variant="default"
                      disabled={page === 0}
                      onClick={() => setPage(page - 1)}
                    >
                      前へ
                    </Button>
                    <Button
                      variant="default"
                      disabled={(page + 1) * 20 >= total}
                      onClick={() => setPage(page + 1)}
                    >
                      次へ
                    </Button>
                  </Group>
                </Group>
              </>
            );
          })()}
      </section>
    </main>
  );
}

export default App;

export function ArticleStatus({
  state,
  onRetry,
}: {
  state: import("./articles/articles").ArticleState;
  onRetry: () => void;
}) {
  if (state.kind === "loading")
    return <p role="status">記事を読み込んでいます。</p>;
  if (state.kind === "error")
    return (
      <div role="alert">
        <p>記事を取得できませんでした。もう一度お試しください。</p>
        <Button onClick={onRetry}>再試行</Button>
      </div>
    );
  return state.articles.length === 0 ? (
    <p role="status">記事はまだありません。</p>
  ) : null;
}
