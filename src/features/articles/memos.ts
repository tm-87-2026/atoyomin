import type { Client } from "../../lib/supabase";

export type Memo = { body: string | null; revision: string };
export type MemoOperation = "get" | "save" | "delete";
export type MemoResult =
  | (Memo & { kind: "ok" | "conflict" | "unchanged" })
  | { kind: "denied" | "invalid" | "unknown" };

// DBもECMAScriptのWhiteSpaceとLineTerminatorと同じ集合を拒否する。
export function validMemoBody(body: string) {
  return body.trim().length > 0;
}
export function validRevision(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^(0|[1-9][0-9]*)$/.test(value) &&
    value.length <= 19 &&
    BigInt(value) <= 9223372036854775807n
  );
}

export async function memoRequest(
  client: Client,
  signal: AbortSignal,
  operation: MemoOperation,
  articleId: string,
  revision = "0",
  body = "",
): Promise<MemoResult> {
  if (
    !articleId ||
    !validRevision(revision) ||
    (operation === "save" && !validMemoBody(body))
  )
    return { kind: "invalid" };
  const combined = AbortSignal.any([signal, AbortSignal.timeout(10000)]);
  try {
    const request =
      operation === "get"
        ? client.rpc("get_my_article_memo", { p_article_id: articleId })
        : operation === "save"
          ? client.rpc("save_my_article_memo", {
              p_article_id: articleId,
              p_expected_revision: revision,
              p_body: body,
            })
          : client.rpc("delete_my_article_memo", {
              p_article_id: articleId,
              p_expected_revision: revision,
            });
    const { data, error } = await Promise.race([
      request.abortSignal(combined),
      new Promise<never>((_, reject) => {
        if (combined.aborted) reject(Error());
        else
          combined.addEventListener("abort", () => reject(Error()), {
            once: true,
          });
      }),
    ]);
    if (combined.aborted) return { kind: "unknown" };
    if (error)
      return {
        kind:
          error.code === "42501" || error.code === "PGRST301"
            ? "denied"
            : error.code === "22023"
              ? "invalid"
              : "unknown",
      };
    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      !["ok", "conflict", "unchanged"].includes(String(data.status)) ||
      !validRevision(data.revision) ||
      (data.body !== null &&
        (typeof data.body !== "string" || !validMemoBody(data.body))) ||
      (data.revision === "0" && data.body !== null)
    )
      return { kind: "unknown" };
    if (
      (operation === "get" && data.status !== "ok") ||
      (operation === "save" &&
        (data.status === "unchanged" ||
          (data.status === "ok" && data.body !== body))) ||
      (operation === "delete" &&
        data.status !== "conflict" &&
        data.body !== null)
    )
      return { kind: "unknown" };
    return {
      kind: data.status as "ok" | "conflict" | "unchanged",
      body: data.body,
      revision: data.revision,
    };
  } catch {
    return { kind: "unknown" };
  }
}
