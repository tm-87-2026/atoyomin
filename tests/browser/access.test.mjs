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

async function open(t, path = "/", { hasTouch = false } = {}) {
  const page = await browser.newPage({
    hasTouch,
    serviceWorkers: "block",
    timezoneId: "UTC",
  });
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
  await page.getByText("メモの表示は準備中です。").waitFor();
  await button("← 記事一覧に戻る").click();
  await button(article.title).click();
  await page.getByRole("heading", { name: article.title }).waitFor();
  await hide(page, true);
  await page.getByText("ログイン状態を確認しています。").waitFor();
  assert.equal(await page.getByText(article.title).count(), 0);
  assert.equal(await page.locator("a[href='https://example.org/']").count(), 0);
});

async function search(page, query) {
  const input = page.getByRole("searchbox", { name: "タイトル・URL" });
  await input.fill(query);
  await input.press("Enter");
}

test("キーワード欄はURL見出しの文字に揃い、狭い画面では日付欄が折り返す", async (t) => {
  const { page } = await open(t);
  const form = page.getByRole("search", { name: "保存記事の検索" });
  const query = form.getByRole("searchbox", { name: "タイトル・URL" });
  const period = form.getByRole("group", { name: "保存期間" });
  const from = period.getByLabel("開始日", { exact: true });
  const until = period.getByLabel("終了日", { exact: true });
  const dateColumn = page.getByRole("columnheader", { name: "保存日付" });
  await dateColumn.waitFor();
  const urlColumn = page.getByRole("columnheader", {
    name: "URL",
    exact: true,
  });
  await urlColumn.waitFor();
  await period.getByText("どちらか一方だけでも指定できます").waitFor();
  assert.deepEqual(
    await form.evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.borderTopStyle, style.backgroundColor];
    }),
    ["solid", "rgb(247, 249, 248)"],
  );
  let previousWidth = 0;
  for (const width of [720, 900, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const input = await query.boundingBox();
    const urlTextLeft = await urlColumn.evaluate((heading) => {
      const text = document.createRange();
      text.selectNodeContents(heading);
      return text.getBoundingClientRect().left;
    });
    const start = await from.boundingBox();
    const end = await until.boundingBox();
    assert.ok(input.width > previousWidth);
    assert.ok(Math.abs(urlTextLeft - (input.x + input.width)) < 0.1);
    assert.ok(input.y + input.height < start.y);
    assert.equal(start.y, end.y);
    previousWidth = input.width;
  }
  for (const width of [440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const input = await query.boundingBox();
    const start = await from.boundingBox();
    const end = await until.boundingBox();
    const available = await form.evaluate((el) => {
      const style = getComputedStyle(el);
      return (
        el.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight)
      );
    });
    assert.ok(Math.abs(input.width - available) < 1);
    if (width === 440) assert.equal(start.y, end.y);
    else assert.ok(start.y < end.y);
  }
});

test("年の5桁目を手入力できず、不完全な日付は検索せず、片側指定を受け付ける", async (t) => {
  const { page, button, handlers, article } = await open(t);
  const requests = [];
  handlers.search_my_articles = (request) => {
    requests.push(request.postDataJSON());
    return { items: [], total: 0 };
  };
  const from = page.getByLabel("開始日", { exact: true });
  const until = page.getByLabel("終了日", { exact: true });
  await button(article.title).waitFor();
  await from.pressSequentially("20265");
  assert.equal(await from.inputValue(), "2026");
  await button("検索").click();
  await page.getByText(/有効な日付/).waitFor();
  assert.equal(await from.getAttribute("aria-invalid"), "true");
  await from.press("End");
  await from.pressSequentially("/02/29");
  assert.equal(await from.inputValue(), "2026/02/29");
  await button("検索").click();
  await page.getByText(/有効な日付/).waitFor();
  assert.equal(requests.length, 0);
  assert.equal(await button(article.title).count(), 1);
  await from.press("End");
  await from.press("Backspace");
  await from.pressSequentially("8");
  assert.equal(await from.inputValue(), "2026/02/28");
  await from.press("Enter");
  await page.getByText("全0件", { exact: true }).waitFor();
  assert.equal(
    await page.getByText("2026-02-28 以降", { exact: true }).count(),
    1,
  );
  await button("条件を解除").click();
  await button(article.title).waitFor();
  await until.fill("2026-02-28");
  await button("検索").click();
  await page.getByText("全0件", { exact: true }).waitFor();
  assert.deepEqual(requests, [
    { p_page: 1, p_ascending: false, p_from: "2026-02-28T00:00:00.000Z" },
    { p_page: 1, p_ascending: false, p_until: "2026-03-01T00:00:00.000Z" },
  ]);
});

