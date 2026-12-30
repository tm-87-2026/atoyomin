import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { build } from "vite";

// .env の接続設定を使わず、ビルド成果物と架空のAPIだけをブラウザに返す。
const site = "https://app.invalid",
  api = "https://db.invalid";
let browser;
const files = new Map();
before(async () => {
  const result = await build({
    configFile: false,
    envDir: false,
    logLevel: "error",
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(api),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
        "sb_publishable_fixture",
      ),
      "import.meta.env.VITE_LINE_FRIEND_URL": JSON.stringify(""),
    },
    build: { write: false },
  });
  for (const file of result.output)
    files.set(
      "/" + file.fileName,
      file.type === "chunk" ? file.code : file.source,
    );
  browser = await chromium.launch();
});
after(async () => browser?.close());

async function open(t, path = "/") {
  const page = await browser.newPage({ serviceWorkers: "block" });
  t.after(() => page.close());
  page.setDefaultTimeout(8000);
  const user = { id: "test-user" };
  const account = { display_name: "利用者", is_admin: false, link_id: "first" };
  const article = {
    id: "a",
    title: "変更前の記事",
    created_at: "2026-01-01T00:00:00Z",
    url: "https://example.org/",
  };
  const handlers = {
    user: () => user,
    get_my_account: () => [account],
    list_my_articles: () => ({ items: [article], total: 1 }),
    get_my_article_memo: () => ({ status: "ok", body: null, revision: "0" }),
  };
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === site) {
      const name = route.request().isNavigationRequest()
        ? "/index.html"
        : url.pathname;
      if (!files.has(name)) return route.abort();
      const contentType = name.endsWith(".html")
        ? "text/html"
        : name.endsWith(".css")
          ? "text/css"
          : "text/javascript";
      return route.fulfill({ body: files.get(name), contentType });
    }
    if (url.origin !== api) return route.abort();
    const name = url.pathname.split("/").at(-1);
    const handler = handlers[name];
    if (!Object.hasOwn(handlers, name)) return route.abort();
    const json = await handler(route.request());
    if (json === undefined) return route.abort();
    if (json instanceof Error)
      return route.fulfill({ status: 403, json: { message: json.message } });
    return route.fulfill({ json });
  });
  await page.addInitScript(
    ({ api, user }) => {
      sessionStorage.setItem(
        "atoyomin:" + api,
        JSON.stringify({
          user,
          access_token: "fixture",
          refresh_token: "fixture",
          expires_at: Date.now() / 1000 + 3600,
        }),
      );
    },
    { api, user },
  );
  await page.clock.install();
  await page.goto(site + path);
  const button = (name) => page.getByRole("button", { name, exact: true });
  return { page, button, account, article, handlers };
}

test(
  "本人解除の連打は1回だけ送信し、応答を失ったら再送せず状態を取り直す",
  { timeout: 15000 },
  async (t) => {
    const { page, button, account, handlers } = await open(t, "/account");
    const requests = [];
    const sent = Promise.withResolvers(),
      reply = Promise.withResolvers();
    handlers.unlink_my_line = async (req) => {
      requests.push(req.postDataJSON());
      sent.resolve();
      await reply.promise;
    };
    await button("紐付けを解除").click();
    await button("解除する").evaluate((el) => {
      el.click();
      el.click();
    });
    await sent.promise;
    await button("解除する").evaluate((el) => el.click());
    reply.resolve();
    await page.getByText(/操作の結果を確認できませんでした/).waitFor();
    assert.equal(await button("解除する").count(), 0);
    account.link_id = null;
    await button("状態を再確認").click();
    await page.getByText("まだ紐付けられていません。").waitFor();
    assert.deepEqual(requests, [{ p_link_id: "first" }]);
  },
);

