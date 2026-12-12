import { Button, Group, Table, Text, Title } from "@mantine/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  createArticleController,
  getPage,
  safeArticleUrl,
} from "./articles/articles";
import { fetchSampleArticles } from "./articles/sampleArticles";

function App() {
  const [controller] = useState(() =>
    createArticleController(fetchSampleArticles),
  );
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);

  useEffect(() => {
    void controller.load();
    return controller.cancel;
  }, [controller]);

  const changeOrder = () => {
    setOrder((current) => (current === "desc" ? "asc" : "desc"));
    setPage(0);
  };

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
        {state.kind === "loading" && (
          <p role="status">記事を読み込んでいます。</p>
        )}
        {state.kind === "error" && (
          <div role="alert">
            <p>記事を取得できませんでした。もう一度お試しください。</p>
            <Button onClick={() => void controller.load()}>再試行</Button>
          </div>
        )}
        {state.kind === "success" && state.articles.length === 0 && (
          <p role="status">記事はまだありません。</p>
        )}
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
                              {article.title || "タイトルなし"}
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
