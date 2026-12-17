import type { Client } from "../../lib/supabase";
export type Article = {
  id: string;
  title: string | null;
  createdAt: string;
  url: string;
};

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

export async function loadArticles(
  client: Client,
  signal: AbortSignal,
  page: number,
  ascending: boolean,
) {
  const { data, error } = await client
    .rpc("list_my_articles", { p_page: page, p_ascending: ascending })
    .abortSignal(signal);
  if (
    error ||
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    typeof data.total !== "number" ||
    !Number.isSafeInteger(data.total) ||
    data.total < 0 ||
    !Array.isArray(data.items) ||
    data.items.length !==
      Math.min(20, Math.max(0, data.total - (page - 1) * 20))
  )
    throw Error();
  const items: Article[] = data.items.map((row) => {
    if (
      !row ||
      typeof row !== "object" ||
      Array.isArray(row) ||
      typeof row.id !== "string" ||
      typeof row.created_at !== "string" ||
      !Number.isFinite(Date.parse(row.created_at)) ||
      typeof row.url !== "string" ||
      (row.title !== null && typeof row.title !== "string")
    )
      throw Error();
    return {
      id: row.id,
      title: row.title,
      url: row.url,
      createdAt: row.created_at,
    };
  });
  return { items, total: data.total };
}