async function hide(page, hidden) {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

test("非表示時と復帰時の照合中は記事・件数を隠し、解除済みなら取得しない", async (t) => {
  const { page, account, article, handlers } = await open(t);
  const old = page.getByText(article.title);
  await old.waitFor();
  const pending = Promise.withResolvers();
  let reads = 0;
  handlers.get_my_account = () => pending.promise;
  handlers.list_my_articles = () => {
    reads++;
    return { items: [article], total: 1 };
  };
  await hide(page, true);
  await page.getByText("ログイン状態を確認しています。").waitFor();
  await hide(page, false);
  assert.equal(await old.count(), 0);
  assert.equal(await page.getByText(/全1件中/).count(), 0);
  account.link_id = null;
  pending.resolve([account]);
  await page.getByText(/LINEとの紐付けが必要/).waitFor();
  assert.equal(reads, 0);
  assert.equal(await old.count(), 0);
});

test("定期照合の通信断で一覧を隠し、復旧後も再照合するまで表示しない", async (t) => {
  const { page, article, handlers, account, button } = await open(t);
  const old = page.getByText(article.title);
  await old.waitFor();
  handlers.user = () => undefined;
  await page.clock.fastForward(5000);
  await page
    .getByText(/利用者情報を確認できません/)
    .waitFor({ timeout: 12500 });
  assert.equal(await old.count(), 0);
  assert.equal(await page.getByText(/全1件中/).count(), 0);
  handlers.user = () => ({ id: "test-user" });
  const pending = Promise.withResolvers();
  handlers.get_my_account = () => pending.promise;
  await button("再試行").click();
  await page.getByText("ログイン状態を確認しています。").waitFor();
  assert.equal(await old.count(), 0);
  article.title = "復旧後の記事";
  pending.resolve([account]);
  await page.getByText(article.title).waitFor();
  assert.equal(await old.count(), 0);
});

test("照合時に別の利用者が返った場合は記事を隠し再認証を案内する", async (t) => {
  const { page, article, handlers } = await open(t);
  const old = page.getByText(article.title);
  await old.waitFor();
  let calls = 0;
  handlers.user = () => {
    calls++;
    return { id: "other" };
  };
  await page.clock.fastForward(5000);
  await page.getByText(/もう一度ログインしてください/).waitFor();
  assert.equal(calls, 1);
  assert.equal(await old.count(), 0);
  assert.equal(await page.getByText(/全1件中/).count(), 0);
});

test("ログアウト通信失敗時に端末のセッションが消えたらタブ終了を案内する", async (t) => {
  const { page, button, handlers, article } = await open(t);
  const old = page.getByText(article.title);
  await old.waitFor();
  const pending = Promise.withResolvers();
  handlers.logout = () => pending.promise;
  await button("ログアウト").click();
  await page.getByText("ログアウトしています。").waitFor();
  assert.equal(await old.count(), 0);
  pending.resolve();
  await page.getByText(/サーバーでのログアウトを確認できません/).waitFor();
  assert.equal(await old.count(), 0);
  await page.getByText(/タブを閉じ、管理者にご相談ください/).waitFor();
  assert.equal(await button("ログアウトを再試行").count(), 0);
});

for (const [status, code, ended] of [
  [401, undefined, false],
  [403, undefined, false],
  [404, undefined, false],
  [403, "bad_jwt", false],
  [403, "session_not_found", true],
  [403, "user_not_found", true],
]) {
  test(`ログアウト HTTP ${status} ${code ?? "理由不明"} で終了を判定する`, async (t) => {
    const { page, button, article } = await open(t);
    const old = page.getByText(article.title);
    await old.waitFor();
    const requests = [];
    await page.route(api + "/auth/v1/logout*", (route) => {
      const req = route.request();
      requests.push([req.method(), req.url()]);
      return route.fulfill({ status, json: { code, message: "Rejected" } });
    });
    await button("ログアウト").click();
    const login = page.getByLabel("メールアドレス");
    const warning = page.getByText(/サーバーでのログアウトを確認できません/);
    await login.or(warning).waitFor();
    assert.equal(await old.count(), 0);
    assert.deepEqual(requests, [["POST", api + "/auth/v1/logout?scope=local"]]);
    assert.equal(await login.isVisible(), ended);
    assert.equal(await warning.isVisible(), !ended);
    if (!ended) {
      await page.getByText(/タブを閉じ、管理者にご相談ください/).waitFor();
      assert.equal(await button("ログアウトを再試行").count(), 0);
    }
  });
}

test("ログアウト後、コードの送信失敗と認証失敗から再送できる", async (t) => {
  const { page, button, handlers, article } = await open(t);
  const old = page.getByText(article.title);
  await old.waitFor();
  const requests = [];
  handlers.logout = (req) => {
    requests.push([req.method(), req.url()]);
    return {};
  };
  await button("ログアウト").click();
  await page.getByLabel("メールアドレス").fill("test@example.invalid");
  assert.deepEqual(requests, [["POST", api + "/auth/v1/logout?scope=local"]]);
  handlers.otp = () => undefined;
  await button("コードを送信").click();
  await page.getByText(/コードを送信できません/).waitFor();
  const attempts = [];
  handlers.otp = (req) => {
    attempts.push(req.postDataJSON().create_user);
    return {};
  };
  await button("コードを送信").click();
  const code = page.getByLabel("ログインコード");
  await code.fill("00000000");
  handlers.verify = () => new Error("Token has expired or is invalid");
  await button("ログイン").click();
  await page.getByText(/コードを確認できません/).waitFor();
  await button("コードを再送").click();
  await page.getByText(/メールに届いた8桁/).waitFor();
  assert.equal(await code.inputValue(), "");
  assert.deepEqual(attempts, [false, false]);
  assert.equal(await old.count(), 0);
});

async function openAdminConfirmation(t) {
  const context = await open(t);
  const { page, handlers, account, button, article } = context;
  await page.getByText(article.title).waitFor();
  account.is_admin = true;
  handlers.list_line_accounts = () => ({
    total: 1,
    items: [
      { user_id: "other", display_name: "別の利用者", link_id: "other-link" },
    ],
  });
  await page.clock.fastForward(5000);
  await button("管理者画面へ").click();
  await button("別の利用者さんの紐付けを解除").click();
  await button("解除する").waitFor();
  return context;
}

for (const removed of [false, true]) {
  const scenario = removed
    ? "解除後に応答が途絶えた"
    : "通信に失敗して解除されなかった";
  test(`管理者が${scenario}場合は結果不明を案内し、再送せず一覧を更新する`, async (t) => {
    const { page, handlers, button } = await openAdminConfirmation(t);
    const requests = [];
    handlers.admin_unlink_line = (request) => {
      requests.push(request.postDataJSON());
      return undefined;
    };
    const pending = Promise.withResolvers();
    handlers.list_line_accounts = () => pending.promise;
    await button("解除する").click();
    await page
      .getByText(
        /解除の結果を確認できません。再取得した一覧で現在の状態を確認してください/,
      )
      .waitFor();
    await page.getByText("利用者を読み込んでいます。").waitFor();
    assert.equal(await button("解除する").count(), 0);
    pending.resolve({
      total: 1,
      items: [
        {
          user_id: "other",
          display_name: "別の利用者",
          link_id: removed ? null : "other-link",
        },
      ],
    });
    await page
      .getByText(removed ? "未紐付け" : "紐付け済み", { exact: true })
      .waitFor();
    assert.equal(
      await button("別の利用者さんの紐付けを解除").count(),
      removed ? 0 : 1,
    );
    assert.deepEqual(requests, [
      { p_user_id: "other", p_link_id: "other-link" },
    ]);
  });
}

test("管理画面で本人確認がタイムアウトしたら管理一覧と解除確認を破棄する", async (t) => {
  const { page, handlers, account, button, article } =
    await openAdminConfirmation(t);
  const pending = Promise.withResolvers();
  handlers.get_my_account = () => pending.promise;
  await page.clock.fastForward(5000);
  await page.getByText(/利用者情報を確認できません/).waitFor();
  assert.equal(await page.getByText(/別の利用者/).count(), 0);
  assert.equal(await button("解除する").count(), 0);
  account.is_admin = false;
  handlers.get_my_account = () => [account];
  await button("再試行").click();
  await page.getByText(article.title).waitFor();
  pending.resolve([{ ...account, is_admin: true }]);
  assert.equal(await button("管理者画面へ").count(), 0);
  assert.equal(await page.getByText(/別の利用者/).count(), 0);
});

test("本人の記事詳細から一覧に戻れ、非表示時は詳細も破棄する", async (t) => {
  const { page, button, article } = await open(t);
  await button(article.title).click();
  await page.getByRole("heading", { name: article.title }).waitFor();
  assert.equal(
    await page.getByRole("link", { name: /元記事を開く/ }).getAttribute("href"),
    article.url,
  );
  await page.getByText("メモがありません。").waitFor();
  await button("← 記事一覧に戻る").click();
  await button(article.title).click();
  await page.getByRole("heading", { name: article.title }).waitFor();
  await hide(page, true);
  await page.getByText("ログイン状態を確認しています。").waitFor();
  assert.equal(await page.getByText(article.title).count(), 0);
  assert.equal(await page.locator("a[href='https://example.org/']").count(), 0);
});

function memoApi(context) {
  let stored = { status: "ok", body: null, revision: "0" };
  const calls = [];
  context.handlers.get_my_article_memo = () => ({ ...stored });
  for (const operation of ["save", "delete"])
    context.handlers[operation + "_my_article_memo"] = (request) => {
      const args = request.postDataJSON();
      calls.push([operation, args]);
      if (args.p_expected_revision !== stored.revision)
        return { ...stored, status: "conflict" };
      stored = {
        status: "ok",
        body: operation === "save" ? args.p_body : null,
        revision: String(BigInt(stored.revision) + 1n),
      };
      return { ...stored };
    };
  return {
    calls,
    current: () => stored,
    update: (body) =>
      (stored = {
        status: "ok",
        body,
        revision: String(BigInt(stored.revision) + 1n),
      }),
  };
}
async function editMemo(t, body = " 編集中\n全文 ") {
  const context = await open(t);
  const db = memoApi(context);
  await context.button(context.article.title).click();
  await context.button("メモを追加").click();
  await context.page.getByLabel("メモ本文").fill(body);
  return { ...context, db, body };
}

test("メモは明示保存し、改行・空白・長文を保ち、編集・削除・再追加・再読み込みで結果を取得する", async (t) => {
  const { page, button, db, body, article } = await editMemo(t);
  assert.equal(await button("メモを折りたたむ").count(), 0);
  assert.equal(await button("メモを表示").count(), 0);
  await page.getByRole("heading", { name: article.title }).click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), body);
  assert.equal(db.calls.length, 0);
  await button("保存").click();
  await page.getByText("保存済みです。").waitFor();
  assert.equal(db.current().body, body);
  await button("編集").click();
  await page.getByLabel("メモ本文").fill("\n \u3000");
  await button("保存").click();
  await page.getByText(/空白・改行だけ/).waitFor();
  assert.equal(db.calls.length, 1);
  const long = "長文\n".repeat(3000);
  // ChromiumのinsertTextは多数の改行で遅延するため、利用者の貼り付け操作で長文を入力する。
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((text) => navigator.clipboard.writeText(text), long);
  await page.getByLabel("メモ本文").selectText();
  await page.keyboard.press("ControlOrMeta+V");
  await page.waitForFunction(
    (text) => document.querySelector("textarea").value === text,
    long,
  );
  await button("保存").click();
  await page.getByText("保存済みです。").waitFor();
  await button("← 記事一覧に戻る").click();
  await button(article.title).click();
  await button("編集").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), long);
  page.once("dialog", (dialog) => dialog.dismiss());
  await button("削除").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), long);
  page.once("dialog", (dialog) => dialog.accept());
  await button("削除").click();
  await page.getByText("メモがありません。").waitFor();
  await button("メモを追加").click();
  await page.getByLabel("メモ本文").fill("再追加");
  await button("保存").click();
  await page.getByText("保存済みです。").waitFor();
  await page.reload();
  await button(article.title).click();
  await page.getByText("再追加", { exact: true }).waitFor();
});