test("適用済みの条件を個別に解除し、残る条件での記事と件数に更新する", async (t) => {
  const { page, button, handlers, article } = await open(t);
  const requests = [];
  const matches = Array.from({ length: 3 }, (_, index) => ({
    ...article,
    id: String(index + 1),
    title: "一致 " + (index + 1),
  }));
  handlers.search_my_articles = (request) => {
    requests.push(request.postDataJSON());
    const total = requests.length;
    return { items: matches.slice(0, total), total };
  };
  const from = page.getByLabel("開始日", { exact: true });
  const until = page.getByLabel("終了日", { exact: true });
  const query = page.getByRole("searchbox", { name: "タイトル・URL" });
  await button(article.title).waitFor();
  await from.fill("2026-01-01");
  await until.fill("2026-02-01");
  await search(page, " 一致 ");
  await page.getByText("全1件中 1–1件").waitFor();
  const applied = page.getByRole("group", { name: "適用中の検索条件" });
  assert.equal(
    await applied.getByText("キーワード 一致", { exact: true }).count(),
    1,
  );
  const startTag = await applied
    .getByText("2026-01-01 以降", { exact: true })
    .boundingBox();
  const endTag = await applied
    .getByText("2026-02-01 以前", { exact: true })
    .boundingBox();
  assert.equal(startTag.y, endTag.y);
  await from.fill("2026-03-01");
  await button("キーワードの条件を解除").click();
  await page.getByText("全2件中 1–2件").waitFor();
  assert.equal(await button("一致 2").count(), 1);
  assert.equal(await query.inputValue(), "");
  assert.equal(await from.inputValue(), "2026-03-01");
  await button("終了日の条件を解除").click();
  await page.getByText("全3件中 1–3件").waitFor();
  assert.equal(await button("一致 3").count(), 1);
  assert.equal(await until.inputValue(), "");
  await button("開始日の条件を解除").click();
  await button(article.title).waitFor();
  assert.equal(await from.inputValue(), "");
  assert.equal(await button("開始日の条件を解除").count(), 0);
  assert.deepEqual(requests, [
    {
      p_page: 1,
      p_ascending: false,
      p_query: "一致",
      p_from: "2026-01-01T00:00:00.000Z",
      p_until: "2026-02-02T00:00:00.000Z",
    },
    {
      p_page: 1,
      p_ascending: false,
      p_from: "2026-01-01T00:00:00.000Z",
      p_until: "2026-02-02T00:00:00.000Z",
    },
    { p_page: 1, p_ascending: false, p_from: "2026-01-01T00:00:00.000Z" },
  ]);
});

test("マウス・キーボードで開いたカレンダーから日付を選び検索できる", async (t) => {
  const { page, button, handlers, article } = await open(t);
  const requests = [];
  handlers.search_my_articles = (request) => {
    requests.push(request.postDataJSON());
    return { items: [], total: 0 };
  };
  await button(article.title).waitFor();
  const from = page.getByLabel("開始日", { exact: true });
  const until = page.getByLabel("終了日", { exact: true });
  await from.fill("2026/02/26");
  const { x, y, width, height } =
    await button("開始日のカレンダーを開く").boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  assert.equal(await from.inputValue(), "2026-02-27");
  await until.fill("2026-02-27");
  await until.press("Tab");
  assert.equal(
    await button("終了日のカレンダーを開く").evaluate(
      (el) => el === document.activeElement,
    ),
    true,
  );
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  assert.equal(await until.inputValue(), "2026-02-28");
  await button("検索").click();
  await page.getByText("全0件", { exact: true }).waitFor();
  assert.deepEqual(requests, [
    {
      p_page: 1,
      p_ascending: false,
      p_from: "2026-02-27T00:00:00.000Z",
      p_until: "2026-03-01T00:00:00.000Z",
    },
  ]);
});

