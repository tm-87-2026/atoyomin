import type { Client } from "../../lib/supabase";

export type ManagedUser = { id: string; name: string; linkId: string | null };

export async function loadAccounts(
  client: Client,
  signal: AbortSignal,
  page: number,
) {
  const { data, error } = await client
    .rpc("list_line_accounts", { p_page: page })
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
  const items: ManagedUser[] = data.items.map((row) => {
    if (
      !row ||
      typeof row !== "object" ||
      Array.isArray(row) ||
      typeof row.display_name !== "string" ||
      typeof row.user_id !== "string" ||
      (row.link_id !== null && typeof row.link_id !== "string")
    )
      throw Error();
    return { id: row.user_id, name: row.display_name, linkId: row.link_id };
  });
  return { items, total: data.total };
}

export async function removeLink(
  client: Client,
  signal: AbortSignal,
  selected: ManagedUser,
) {
  if (!selected.linkId) throw Error();
  const { data, error } = await client
    .rpc("admin_unlink_line", {
      p_user_id: selected.id,
      p_link_id: selected.linkId,
    })
    .abortSignal(signal);
  if (error || data !== true) throw Error();
}

export async function readStatus(client: Client, signal: AbortSignal) {
  const { data, error } = await client
    .from("app_status")
    .select("message,updated_at")
    .eq("id", 1)
    .abortSignal(signal)
    .single();
  if (
    error ||
    !data ||
    typeof data.message !== "string" ||
    !Number.isFinite(Date.parse(data.updated_at))
  )
    throw Error();
  return { message: data.message, updatedAt: new Date(data.updated_at) };
}