test("保存中の重複操作を拒否し、離脱取消・表示切替で入力を保ち、応答喪失後は明示照合する", async (t) => {
  const { page, button, handlers, db, body, article } = await editMemo(t);
  const sent = Promise.withResolvers(),
    reply = Promise.withResolvers();
  let writes = 0;
  handlers.save_my_article_memo = async () => {
    writes++;
    sent.resolve();
    await reply.promise;
    return undefined;
  };
  await button("保存").evaluate((el) => {
    el.click();
    el.click();
  });
  await sent.promise;
  assert.equal(await page.getByLabel("メモ本文").getAttribute("readonly"), "");
  assert.equal(await button("保存").isDisabled(), true);
  page.once("dialog", (dialog) => dialog.dismiss());
  await button("← 記事一覧に戻る").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), body);
  reply.resolve();
  await page.getByText(/保存の結果を確認できません/).waitFor();
  await page.getByLabel("メモ本文").fill("失敗後の再編集");
  await page.getByRole("heading", { name: article.title }).click();
  assert.equal(
    await page.getByLabel("メモ本文").inputValue(),
    "失敗後の再編集",
  );
  await hide(page, true);
  assert.equal(await page.getByLabel("メモ本文").count(), 0);
  await hide(page, false);
  await page.getByLabel("メモ本文").waitFor();
  assert.equal(
    await page.getByLabel("メモ本文").inputValue(),
    "失敗後の再編集",
  );
  assert.equal(writes, 1);
  db.update(body);
  await button("保存結果を確認・再試行").click();
  await page.getByText(/別の変更が保存されています/).waitFor();
  assert.equal(writes, 1);
  assert.equal(
    await page.getByLabel("メモ本文").inputValue(),
    "失敗後の再編集",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await button("保存されている内容を使う").click();
  await button("編集").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), body);
  await button("保存").click();
  await sent.promise;
  page.once("dialog", (dialog) => dialog.accept());
  await button("← 記事一覧に戻る").click();
  await button(article.title).click();
  await button("編集").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), body);
});