test("showPickerなしでも、カレンダーアイコンをタップして日付を選び検索できる", async (t) => {
  const { page, button, handlers, article } = await open(t, "/", {
    hasTouch: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const requests = [];
  handlers.search_my_articles = (request) => {
    requests.push(request.postDataJSON());
    return { items: [], total: 0 };
  };
  await button(article.title).waitFor();
  await page.evaluate(() => {
    delete HTMLInputElement.prototype.showPicker;
  });
  const from = page.getByLabel("開始日", { exact: true });
  await from.fill("2026/02/26");
  const icon = page.getByLabel("開始日のカレンダーを開く", { exact: true });
  const { x, y, width, height } = await icon.boundingBox();
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  assert.equal(await from.inputValue(), "2026-02-27");
  await button("検索").click();
  await page.getByText("全0件", { exact: true }).waitFor();
  assert.deepEqual(requests, [
    { p_page: 1, p_ascending: false, p_from: "2026-02-27T00:00:00.000Z" },
  ]);
});

test("検索条件でページを移動し、詳細から同じページへ戻り、並び順と解除を反映する", async (t) => {
  const { page, button, handlers, article } = await open(t);
  const requests = [];
  const matches = Array.from({ length: 21 }, (_, index) => ({
    ...article,
    id: String(index + 1),
    title: "一致 " + (index + 1),
  }));
  handlers.search_my_articles = (request) => {
    const args = request.postDataJSON();
    requests.push(args);
    const start = (args.p_page - 1) * 20;
    const ordered = args.p_ascending ? matches : matches.toReversed();
    return { items: ordered.slice(start, start + 20), total: matches.length };
  };
  const query = page.getByRole("searchbox", { name: "タイトル・URL" });
  await query.fill(" 一致 ");
  await page.getByLabel("開始日", { exact: true }).fill("2026-01-01");
  await page.getByLabel("終了日", { exact: true }).fill("2026-01-02");
  await button(article.title).waitFor();
  assert.equal(requests.length, 0);
  await query.press("Enter");
  await page.getByText("全21件中 1–20件").waitFor();
  assert.equal(await button("一致 21").count(), 1);
  await button("次へ").click();
  await page.getByText("全21件中 21–21件").waitFor();
  await button("一致 1").click();
  await page.getByRole("heading", { name: "一致 1" }).waitFor();
  await button("← 記事一覧に戻る").click();
  await page.getByText("全21件中 21–21件").waitFor();
  assert.equal(await query.inputValue(), " 一致 ");
  await page.getByLabel("開始日", { exact: true }).fill("2026-01-03");
  await button("検索").click();
  await page.getByText(/開始日は終了日以前の日付/).waitFor();
  await page.getByText("全21件中 21–21件").waitFor();
  assert.equal(requests.length, 2);
  await page.getByLabel("開始日", { exact: true }).fill("2026-01-01");
  await query.fill("未適用");
  await button("保存日: 新しい順（切り替え）").click();
  await page.getByText("全21件中 1–20件").waitFor();
  assert.equal(await button("一致 21").count(), 0);
  assert.equal(await query.inputValue(), "未適用");
  assert.deepEqual(requests, [
    {
      p_page: 1,
      p_ascending: false,
      p_query: "一致",
      p_from: "2026-01-01T00:00:00.000Z",
      p_until: "2026-01-03T00:00:00.000Z",
    },
    {
      p_page: 2,
      p_ascending: false,
      p_query: "一致",
      p_from: "2026-01-01T00:00:00.000Z",
      p_until: "2026-01-03T00:00:00.000Z",
    },
    {
      p_page: 1,
      p_ascending: true,
      p_query: "一致",
      p_from: "2026-01-01T00:00:00.000Z",
      p_until: "2026-01-03T00:00:00.000Z",
    },
  ]);
  const lists = [];
  handlers.list_my_articles = (request) => {
    lists.push(request.postDataJSON());
    return { items: [article], total: 1 };
  };
  await button("条件を解除").click();
  await button(article.title).waitFor();
  assert.deepEqual(lists, [{ p_page: 1, p_ascending: true }]);
  assert.equal(await query.inputValue(), "");
  assert.equal(
    await page.getByLabel("開始日", { exact: true }).inputValue(),
    "",
  );
  assert.equal(
    await page.getByLabel("終了日", { exact: true }).inputValue(),
    "",
  );
});

test("検索中、条件エラー、取得エラー、同じ条件での再試行と0件を区別する", async (t) => {
  const { page, button, handlers, article } = await open(t);
  const requests = [];
  const pending = Promise.withResolvers();
  handlers.search_my_articles = (request) => {
    requests.push(request.postDataJSON());
    return requests.length === 1 ? pending.promise : { items: [], total: 0 };
  };
  await button(article.title).waitFor();
  await page.getByLabel("開始日", { exact: true }).fill("2026-01-02");
  await page.getByLabel("終了日", { exact: true }).fill("2026-01-01");
  await button("検索").click();
  await page.getByText(/開始日は終了日以前の日付/).waitFor();
  assert.equal(await button(article.title).count(), 1);
  assert.equal(requests.length, 0);
  await page.getByLabel("開始日", { exact: true }).fill("");
  await search(page, "該当なし");
  await page.getByText("記事を読み込んでいます。").waitFor();
  assert.equal(await button(article.title).count(), 0);
  assert.equal(await button("検索").isEnabled(), true);
  pending.resolve(new Error("fixture"));
  await page.getByText(/記事を取得できません/).waitFor();
  await button("再試行").click();
  await page.getByText("条件に一致する記事はありません。").waitFor();
  assert.equal(await page.getByText(/記事はまだありません/).count(), 0);
  assert.deepEqual(
    requests,
    Array.from({ length: 2 }, () => ({
      p_page: 1,
      p_ascending: false,
      p_query: "該当なし",
      p_until: "2026-01-02T00:00:00.000Z",
    })),
  );
  await button("条件を解除").click();
  await button(article.title).waitFor();
});

test("前の検索が遅れても破棄し、検索結果を再照合中と紐付け解除後に隠す", async (t) => {
  const { page, button, handlers, account, article } = await open(t);
  const sent = Promise.withResolvers();
  const old = Promise.withResolvers();
  const replied = Promise.withResolvers();
  const current = { ...article, title: "最新の検索結果" };
  let searches = 0;
  handlers.search_my_articles = async (request) => {
    searches++;
    if (request.postDataJSON().p_query === "前の条件") {
      sent.resolve();
      await old.promise;
      replied.resolve();
      return { items: [article], total: 1 };
    }
    return { items: [current], total: 1 };
  };
  await button(article.title).waitFor();
  await search(page, "前の条件");
  await sent.promise;
  const cancelled = page.waitForEvent("requestfailed", {
    predicate: (request) =>
      request.url().endsWith("/search_my_articles") &&
      request.postDataJSON()?.p_query === "前の条件",
  });
  await search(page, "新しい条件");
  await cancelled;
  await button(current.title).waitFor();
  old.resolve();
  await replied.promise;
  assert.equal(await button(article.title).count(), 0);
  await page.getByText("全1件中 1–1件").waitFor();
  await hide(page, true);
  await page.getByText("ログイン状態を確認しています。").waitFor();
  const checking = Promise.withResolvers();
  handlers.get_my_account = () => checking.promise;
  await hide(page, false);
  assert.equal(await button(current.title).count(), 0);
  assert.equal(await page.getByText(/全1件中/).count(), 0);
  account.link_id = null;
  checking.resolve([account]);
  await page.getByText(/LINEとの紐付けが必要/).waitFor();
  assert.equal(await button(current.title).count(), 0);
  assert.equal(await page.getByText(/全1件中/).count(), 0);
  assert.equal(searches, 2);
});

test("定期照合で解除を検知したら検索記事と件数を隠す", async (t) => {
  const { page, button, handlers, account, article } = await open(t);
  const matched = { ...article, title: "解除前の検索結果" };
  handlers.search_my_articles = () => ({ items: [matched], total: 1 });
  await button(article.title).waitFor();
  await search(page, "解除前");
  await button(matched.title).waitFor();
  await page.getByText("全1件中 1–1件").waitFor();
  account.link_id = null;
  await page.clock.fastForward(5000);
  await page.getByText(/LINEとの紐付けが必要/).waitFor();
  assert.equal(await button(matched.title).count(), 0);
  assert.equal(await page.getByText(/全1件中/).count(), 0);
});
