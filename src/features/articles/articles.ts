import type { Client } from "../../lib/supabase";
export type Article = {
  id: string;
  title: string | null;
  createdAt: string;
  url: string;
};

export type ArticleSearch = {
  query?: string;
  from?: string;
  until?: string;
};

function localDay(value: string) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) throw new Error("有効な日付を入力してください。");
  const [, year, month, day] = parts.map(Number);
  const date = new Date(0);
  date.setHours(0, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  if (
    year < 1 ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  )
    throw new Error("有効な日付を入力してください。");
  return date;
}

function databaseTimestamp(date: Date) {
  const timestamp = date.toISOString();
  // 端末では年4桁の暦日でも、UTCへの変換や翌日への繰り上がりで境界をまたぐ。
  if (timestamp.startsWith("0000-"))
    return `0001${timestamp.slice(4).replace("T", " ")} BC`;
  if (timestamp.startsWith("+")) return timestamp.slice(1).replace(/^0+/, "");
  return timestamp;
}

export function articleSearchArgs({ query, from, until }: ArticleSearch) {
  const start = from ? localDay(from) : undefined;
  const end = until ? localDay(until) : undefined;
  if (start && end && start > end)
    throw new Error("開始日は終了日以前の日付を入力してください。");
  if (end) {
    // 翌日の午前0時は、夏時間の切り替え日には24時間後と一致しない。
    end.setDate(end.getDate() + 1);
    end.setHours(0, 0, 0, 0);
  }
  const text = query?.trim();
  return {
    ...(text ? { p_query: text } : {}),
    ...(start ? { p_from: databaseTimestamp(start) } : {}),
    ...(end ? { p_until: databaseTimestamp(end) } : {}),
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

export async function loadArticles(
  client: Client,
  signal: AbortSignal,
  page: number,
  ascending: boolean,
  search: ArticleSearch = {},
) {
  const pagination = { p_page: page, p_ascending: ascending };
  const filters = articleSearchArgs(search);
  const request = Object.keys(filters).length
    ? client.rpc("search_my_articles", { ...pagination, ...filters })
    : client.rpc("list_my_articles", pagination);
  const { data, error } = await request.abortSignal(signal);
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
