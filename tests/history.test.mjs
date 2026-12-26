import { test } from "node:test";
import assert from "node:assert/strict";
import { guardedHistory } from "../src/app/history.ts";
function browser() {
  const view = new EventTarget();
  view.location = new URL("https://app.invalid/");
  const moves = [];
  view.history = {
    state: null,
    replaceState(state, _, path) {
      this.state = state;
      view.location = new URL(path, view.location);
    },
    pushState(state, _, path) {
      this.replaceState(state, _, path);
    },
    go(delta) {
      moves.push(delta);
    },
  };
  return {
    view,
    moves,
    visit(index, path = "/") {
      view.history.state = index === null ? null : { atoyominEntry: index };
      view.location = new URL(path, view.location);
      view.dispatchEvent(new Event("popstate"));
    },
  };
}
test("複数段の履歴取消を差分で戻し、同じentryのhash二重通知では再度戻さない", () => {
  const { view, moves, visit } = browser();
  let prompts = 0;
  const history = guardedHistory(
    view,
    () => {
      prompts++;
      return false;
    },
    () => assert.fail(),
  );
  history.push("/account");
  history.push("/");
  visit(0);
  view.dispatchEvent(new Event("hashchange"));
  assert.deepEqual(moves, [2]);
  assert.equal(prompts, 1);
  visit(2);
  assert.equal(prompts, 1);
  visit(1);
  assert.deepEqual(moves, [2, 1]);
  history.stop();
});
test("戻し中に別の履歴操作が重なると、元entryへの新しい差分で戻す", () => {
  const another = browser();
  const guard = guardedHistory(
    another.view,
    () => false,
    () => assert.fail(),
  );
  guard.push("/account");
  guard.push("/");
  another.visit(1);
  another.visit(0);
  another.visit(2);
  assert.deepEqual(another.moves, [1, 2]);
});
