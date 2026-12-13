import { Button, Code, Group, Stack, Text, Title } from "@mantine/core";
import { useClipboard } from "@mantine/hooks";
import { useEffect, useRef, useState } from "react";
import type { Access } from "../../lib/access";
import {
  beginLink,
  checkToken,
  continueLink,
  friendUrl,
  linkMessage,
  unlinkMyAccount,
} from "./link";
import { forgetLink, linkIntent } from "./linkIntent";

const friend = friendUrl(import.meta.env.VITE_LINE_FRIEND_URL);

type Props = Access & { name: string; linkId: string | null };

function LinkMessage({ code }: { code: string }) {
  const { copy, copied, error } = useClipboard();
  const message = linkMessage(code);
  return (
    <>
      <Group gap="xs" wrap="nowrap">
        <Code block miw={0}>
          {message}
        </Code>
        <Button
          variant="light"
          style={{ flexShrink: 0 }}
          aria-live="polite"
          onClick={() => copy(message)}
        >
          {copied ? "コピー済み" : "コピー"}
        </Button>
      </Group>
      {error && (
        <Text role="alert">
          コピーできませんでした。「連携」から番号の末尾までを選択して手動でコピーしてください。
        </Text>
      )}
    </>
  );
}

export function Account({
  client,
  signal,
  verify,
  refresh,
  name,
  linkId,
}: Props) {
  const [attempt, setAttempt] = useState(linkIntent.attempt);
  const [token, setToken] = useState(linkIntent.token);
  const [checked, setChecked] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    if (!token || linkId) return;
    const request = new AbortController();
    const checkSignal = AbortSignal.any([request.signal, signal]);
    void checkToken(client, checkSignal, token)
      .then(async (id) => {
        if (checkSignal.aborted || !(await verify()) || checkSignal.aborted)
          return;
        linkIntent.attempt = { id };
        setAttempt({ id });
        setChecked(true);
      })
      .catch(() => {
        if (!checkSignal.aborted)
          setNotice(
            "連携リンクを確認できません。開始したアカウントと有効期限を確認し、再度お試しください。",
          );
      });
    return () => request.abort();
  }, [client, signal, token, linkId, verify]);

  function clear() {
    forgetLink();
    setAttempt(null);
    setToken(null);
    setChecked(false);
  }

  async function run(operation: () => Promise<void>) {
    if (lock.current || signal.aborted) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    try {
      await operation();
    } catch {
      if (!signal.aborted) {
        setUncertain(true);
        setConfirm(false);
        setNotice(
          "操作の結果を確認できませんでした。状態を再確認してください。",
        );
      }
    } finally {
      lock.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }

  function start() {
    void run(async () => {
      const next = await beginLink(client, signal);
      if (!(await verify()) || signal.aborted) return;
      linkIntent.attempt = next;
      setAttempt(next);
    });
  }

  function cancel() {
    if (!attempt) return;
    void run(async () => {
      const { data, error } = await client
        .rpc("cancel_line_link", { p_attempt_id: attempt.id })
        .abortSignal(signal);
      if (error || !data) throw Error();
      if (!(await verify()) || signal.aborted) return;
      clear();
      setNotice("紐付けを中止しました。");
    });
  }

  function inspect() {
    if (!attempt) return;
    void run(async () => {
      const { data, error } = await client
        .rpc("line_link_status", { p_attempt_id: attempt.id })
        .abortSignal(signal);
      if (error) throw Error();
      if (!(await verify()) || signal.aborted) return;
      if (!data || ["expired", "failed", "cancelled"].includes(data)) {
        clear();
        setNotice("紐付けは成立しませんでした。新しい開始番号でやり直せます。");
      } else {
        setNotice(
          "確認中です。LINEの案内に従い、再確認してください。開始から10分を過ぎたらやり直してください。",
        );
      }
    });
  }

  return (
    <Stack>
      <Title order={1}>アカウント</Title>
      <Text>{name}</Text>
      <Title order={2}>LINEとの紐付け</Title>
      <Text role="status">
        {linkId ? "紐付け済みです。" : "まだ紐付けられていません。"}
      </Text>
      {notice && <Text role="status">{notice}</Text>}
      {uncertain ? (
        <Button onClick={refresh}>状態を再確認</Button>
      ) : linkId ? (
        confirm ? (
          <>
            <Text>
              {name}さんの紐付けを解除しますか？
              記事は保持されますが、再び紐付けても過去の記事は読めません。
            </Text>
            <Group>
              <Button
                disabled={busy}
                variant="default"
                onClick={() => setConfirm(false)}
              >
                中止
              </Button>
              <Button
                loading={busy}
                color="red"
                onClick={() =>
                  void run(async () => {
                    await unlinkMyAccount(client, signal, linkId);
                    if (!signal.aborted) refresh();
                  })
                }
              >
                解除する
              </Button>
            </Group>
          </>
        ) : (
          <Button variant="light" color="red" onClick={() => setConfirm(true)}>
            紐付けを解除
          </Button>
        )
      ) : (
        <>
          <Text>
            紐付け後に保存した記事だけを読めます。紐付けはこの画面からいつでも解除できます。
          </Text>
          {token ? (
            checked && attempt ? (
              <>
                <Text>
                  {name}
                  さんのアカウントと、今回のLINEアカウントを紐付けます。ご自身で開始した場合だけ続けてください。
                </Text>
                <Button
                  loading={busy}
                  onClick={() =>
                    void run(async () => {
                      const url = await continueLink(
                        client,
                        signal,
                        attempt.id,
                        token,
                      );
                      if (!(await verify()) || signal.aborted) return;
                      linkIntent.token = null;
                      location.replace(url.href);
                    })
                  }
                >
                  LINEで確認を続ける
                </Button>
              </>
            ) : notice ? (
              <Group>
                <Button onClick={refresh}>再試行</Button>
                <Button variant="default" onClick={clear}>
                  リンクを閉じる
                </Button>
              </Group>
            ) : (
              <Text role="status">連携リンクを確認しています。</Text>
            )
          ) : (
            <>
              {friend ? (
                <Text>
                  <a href={friend} target="_blank" rel="noopener noreferrer">
                    開発用LINE公式アカウントを友だち追加
                  </a>
                </Text>
              ) : (
                <Text>
                  友だち追加のリンクが設定されていません。開発用の公式アカウントについて管理者にご確認ください。
                </Text>
              )}
              {attempt?.code && (
                <>
                  <Text>
                    次の1行を公式アカウントとの1対1トークに送ってください。番号や返信リンクは共有しないでください。
                  </Text>
                  <LinkMessage key={attempt.code} code={attempt.code} />
                  <Text>
                    有効期限は開始から10分間です。返信リンクを開き、この利用者として続けてください。
                  </Text>
                </>
              )}
              <Button disabled={busy} onClick={start}>
                {attempt ? "新しい番号でやり直す" : "紐付けを開始"}
              </Button>
            </>
          )}
          {attempt && (
            <Group>
              <Button variant="light" disabled={busy} onClick={inspect}>
                結果を再確認
              </Button>
              <Button variant="default" disabled={busy} onClick={cancel}>
                紐付けを中止
              </Button>
            </Group>
          )}
        </>
      )}
    </Stack>
  );
}
