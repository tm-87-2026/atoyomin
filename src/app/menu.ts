const regularPages = [
  { path: "/", label: "記事一覧" },
  { path: "/account", label: "アカウント" },
];
const adminPages = [
  { path: "/admin/links", label: "LINE紐付け管理" },
  { path: "/admin/status", label: "接続確認" },
];

export function pageMenu(path: string, admin: boolean) {
  if (!admin) return { switchTo: null, pages: regularPages };
  if (adminPages.some((page) => page.path === path))
    return {
      switchTo: { path: "/account", label: "通常画面へ" },
      pages: adminPages,
    };
  return {
    switchTo: { path: "/admin/links", label: "管理者画面へ" },
    pages: regularPages,
  };
}
