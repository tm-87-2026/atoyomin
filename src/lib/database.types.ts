export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      app_status: {
        Row: {
          id: number;
          message: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          id: number;
          message: string;
          updated_at?: string;
        };
        Update: {
          id?: number;
          message?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      articles: {
        Row: {
          created_at: string;
          id: string;
          line_user_id: string;
          link_id: string | null;
          title: string | null;
          url: string;
          webhook_event_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          line_user_id: string;
          link_id?: string | null;
          title?: string | null;
          url: string;
          webhook_event_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          line_user_id?: string;
          link_id?: string | null;
          title?: string | null;
          url?: string;
          webhook_event_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_unlink_line: {
        Args: { p_link_id: string; p_user_id: string };
        Returns: boolean;
      };
      cancel_line_link: { Args: { p_attempt_id: string }; Returns: boolean };
      check_line_token: { Args: { p_token_hash: string }; Returns: string };
      claim_line_link: {
        Args: { p_code: string; p_event_id: string; p_sender: string };
        Returns: string;
      };
      confirm_line_link: {
        Args: { p_attempt_id: string; p_token_hash: string };
        Returns: string;
      };
      delete_my_article_memo: {
        Args: { p_article_id: string; p_expected_revision: string };
        Returns: Json;
      };
      finish_line_link: {
        Args: {
          p_event_id: string;
          p_nonce: string;
          p_sender: string;
          p_success: boolean;
        };
        Returns: boolean;
      };
      get_my_account: {
        Args: Record<PropertyKey, never>;
        Returns: {
          display_name: string;
          is_admin: boolean;
          link_id: string;
        }[];
      };
      get_my_article_memo: { Args: { p_article_id: string }; Returns: Json };
      line_link_status: { Args: { p_attempt_id: string }; Returns: string };
      list_line_accounts: { Args: { p_page: number }; Returns: Json };
      list_my_articles: {
        Args: { p_ascending: boolean; p_page: number };
        Returns: Json;
      };
      save_article: {
        Args: {
          p_event_at: string;
          p_event_id: string;
          p_sender: string;
          p_title: string;
          p_url: string;
        };
        Returns: boolean;
      };
      search_my_articles: {
        Args: {
          p_ascending: boolean;
          p_from?: string;
          p_page: number;
          p_query?: string;
          p_until?: string;
        };
        Returns: Json;
      };
      save_my_article_memo: {
        Args: {
          p_article_id: string;
          p_body: string;
          p_expected_revision: string;
        };
        Returns: Json;
      };
      set_line_token: {
        Args: { p_attempt_id: string; p_sender: string; p_token_hash: string };
        Returns: boolean;
      };
      start_line_link: {
        Args: Record<PropertyKey, never>;
        Returns: {
          attempt_id: string;
          expires_at: string;
          start_code: string;
        }[];
      };
      unlink_my_line: { Args: { p_link_id: string }; Returns: boolean };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
