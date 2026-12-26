import { safeArticleUrl } from "./articles.ts";

export type DetailArticle = {
  id: string;
  title: string | null;
  createdAt: string | null;
  url: string | null;
};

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
