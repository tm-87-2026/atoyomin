import type { Article } from "./articles";

export const sampleArticles: Article[] = Array.from(
  { length: 23 },
  (_, index) => ({
    id: `sample-${String(index + 1).padStart(2, "0")}`,
    title: index === 0 ? null : `架空の記事 ${index + 1}`,
    createdAt: new Date(
      Date.UTC(2026, 0, Math.floor(index / 2) + 1),
    ).toISOString(),
    url:
      index === 1
        ? ""
        : index === 2
          ? "javascript:alert(1)"
          : `https://example.com/articles/${index + 1}`,
  }),
);

export async function fetchSampleArticles(): Promise<Article[]> {
  return sampleArticles;
}
