import { ArticleDetail } from "./ArticleDetail";
import {
  ActionIcon,
  Button,
  CloseButton,
  Group,
  Input,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import {
  Component,
  type ReactNode,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ArticleMemory } from "./memoController";
import type { Access } from "../../lib/access";
import { useResource } from "../../lib/useResource";
import {
  articleSearchArgs,
  loadArticles,
  safeArticleUrl,
  type ArticleSearch,
} from "./articles";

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
  memory,
  access,
  page,
  ascending,
  change,
  sort,
  search,
  selectedId,
  select,
}: PageProps & {
  memory: ArticleMemory;
  search: ArticleSearch;
  selectedId: string | null;
  select: (id: string | null) => void;
}) {
  const { state, retry } = useResource(access, (signal) =>
    loadArticles(access.client, signal, page, ascending, search),
  );
  if (state.kind === "success" && selectedId !== null)
    return (
      <ArticleDetail
        article={state.data.items.find((item) => item.id === selectedId)}
        access={access}
        memory={memory}
        onBack={() => select(null)}
      />
    );
  return state.kind !== "success" || !state.data.total ? (
    <ArticleStatus
      state={state}
      searching={Boolean(search.query || search.from || search.until)}
      onRetry={() => void retry()}
    />
  ) : (
    <ArticleTable
      {...state.data}
      page={page}
      ascending={ascending}
      change={change}
      sort={sort}
      select={select}
    />
  );
}

