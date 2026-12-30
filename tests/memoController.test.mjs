import { test } from "node:test";
import assert from "node:assert/strict";
import { createArticleMemory } from "../src/features/articles/memoController.ts";
function setup() {
  let stored = { kind: "ok", body: null, revision: "0" };
  const calls = [];
  let reply;
  const memory = createArticleMemory(async (...args) => {
    calls.push(args);
    return reply ? reply(...args) : stored;
  });
  const access = {
    signal: new AbortController().signal,
    verify: async () => true,
  };
  memory.identify("db", "user", "link");
  memory.select("a");
  return {
    memory,
    calls,
    access,
    stored: (next) => (stored = next),
    reply: (next) => (reply = next),
  };
}
test("手動保存だけで送信し、保存中の重複を防ぎ入力と改行を保持する", async () => {
  const x = setup();
  await x.memory.connect(x.access);
  x.memory.edit();
  x.memory.input(" 新規\n本文 ");
  assert.equal(x.calls.length, 1);
  assert.ok(x.memory.needsWarning());
  const pending = Promise.withResolvers();
  x.reply(() => pending.promise);
  const saved = x.memory.save();
  x.memory.input("書き換え");
  await x.memory.save();
  await x.memory.remove();
  assert.equal(x.calls.length, 2);
  assert.equal(x.memory.getState().draft, " 新規\n本文 ");
  pending.resolve({ kind: "ok", body: " 新規\n本文 ", revision: "1" });
  await saved;
  assert.equal(x.memory.getState().editing, false);
  assert.equal(x.memory.needsWarning(), false);
});
test("失敗・不明・競合では入力を失わず、再試行は照合してから行う", async () => {
  const x = setup();
  await x.memory.connect(x.access);
  x.memory.edit();
  x.memory.input("入力");
  x.reply(() => ({ kind: "unknown" }));
  await x.memory.save();
  assert.equal(x.memory.getState().operation, "unknown");
  x.memory.input("再編集");
  x.reply(() => ({ kind: "ok", body: "入力", revision: "1" }));
  await x.memory.save();
  assert.equal(x.memory.getState().draft, "再編集");
  assert.ok(x.memory.getState().conflict);
  assert.equal(x.calls.at(-1)[0], "get");
  x.reply(() => ({ kind: "ok", body: "再編集", revision: "2" }));
  await x.memory.save(true);
  assert.equal(x.memory.getState().saved.body, "再編集");
});
test("照合中は非表示保持、同じ本人なら再開し、別本人・離脱では破棄する", async () => {
  const x = setup();
  await x.memory.connect(x.access);
  x.memory.edit();
  x.memory.input("編集中\n本文");
  x.memory.suspend();
  assert.equal(x.memory.getState().visible, false);
  assert.ok(x.memory.needsWarning());
  x.memory.identify("db", "user", "link");
  await x.memory.connect(x.access);
  assert.equal(x.memory.getState().draft, "編集中\n本文");
  x.memory.identify("db", "other", "link");
  assert.equal(x.memory.getState().draft, "");
  assert.equal(x.memory.getState().selectedId, null);
});
test("削除成功確認までは本文を残し、削除後は版を維持して再追加する", async () => {
  const x = setup();
  x.stored({ kind: "ok", body: "保存済み", revision: "4" });
  await x.memory.connect(x.access);
  x.reply(() => ({ kind: "unknown" }));
  await x.memory.remove();
  assert.equal(x.memory.getState().saved.body, "保存済み");
  assert.ok(x.memory.needsWarning());
  x.reply(() => ({ kind: "ok", body: null, revision: "5" }));
  await x.memory.remove();
  assert.equal(x.memory.getState().saved.body, null);
  assert.equal(x.calls.at(-1)[0], "get");
  x.memory.edit();
  x.memory.input("再追加");
  await x.memory.save();
  assert.equal(x.calls.at(-1)[2], "5");
});

