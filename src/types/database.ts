export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      companies: {
        Row: {
          country: string | null
          created_at: string
          id: string
          default_channel: Database["public"]["Enums"]["channel_kind"] | null
          market: string | null
          name: string
          role: Database["public"]["Enums"]["company_role"] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          id?: string
          default_channel?: Database["public"]["Enums"]["channel_kind"] | null
          market?: string | null
          name: string
          role?: Database["public"]["Enums"]["company_role"] | null
          updated_at?: string
        }
        Update: {
          country?: string | null
          created_at?: string
          id?: string
          default_channel?: Database["public"]["Enums"]["channel_kind"] | null
          market?: string | null
          name?: string
          role?: Database["public"]["Enums"]["company_role"] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "companies_market_fkey"
            columns: ["market"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["name"]
          },
        ]
      }
      incoterms: {
        Row: {
          code: string
        }
        ComputedFields: never
        Insert: {
          code: string
        }
        Update: {
          code?: string
        }
        Relationships: []
      }
      markets: {
        Row: {
          channel: Database["public"]["Enums"]["channel_kind"]
          name: string
        }
        ComputedFields: never
        Insert: {
          channel: Database["public"]["Enums"]["channel_kind"]
          name: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["channel_kind"]
          name?: string
        }
        Relationships: []
      }
      packaging_formats: {
        Row: {
          active: boolean
          code: string
          deposit_eur: number
          label_en: string
          label_es: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          deposit_eur?: number
          label_en: string
          label_es: string
          sort?: number
        }
        Update: {
          active?: boolean
          code?: string
          deposit_eur?: number
          label_en?: string
          label_es?: string
          sort?: number
        }
        Relationships: []
      }
      products: {
        Row: {
          aerosol_grade_product_id: string | null
          category: Database["public"]["Enums"]["product_category"]
          created_at: string
          default_eu_pct: number | null
          gwp_ar4: number | null
          id: string
          is_stock: boolean
          name: string
          safety_class: string | null
          split_eu_cn: boolean
          std_cost_eur_kg: number | null
          stock_order: number | null
          trade_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aerosol_grade_product_id?: string | null
          category: Database["public"]["Enums"]["product_category"]
          created_at?: string
          default_eu_pct?: number | null
          gwp_ar4?: number | null
          id?: string
          is_stock?: boolean
          name: string
          safety_class?: string | null
          split_eu_cn?: boolean
          std_cost_eur_kg?: number | null
          stock_order?: number | null
          trade_name?: string | null
          updated_at?: string
        }
        Update: {
          aerosol_grade_product_id?: string | null
          category?: Database["public"]["Enums"]["product_category"]
          created_at?: string
          default_eu_pct?: number | null
          gwp_ar4?: number | null
          id?: string
          is_stock?: boolean
          name?: string
          safety_class?: string | null
          split_eu_cn?: boolean
          std_cost_eur_kg?: number | null
          stock_order?: number | null
          trade_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_aerosol_grade_product_id_fkey"
            columns: ["aerosol_grade_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active: boolean
          created_at: string
          full_name: string | null
          id: string
          locale: string
          rep_id: string | null
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          full_name?: string | null
          id: string
          locale?: string
          rep_id?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          full_name?: string | null
          id?: string
          locale?: string
          rep_id?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "reps"
            referencedColumns: ["id"]
          },
        ]
      }
      purchases: {
        Row: {
          created_at: string
          created_by: string | null
          delivery_date: string | null
          id: string
          incoterm: string | null
          notes: string | null
          order_date: string | null
          origin: Database["public"]["Enums"]["origin_kind"] | null
          price: number | null
          prob: number | null
          product_id: string
          qty: number | null
          reclaimed: boolean
          rep_id: string | null
          source: string | null
          status: string | null
          supplier_id: string | null
          type: Database["public"]["Enums"]["purchase_type"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delivery_date?: string | null
          id?: string
          incoterm?: string | null
          notes?: string | null
          order_date?: string | null
          origin?: Database["public"]["Enums"]["origin_kind"] | null
          price?: number | null
          prob?: number | null
          product_id: string
          qty?: number | null
          reclaimed?: boolean
          rep_id?: string | null
          source?: string | null
          status?: string | null
          supplier_id?: string | null
          type: Database["public"]["Enums"]["purchase_type"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delivery_date?: string | null
          id?: string
          incoterm?: string | null
          notes?: string | null
          order_date?: string | null
          origin?: Database["public"]["Enums"]["origin_kind"] | null
          price?: number | null
          prob?: number | null
          product_id?: string
          qty?: number | null
          reclaimed?: boolean
          rep_id?: string | null
          source?: string | null
          status?: string | null
          supplier_id?: string | null
          type?: Database["public"]["Enums"]["purchase_type"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchases_incoterm_fkey"
            columns: ["incoterm"]
            isOneToOne: false
            referencedRelation: "incoterms"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "purchases_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "reps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_status_fkey"
            columns: ["status"]
            isOneToOne: false
            referencedRelation: "statuses"
            referencedColumns: ["name"]
          },
          {
            foreignKeyName: "purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      quotas: {
        Row: {
          quota_tco2eq: number | null
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          quota_tco2eq?: number | null
          updated_at?: string
          year: number
        }
        Update: {
          quota_tco2eq?: number | null
          updated_at?: string
          year?: number
        }
        Relationships: []
      }
      quote_costs: {
        Row: {
          cost_cn: number | null
          cost_eu: number | null
          default_cn_pct: number
          product_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          cost_cn?: number | null
          cost_eu?: number | null
          default_cn_pct?: number
          product_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cost_cn?: number | null
          cost_eu?: number | null
          default_cn_pct?: number
          product_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_costs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_lines: {
        Row: {
          aerosol_pct: number | null
          base_price: number
          charge_igf: boolean
          cn_split: NonNullable<Json>
          containers: number
          cost_kg: number | null
          cost_per_container: number
          fee_kg: number
          format_code: string | null
          id: string
          igf_kg: number
          kg_per_package: number | null
          packages: number | null
          pass_fee: boolean
          position: number
          product_id: string
          profit_cn: number | null
          profit_kg: number | null
          qty: number
          quote_id: string
          royalty: number
          sale_id: string | null
          tco2eq: number | null
        }
        ComputedFields: never
        Insert: {
          aerosol_pct?: number | null
          base_price: number
          charge_igf?: boolean
          cn_split?: NonNullable<Json>
          containers?: number
          cost_kg?: number | null
          cost_per_container?: number
          fee_kg?: number
          format_code?: string | null
          id?: string
          igf_kg?: number
          kg_per_package?: number | null
          packages?: number | null
          pass_fee?: boolean
          position?: number
          product_id: string
          profit_cn?: number | null
          profit_kg?: number | null
          qty: number
          quote_id: string
          royalty?: number
          sale_id?: string | null
          tco2eq?: number | null
        }
        Update: {
          aerosol_pct?: number | null
          base_price?: number
          charge_igf?: boolean
          cn_split?: NonNullable<Json>
          containers?: number
          cost_kg?: number | null
          cost_per_container?: number
          fee_kg?: number
          format_code?: string | null
          id?: string
          igf_kg?: number
          kg_per_package?: number | null
          packages?: number | null
          pass_fee?: boolean
          position?: number
          product_id?: string
          profit_cn?: number | null
          profit_kg?: number | null
          qty?: number
          quote_id?: string
          royalty?: number
          sale_id?: string | null
          tco2eq?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_lines_format_code_fkey"
            columns: ["format_code"]
            isOneToOne: false
            referencedRelation: "packaging_formats"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "quote_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_lines_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_lines_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          expected_date: string
          freight_eur: number
          id: string
          incoterm: string | null
          language: string
          notes: string | null
          number: string
          place: string | null
          terms: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          expected_date: string
          freight_eur?: number
          id?: string
          incoterm?: string | null
          language?: string
          notes?: string | null
          number: string
          place?: string | null
          terms?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          expected_date?: string
          freight_eur?: number
          id?: string
          incoterm?: string | null
          language?: string
          notes?: string | null
          number?: string
          place?: string | null
          terms?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quotes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_incoterm_fkey"
            columns: ["incoterm"]
            isOneToOne: false
            referencedRelation: "incoterms"
            referencedColumns: ["code"]
          },
        ]
      }
      recipe_components: {
        Row: {
          component_product_id: string
          product_id: string
          share: number
        }
        ComputedFields: never
        Insert: {
          component_product_id: string
          product_id: string
          share: number
        }
        Update: {
          component_product_id?: string
          product_id?: string
          share?: number
        }
        Relationships: [
          {
            foreignKeyName: "recipe_components_component_product_id_fkey"
            columns: ["component_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_components_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      reps: {
        Row: {
          active: boolean
          code: string
          id: string
          name: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          id?: string
          name?: string | null
        }
        Update: {
          active?: boolean
          code?: string
          id?: string
          name?: string | null
        }
        Relationships: []
      }
      sales: {
        Row: {
          aerosol_pct: number | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          date: string | null
          eu_pct_by_component: NonNullable<Json>
          id: string
          incoterm: string | null
          channel: Database["public"]["Enums"]["channel_kind"] | null
          market: string | null
          notes: string | null
          price: number | null
          prob: number | null
          product_id: string
          qty: number | null
          reclaimed: boolean
          rep_id: string | null
          status: string | null
          type: Database["public"]["Enums"]["sale_type"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          aerosol_pct?: number | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          date?: string | null
          eu_pct_by_component?: NonNullable<Json>
          id?: string
          incoterm?: string | null
          channel?: Database["public"]["Enums"]["channel_kind"] | null
          market?: string | null
          notes?: string | null
          price?: number | null
          prob?: number | null
          product_id: string
          qty?: number | null
          reclaimed?: boolean
          rep_id?: string | null
          status?: string | null
          type: Database["public"]["Enums"]["sale_type"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          aerosol_pct?: number | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          date?: string | null
          eu_pct_by_component?: NonNullable<Json>
          id?: string
          incoterm?: string | null
          channel?: Database["public"]["Enums"]["channel_kind"] | null
          market?: string | null
          notes?: string | null
          price?: number | null
          prob?: number | null
          product_id?: string
          qty?: number | null
          reclaimed?: boolean
          rep_id?: string | null
          status?: string | null
          type?: Database["public"]["Enums"]["sale_type"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_incoterm_fkey"
            columns: ["incoterm"]
            isOneToOne: false
            referencedRelation: "incoterms"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "sales_market_fkey"
            columns: ["market"]
            isOneToOne: false
            referencedRelation: "markets"
            referencedColumns: ["name"]
          },
          {
            foreignKeyName: "sales_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "reps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_status_fkey"
            columns: ["status"]
            isOneToOne: false
            referencedRelation: "statuses"
            referencedColumns: ["name"]
          },
        ]
      }
      settings: {
        Row: {
          current_month_override: string | null
          freight_eur: number
          freight_free_from_kg: number
          id: number
          igf_eur_per_t: number
          opening_date: string
          pipeline_threshold: number | null
          quota_fee_eur_per_t: number
          sale_terms_en: string
          sale_terms_es: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          current_month_override?: string | null
          freight_eur?: number
          freight_free_from_kg?: number
          id?: number
          igf_eur_per_t?: number
          opening_date: string
          pipeline_threshold?: number | null
          quota_fee_eur_per_t?: number
          sale_terms_en?: string
          sale_terms_es?: string
          updated_at?: string
        }
        Update: {
          current_month_override?: string | null
          freight_eur?: number
          freight_free_from_kg?: number
          id?: number
          igf_eur_per_t?: number
          opening_date?: string
          pipeline_threshold?: number | null
          quota_fee_eur_per_t?: number
          sale_terms_en?: string
          sale_terms_es?: string
          updated_at?: string
        }
        Relationships: []
      }
      statuses: {
        Row: {
          basis: Database["public"]["Enums"]["status_basis"]
          name: string
          probability: number
        }
        ComputedFields: never
        Insert: {
          basis: Database["public"]["Enums"]["status_basis"]
          name: string
          probability: number
        }
        Update: {
          basis?: Database["public"]["Enums"]["status_basis"]
          name?: string
          probability?: number
        }
        Relationships: []
      }
      year_closes: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          opening_date_after: string
          opening_date_before: string
          snapshot: NonNullable<Json>
          undone_at: string | null
          year: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          opening_date_after: string
          opening_date_before: string
          snapshot: NonNullable<Json>
          undone_at?: string | null
          year: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          opening_date_after?: string
          opening_date_before?: string
          snapshot?: NonNullable<Json>
          undone_at?: string | null
          year?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_read_data: { Args: Record<PropertyKey, never>; Returns: boolean }
      close_year: {
        Args: { p_lines: Json; p_quota: number; p_snapshot: Json }
        Returns: string
      }
      confirm_quote: { Args: { p_header: Json; p_lines: Json }; Returns: Json }
      current_app_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["user_role"]
      }
      data_version: { Args: Record<PropertyKey, never>; Returns: string }
      is_active_user: { Args: Record<PropertyKey, never>; Returns: boolean }
      jsonb_all_fractions: { Args: { j: Json }; Returns: boolean }
      set_recipe: {
        Args: { p_items: Json; p_product_id: string }
        Returns: undefined
      }
      undo_year_close: { Args: { p_id: string }; Returns: undefined }
    }
    Enums: {
      channel_kind: "Integration" | "Distribution"
      company_role: "Customer" | "Supplier" | "Both"
      origin_kind: "EU" | "CN"
      product_category: "HFC" | "HFO" | "HC" | "Others"
      purchase_type: "Purchase" | "Opening" | "Adjustment"
      sale_type: "Sale" | "Adjustment"
      status_basis: "Pipeline" | "Forecast" | "Confirmed" | "Lost"
      user_role: "admin" | "compras" | "comercial" | "consulta" | "cotizador"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      channel_kind: ["Integration", "Distribution"],
      company_role: ["Customer", "Supplier", "Both"],
      origin_kind: ["EU", "CN"],
      product_category: ["HFC", "HFO", "HC", "Others"],
      purchase_type: ["Purchase", "Opening", "Adjustment"],
      sale_type: ["Sale", "Adjustment"],
      status_basis: ["Pipeline", "Forecast", "Confirmed", "Lost"],
      user_role: ["admin", "compras", "comercial", "consulta", "cotizador"],
    },
  },
} as const
