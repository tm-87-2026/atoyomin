import test from "node:test";
import assert from "node:assert/strict";
import { pageMenu } from "../src/app/menu.ts";

test("一般利用者には通常画面だけを案内し、管理者への切り替えを表示しない", () => {
  for (const path of ["/", "/account", "/admin/links", "/admin/status"]) {
    const menu = pageMenu(path, false);
    assert.equal(menu.switchTo, null);
    assert.deepEqual(
      menu.pages.map((page) => page.path),
      ["/", "/account"],
    );
  }
});

test("管理者は現在のパスに応じて画面を切り替え、通常画面に戻るとアカウントを開く", () => {
  for (const path of ["/", "/account"]) {
    const menu = pageMenu(path, true);
    assert.deepEqual(menu.switchTo, {
      path: "/admin/links",
      label: "管理者画面へ",
    });
    assert.deepEqual(
      menu.pages.map((page) => page.path),
      ["/", "/account"],
    );
  }
  for (const path of ["/admin/links", "/admin/status"]) {
    const menu = pageMenu(path, true);
    assert.deepEqual(menu.switchTo, { path: "/account", label: "通常画面へ" });
    assert.deepEqual(
      menu.pages.map((page) => page.path),
      ["/admin/links", "/admin/status"],
    );
  }
});
