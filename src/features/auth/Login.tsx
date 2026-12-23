import { Button, Stack, Text, TextInput, Title } from "@mantine/core";
import { useRef, useState } from "react";
import type { Client } from "../../lib/supabase";

export function Login({
  client,
  expired,
}: {
  client: Client | null;
  expired: boolean;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState("");
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);

  async function submit(verify: boolean) {
    if (!client || busy.current) return;
    busy.current = true;
    setLoading(true);
    setNotice("");
    try {
      if (verify) {
        const { data, error } = await client.auth.verifyOtp({
          email: email.trim(),
          token: code.trim(),
          type: "email",
        });
        if (error || !data.session) throw Error();
      } else {
        const { error } = await client.auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: false },
        });
        if (error) throw Error();
        setCode("");
        setSent(true);
        setNotice(
          "メールに届いた8桁のコードを入力してください。迷惑メールもご確認ください。",
        );
      }
    } catch {
      setNotice(
        verify
          ? "コードを確認できませんでした。入力と有効期限を確認し、必要なら再送してください。"
          : "コードを送信できませんでした。アドレスと接続を確認し、時間をおいて再試行してください。",
      );
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return (
    <Stack maw={460}>
      <Title order={1}>ログイン</Title>
      {!client ? (
        <>
          <Text role="alert">
            接続設定またはタブ内の保存領域を確認できません。ブラウザの設定を確認し、解決しない場合は管理者にご相談ください。
          </Text>
          <Button onClick={() => window.location.reload()}>再試行</Button>
        </>
      ) : (
        <>
          {expired && (
            <Text role="alert">
              ログイン状態を確認できませんでした。もう一度ログインしてください。
            </Text>
          )}
          <Text>
            LINEで保存した記事を読み返せます。事前に登録したメールアドレスでログインしてください。
          </Text>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit(sent);
            }}
          >
            <Stack>
              <TextInput
                required
                type="email"
                autoComplete="email"
                label="メールアドレス"
                value={email}
                onChange={(e) => setEmail(e.currentTarget.value)}
                readOnly={sent || loading}
              />
              {notice && <Text role="status">{notice}</Text>}
              {sent && (
                <TextInput
                  required
                  label="ログインコード"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{8}"
                  maxLength={8}
                  value={code}
                  onChange={(e) => setCode(e.currentTarget.value)}
                />
              )}
              <Button type="submit" loading={loading}>
                {sent ? "ログイン" : "コードを送信"}
              </Button>
              {sent && (
                <>
                  <Button
                    type="button"
                    variant="light"
                    disabled={loading}
                    onClick={() => void submit(false)}
                  >
                    コードを再送
                  </Button>
                  <Button
                    type="button"
                    variant="subtle"
                    disabled={loading}
                    onClick={() => {
                      setCode("");
                      setNotice("");
                      setSent(false);
                    }}
                  >
                    アドレスを変更
                  </Button>
                </>
              )}
            </Stack>
          </form>
        </>
      )}
    </Stack>
  );
}