test("非表示と再照合失敗では入力を隠して保持し、同じ本人の復帰で詳細・本文を再開する", async (t) => {
  const { page, button, handlers, account, body, article } = await editMemo(t);
  await hide(page, true);
  assert.equal(await page.getByLabel("メモ本文").count(), 0);
  handlers.get_my_account = () => undefined;
  await hide(page, false);
  await page.getByText(/利用者情報を確認できません/).waitFor();
  handlers.get_my_account = () => [account];
  await button("再試行").click();
  await page.getByLabel("メモ本文").waitFor();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), body);
  await page.getByRole("heading", { name: article.title }).waitFor();
  account.link_id = "other-link";
  await page.clock.fastForward(5000);
  await button(article.title).waitFor();
  await button(article.title).click();
  await button("メモを追加").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), "");
});

test("アプリ内移動とログアウトは取消で保持・続行で破棄し、ログアウト失敗後に本文を戻さない", async (t) => {
  const { page, button, body, handlers } = await editMemo(t);
  for (const target of ["アカウント", "ログアウト"]) {
    page.once("dialog", (dialog) => dialog.dismiss());
    await button(target).click();
    assert.equal(await page.getByLabel("メモ本文").inputValue(), body);
  }
  page.once("dialog", (dialog) => dialog.accept());
  await button("アカウント").click();
  await button("記事一覧").click();
  await button("変更前の記事").click();
  await button("メモを追加").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), "");
  await page.getByLabel("メモ本文").fill(body);
  handlers.logout = () => undefined;
  page.once("dialog", (dialog) => dialog.accept());
  await button("ログアウト").click();
  await page.getByText(/サーバーでのログアウトを確認できません/).waitFor();
  assert.equal(await page.getByLabel("メモ本文").count(), 0);
});

