import { createWebhook } from './webhook.ts'
import { createArticleStore } from './article_store.ts'

const articleStore = createArticleStore(
  Deno.env.get('SUPABASE_URL'),
  Deno.env.get('SUPABASE_SECRET_KEYS'),
)

Deno.serve(createWebhook(
  {
    channelSecret: Deno.env.get('LINE_CHANNEL_SECRET'),
    channelAccessToken: Deno.env.get('LINE_CHANNEL_ACCESS_TOKEN'),
  },
  fetch,
  { articleStore, linkStore: articleStore },
))
