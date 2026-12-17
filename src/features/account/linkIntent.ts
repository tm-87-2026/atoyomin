import { captureLink } from "./link";

type Attempt = { id: string; code?: string; expires?: string };

// URLから取り出した情報と開始番号はこのページのメモリ内だけで保持する。
export const linkIntent: {
  token: string | null;
  attempt: Attempt | null;
  owner: string | null;
} = {
  token: captureLink(new URL(location.href), (path) =>
    history.replaceState(null, "", path),
  ),
  attempt: null,
  owner: null,
};

export function forgetLink() {
  linkIntent.token = null;
  linkIntent.attempt = null;
  linkIntent.owner = null;
}
