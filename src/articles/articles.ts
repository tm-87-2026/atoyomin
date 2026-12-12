export type Article = {
  id: string;
  title: string | null;
  createdAt: string;
  url: string;
};

export type ArticleState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "success"; articles: Article[] };

export type ArticleLoader = () => Promise<Article[]>;

export function createArticleController(loader: ArticleLoader) {
  let state: ArticleState = { kind: "loading" };
  let request = 0;
  let pending = false;
  const listeners = new Set<() => void>();
  const update = (next: ArticleState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    cancel: () => {
      request += 1;
      pending = false;
    },
    load: async () => {
      if (pending) return;
      pending = true;
      const current = ++request;
      update({ kind: "loading" });
      try {
        const articles = await loader();
        if (current === request) {
          pending = false;
          update({ kind: "success", articles });
        }
      } catch {
        if (current === request) {
          pending = false;
          update({ kind: "error" });
        }
      }
    },
  };
}

export function safeArticleUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (
      (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password
    )
      return value;
  } catch {
    // 不正な値はリンクにしない。
  }
  return undefined;
}

export function getPage(
  articles: Article[],
  order: "asc" | "desc",
  page: number,
) {
  const sorted = [...articles].sort((a, b) => {
    const difference = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return difference === 0
      ? a.id.localeCompare(b.id)
      : difference * (order === "asc" ? 1 : -1);
  });
  return {
    items: sorted.slice(page * 20, (page + 1) * 20),
    total: sorted.length,
  };
}