test("中断した保存を結果未確認にし、古い応答と別記事の本文を混入させない", async () => {
  const x = setup();
  await x.memory.connect(x.access);
  x.memory.edit();
  x.memory.input("送信本文");
  const delayed = Promise.withResolvers();
  x.reply(() => delayed.promise);
  const write = x.memory.save();
  x.memory.suspend();
  assert.equal(x.memory.getState().operation, "unknown");
  x.memory.select("b");
  x.reply(() => ({ kind: "ok", body: "別記事", revision: "1" }));
  await x.memory.connect(x.access);
  delayed.resolve({ kind: "ok", body: "送信本文", revision: "1" });
  await write;
  assert.equal(x.memory.getState().saved.body, "別記事");
  assert.equal(x.memory.getState().selectedId, "b");
});
test("同じ版への明示再試行、競合の再発、権限喪失、未変更と空白入力を扱う", async () => {
  const x = setup();
  x.stored({ kind: "ok", body: "保存済み", revision: "2" });
  await x.memory.connect(x.access);
  x.memory.edit();
  assert.equal(x.memory.needsWarning(), false);
  x.memory.input(" \n");
  await x.memory.save();
  assert.equal(x.calls.length, 1);
  assert.equal(x.memory.getState().operation, "invalid");
  x.memory.input("編集");
  x.reply(() => ({ kind: "unknown" }));
  await x.memory.save();
  let reads = 0;
  x.reply((op) => {
    if (op === "get") {
      reads++;
      return { kind: "ok", body: "保存済み", revision: "2" };
    }
    return { kind: "conflict", body: "競合", revision: "3" };
  });
  await x.memory.save();
  assert.equal(reads, 1);
  assert.equal(x.memory.getState().conflict.body, "競合");
  x.reply(() => ({ kind: "conflict", body: "再競合", revision: "4" }));
  await x.memory.save(true);
  assert.equal(x.memory.getState().draft, "編集");
  assert.equal(x.memory.getState().conflict.revision, "4");
  x.reply(() => ({ kind: "denied" }));
  await x.memory.save(true);
  assert.equal(x.memory.getState().draft, "");
  assert.equal(x.memory.getState().visible, false);
});

test("削除結果未確認のまま編集を開始しても未確認の警告と照合対象を維持する", async () => {
  const x = setup();
  x.stored({ kind: "ok", body: "元本文", revision: "1" });
  await x.memory.connect(x.access);
  x.reply(() => ({ kind: "unknown" }));
  await x.memory.remove();
  x.memory.edit();
  assert.equal(x.memory.getState().operation, "unknown");
  assert.equal(x.memory.needsWarning(), true);
});

for (const resolution of ["save", "delete"]) {
  test(`削除結果未確認後の新入力は${resolution === "save" ? "保存の照合では保持し明示保存できる" : "確認付き削除再試行で破棄できる"}`, async () => {
    const x = setup();
    x.stored({ kind: "ok", body: "元本文", revision: "1" });
    await x.memory.connect(x.access);
    x.reply(() => ({ kind: "unknown" }));
    await x.memory.remove();
    x.memory.edit();
    x.memory.input("新しい入力\n全文");
    x.reply((operation) =>
      operation === "get"
        ? { kind: "ok", body: null, revision: "2" }
        : { kind: "ok", body: "新しい入力\n全文", revision: "3" },
    );
    await (resolution === "save" ? x.memory.save() : x.memory.remove());
    assert.equal(x.calls.at(-1)[0], "get");
    if (resolution === "delete") {
      assert.equal(x.memory.getState().editing, false);
      assert.equal(x.memory.getState().draft, "");
      assert.equal(x.memory.needsWarning(), false);
      return;
    }
    assert.equal(x.memory.getState().editing, true);
    assert.equal(x.memory.getState().draft, "新しい入力\n全文");
    assert.equal(x.memory.getState().conflict.body, null);
    assert.equal(x.memory.needsWarning(), true);
    await x.memory.save(true);
    assert.deepEqual(x.calls.at(-1).slice(0, 4), [
      "save",
      "a",
      "2",
      "新しい入力\n全文",
    ]);
    assert.equal(x.memory.getState().saved.body, "新しい入力\n全文");
    assert.equal(x.memory.needsWarning(), false);
  });
}

test("削除照合後に削除前と同じ本文を保存し直す場合も未保存警告を維持する", async () => {
  const x = setup();
  x.stored({ kind: "ok", body: "元本文", revision: "1" });
  await x.memory.connect(x.access);
  x.reply(() => ({ kind: "unknown" }));
  await x.memory.remove();
  x.memory.edit();
  x.reply(() => ({ kind: "ok", body: null, revision: "2" }));
  await x.memory.save();
  assert.equal(x.memory.getState().draft, "元本文");
  assert.equal(x.memory.needsWarning(), true);
});
