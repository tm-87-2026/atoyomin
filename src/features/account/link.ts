import type { Client } from "../../lib/supabase";

export function captureLink(url: URL, replace: (path: string) => void) {
  if (!url.hash) return null;
  const params = new URLSearchParams(url.hash.slice(1));
  replace(url.pathname);
  const token = params.get("linkToken");
  return url.pathname === "/account" &&
    token &&
    token.length <= 2048 &&
    params.getAll("linkToken").length === 1
    ? token
    : null;
}

export function friendUrl(value: unknown) {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.protocol !== "https:" || url.port)
      return;
    if (
      url.hostname === "lin.ee" ||
      (url.hostname === "line.me" && url.pathname.startsWith("/R/ti/p/"))
    )
      return url.href;
  } catch {
    return;
  }
}

export async function hashToken(token: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}

export function lineConfirmation(token: string, nonce: string) {
  if (!/^[a-zA-Z0-9+/]{43}=$/.test(nonce)) throw Error();
  const url = new URL("https://access.line.me/dialog/bot/accountLink");
  url.searchParams.set("linkToken", token);
  url.searchParams.set("nonce", nonce);
  return url;
}

export function linkMessage(code: string) {
  return `連携 ${code}`;
}

export async function beginLink(client: Client, signal: AbortSignal) {
  const { data, error } = await client
    .rpc("start_line_link")
    .abortSignal(signal);
  const row = data?.[0];
  if (
    error ||
    !row ||
    !row.attempt_id ||
    !/^[a-f0-9]{32}$/.test(row.start_code) ||
    !Number.isFinite(Date.parse(row.expires_at))
  )
    throw Error();
  return { id: row.attempt_id, code: row.start_code, expires: row.expires_at };
}

export async function checkToken(
  client: Client,
  signal: AbortSignal,
  token: string,
) {
  const { data, error } = await client
    .rpc("check_line_token", { p_token_hash: await hashToken(token) })
    .abortSignal(signal);
  if (error || typeof data !== "string" || !data) throw Error();
  return data;
}

export async function continueLink(
  client: Client,
  signal: AbortSignal,
  id: string,
  token: string,
) {
  const { data, error } = await client
    .rpc("confirm_line_link", {
      p_attempt_id: id,
      p_token_hash: await hashToken(token),
    })
    .abortSignal(signal);
  if (error || !data) throw Error();
  return lineConfirmation(token, data);
}

export async function unlinkMyAccount(
  client: Client,
  signal: AbortSignal,
  id: string,
) {
  const { data, error } = await client
    .rpc("unlink_my_line", { p_link_id: id })
    .abortSignal(signal);
  if (error || data !== true) throw Error();
}

// 同じ画面でフラグメントだけが変化した場合も、画面を再判定する前に履歴から除く。
export function watchHistory(
  browser: Window,
  onMove: (token: string | null) => void,
) {
  const pop = () =>
    onMove(
      captureLink(new URL(browser.location.href), (path) =>
        browser.history.replaceState(null, "", path),
      ),
    );
  const hash = () => {
    if (browser.location.hash) pop();
  };
  browser.addEventListener("popstate", pop);
  browser.addEventListener("hashchange", hash);
  return () => {
    browser.removeEventListener("popstate", pop);
    browser.removeEventListener("hashchange", hash);
  };
}