type PageData = Awaited<ReturnType<typeof loadArticles>>;
export function ArticleStatus({
  state,
  onRetry,
  searching = false,
}: {
  state:
    | { kind: "loading" }
    | { kind: "error" }
    | { kind: "success"; data: PageData };
  onRetry: () => void;
  searching?: boolean;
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
      <div role="status">
        {searching && <Text>全0件</Text>}
        <Text>
          {searching
            ? "条件に一致する記事はありません。"
            : "記事はまだありません。LINEのトークに保存したい記事のURLを送ってください。"}
        </Text>
      </div>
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
}: PageData & Omit<PageProps, "access"> & { select: (id: string) => void }) {
  if (!items.length)
    return (
      <Group>
        <Text role="status">全{total}件</Text>
        <Button onClick={() => change(1)}>最初のページに戻る</Button>
      </Group>
    );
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
        <Table layout="fixed" striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col" className="article-title-column">
                タイトル
              </Table.Th>
              <Table.Th scope="col" className="article-date-column">
                保存日付
              </Table.Th>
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

const emptySearch = { query: "", from: "", until: "" };
type SearchDraft = typeof emptySearch;

function normalizeDate(value: string) {
  return value.trim().replaceAll("/", "-");
}

function SearchDateInput({
  label,
  value,
  dateError,
  edit,
}: {
  label: string;
  value: string;
  dateError: string;
  edit: (next: string) => void;
}) {
  const calendar = useRef<HTMLInputElement>(null);
  const calendarDate = normalizeDate(value);
  return (
    <Input
      className="article-search-date"
      withAria={false}
      aria-label={label}
      aria-invalid={dateError ? true : undefined}
      aria-describedby={dateError ? "article-search-date-error" : undefined}
      error={Boolean(dateError)}
      placeholder="YYYY-MM-DD"
      value={value}
      rightSectionPointerEvents="auto"
      onChange={(event) => {
        const next = event.currentTarget.value;
        if (!/^\s*\d{5}/.test(next)) edit(next);
      }}
      rightSection={
        <>
          <input
            className="article-search-calendar"
            type="date"
            aria-hidden="true"
            tabIndex={-1}
            min="0001-01-01"
            max="9999-12-31"
            ref={calendar}
            onPointerDown={(event) => {
              event.currentTarget.value = calendarDate;
            }}
            onChange={(event) => edit(event.currentTarget.value)}
          />
          <ActionIcon
            type="button"
            aria-label={`${label}のカレンダーを開く`}
            variant="subtle"
            color="gray"
            onClick={() => {
              const input = calendar.current;
              if (!input) return;
              input.value = calendarDate;
              input.showPicker?.();
            }}
          >
            <span className="article-search-calendar-icon" aria-hidden="true" />
          </ActionIcon>
        </>
      }
    />
  );
}

function ArticleSearchForm({
  draft,
  dateError,
  edit,
  apply,
  clear,
}: {
  draft: SearchDraft;
  dateError: string;
  edit: (next: SearchDraft) => void;
  apply: () => void;
  clear: () => void;
}) {
  return (
    <form
      className="article-search"
      role="search"
      aria-label="保存記事の検索"
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <Stack gap="sm">
        <TextInput
          className="article-search-keyword"
          type="search"
          label="タイトル・URL"
          value={draft.query}
          onChange={(event) =>
            edit({ ...draft, query: event.currentTarget.value })
          }
        />
        <fieldset
          className="article-search-period"
          aria-describedby="article-search-period-hint"
        >
          <Text component="legend" size="sm" fw={500}>
            保存期間
          </Text>
          <Group gap={6}>
            <SearchDateInput
              label="開始日"
              value={draft.from}
              dateError={dateError}
              edit={(from) => edit({ ...draft, from })}
            />
            <span aria-hidden="true">〜</span>
            <SearchDateInput
              label="終了日"
              value={draft.until}
              dateError={dateError}
              edit={(until) => edit({ ...draft, until })}
            />
          </Group>
          <Text id="article-search-period-hint" size="xs" c="#536259" mt={4}>
            どちらか一方だけでも指定できます
          </Text>
          {dateError && (
            <Text id="article-search-date-error" c="red" role="alert" mt={4}>
              {dateError}
            </Text>
          )}
        </fieldset>
        <Group gap="sm">
          <Button type="submit">検索</Button>
          <Button type="button" variant="default" onClick={clear}>
            条件を解除
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

function AppliedSearch({
  search,
  remove,
}: {
  search: SearchDraft;
  remove: (field: keyof SearchDraft) => void;
}) {
  const conditions = [
    { field: "query", label: "キーワード", suffix: "" },
    { field: "from", label: "開始日", suffix: " 以降" },
    { field: "until", label: "終了日", suffix: " 以前" },
  ] as const;
  const applied = conditions.filter(({ field }) => search[field]);
  if (!applied.length) return null;
  return (
    <Group
      gap={6}
      align="flex-start"
      role="group"
      aria-label="適用中の検索条件"
    >
      {applied.map(({ field, label, suffix }) => (
        <span className="article-search-condition" key={field}>
          <span>
            {field === "query" && `${label} `}
            {search[field]}
            {suffix}
          </span>
          <CloseButton
            aria-label={`${label}の条件を解除`}
            variant="transparent"
            size="sm"
            onClick={() => remove(field)}
          />
        </span>
      ))}
    </Group>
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
  const { page, ascending, selectedId } = useSyncExternalStore(
    memory.subscribe,
    memory.getState,
  );
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState(emptySearch);
  const [search, setSearch] = useState(emptySearch);
  const [dateError, setDateError] = useState("");

  function apply() {
    const next = {
      query: draft.query.trim(),
      from: normalizeDate(draft.from),
      until: normalizeDate(draft.until),
    };
    try {
      articleSearchArgs(next);
    } catch (error) {
      setDateError(
        error instanceof Error
          ? error.message
          : "有効な日付を入力してください。",
      );
      return;
    }
    setDateError("");
    setSearch(next);
    memory.page(1);
  }

  function clear() {
    setDateError("");
    setDraft(emptySearch);
    setSearch(emptySearch);
    memory.page(1);
  }

  function remove(field: keyof SearchDraft) {
    if (field !== "query") setDateError("");
    setDraft((current) => ({ ...current, [field]: "" }));
    setSearch((current) => ({ ...current, [field]: "" }));
    memory.page(1);
  }

  return (
    <ArticleBoundary
      key={attempt}
      retry={() => {
        memory.select(null);
        setAttempt((n) => n + 1);
      }}
    >
      {selectedId === null && (
        <>
          <Title order={1}>記事一覧</Title>
          <ArticleSearchForm
            draft={draft}
            dateError={dateError}
            edit={(next) => {
              if (next.from !== draft.from || next.until !== draft.until)
                setDateError("");
              setDraft(next);
            }}
            apply={apply}
            clear={clear}
          />
          <AppliedSearch search={search} remove={remove} />
        </>
      )}
      <ArticlePage
        key={JSON.stringify([page, ascending, search])}
        access={access}
        page={page}
        ascending={ascending}
        search={search}
        selectedId={selectedId}
        memory={memory}
        select={(id) => leave(() => memory.select(id))}
        change={(next) => leave(() => memory.page(next))}
        sort={() => leave(() => memory.page(1, !ascending))}
      />
    </ArticleBoundary>
  );
}
