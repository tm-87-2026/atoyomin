export function validateCredentials(url: string, key: string) {
  try {
    const parsed = new URL(url);
    const local = ["localhost", "127.0.0.1"].includes(parsed.hostname);
    return (
      (parsed.protocol === "https:" ||
        (local && parsed.protocol === "http:")) &&
      parsed.origin + "/" === parsed.href &&
      /^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)
    );
  } catch {
    return false;
  }
}

// Authは保存キーをタブ間の通知にも使う。通知先は起動ごとに分け、
// sessionStorage内だけは同じ接続先で再読み込みできるよう固定キーへ変換する。
export function tabAuthOptions(storage: Storage, project: string) {
  const prefix = "atoyomin:" + project;
  const storageKey = prefix + ":" + crypto.randomUUID();
  storage.setItem(storageKey, "probe");
  if (storage.getItem(storageKey) !== "probe") throw Error();
  storage.removeItem(storageKey);
  const localKey = (key: string) => key.replace(storageKey, prefix);
  return {
    storageKey,
    storage: {
      getItem: (key: string) => storage.getItem(localKey(key)),
      setItem: (key: string, value: string) =>
        storage.setItem(localKey(key), value),
      removeItem: (key: string) => storage.removeItem(localKey(key)),
    },
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  };
}