test("同一文書の複数段の戻る・進むの取消でURLと入力を維持する", async (t) => {
  const context = await open(t);
  const { page, button, article } = context;
  memoApi(context);
  await button(article.title).waitFor();
  await button("アカウント").click();
  await button("記事一覧").click();
  await button(article.title).click();
  await button("メモを追加").click();
  await page.getByLabel("メモ本文").fill("履歴入力");
  const original = page.url();
  for (const delta of [-2, -1]) {
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.evaluate((delta) => history.go(delta), delta);
    await page.waitForFunction(
      (original) =>
        location.href === original && history.state.atoyominEntry === 2,
      original,
    );
    assert.equal(await page.getByLabel("メモ本文").inputValue(), "履歴入力");
  }
  page.once("dialog", (dialog) => dialog.accept());
  await page.evaluate(() => history.back());
  await page.waitForURL(site + "/account");
  await page.evaluate(() => history.forward());
  await page.waitForURL(site + "/");
  await button(article.title).click();
  await button("メモを追加").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), "");
});

test("Chromium標準の再読み込み警告は取消で保持し、離脱後は未保存本文を復元せず保存値を取得する", async (t) => {
  const { page, button, article, body } = await editMemo(t);
  const dialogs = [];
  page.once("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.dismiss();
  });
  await page.reload().catch(() => {});
  assert.deepEqual(dialogs, ["beforeunload"]);
  assert.equal(await page.getByLabel("メモ本文").inputValue(), body);
  const storage = await page.evaluate(() => ({
    local: { ...localStorage },
    session: { ...sessionStorage },
    history: history.state,
  }));
  assert.equal(JSON.stringify(storage).includes(body), false);
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await button(article.title).click();
  await button("メモを追加").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), "");
  console.log(
    "memo browser:",
    await page.context().browser().version(),
    "reload beforeunload displayed/cancelled/accepted",
  );
});

