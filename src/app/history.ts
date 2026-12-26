// entryには連番だけを記録する。本文・本人情報を履歴へ入れない。
export function guardedHistory(
  browser: Window,
  confirm: () => boolean,
  onMove: () => void,
) {
  const key = "atoyominEntry";
  const read = () => {
    const value: unknown = browser.history.state?.[key];
    return typeof value === "number" && Number.isSafeInteger(value)
      ? value
      : undefined;
  };
  let current = read() ?? 0;
  let reverting: number | undefined;
  let lastArrival: { index: number; url: string } | undefined;
  let currentUrl = browser.location.href;
  const stamp = (value: number) =>
    browser.history.replaceState(
      { ...browser.history.state, [key]: value },
      "",
      browser.location.href,
    );
  stamp(current);
  function moved() {
    const target = read() ?? current + 1;
    if (read() === undefined) stamp(target);
    if (
      reverting !== undefined &&
      lastArrival?.index === target &&
      lastArrival.url === browser.location.href
    )
      return;
    lastArrival = { index: target, url: browser.location.href };
    if (reverting !== undefined) {
      if (target === reverting) {
        current = target;
        reverting = undefined;
        currentUrl = browser.location.href;
      } else browser.history.go(reverting - target);
      return;
    }
    if (browser.location.href === currentUrl && target === current) return;
    if (!confirm()) {
      reverting = current;
      browser.history.go(current - target);
      return;
    }
    current = target;
    currentUrl = browser.location.href;
    onMove();
    currentUrl = browser.location.href;
  }
  browser.addEventListener("popstate", moved);
  browser.addEventListener("hashchange", moved);
  return {
    push(path: string) {
      current++;
      browser.history.pushState({ [key]: current }, "", path);
      currentUrl = browser.location.href;
    },
    stop() {
      browser.removeEventListener("popstate", moved);
      browser.removeEventListener("hashchange", moved);
    },
  };
}
