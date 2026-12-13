import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const developmentRef = "xdtnuexahknmonzdmcub";

interface Registration {
  interactive: boolean;
  readLink: () => Promise<{ ref: string; project: unknown }>;
  ask: (prompt: string) => Promise<string>;
  runCli: (args: string[]) => Promise<string>;
  request: typeof fetch;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function defaultSecret(output: string): string | undefined {
  const keys: unknown = JSON.parse(output);
  if (!Array.isArray(keys)) return;
  const candidates = keys.filter(
    (key: unknown) =>
      isObject(key) && key.type === "secret" && key.name === "default",
  );
  const key: unknown = candidates[0];
  if (candidates.length !== 1 || !isObject(key)) return;
  const value = key.api_key;
  if (typeof value === "string" && /^sb_secret_[a-zA-Z0-9_-]+$/.test(value))
    return value;
}

function validEmail(email: string) {
  // 確認メールを送らず登録するため、複数宛先の貼り付けや区切りの誤りを先に弾く。
  const [local, domain, ...extra] = email.split("@");
  if (!local || !domain || extra.length || email.length > 254) return false;
  const labels = domain.split(".");
  return (
    local.length <= 64 &&
    local
      .split(".")
      .every((part) => /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i.test(part)) &&
    labels.length >= 2 &&
    labels.every((label) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label),
    )
  );
}

function failure(message: string) {
  return { ok: false, message };
}

// 登録要求の送信後に通信が途切れても、既に登録されている場合がある。
// 失敗時は再送せず、CLIの出力やAuthのエラー本文も利用者へ渡さない。
export async function createUser({
  interactive,
  readLink,
  ask,
  runCli,
  request,
}: Registration) {
  if (!interactive)
    return failure("引数を付けず、対話端末で実行してください。");
  try {
    const { ref, project } = await readLink();
    if (
      ref !== developmentRef ||
      !isObject(project) ||
      project.ref !== developmentRef ||
      project.name !== "atoyomin-dev"
    ) {
      return failure(
        "リンク先がatoyomin-devと一致しません。登録を中止しました。",
      );
    }
  } catch {
    return failure("Supabase CLIのリンク設定を確認してください。");
  }
  let email: string;
  try {
    email = await ask(
      "atoyomin-dev に登録する本人のメールアドレス（入力は非表示、空で中止）",
    );
    if (!email) return failure("登録を中止しました。");
    if (!validEmail(email))
      return failure("メールアドレスの形式を確認してください。");
    if ((await ask("確認のためメールアドレスをもう一度入力")) !== email)
      return failure("入力が一致しないため登録を中止しました。");
    if (
      (await ask(
        "本人の所有を確認済みで、atoyomin-dev にパスワードなしで登録する場合だけ CREATE と入力（入力は非表示）",
      )) !== "CREATE"
    )
      return failure("登録を中止しました。");
  } catch {
    return failure("入力を中止しました。");
  }

  let key: string | undefined;
  try {
    key = defaultSecret(
      await runCli([
        "projects",
        "api-keys",
        "--remote=" + developmentRef,
        "--reveal",
        "-o",
        "json",
      ]),
    );
  } catch {
    return failure("Supabase CLIのログインと権限を確認してください。");
  }
  if (!key) return failure("開発用のサーバー鍵を特定できませんでした。");
  const uncertain = failure(
    "登録結果を確認できません。再実行前に開発用Authの利用者一覧を確認してください。",
  );
  try {
    const response = await request(
      "https://" + developmentRef + ".supabase.co/auth/v1/admin/users",
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json", apikey: key },
        body: JSON.stringify({ email, email_confirm: true }),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      return uncertain;
    }
    const user: unknown = await response.json();
    if (
      !isObject(user) ||
      typeof user.id !== "string" ||
      !user.id ||
      typeof user.email !== "string" ||
      user.email.toLowerCase() !== email.toLowerCase() ||
      typeof user.email_confirmed_at !== "string" ||
      !Number.isFinite(Date.parse(user.email_confirmed_at))
    )
      return uncertain;
    return { ok: true, message: "atoyomin-dev のAuthに1人を登録しました。" };
  } catch {
    return uncertain;
  }
}

async function main() {
  const interactive = Boolean(
    process.stdin.isTTY && process.stdout.isTTY && process.argv.length === 2,
  );
  // 出力先を指定せず、端末のエコーと入力履歴を無効にする。
  const terminal = interactive
    ? createInterface({ input: process.stdin, terminal: true, historySize: 0 })
    : undefined;
  const stop = new AbortController();
  terminal?.on("close", () => stop.abort());
  try {
    const result = await createUser({
      interactive,
      async readLink() {
        const directory = new URL("../supabase/.temp/", import.meta.url);
        const ref = await readFile(new URL("project-ref", directory), "utf8");
        const project: unknown = JSON.parse(
          await readFile(new URL("linked-project.json", directory), "utf8"),
        );
        return { ref: ref.trim(), project };
      },
      async ask(prompt) {
        if (!terminal) return "";
        process.stdout.write(prompt + " > ");
        const answer = await terminal.question("", { signal: stop.signal });
        process.stdout.write("\n");
        return answer;
      },
      async runCli(args) {
        const cli = fileURLToPath(
          new URL("../node_modules/.bin/supabase", import.meta.url),
        );
        const result = await promisify(execFile)(cli, args, { timeout: 15000 });
        return result.stdout;
      },
      request: fetch,
    });
    console.log(result.message);
    if (!result.ok) process.exitCode = 1;
  } finally {
    terminal?.close();
  }
}

if (import.meta.main) {
  main().catch(() => {
    console.error(
      "処理が中断されました。開発用Authの利用者一覧を確認してください。",
    );
    process.exitCode = 1;
  });
}