test("2ページ目・並び順・トークン更新後に同じ記事と入力を保持し、確定失効で破棄する", async (t) => {
  const context = await open(t);
  const { page, button, handlers, article } = context;
  memoApi(context);
  const articles = Array.from({ length: 21 }, (_, i) => ({
    ...article,
    id: String(i),
    title: "記事" + i,
  }));
  handlers.list_my_articles = (req) => {
    const { p_page, p_ascending } = req.postDataJSON();
    const rows = p_ascending ? articles : [...articles].reverse();
    return { total: 21, items: rows.slice((p_page - 1) * 20, p_page * 20) };
  };
  await hide(page, true);
  await hide(page, false);
  await button("保存日: 新しい順（切り替え）").click();
  await button("次へ").click();
  await button("記事20").click();
  await button("メモを追加").click();
  await page.getByLabel("メモ本文").fill("2ページ目\n本文");
  await page.evaluate(
    ({ api }) => {
      const key = "atoyomin:" + api;
      const session = JSON.parse(sessionStorage.getItem(key));
      session.access_token = "updated";
      sessionStorage.setItem(key, JSON.stringify(session));
    },
    { api },
  );
  await hide(page, true);
  await hide(page, false);
  await page.getByLabel("メモ本文").waitFor();
  assert.equal(
    await page.getByLabel("メモ本文").inputValue(),
    "2ページ目\n本文",
  );
  await page.getByRole("heading", { name: "記事20", exact: true }).waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  await button("← 記事一覧に戻る").click();
  await page.getByText("全21件中 21–21件").waitFor();
  await button("記事20").click();
  await button("メモを追加").click();
  await page.getByLabel("メモ本文").fill("失効前");
  handlers.user = () => ({ id: "different" });
  await page.clock.fastForward(5000);
  await page.getByText(/もう一度ログインしてください/).waitFor();
  assert.equal(await page.getByLabel("メモ本文").count(), 0);
});

test("保存と削除の競合は最新本文の明示確認を経て再試行する", async (t) => {
  const { page, button, db } = await editMemo(t, "この入力");
  db.update("別タブで追加");
  await button("保存").click();
  await page.getByText(/別の変更が保存されています/).waitFor();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), "この入力");
  db.update("別タブで再編集");
  await button("この入力を保存する").click();
  await page.getByText("別タブで再編集", { exact: true }).waitFor();
  await button("この入力を保存する").click();
  await page.getByText("保存済みです。").waitFor();
  assert.equal(db.current().body, "この入力");
  db.update("削除前の別編集");
  page.once("dialog", (dialog) => dialog.accept());
  await button("削除").click();
  await page.getByText("削除前の別編集", { exact: true }).waitFor();
  assert.equal(db.current().body, "削除前の別編集");
  page.once("dialog", (dialog) => dialog.dismiss());
  await button("削除を再試行").click();
  assert.equal(db.current().body, "削除前の別編集");
  page.once("dialog", (dialog) => dialog.accept());
  await button("削除を再試行").click();
  await page.getByText("メモがありません。").waitFor();
});

test("同一文書hash履歴と連続戻るの取消で本文を維持し、LINEフラグメントを履歴から除く", async (t) => {
  const context = await open(t);
  const { page, button, article } = context;
  memoApi(context);
  await button(article.title).waitFor();
  await page.evaluate(() => (location.hash = "first"));
  await page.waitForFunction(() => location.hash === "");
  await button(article.title).click();
  await button("メモを追加").click();
  await page.getByLabel("メモ本文").fill("hash本文");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.evaluate(() => (location.hash = "second"));
  await page.waitForFunction(() => location.hash === "");
  assert.equal(await page.getByLabel("メモ本文").inputValue(), "hash本文");
  page.once("dialog", (dialog) => dialog.accept());
  await button("アカウント").click();
  await page.evaluate(() => (location.hash = "linkToken=fixture-token"));
  await page.waitForFunction(() => location.hash === "");
  assert.equal(
    await page.evaluate(() =>
      JSON.stringify(history.state).includes("fixture-token"),
    ),
    false,
  );
});

