import { Articles } from "./features/articles/Articles";
import { Admin, Connection } from "./features/admin/Admin";
import { Account } from "./features/account/Account";
import { linkIntent } from "./features/account/linkIntent";
import {
  Button,
  Group,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { useSyncExternalStore } from "react";
import { pageMenu } from "./app/menu";
import { startNavigation, type Navigation } from "./app/navigation";
import { Login } from "./features/auth/Login";
import { supabase, type Client } from "./lib/supabase";

const navigation = supabase && startNavigation(supabase);

function Content({ client, nav }: { client: Client; nav: Navigation }) {
  const view = useSyncExternalStore(nav.subscribe, nav.getState);
  switch (view.kind) {
    case "checking":
      return <p role="status">ログイン状態を確認しています。</p>;
    case "login":
      return <Login client={client} expired={view.expired} />;
    case "loggingOut":
      return <p role="status">ログアウトしています。</p>;
    case "logoutFailed":
      return (
        <Stack>
          <Text role="alert">
            サーバーでのログアウトを確認できませんでした。
            {view.retry
              ? "もう一度お試しください。"
              : "タブを閉じ、管理者にご相談ください。"}
          </Text>
          {view.retry && (
            <Button onClick={() => void nav.logout()}>
              ログアウトを再試行
            </Button>
          )}
        </Stack>
      );
    case "error":
      return (
        <Stack>
          <Text role="alert">
            利用者情報を確認できません。接続を確認して再試行し、解決しなければ管理者にご相談ください。
          </Text>
          <Button onClick={nav.restore}>再試行</Button>
          <Button variant="light" onClick={() => void nav.logout()}>
            ログアウト
          </Button>
        </Stack>
      );
    case "ready": {
      const { switchTo, pages } = pageMenu(view.path, view.account.admin);
      const access = {
        client,
        signal: view.signal,
        verify: () => nav.check(view),
        refresh: nav.restore,
      };
      return (
        <Stack key={view.revision}>
          <header className="page-header">
            {switchTo && (
              <Button
                variant="light"
                px="sm"
                onClick={() => nav.move(switchTo.path)}
              >
                {switchTo.label}
              </Button>
            )}
            <Button
              variant="default"
              ml="auto"
              px="sm"
              onClick={() => void nav.logout()}
            >
              ログアウト
            </Button>
            <Group component="nav" aria-label="ページ移動" gap="lg">
              {pages.map((page) => (
                <UnstyledButton
                  key={page.path}
                  aria-current={view.path === page.path ? "page" : undefined}
                  onClick={() => nav.move(page.path)}
                >
                  {page.label}
                </UnstyledButton>
              ))}
            </Group>
          </header>
          {view.path === "/admin/links" ? (
            <Admin access={access} />
          ) : view.path === "/admin/status" ? (
            <Connection access={access} />
          ) : view.path === "/account" ? (
            <Account
              {...access}
              name={view.account.name}
              linkId={view.account.linkId}
            />
          ) : (
            <>
              {!view.account.linkId && <Title order={1}>記事一覧</Title>}
              {view.account.linkId ? (
                <Articles
                  access={access}
                  memory={nav.memory}
                  leave={nav.leave}
                />
              ) : (
                <>
                  <Text>
                    {linkIntent.token
                      ? "LINEの案内が届いています。開始したアカウントで続けてください。"
                      : "LINEとの紐付けが必要です。紐付け後に保存した記事をここで読めます。"}
                  </Text>
                  <Button onClick={() => nav.move("/account")}>
                    {linkIntent.token
                      ? "アカウントでLINEの紐付けを続ける"
                      : "アカウントでLINEを紐付ける"}
                  </Button>
                </>
              )}
            </>
          )}
        </Stack>
      );
    }
  }
}

function App() {
  return (
    <main>
      <section className="card">
        <Text className="eyebrow">atoyomin</Text>
        {navigation && supabase ? (
          <Content client={supabase} nav={navigation} />
        ) : (
          <Login client={null} expired={false} />
        )}
      </section>
    </main>
  );
}

export default App;
