import { safeArticleUrl } from "./articles.ts";

export type DetailArticle = {
  id: string;
  title: string | null;
  createdAt: string | null;
  url: string | null;
};
export type MemoState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "success"; memos: string[] };

export function detailFields(article: DetailArticle) {
  const safe = article.url ? safeArticleUrl(article.url) : undefined;
  const url = !article.url
    ? { kind: "missing" as const }
    : safe
      ? { kind: "safe" as const, href: safe, domain: new URL(safe).hostname }
      : { kind: "unsafe" as const };
  return {
    title: article.title || "タイトルなし",
    date: article.createdAt
      ? new Intl.DateTimeFormat("ja-JP", {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(article.createdAt))
      : "不明",
    url,
  };
}

export function createMemoController(
  loader: (articleId: string) => Promise<string[]>,
) {
  let state: MemoState = { kind: "loading" };
  let request = 0;
  const listeners = new Set<() => void>();
  const update = (next: MemoState) => {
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
    },
    load: async (id: string) => {
      const current = ++request;
      update({ kind: "loading" });
      try {
        const memos = await loader(id);
        if (current === request) update({ kind: "success", memos });
      } catch {
        if (current === request) update({ kind: "error" });
      }
    },
  };
}
