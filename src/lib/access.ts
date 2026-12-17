import type { Client } from "./supabase";

export type Access = {
  client: Client;
  signal: AbortSignal;
  verify: () => Promise<boolean>;
  refresh: () => void;
};
