import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { tabAuthOptions, validateCredentials } from "./tabAuth";

export type Client = SupabaseClient<Database>;

function initialize(): Client | null {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!validateCredentials(url, key)) return null;
  try {
    return createClient<Database>(url, key, {
      auth: tabAuthOptions(window.sessionStorage, new URL(url).origin),
      global: {
        fetch: (input, init) => {
          const limit = AbortSignal.timeout(15000);
          const signal = init?.signal
            ? AbortSignal.any([init.signal, limit])
            : limit;
          return fetch(input, { ...init, signal });
        },
      },
    });
  } catch {
    return null;
  }
}

export const supabase = initialize();