test("別文書への履歴移動は標準警告の取消で保持し、pagehideとBFCache復帰で未保存を復元しない", async (t) => {
  const context = await open(t);
  const { page, button, article } = context;
  memoApi(context);
  await page.route("https://outside.invalid/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<a href="https://app.invalid/">アプリ</a>',
    }),
  );
  await page.goto("https://outside.invalid/");
  await page.goto(site + "/");
  await button(article.title).click();
  await button("メモを追加").click();
  await page.getByLabel("メモ本文").fill("別文書離脱前");
  const dialogs = [];
  page.once("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.dismiss();
  });
  await page.goBack().catch(() => {});
  assert.deepEqual(dialogs, ["beforeunload"]);
  assert.equal(await page.getByLabel("メモ本文").inputValue(), "別文書離脱前");
  page.once("dialog", (dialog) => dialog.accept());
  await page.goBack();
  await page.goForward();
  await button(article.title).click();
  await button("メモを追加").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), "");
  await page.getByLabel("メモ本文").fill("BFCache前");
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
  await button(article.title).click();
  await button("メモを追加").click();
  assert.equal(await page.getByLabel("メモ本文").inputValue(), "");
});

test("Chromiumのタブ終了で標準警告の表示・省略を区別し、保存要求を増やさない", async (t) => {
  const { page, db, body } = await editMemo(t);
  const result = Promise.withResolvers();
  page.once("dialog", async (dialog) => {
    await dialog.dismiss();
    result.resolve("cancelled");
  });
  page.once("close", () => result.resolve("omitted"));
  await page.close({ runBeforeUnload: true });
  const outcome = await result.promise;
  if (outcome === "cancelled") {
    await page.getByLabel("メモ本文").waitFor();
    assert.equal(await page.getByLabel("メモ本文").inputValue(), body);
    page.once("dialog", (dialog) => dialog.accept());
    const closed = page.waitForEvent("close");
    await page.close({ runBeforeUnload: true });
    await closed;
  }
  console.log("memo tab close:", outcome);
  assert.equal(db.calls.length, 0);
  assert.equal(db.current().body, null);
});

