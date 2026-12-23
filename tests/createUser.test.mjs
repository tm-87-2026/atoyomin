import test from "node:test";
import assert from "node:assert/strict";
import { createUser } from "../tools/createUser.ts";

const ref = "xdtnuexahknmonzdmcub";
const project = { ref, name: "atoyomin-dev" };
const email = "example+dev@example.invalid";
const api_key = "sb_secret_" + "x".repeat(30);
const secret = { type: "secret", name: "default", api_key };
const user = {
  id: "example-id",
  email,
  email_confirmed_at: "2026-12-12T00:00:00Z",
};

async function execute(overrides = {}, answers = [email, email, "CREATE"]) {
  const prompts = [],
    cli = [],
    requests = [];
  const input = {
    interactive: true,
    readLink: async () => ({ ref, project }),
    ask: async (prompt) => {
      prompts.push(prompt);
      return answers.shift() ?? "";
    },
    runCli: async (args) => {
      cli.push(args);
      return JSON.stringify([secret]);
    },
    request: async (url, options) => {
      requests.push({ url, options });
      return Response.json(user);
    },
  };
  const result = await createUser({ ...input, ...overrides });
  const exposed = JSON.stringify({ result, prompts, cli });
  for (const value of [email, api_key, user.id])
    assert.equal(exposed.includes(value), false);
  return { result, cli, requests, prompts };
}

test("確認後に開発環境へ新規登録だけを1回要求する", async () => {
  const { result, cli, requests, prompts } = await execute();
  assert.equal(result.ok, true);
  assert.equal(prompts.length, 3);
  assert.match(prompts[2], /atoyomin-dev/);
  assert.deepEqual(cli, [
    ["projects", "api-keys", "--remote=" + ref, "--reveal", "-o", "json"],
  ]);
  assert.equal(requests.length, 1);
  const { url, options } = requests[0];
  assert.equal(url, "https://" + ref + ".supabase.co/auth/v1/admin/users");
  assert.equal(options.method, "POST");
  assert.equal(options.redirect, "error");
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(options.headers, {
    "Content-Type": "application/json",
    apikey: api_key,
  });
  assert.deepEqual(JSON.parse(options.body), { email, email_confirm: true });
});

test("非対話、リンクなし、接続先の不一致は入力前に停止する", async () => {
  for (const options of [
    { interactive: false },
    {
      readLink: async () => {
        throw Error(email);
      },
    },
    { readLink: async () => ({ ref: "other", project }) },
    { readLink: async () => ({ ref, project: { ...project, ref: "other" } }) },
    { readLink: async () => ({ ref, project: null }) },
  ]) {
    const { result, cli, requests, prompts } = await execute(options);
    assert.equal(result.ok, false);
    assert.deepEqual([cli, requests, prompts], [[], [], []]);
  }
});

test("空入力・不正な宛先・再入力不一致・確認中止では鍵を取得しない", async () => {
  for (const answers of [
    [""],
    ["wrong", "wrong", "CREATE"],
    ...[
      "a..b@example.com",
      "a@-invalid.com",
      "a,b@example.com",
      "a@example.com;",
      "a".repeat(65) + "@example.com",
    ].map((address) => [address, address, "CREATE"]),
    ["a@b.c\n", "a@b.c\n", "CREATE"],
    [email, "other@example.invalid", "CREATE"],
    [email, email, "yes"],
    [email, email, ""],
  ]) {
    const { result, cli, requests } = await execute({}, answers);
    assert.equal(result.ok, false);
    assert.deepEqual([cli, requests], [[], []]);
  }
});

test("CLI失敗、マスク済み、不正な鍵、複数候補で送信しない", async () => {
  for (const runCli of [
    async () => {
      throw Error(api_key);
    },
    async () => email,
    ...[
      null,
      [],
      [secret, secret],
      [{ ...secret, type: "publishable" }],
      [{ ...secret, name: "other" }],
      [{ ...secret, api_key: "sb_secret_****" }],
      [{ ...secret, api_key: "sb_publishable_fake" }],
    ].map((data) => async () => JSON.stringify(data)),
  ]) {
    const { result, requests } = await execute({ runCli });
    assert.equal(result.ok, false);
    assert.deepEqual(requests, []);
  }
});

test("重複、障害、未確認または別の利用者の応答では再送・更新せず内容を伏せる", async () => {
  for (const reply of [
    () => Response.json({ message: email }, { status: 422 }),
    () => {
      throw Error(api_key);
    },
    () => new Response(email),
    () => Response.json({ ...user, email: "other@example.invalid" }),
    () => Response.json({ ...user, email_confirmed_at: null }),
    () => Response.json({ ...user, id: "" }),
  ]) {
    let calls = 0;
    const { result } = await execute({
      request: async () => {
        calls++;
        return reply();
      },
    });
    assert.equal(result.ok, false);
    assert.equal(calls, 1);
  }
});
