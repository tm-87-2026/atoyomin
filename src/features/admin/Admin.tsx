import { Button, Group, Stack, Text, Title } from "@mantine/core";
import { useState } from "react";
import type { Access } from "../../lib/access";
import { exclusiveAction } from "../../lib/resource";
import { useResource } from "../../lib/useResource";
import {
  loadAccounts,
  readStatus,
  removeLink,
  type ManagedUser,
} from "./admin";

export function Connection({ access }: { access: Access }) {
  const { state, retry } = useResource(access, (signal) =>
    readStatus(access.client, signal),
  );
  return (
    <Stack>
      <Title order={1}>接続確認</Title>
      {state.kind === "loading" ? (
        <Text role="status">接続中です。</Text>
      ) : state.kind === "error" ? (
        <>
          <Text role="alert">
            接続できませんでした。通信状況を確認してください。
          </Text>
          <Button onClick={() => void retry()}>再試行</Button>
        </>
      ) : (
        <>
          <Text role="status">{state.data.message}</Text>
          <Text>
            最終更新日時 {state.data.updatedAt.toLocaleString("ja-JP")}
          </Text>
        </>
      )}
    </Stack>
  );
}

function Users({
  access,
  page,
  change,
}: {
  access: Access;
  page: number;
  change: (n: number) => void;
}) {
  const { state, retry } = useResource(access, (signal) =>
    loadAccounts(access.client, signal, page),
  );
  const [selection, setSelection] = useState<ManagedUser | null>(null);
  const [exclusive] = useState(exclusiveAction);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const submit = (target: ManagedUser) =>
    exclusive(async () => {
      if (access.signal.aborted) return;
      setBusy(true);
      setMessage("");
      try {
        await removeLink(access.client, access.signal, target);
        if (!access.signal.aborted)
          setMessage(target.name + "さんの紐付けを解除しました。");
      } catch {
        if (!access.signal.aborted)
          setMessage(
            "解除の結果を確認できません。再取得した一覧で現在の状態を確認してください。",
          );
      } finally {
        if (!access.signal.aborted) {
          setSelection(null);
          setBusy(false);
          await retry();
        }
      }
    });
  return (
    <>
      {message && <Text role="status">{message}</Text>}
      {state.kind === "loading" ? (
        <Text role="status">利用者を読み込んでいます。</Text>
      ) : state.kind === "error" ? (
        <>
          <Text role="alert">
            一覧を取得できません。接続を確認して、再試行してください。
          </Text>
          <Button onClick={() => void retry()}>再試行</Button>
        </>
      ) : selection ? (
        <Stack>
          <Text>
            {selection.name}さんの紐付けを解除しますか？
            記事は保持されますが、再び紐付けても過去の記事は読めません。
          </Text>
          <Group>
            <Button
              variant="default"
              disabled={busy}
              onClick={() => setSelection(null)}
            >
              中止
            </Button>
            <Button
              color="red"
              loading={busy}
              onClick={() => void submit(selection)}
            >
              解除する
            </Button>
          </Group>
        </Stack>
      ) : (
        <>
          <Text>利用者 {state.data.total}人</Text>
          {state.data.items.map((user) => (
            <Group key={user.id} justify="space-between" className="member">
              <Text>{user.name}</Text>
              <Group>
                <Text>{user.linkId ? "紐付け済み" : "未紐付け"}</Text>
                {user.linkId && (
                  <Button
                    color="red"
                    variant="light"
                    aria-label={user.name + "さんの紐付けを解除"}
                    onClick={() => {
                      setMessage("");
                      setSelection(user);
                    }}
                  >
                    解除
                  </Button>
                )}
              </Group>
            </Group>
          ))}
          {state.data.total > 20 && (
            <Group>
              <Button disabled={page === 1} onClick={() => change(page - 1)}>
                前へ
              </Button>
              <Button
                disabled={page * 20 >= state.data.total}
                onClick={() => change(page + 1)}
              >
                次へ
              </Button>
            </Group>
          )}
        </>
      )}
    </>
  );
}

export function Admin({ access }: { access: Access }) {
  const [page, setPage] = useState(1);
  return (
    <Stack>
      <Title order={1}>LINE紐付け管理</Title>
      <Users access={access} key={page} page={page} change={setPage} />
    </Stack>
  );
}