test(
  "隔離実DBと実Appを接続し、保存・削除・離脱後のDB現在値を確認する",
  { skip: !process.env.MEMO_TEST_PSQL },
  async (t) => {
    const { execFileSync } = await import("node:child_process");
    const sql = (statement) =>
      execFileSync(
        process.env.MEMO_TEST_PSQL,
        [
          "-h",
          "/tmp",
          "-p",
          "55500",
          "-U",
          "postgres",
          "-d",
          "postgres",
          "-XqAt",
          "-v",
          "ON_ERROR_STOP=1",
        ],
        { input: statement, encoding: "utf8" },
      ).trim();
    const id = "99000000-0000-4000-8000-000000000011",
      uid = "99000000-0000-4000-8000-000000000001";
    const quote = (value) => "'" + String(value).replaceAll("'", "''") + "'";
    assert.equal(
      sql(
        "select not exists(select from auth.users) and not exists(select from public.articles)",
      ),
      "t",
    );
    sql(
      `insert into auth.users(id) values ('${uid}');insert into private.app_users(user_id,display_name) values ('${uid}','ブラウザDB本人');insert into private.line_links(user_id,line_user_id) values ('${uid}','browser-memo');insert into public.articles(id,line_user_id,link_id,url,webhook_event_id) select '${id}','browser-memo',id,'https://example.org','browser-memo' from private.line_links;`,
    );
    t.after(() =>
      sql(
        `delete from private.article_memos where article_id='${id}';delete from public.articles where id='${id}';delete from private.line_links where user_id='${uid}';delete from private.app_users where user_id='${uid}';delete from auth.users where id='${uid}';`,
      ),
    );
    const context = await open(t);
    const { page, button, handlers, article } = context;
    article.id = id;
    const db = (statement) =>
      JSON.parse(
        sql(
          `set role authenticated;set request.jwt.claim.sub='${uid}';${statement}`,
        ),
      );
    handlers.get_my_article_memo = (req) =>
      db(
        `select public.get_my_article_memo(${quote(req.postDataJSON().p_article_id)})`,
      );
    handlers.save_my_article_memo = (req) => {
      const args = req.postDataJSON();
      return db(
        `select public.save_my_article_memo(${quote(args.p_article_id)},${quote(args.p_expected_revision)},${quote(args.p_body)})`,
      );
    };
    handlers.delete_my_article_memo = (req) => {
      const args = req.postDataJSON();
      return db(
        `select public.delete_my_article_memo(${quote(args.p_article_id)},${quote(args.p_expected_revision)})`,
      );
    };
    await hide(page, true);
    await hide(page, false);
    await button(article.title).click();
    await button("メモを追加").click();
    await page.getByLabel("メモ本文").fill("実DB本文\n改行");
    await button("保存").click();
    await page.getByText("保存済みです。").waitFor();
    assert.equal(
      db(`select public.get_my_article_memo('${id}')`).body,
      "実DB本文\n改行",
    );
    await page.reload();
    await button(article.title).click();
    await button("編集").click();
    await page.getByLabel("メモ本文").fill("未保存本文");
    page.once("dialog", (dialog) => dialog.accept());
    await page.reload();
    await button(article.title).click();
    await button("編集").click();
    assert.equal(
      await page.getByLabel("メモ本文").inputValue(),
      "実DB本文\n改行",
    );
    page.once("dialog", (dialog) => dialog.accept());
    await button("削除").click();
    await page.getByText("メモがありません。").waitFor();
    await page.reload();
    await button(article.title).click();
    await page.getByText("メモがありません。").waitFor();
    assert.equal(db(`select public.get_my_article_memo('${id}')`).body, null);
  },
);

test("日本語変換中のEnterは保存せず、変換確定後の保存ボタンだけで送信する", async (t) => {
  const { page, button, db } = await editMemo(t, "変換中の本文");
  const input = page.getByLabel("メモ本文");
  await input.dispatchEvent("compositionstart");
  await input.press("Enter");
  assert.equal(db.calls.length, 0);
  assert.equal(await button("保存").isDisabled(), true);
  await input.dispatchEvent("compositionend");
  await button("保存").click();
  await page.getByText("保存済みです。").waitFor();
  assert.equal(db.calls.length, 1);
});

for (const resolution of ["save", "saveSame", "delete"]) {
  test(`削除応答喪失後の新入力を${resolution === "delete" ? "削除確認後に破棄する" : resolution === "saveSame" ? "削除前と同じ本文でも警告して保存する" : "照合後も保持して保存する"}`, async (t) => {
    const { page, button, handlers, db, body } = await editMemo(t);
    await button("保存").click();
    await page.getByText("保存済みです。").waitFor();
    const remove = handlers.delete_my_article_memo;
    handlers.delete_my_article_memo = (request) => {
      remove(request);
      return undefined;
    };
    page.once("dialog", (dialog) => dialog.accept());
    await button("削除").click();
    await page.getByText(/削除の結果を確認できません/).waitFor();
    await button("編集").click();
    const draft = resolution === "saveSame" ? body : "削除後の新入力\n全文";
    await page.getByLabel("メモ本文").fill(draft);
    if (resolution === "delete") {
      page.once("dialog", (dialog) => dialog.accept());
      await button("削除").click();
      await page.getByText("メモがありません。", { exact: true }).waitFor();
    } else {
      await button("保存結果を確認・再試行").click();
      assert.equal(await page.getByLabel("メモ本文").inputValue(), draft);
      await page.getByText(/別の変更が保存されています/).waitFor();
      assert.equal(
        db.calls.filter(([operation]) => operation === "save").length,
        1,
      );
      page.once("dialog", (dialog) => dialog.dismiss());
      await button("← 記事一覧に戻る").click();
      assert.equal(await page.getByLabel("メモ本文").inputValue(), draft);
      await button("この入力を保存する").click();
      await page.getByText("保存済みです。").waitFor();
      assert.equal(db.current().body, draft);
    }
  });
}
