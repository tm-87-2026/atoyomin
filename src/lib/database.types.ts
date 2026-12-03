export type AppStatus = {
  id: number
  message: string
  updated_at: string
}

export type Article = {
  id: string
  url: string
  title: string | null
  created_at: string
  line_user_id: string
  webhook_event_id: string
}

export type Database = {
  public: {
    Tables: {
      app_status: {
        Row: AppStatus
        Insert: AppStatus
        Update: Partial<AppStatus>
        Relationships: []
      }
      articles: {
        Row: Article
        Insert: Omit<Article, 'id' | 'created_at'> &
          Partial<Pick<Article, 'id' | 'created_at'>>
        Update: Partial<Article>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
