const memos: Record<string, string[]> = {
  "sample-01": ["あとで詳しく読みたい。"],
  "sample-02": ["週末に試してみたい。"],
};

export async function fetchSampleMemos(articleId: string): Promise<string[]> {
  return memos[articleId] ?? [];
}
