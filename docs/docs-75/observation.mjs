// 一時観測案。共有関数へ組み込まれていない。
export function observe(event, targetUrl, emit) {
  if (
    !targetUrl ||
    !event ||
    event.type !== "message" ||
    event.source?.type !== "user" ||
    event.message?.type !== "text" ||
    typeof event.message.text !== "string"
  )
    return;
  const text = event.message.text;
  const urls = [...text.matchAll(/https?:\/\/[^\s<>"']+/g)];
  const target = urls.find((match) => match[0] === targetUrl);
  if (!target) return;
  const before = text.slice(0, target.index);
  const after = text.slice(target.index + targetUrl.length);
  const classification = {
    kind: "temporary_share_observation",
    event: "user_text",
    urlCount: urls.length === 1 ? "one" : "multiple",
    before: before.length > 0,
    after: after.length > 0,
    newline: /[\r\n]/.test(text),
    providerLabel: text.includes("提供元："),
  };
  try {
    emit(classification);
  } catch {
    /* 観測失敗で返信を妨げない。 */
  }
}
