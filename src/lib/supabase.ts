import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { tabAuthOptions, validateCredentials } from "./tabAuth";

export type Client = SupabaseClient<Database>;

// auth-js 2.119 はログアウトの 401・403・404 を一律に成功扱いする。
// 既に終了したと判断できる 403 以外は、SDK が無視しないエラーに変換する。
async function checkLogoutResponse(response: Response): Promise<Response> {
  if (response.status === 403) {
    const body = await response
      .clone()
      .json()
      .catch(() => null);
    const code = body?.code ?? body?.error_code;
    if (code === "session_not_found" || code === "user_not_found")
      return response;
  }
  return Response.json({ message: "Logout rejected" }, { status: 400 });
}

function initialize(): Client | null {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!validateCredentials(url, key)) return null;
  try {
    const project = new URL(url).origin;
    const logoutUrl = project + "/auth/v1/logout?scope=local";
    return createClient<Database>(url, key, {
      auth: tabAuthOptions(window.sessionStorage, project),
      global: {
        fetch: async (input, init) => {
          const limit = AbortSignal.timeout(15000);
          const signal = init?.signal
            ? AbortSignal.any([init.signal, limit])
            : limit;
          const response = await fetch(input, { ...init, signal });
          if (
            [401, 403, 404].includes(response.status) &&
            init?.method === "POST" &&
            String(input) === logoutUrl
          )
            return checkLogoutResponse(response);
          return response;
        },
      },
    });
  } catch {
    return null;
  }
}

export const supabase = initialize();
