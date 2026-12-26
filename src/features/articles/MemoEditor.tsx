import { Button, Group, Stack, Text, Textarea } from "@mantine/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Access } from "../../lib/access";
import type { ArticleMemory } from "./memoController";

export function MemoEditor({
  memory,
  access,
}: {
  memory: ArticleMemory;
  access: Access;
}) {
  const state = useSyncExternalStore(
    memory.subscribe,
    memory.getState,
    memory.getState,
  );
  const [expanded, setExpanded] = useState(true);
  const [composing, setComposing] = useState(false);
  useEffect(() => {
    void memory.connect(access);
  }, [memory, access]);
  const busy =
    state.loading ||
    state.operation === "saving" ||
    state.operation === "deleting";
  const remove = () => {
    if (
      window.confirm(
        state.editing
          ? "メモと編集中の入力を削除しますか。"
          : "メモを削除しますか。",
      )
    )
      void memory.remove(!!state.conflict);
  };
  const messages = {
    idle: state.editing && memory.needsWarning() ? "未保存" : "",
    saving: "保存中です。",
    deleting: "削除中です。",
    saved: "保存済みです。",
    deleted: "メモを削除しました。",
    saveFailed: "保存に失敗しました。入力を確認して再試行してください。",
    deleteFailed: "削除に失敗しました。再試行してください。",
    invalid: "空白・改行だけのメモは保存できません。",
    unknown: `${memory.uncertainOperation() === "delete" ? "削除" : "保存"}の結果を確認できません。再試行時に現在の保存内容を確認します。`,
  };
  if (state.loading || (!state.visible && !state.loadFailed))
    return <Text role="status">メモを読み込んでいます。</Text>;
  if (state.loadFailed)
    return (
      <Stack>
        <Text role="alert">
          メモを取得できませんでした。もう一度お試しください。
        </Text>
        <Button onClick={() => void memory.connect(access)}>
          メモ取得を再試行
        </Button>
      </Stack>
    );
  return (
    <Stack>
      <Button variant="subtle" onClick={() => setExpanded((value) => !value)}>
        {expanded ? "メモを折りたたむ" : "メモを表示"}
      </Button>
      <div hidden={!expanded}>
        {state.editing ? (
          <Textarea
            label="メモ本文"
            autosize
            minRows={5}
            maxRows={15}
            value={state.draft}
            readOnly={busy}
            onChange={(event) => memory.input(event.currentTarget.value)}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
          />
        ) : state.saved.body === null ? (
          <Text>メモがありません。</Text>
        ) : (
          <Text className="memo-body">{state.saved.body}</Text>
        )}
        {state.conflict && (
          <Stack mt="sm">
            <Text role="alert">
              別の変更が保存されています。現在保存されている内容を確認してください。
            </Text>
            <Text className="memo-body">
              {state.conflict.body ?? "メモがありません。"}
            </Text>
            <Group>
              {state.editing && (
                <Button
                  disabled={busy || composing}
                  onClick={() => void memory.save(true)}
                >
                  この入力を保存する
                </Button>
              )}
              <Button
                variant="default"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "未保存の入力を破棄して、保存されている内容を使いますか。",
                    )
                  )
                    memory.useSaved();
                }}
              >
                保存されている内容を使う
              </Button>
            </Group>
          </Stack>
        )}
        <Group mt="sm">
          {state.editing ? (
            <Button
              disabled={busy || composing || !!state.conflict}
              onClick={() => void memory.save()}
            >
              {state.operation === "unknown"
                ? "保存結果を確認・再試行"
                : state.operation === "saveFailed"
                  ? "保存を再試行"
                  : "保存"}
            </Button>
          ) : (
            <Button disabled={busy} onClick={memory.edit}>
              {state.saved.body === null ? "メモを追加" : "編集"}
            </Button>
          )}
          {(state.saved.body !== null || state.operation === "unknown") && (
            <Button variant="default" disabled={busy} onClick={remove}>
              {state.operation === "deleteFailed" ? "削除を再試行" : "削除"}
            </Button>
          )}
        </Group>
      </div>
      {messages[state.operation] && (
        <Text
          role={
            state.operation === "invalid" ||
            state.operation.endsWith("Failed") ||
            state.operation === "unknown"
              ? "alert"
              : "status"
          }
        >
          {messages[state.operation]}
        </Text>
      )}
    </Stack>
  );
}
