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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          business_id: string
          code: string
          created_at: string
          currency_id: string | null
          id: string
          is_active: boolean
          is_bank: boolean
          is_cash: boolean
          is_group: boolean
          is_protected: boolean
          is_system: boolean
          name: string
          parent_id: string | null
          type: Database["public"]["Enums"]["account_type"]
        }
        Insert: {
          business_id: string
          code: string
          created_at?: string
          currency_id?: string | null
          id?: string
          is_active?: boolean
          is_bank?: boolean
          is_cash?: boolean
          is_group?: boolean
          is_protected?: boolean
          is_system?: boolean
          name: string
          parent_id?: string | null
          type: Database["public"]["Enums"]["account_type"]
        }
        Update: {
          business_id?: string
          code?: string
          created_at?: string
          currency_id?: string | null
          id?: string
          is_active?: boolean
          is_bank?: boolean
          is_cash?: boolean
          is_group?: boolean
          is_protected?: boolean
          is_system?: boolean
          name?: string
          parent_id?: string | null
          type?: Database["public"]["Enums"]["account_type"]
        }
        Relationships: [
          {
            foreignKeyName: "accounts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_currency_id_fkey"
            columns: ["currency_id"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          business_id: string
          code: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          phone: string | null
        }
        Insert: {
          address?: string | null
          business_id: string
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          phone?: string | null
        }
        Update: {
          address?: string | null
          business_id?: string
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "branches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      businesses: {
        Row: {
          address: string | null
          created_at: string
          currency: string
          email: string | null
          id: string
          is_active: boolean
          logo_url: string | null
          name: string
          owner_id: string | null
          phone: string | null
          tax_number: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name: string
          owner_id?: string | null
          phone?: string | null
          tax_number?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          id?: string
          is_active?: boolean
          logo_url?: string | null
          name?: string
          owner_id?: string | null
          phone?: string | null
          tax_number?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          business_id: string
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          parent_id: string | null
        }
        Insert: {
          business_id: string
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          parent_id?: string | null
        }
        Update: {
          business_id?: string
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          parent_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "categories_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          account_id: string | null
          address: string | null
          blocked_reason: string | null
          business_id: string
          company: string | null
          created_at: string
          credit_limit: number
          email: string | null
          id: string
          is_active: boolean
          is_blocked: boolean
          name: string
          notes: string | null
          opening_balance: number
          phone: string | null
          price_level_id: string | null
          social_links: Json | null
          supplier_account_id: string | null
          tax_number: string | null
          type: Database["public"]["Enums"]["contact_type"]
          updated_at: string
        }
        Insert: {
          account_id?: string | null
          address?: string | null
          blocked_reason?: string | null
          business_id: string
          company?: string | null
          created_at?: string
          credit_limit?: number
          email?: string | null
          id?: string
          is_active?: boolean
          is_blocked?: boolean
          name: string
          notes?: string | null
          opening_balance?: number
          phone?: string | null
          price_level_id?: string | null
          social_links?: Json | null
          supplier_account_id?: string | null
          tax_number?: string | null
          type?: Database["public"]["Enums"]["contact_type"]
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          address?: string | null
          blocked_reason?: string | null
          business_id?: string
          company?: string | null
          created_at?: string
          credit_limit?: number
          email?: string | null
          id?: string
          is_active?: boolean
          is_blocked?: boolean
          name?: string
          notes?: string | null
          opening_balance?: number
          phone?: string | null
          price_level_id?: string | null
          social_links?: Json | null
          supplier_account_id?: string | null
          tax_number?: string | null
          type?: Database["public"]["Enums"]["contact_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contacts_supplier_account_id_fkey"
            columns: ["supplier_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_centers: {
        Row: {
          business_id: string
          code: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_group: boolean
          name: string
          parent_id: string | null
        }
        Insert: {
          business_id: string
          code: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_group?: boolean
          name: string
          parent_id?: string | null
        }
        Update: {
          business_id?: string
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_group?: boolean
          name?: string
          parent_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cost_centers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_centers_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
        ]
      }
      currencies: {
        Row: {
          business_id: string
          code: string
          created_at: string
          exchange_rate: number
          id: string
          is_active: boolean
          is_base: boolean
          name: string
          name_plural: string | null
          subunit_divisor: number
          subunit_name_ar: string | null
          subunit_name_ar_plural: string | null
          subunit_name_en: string | null
          subunit_symbol: string | null
          symbol: string | null
          updated_at: string
        }
        Insert: {
          business_id: string
          code: string
          created_at?: string
          exchange_rate?: number
          id?: string
          is_active?: boolean
          is_base?: boolean
          name: string
          name_plural?: string | null
          subunit_divisor?: number
          subunit_name_ar?: string | null
          subunit_name_ar_plural?: string | null
          subunit_name_en?: string | null
          subunit_symbol?: string | null
          symbol?: string | null
          updated_at?: string
        }
        Update: {
          business_id?: string
          code?: string
          created_at?: string
          exchange_rate?: number
          id?: string
          is_active?: boolean
          is_base?: boolean
          name?: string
          name_plural?: string | null
          subunit_divisor?: number
          subunit_name_ar?: string | null
          subunit_name_ar_plural?: string | null
          subunit_name_en?: string | null
          subunit_symbol?: string | null
          symbol?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "currencies_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      currency_rates: {
        Row: {
          business_id: string
          created_at: string
          created_by: string | null
          currency_id: string
          id: string
          rate: number
          valid_from: string
        }
        Insert: {
          business_id: string
          created_at?: string
          created_by?: string | null
          currency_id: string
          id?: string
          rate: number
          valid_from?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          created_by?: string | null
          currency_id?: string
          id?: string
          rate?: number
          valid_from?: string
        }
        Relationships: [
          {
            foreignKeyName: "currency_rates_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "currency_rates_currency_id_fkey"
            columns: ["currency_id"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "currency_rates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      document_sequences: {
        Row: {
          business_id: string
          created_at: string
          doc_type: string
          last_number: number
          updated_at: string
        }
        Insert: {
          business_id: string
          created_at?: string
          doc_type: string
          last_number?: number
          updated_at?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          doc_type?: string
          last_number?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_sequences_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          business_id: string
          created_at: string
          id: string
          is_active: boolean
          last_seen_at: string | null
          license_token: string | null
          name: string
          platform: string
          updated_at: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          last_seen_at?: string | null
          license_token?: string | null
          name: string
          platform?: string
          updated_at?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          last_seen_at?: string | null
          license_token?: string | null
          name?: string
          platform?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "devices_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory: {
        Row: {
          business_id: string
          product_id: string
          quantity_on_hand: number
          reorder_level: number
          reserved_quantity: number
          updated_at: string
          warehouse_id: string
        }
        Insert: {
          business_id: string
          product_id: string
          quantity_on_hand?: number
          reorder_level?: number
          reserved_quantity?: number
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          business_id?: string
          product_id?: string
          quantity_on_hand?: number
          reorder_level?: number
          reserved_quantity?: number
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_business_id_product_id_fkey"
            columns: ["business_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["business_id", "id"]
          },
          {
            foreignKeyName: "inventory_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_batches: {
        Row: {
          business_id: string
          created_at: string
          expiry_date: string | null
          id: string
          product_id: string
          quantity: number
          received_at: string
          remaining_quantity: number
          source_id: string | null
          source_type: Database["public"]["Enums"]["inventory_tx_type"]
          unit_cost: number
          warehouse_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          expiry_date?: string | null
          id?: string
          product_id: string
          quantity?: number
          received_at?: string
          remaining_quantity?: number
          source_id?: string | null
          source_type?: Database["public"]["Enums"]["inventory_tx_type"]
          unit_cost?: number
          warehouse_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          expiry_date?: string | null
          id?: string
          product_id?: string
          quantity?: number
          received_at?: string
          remaining_quantity?: number
          source_id?: string | null
          source_type?: Database["public"]["Enums"]["inventory_tx_type"]
          unit_cost?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_batches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_batches_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_transactions: {
        Row: {
          business_id: string
          created_at: string
          created_by: string | null
          id: string
          product_id: string
          quantity: number
          reference: string | null
          type: Database["public"]["Enums"]["inventory_tx_type"]
          unit_cost: number
          warehouse_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          product_id: string
          quantity: number
          reference?: string | null
          type: Database["public"]["Enums"]["inventory_tx_type"]
          unit_cost?: number
          warehouse_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          product_id?: string
          quantity?: number
          reference?: string | null
          type?: Database["public"]["Enums"]["inventory_tx_type"]
          unit_cost?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_transactions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_transactions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_transactions_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          branch_id: string | null
          business_id: string
          cost_center_id: string | null
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          entry_number: string
          id: string
          is_posted: boolean
          posted_at: string | null
          source_id: string | null
          source_type: Database["public"]["Enums"]["journal_source_type"]
          total_credit: number
          total_debit: number
          voucher_type: string
        }
        Insert: {
          branch_id?: string | null
          business_id: string
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          entry_number: string
          id?: string
          is_posted?: boolean
          posted_at?: string | null
          source_id?: string | null
          source_type?: Database["public"]["Enums"]["journal_source_type"]
          total_credit?: number
          total_debit?: number
          voucher_type?: string
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          entry_number?: string
          id?: string
          is_posted?: boolean
          posted_at?: string | null
          source_id?: string | null
          source_type?: Database["public"]["Enums"]["journal_source_type"]
          total_credit?: number
          total_debit?: number
          voucher_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entry_lines: {
        Row: {
          account_id: string
          business_id: string
          cost_center_id: string | null
          credit: number
          debit: number
          description: string | null
          id: string
          journal_entry_id: string
        }
        Insert: {
          account_id: string
          business_id: string
          cost_center_id?: string | null
          credit?: number
          debit?: number
          description?: string | null
          id?: string
          journal_entry_id: string
        }
        Update: {
          account_id?: string
          business_id?: string
          cost_center_id?: string | null
          credit?: number
          debit?: number
          description?: string | null
          id?: string
          journal_entry_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_entry_lines_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entry_lines_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entry_lines_journal_entry_id_fkey"
            columns: ["journal_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entry_lines_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          business_id: string
          contact_id: string | null
          created_at: string
          created_by: string | null
          id: string
          invoice_id: string | null
          method: Database["public"]["Enums"]["payment_method"]
          paid_at: string
          reference: string | null
          type: string
        }
        Insert: {
          amount: number
          business_id: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          paid_at?: string
          reference?: string | null
          type: string
        }
        Update: {
          amount?: number
          business_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string | null
          method?: Database["public"]["Enums"]["payment_method"]
          paid_at?: string
          reference?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_sessions: {
        Row: {
          branch_id: string | null
          business_id: string
          cashier_id: string | null
          closed_at: string | null
          closing_cash: number | null
          id: string
          opened_at: string
          opening_cash: number
          status: Database["public"]["Enums"]["pos_session_status"]
        }
        Insert: {
          branch_id?: string | null
          business_id: string
          cashier_id?: string | null
          closed_at?: string | null
          closing_cash?: number | null
          id?: string
          opened_at?: string
          opening_cash?: number
          status?: Database["public"]["Enums"]["pos_session_status"]
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          cashier_id?: string | null
          closed_at?: string | null
          closing_cash?: number | null
          id?: string
          opened_at?: string
          opening_cash?: number
          status?: Database["public"]["Enums"]["pos_session_status"]
        }
        Relationships: [
          {
            foreignKeyName: "pos_sessions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_sessions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_sessions_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_stations: {
        Row: {
          allow_oversell: boolean
          branch_id: string | null
          business_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          payment_methods: Json
          updated_at: string
        }
        Insert: {
          allow_oversell?: boolean
          branch_id?: string | null
          business_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          payment_methods?: Json
          updated_at?: string
        }
        Update: {
          allow_oversell?: boolean
          branch_id?: string | null
          business_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          payment_methods?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_stations_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_stations_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      price_levels: {
        Row: {
          business_id: string
          created_at: string
          factor: number
          id: string
          is_active: boolean
          is_default: boolean
          name: string
        }
        Insert: {
          business_id: string
          created_at?: string
          factor?: number
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
        }
        Update: {
          business_id?: string
          created_at?: string
          factor?: number
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_levels_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      product_prices: {
        Row: {
          business_id: string
          created_at: string
          id: string
          is_active: boolean
          price: number
          price_level_id: string | null
          product_id: string
          unit_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          price?: number
          price_level_id?: string | null
          product_id: string
          unit_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          price?: number
          price_level_id?: string | null
          product_id?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_prices_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_prices_price_level_id_fkey"
            columns: ["price_level_id"]
            isOneToOne: false
            referencedRelation: "price_levels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_prices_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      product_serial_numbers: {
        Row: {
          business_id: string
          created_at: string
          id: string
          product_id: string
          serial_no: string
          sold_invoice_id: string | null
          status: string
        }
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          product_id: string
          serial_no: string
          sold_invoice_id?: string | null
          status?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          product_id?: string
          serial_no?: string
          sold_invoice_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_serial_numbers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_serial_numbers_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_units: {
        Row: {
          barcode: string | null
          business_id: string
          created_at: string
          factor: number
          id: string
          is_active: boolean
          is_base: boolean
          is_default: boolean
          is_flexible: boolean
          product_id: string
          unit_id: string
        }
        Insert: {
          barcode?: string | null
          business_id: string
          created_at?: string
          factor?: number
          id?: string
          is_active?: boolean
          is_base?: boolean
          is_default?: boolean
          is_flexible?: boolean
          product_id: string
          unit_id: string
        }
        Update: {
          barcode?: string | null
          business_id?: string
          created_at?: string
          factor?: number
          id?: string
          is_active?: boolean
          is_base?: boolean
          is_default?: boolean
          is_flexible?: boolean
          product_id?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_units_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_units_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_units_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          barcode: string | null
          business_id: string
          category_id: string | null
          code: string
          cost_method: Database["public"]["Enums"]["cost_method"]
          cost_price: number
          accumulated_depreciation_account_id: string | null
          asset_account_id: string | null
          cogs_account_id: string | null
          created_at: string
          currency: string | null
          depreciation_account_id: string | null
          depreciation_method: string
          description: string | null
          exchange_rate: number
          has_expiry_date: boolean
          has_production_date: boolean
          has_serial_number: boolean
          id: string
          image_url: string | null
          inventory_account_id: string | null
          is_active: boolean
          is_hidden_in_search: boolean
          item_type: Database["public"]["Enums"]["item_type"]
          max_stock: number
          min_stock: number
          name: string
          name_latin: string | null
          gift_per_quantity: number
          gift_quantity: number
          pricing_policy: Database["public"]["Enums"]["pricing_policy"]
          purchase_account_id: string | null
          reorder_level: number
          reorder_quantity: number
          require_serial_in: boolean
          require_serial_out: boolean
          revenue_account_id: string | null
          sku: string | null
          spec_color: string | null
          spec_location: string | null
          spec_manufacturer: string | null
          spec_model: string | null
          spec_origin: string | null
          spec_quality: string | null
          spec_size: string | null
          spec_source: string | null
          track_inventory: boolean
          unit_id: string | null
          updated_at: string
          useful_life: number | null
          vat_rate: number
        }
        Insert: {
          barcode?: string | null
          business_id: string
          category_id?: string | null
          code: string
          cost_method?: Database["public"]["Enums"]["cost_method"]
          cost_price?: number
          accumulated_depreciation_account_id?: string | null
          asset_account_id?: string | null
          cogs_account_id?: string | null
          created_at?: string
          currency?: string | null
          depreciation_account_id?: string | null
          depreciation_method?: string
          description?: string | null
          exchange_rate?: number
          has_expiry_date?: boolean
          has_production_date?: boolean
          has_serial_number?: boolean
          id?: string
          image_url?: string | null
          inventory_account_id?: string | null
          is_active?: boolean
          is_hidden_in_search?: boolean
          item_type?: Database["public"]["Enums"]["item_type"]
          max_stock?: number
          min_stock?: number
          name: string
          name_latin?: string | null
          gift_per_quantity?: number
          gift_quantity?: number
          pricing_policy?: Database["public"]["Enums"]["pricing_policy"]
          purchase_account_id?: string | null
          reorder_level?: number
          reorder_quantity?: number
          require_serial_in?: boolean
          require_serial_out?: boolean
          revenue_account_id?: string | null
          sku?: string | null
          spec_color?: string | null
          spec_location?: string | null
          spec_manufacturer?: string | null
          spec_model?: string | null
          spec_origin?: string | null
          spec_quality?: string | null
          spec_size?: string | null
          spec_source?: string | null
          track_inventory?: boolean
          unit_id?: string | null
          updated_at?: string
          useful_life?: number | null
          vat_rate?: number
        }
        Update: {
          barcode?: string | null
          business_id?: string
          category_id?: string | null
          code?: string
          cost_method?: Database["public"]["Enums"]["cost_method"]
          cost_price?: number
          accumulated_depreciation_account_id?: string | null
          asset_account_id?: string | null
          cogs_account_id?: string | null
          created_at?: string
          currency?: string | null
          depreciation_account_id?: string | null
          depreciation_method?: string
          description?: string | null
          exchange_rate?: number
          has_expiry_date?: boolean
          has_production_date?: boolean
          has_serial_number?: boolean
          id?: string
          image_url?: string | null
          inventory_account_id?: string | null
          is_active?: boolean
          is_hidden_in_search?: boolean
          item_type?: Database["public"]["Enums"]["item_type"]
          max_stock?: number
          min_stock?: number
          name?: string
          name_latin?: string | null
          gift_per_quantity?: number
          gift_quantity?: number
          pricing_policy?: Database["public"]["Enums"]["pricing_policy"]
          purchase_account_id?: string | null
          reorder_level?: number
          reorder_quantity?: number
          require_serial_in?: boolean
          require_serial_out?: boolean
          revenue_account_id?: string | null
          sku?: string | null
          spec_color?: string | null
          spec_location?: string | null
          spec_manufacturer?: string | null
          spec_model?: string | null
          spec_origin?: string | null
          spec_quality?: string | null
          spec_size?: string | null
          spec_source?: string | null
          track_inventory?: boolean
          unit_id?: string | null
          updated_at?: string
          useful_life?: number | null
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          branch_id: string | null
          business_id: string | null
          created_at: string
          full_name: string | null
          id: string
          is_active: boolean
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        Insert: {
          branch_id?: string | null
          business_id?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          is_active?: boolean
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          business_id?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          is_active?: boolean
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_invoice_lines: {
        Row: {
          business_id: string
          discount_amount: number
          id: string
          product_id: string
          purchase_invoice_id: string
          quantity: number
          total_price: number
          unit_cost: number
          unit_id: string | null
        }
        Insert: {
          business_id: string
          discount_amount?: number
          id?: string
          product_id: string
          purchase_invoice_id: string
          quantity: number
          total_price?: number
          unit_cost?: number
          unit_id?: string | null
        }
        Update: {
          business_id?: string
          discount_amount?: number
          id?: string
          product_id?: string
          purchase_invoice_id?: string
          quantity?: number
          total_price?: number
          unit_cost?: number
          unit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_invoice_lines_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoice_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoice_lines_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoice_lines_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_invoices: {
        Row: {
          branch_id: string | null
          business_id: string
          created_at: string
          created_by: string | null
          date: string
          discount_total: number
          id: string
          invoice_number: string
          paid_amount: number
          status: Database["public"]["Enums"]["purchase_status"]
          subtotal: number
          supplier_id: string | null
          tax_total: number
          total: number
          warehouse_id: string | null
        }
        Insert: {
          branch_id?: string | null
          business_id: string
          created_at?: string
          created_by?: string | null
          date?: string
          discount_total?: number
          id?: string
          invoice_number: string
          paid_amount?: number
          status?: Database["public"]["Enums"]["purchase_status"]
          subtotal?: number
          supplier_id?: string | null
          tax_total?: number
          total?: number
          warehouse_id?: string | null
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          created_at?: string
          created_by?: string | null
          date?: string
          discount_total?: number
          id?: string
          invoice_number?: string
          paid_amount?: number
          status?: Database["public"]["Enums"]["purchase_status"]
          subtotal?: number
          supplier_id?: string | null
          tax_total?: number
          total?: number
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoices_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoices_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_invoices_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_invoice_batches: {
        Row: {
          batch_id: string
          business_id: string
          created_at: string
          gift_quantity: number
          id: string
          quantity: number
          returned_gift_qty: number
          returned_qty: number
          sale_invoice_line_id: string
          unit_cost: number
        }
        Insert: {
          batch_id: string
          business_id: string
          created_at?: string
          gift_quantity?: number
          id?: string
          quantity?: number
          returned_gift_qty?: number
          returned_qty?: number
          sale_invoice_line_id: string
          unit_cost?: number
        }
        Update: {
          batch_id?: string
          business_id?: string
          created_at?: string
          gift_quantity?: number
          id?: string
          quantity?: number
          returned_gift_qty?: number
          returned_qty?: number
          sale_invoice_line_id?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_invoice_batches_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "inventory_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_invoice_batches_sale_invoice_line_id_fkey"
            columns: ["sale_invoice_line_id"]
            isOneToOne: false
            referencedRelation: "sale_invoice_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_invoice_lines: {
        Row: {
          business_id: string
          discount_amount: number
          gift_qty: number
          id: string
          product_id: string
          profit: number
          quantity: number
          sale_invoice_id: string
          total_price: number
          unit_cost: number
          unit_id: string | null
          unit_price: number
        }
        Insert: {
          business_id: string
          discount_amount?: number
          gift_qty?: number
          id?: string
          product_id: string
          profit?: number
          quantity: number
          sale_invoice_id: string
          total_price?: number
          unit_cost?: number
          unit_id?: string | null
          unit_price?: number
        }
        Update: {
          business_id?: string
          discount_amount?: number
          gift_qty?: number
          id?: string
          product_id?: string
          profit?: number
          quantity?: number
          sale_invoice_id?: string
          total_price?: number
          unit_cost?: number
          unit_id?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_invoice_lines_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_invoice_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_invoice_lines_sale_invoice_id_fkey"
            columns: ["sale_invoice_id"]
            isOneToOne: false
            referencedRelation: "sale_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_invoice_lines_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_invoices: {
        Row: {
          branch_id: string | null
          business_id: string
          contact_id: string | null
          cost_center_id: string | null
          created_at: string
          created_by: string | null
          currency_id: string | null
          date: string
          discount_total: number
          exchange_rate: number | null
          id: string
          idempotency_key: string | null
          invoice_number: string
          is_pos: boolean
          notes: string | null
          paid_amount: number
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          pos_session_id: string | null
          price_level_id: string | null
          status: Database["public"]["Enums"]["sale_status"]
          subtotal: number
          tax_total: number
          total: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          warehouse_id: string
        }
        Insert: {
          branch_id?: string | null
          business_id: string
          contact_id?: string | null
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_id?: string | null
          date?: string
          discount_total?: number
          exchange_rate?: number | null
          id?: string
          idempotency_key?: string | null
          invoice_number: string
          is_pos?: boolean
          notes?: string | null
          paid_amount?: number
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          pos_session_id?: string | null
          price_level_id?: string | null
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal?: number
          tax_total?: number
          total?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          warehouse_id: string
        }
        Update: {
          branch_id?: string | null
          business_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_id?: string | null
          date?: string
          discount_total?: number
          exchange_rate?: number | null
          id?: string
          idempotency_key?: string | null
          invoice_number?: string
          is_pos?: boolean
          notes?: string | null
          paid_amount?: number
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          pos_session_id?: string | null
          price_level_id?: string | null
          status?: Database["public"]["Enums"]["sale_status"]
          subtotal?: number
          tax_total?: number
          total?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_invoices_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_invoices_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_invoices_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_invoices_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_return_lines: {
        Row: {
          business_id: string
          discount_amount: number
          id: string
          product_id: string
          quantity: number
          sales_return_id: string
          total_price: number
          unit_cost: number
          unit_id: string | null
          unit_price: number
        }
        Insert: {
          business_id: string
          discount_amount?: number
          id?: string
          product_id: string
          quantity: number
          sales_return_id: string
          total_price?: number
          unit_cost?: number
          unit_id?: string | null
          unit_price?: number
        }
        Update: {
          business_id?: string
          discount_amount?: number
          id?: string
          product_id?: string
          quantity?: number
          sales_return_id?: string
          total_price?: number
          unit_cost?: number
          unit_id?: string | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sales_return_lines_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_return_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_return_lines_sales_return_id_fkey"
            columns: ["sales_return_id"]
            isOneToOne: false
            referencedRelation: "sales_returns"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_returns: {
        Row: {
          business_id: string
          contact_id: string | null
          created_at: string
          created_by: string | null
          discount_total: number
          id: string
          invoice_number: string
          notes: string | null
          original_sale_invoice_id: string | null
          refund_method: string
          return_date: string
          status: Database["public"]["Enums"]["return_status"]
          subtotal: number
          total: number
          warehouse_id: string
        }
        Insert: {
          business_id: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          discount_total?: number
          id?: string
          invoice_number: string
          notes?: string | null
          original_sale_invoice_id?: string | null
          refund_method?: string
          return_date?: string
          status?: Database["public"]["Enums"]["return_status"]
          subtotal?: number
          total?: number
          warehouse_id: string
        }
        Update: {
          business_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          discount_total?: number
          id?: string
          invoice_number?: string
          notes?: string | null
          original_sale_invoice_id?: string | null
          refund_method?: string
          return_date?: string
          status?: Database["public"]["Enums"]["return_status"]
          subtotal?: number
          total?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_returns_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_returns_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_returns_original_sale_invoice_id_fkey"
            columns: ["original_sale_invoice_id"]
            isOneToOne: false
            referencedRelation: "sale_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_returns_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          business_id: string
          key: string
          updated_at: string
          value: Json | null
        }
        Insert: {
          business_id: string
          key: string
          updated_at?: string
          value?: Json | null
        }
        Update: {
          business_id?: string
          key?: string
          updated_at?: string
          value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "settings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfer_lines: {
        Row: {
          business_id: string
          id: string
          product_id: string
          quantity: number
          stock_transfer_id: string
        }
        Insert: {
          business_id: string
          id?: string
          product_id: string
          quantity: number
          stock_transfer_id: string
        }
        Update: {
          business_id?: string
          id?: string
          product_id?: string
          quantity?: number
          stock_transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfer_lines_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfer_lines_stock_transfer_id_fkey"
            columns: ["stock_transfer_id"]
            isOneToOne: false
            referencedRelation: "stock_transfers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_transfers: {
        Row: {
          business_id: string
          created_at: string
          created_by: string | null
          date: string
          from_warehouse_id: string
          id: string
          reference: string | null
          status: string
          to_warehouse_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          created_by?: string | null
          date?: string
          from_warehouse_id: string
          id?: string
          reference?: string | null
          status?: string
          to_warehouse_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          created_by?: string | null
          date?: string
          from_warehouse_id?: string
          id?: string
          reference?: string | null
          status?: string
          to_warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_transfers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_from_warehouse_id_fkey"
            columns: ["from_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_transfers_to_warehouse_id_fkey"
            columns: ["to_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stocktake_lines: {
        Row: {
          business_id: string
          counted_qty: number
          difference_qty: number
          expected_qty: number
          id: string
          notes: string | null
          product_id: string
          stocktake_id: string
        }
        Insert: {
          business_id: string
          counted_qty?: number
          difference_qty?: number
          expected_qty?: number
          id?: string
          notes?: string | null
          product_id: string
          stocktake_id: string
        }
        Update: {
          business_id?: string
          counted_qty?: number
          difference_qty?: number
          expected_qty?: number
          id?: string
          notes?: string | null
          product_id?: string
          stocktake_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stocktake_lines_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stocktake_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stocktake_lines_stocktake_id_fkey"
            columns: ["stocktake_id"]
            isOneToOne: false
            referencedRelation: "stocktakes"
            referencedColumns: ["id"]
          },
        ]
      }
      stocktakes: {
        Row: {
          business_id: string
          created_at: string
          created_by: string | null
          date: string
          id: string
          status: string
          warehouse_id: string
        }
        Insert: {
          business_id: string
          created_at?: string
          created_by?: string | null
          date?: string
          id?: string
          status?: string
          warehouse_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          created_by?: string | null
          date?: string
          id?: string
          status?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stocktakes_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stocktakes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stocktakes_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_plans: {
        Row: {
          code: string
          description: string | null
          features: Json
          max_items: number
          max_pos: number
          max_users: number
          max_warehouses: number
          name: string
          price_monthly: number
          price_yearly: number
          sort_order: number
        }
        Insert: {
          code: string
          description?: string | null
          features?: Json
          max_items: number
          max_pos: number
          max_users: number
          max_warehouses: number
          name: string
          price_monthly?: number
          price_yearly?: number
          sort_order?: number
        }
        Update: {
          code?: string
          description?: string | null
          features?: Json
          max_items?: number
          max_pos?: number
          max_users?: number
          max_warehouses?: number
          name?: string
          price_monthly?: number
          price_yearly?: number
          sort_order?: number
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          auto_renew: boolean
          business_id: string
          current_period_end: string | null
          current_period_start: string
          id: string
          plan: Database["public"]["Enums"]["subscription_plan"]
          started_at: string
          status: string
          trial_ends_at: string | null
          updated_at: string
        }
        Insert: {
          auto_renew?: boolean
          business_id: string
          current_period_end?: string | null
          current_period_start?: string
          id?: string
          plan?: Database["public"]["Enums"]["subscription_plan"]
          started_at?: string
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          auto_renew?: boolean
          business_id?: string
          current_period_end?: string | null
          current_period_start?: string
          id?: string
          plan?: Database["public"]["Enums"]["subscription_plan"]
          started_at?: string
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_changelog: {
        Row: {
          business_id: string
          changed_at: string
          id: number
          new_row: Json | null
          old_row: Json | null
          op: string
          record_id: string | null
          table_name: string
        }
        Insert: {
          business_id: string
          changed_at?: string
          id?: number
          new_row?: Json | null
          old_row?: Json | null
          op: string
          record_id?: string | null
          table_name: string
        }
        Update: {
          business_id?: string
          changed_at?: string
          id?: number
          new_row?: Json | null
          old_row?: Json | null
          op?: string
          record_id?: string | null
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_changelog_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      user_plans: {
        Row: {
          assigned_at: string
          note: string | null
          plan: Database['public']['Enums']['subscription_plan']
          user_id: string
        }
        Insert: {
          assigned_at?: string
          note?: string | null
          plan?: Database['public']['Enums']['subscription_plan']
          user_id: string
        }
        Update: {
          assigned_at?: string
          note?: string | null
          plan?: Database['public']['Enums']['subscription_plan']
          user_id?: string
        }
        Relationships: []
      }
      units: {
        Row: {
          abbreviation: string
          business_id: string
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          precision: number
        }
        Insert: {
          abbreviation: string
          business_id: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          precision?: number
        }
        Update: {
          abbreviation?: string
          business_id?: string
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          precision?: number
        }
        Relationships: [
          {
            foreignKeyName: "units_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          address: string | null
          business_id: string
          code: string | null
          created_at: string
          id: string
          is_active: boolean
          is_main: boolean
          keeper_name: string | null
          keeper_notes: string | null
          keeper_phone: string | null
          name: string
          notes: string | null
          parent_warehouse_id: string | null
        }
        Insert: {
          address?: string | null
          business_id: string
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_main?: boolean
          keeper_name?: string | null
          keeper_notes?: string | null
          keeper_phone?: string | null
          name: string
          notes?: string | null
          parent_warehouse_id?: string | null
        }
        Update: {
          address?: string | null
          business_id?: string
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_main?: boolean
          keeper_name?: string | null
          keeper_notes?: string | null
          keeper_phone?: string | null
          name?: string
          notes?: string | null
          parent_warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouses_parent_warehouse_id_fkey"
            columns: ["parent_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_delete_branch: {
        Args: {
          p_branch_id: string
        }
        Returns: Json
      }
      can_delete_warehouse: {
        Args: {
          p_warehouse_id: string
        }
        Returns: Json
      }
      can_see_all_branches: { Args: never; Returns: boolean }
      next_warehouse_code: { Args: { p_parent_warehouse_id?: string | null }; Returns: string }
      check_item_limit: { Args: never; Returns: Json }
      check_pos_limit: { Args: never; Returns: Json }
      ensure_subscription: {
        Args: { p_business_id: string }
        Returns: Json
      }
      ensure_contact_account: {
        Args: { p_contact_id: string }
        Returns: undefined
      }
      create_manual_journal: {
        Args: {
          p_cost_center_id?: string
          p_date: string
          p_description: string
          p_lines: Json
          p_voucher_type?: string
        }
        Returns: string
      }
      create_sales_return: {
        Args: {
          p_contact_id?: string
          p_lines: Json
          p_notes?: string
          p_original_sale_invoice_id?: string
          p_refund_method?: string
          p_warehouse_id?: string
        }
        Returns: string
      }
      delete_warehouse: {
        Args: {
          p_warehouse_id: string
        }
        Returns: undefined
      }
      delete_branch: {
        Args: {
          p_branch_id: string
        }
        Returns: undefined
      }
      delete_cost_center: {
        Args: {
          p_detach_children?: boolean
          p_id: string
        }
        Returns: undefined
      }
      delete_manual_voucher: {
        Args: {
          p_voucher_id: string
        }
        Returns: boolean
      }
      update_manual_voucher: {
        Args: {
          p_date: string
          p_description: string
          p_lines: Json
          p_voucher_id: string
          p_voucher_type?: string
        }
        Returns: string
      }
      next_document_number: {
        Args: { p_doc_type: string }
        Returns: number
      }
      get_account_balance: {
        Args: { p_account_id: string }
        Returns: number
      }
      get_business_setting: {
        Args: { p_business_id: string; p_key: string }
        Returns: Json
      }
      get_journal_page: {
        Args: {
          p_account_id?: string
          p_cost_center_id?: string
          p_date_from?: string
          p_date_to?: string
          p_page?: number
          p_page_size?: number
          p_posted?: string
          p_search?: string
          p_sort?: string
          p_voucher_type?: string
        }
        Returns: Json
      }
      get_journal_totals: {
        Args: {
          p_account_id?: string
          p_cost_center_id?: string
          p_date_from?: string
          p_date_to?: string
          p_posted?: string
          p_search?: string
          p_voucher_type?: string
        }
        Returns: Json
      }
      get_contact_statement: {
        Args: { p_contact_id: string }
        Returns: Json
      }
      get_my_branch_id: { Args: never; Returns: string }
      get_my_business_id: { Args: never; Returns: string }
      get_my_role: { Args: never; Returns: string }
      get_my_subscription: { Args: never; Returns: Json }
      my_signup_plan: { Args: never; Returns: Json }
      is_admin: { Args: never; Returns: boolean }
      is_owner: { Args: never; Returns: boolean }
      next_account_code: {
        Args: { p_entity?: boolean; p_parent_id: string }
        Returns: string
      }
      next_root_account_code: {
        Args: never
        Returns: string
      }
      next_cost_center_code: {
        Args: { p_parent_id?: string | null }
        Returns: string
      }
      next_category_code: {
        Args: { p_parent_id: string }
        Returns: string
      }
      next_root_category_code: {
        Args: never
        Returns: string
      }
      next_product_code: {
        Args: { p_category_id: string }
        Returns: string
      }
      ping_device: {
        Args: { p_device_id: string }
        Returns: boolean
      }
      process_sale: {
        Args: {
          p_amount_received?: number
          p_branch_id?: string
          p_contact_id?: string
          p_cost_center_id?: string
          p_currency_id?: string
          p_date?: string
          p_exchange_rate?: number
          p_idempotency_key: string
          p_is_pos?: boolean
          p_lines: Json
          p_notes?: string
          p_payment_method?: Database["public"]["Enums"]["payment_method"]
          p_pos_session_id?: string
          p_price_level_id?: string
          p_serials?: Json
          p_warehouse_id: string
        }
        Returns: string
      }
      process_stock_transfer: {
        Args: {
          p_from_warehouse_id: string
          p_lines: Json
          p_reference?: string
          p_date?: string
          p_to_warehouse_id: string
        }
        Returns: string
      }
      product_avg_cost: {
        Args: {
          p_business_id: string
          p_product_id: string
          p_warehouse_id: string
        }
        Returns: number
      }
      product_unit_factor: {
        Args: {
          p_product_id: string
          p_unit_id: string
        }
        Returns: number
      }
      pull_catalog_snapshot: {
        Args: never
        Returns: Json
      }
      pull_sync_changes: {
        Args: {
          p_batch_size?: number
          p_last_changelog_id?: number
        }
        Returns: Json
      }
      activate_pos_device: {
        Args: { p_code: string }
        Returns: Json
      }
      admin_create_profile_user: {
        Args: {
          p_email: string
          p_password: string
          p_full_name?: string
          p_role?: 'owner' | 'admin' | 'manager' | 'cashier' | 'accountant' | 'viewer'
          p_branch_id?: string
        }
        Returns: string
      }
      admin_reset_user_password: {
        Args: { p_user_id: string; p_new_password: string }
        Returns: undefined
      }
      admin_update_profile_user: {
        Args: {
          p_user_id: string
          p_full_name?: string
          p_role?: 'owner' | 'admin' | 'manager' | 'cashier' | 'accountant' | 'viewer'
          p_branch_id?: string
        }
        Returns: undefined
      }
      change_my_password: {
        Args: { p_current_password: string; p_new_password: string }
        Returns: undefined
      }
      check_user_limit: {
        Args: never
        Returns: Json
      }
      generate_pos_activation_code: {
        Args: { p_station_id: string }
        Returns: string
      }
      list_branches: {
        Args: never
        Returns: Json
      }
      list_stock_paged: {
        Args: {
          p_search: string
          p_search_field: string
          p_warehouse_id: string | null
          p_category_id: string | null
          p_status: string
          p_page: number
          p_page_size: number
        }
        Returns: Json
      }
      push_sales_batch: {
        Args: { p_sales: Json }
        Returns: Json
      }
      push_pos_stations: {
        Args: { p_stations: Json; p_branch_id?: string }
        Returns: Json
      }
      register_business: {
        Args: { p_currency?: string; p_name: string }
        Returns: string
      }
      register_device: {
        Args: { p_name: string; p_platform?: string }
        Returns: Json
      }
      seed_full_chart: {
        Args: { p_business_id: string }
        Returns: undefined
      }
      seed_my_currencies: {
        Args: never
        Returns: undefined
      }
      set_base_currency: {
        Args: { p_currency_id: string }
        Returns: undefined
      }
      set_currency_rate: {
        Args: { p_currency_id: string; p_rate: number }
        Returns: undefined
      }
      upgrade_subscription: {
        Args: { p_period?: string; p_plan?: string }
        Returns: Json
      }
      validate_cost_center: {
        Args: { p_business_id: string; p_cost_center_id: string }
        Returns: undefined
      }
      void_sale_invoice: {
        Args: { p_invoice_id: string; p_reason: string }
        Returns: undefined
      }
    }
    Enums: {
      account_type: "asset" | "liability" | "equity" | "income" | "expense"
      contact_type: "customer" | "supplier" | "both"
      cost_method: "fifo" | "average"
      item_type: "inventory" | "service" | "fixed_asset"
      pricing_policy: "real" | "max" | "average" | "last_purchase" | "default"
      inventory_tx_type:
        | "purchase"
        | "sale"
        | "transfer_in"
        | "transfer_out"
        | "adjustment"
        | "stocktake"
        | "opening"
        | "gift"
        | "void"
        | "sale_return"
      journal_source_type:
        | "sale"
        | "purchase"
        | "payment"
        | "transfer"
        | "manual"
        | "reversal"
        | "sale_return"
      payment_method: "cash" | "card" | "bank_transfer" | "credit"
      pos_session_status: "open" | "closed" | "z_reported"
      purchase_status: "draft" | "ordered" | "received" | "posted" | "void"
      return_status: "pending" | "approved"
      sale_status: "draft" | "posted" | "void" | "refunded"
      subscription_plan: "p1" | "p2" | "p3" | "p4" | "p5"
      user_role:
        | "owner"
        | "admin"
        | "manager"
        | "cashier"
        | "accountant"
        | "viewer"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      account_type: ["asset", "liability", "equity", "income", "expense"],
      contact_type: ["customer", "supplier", "both"],
      cost_method: ["fifo", "average"],
      inventory_tx_type: [
        "purchase",
        "sale",
        "transfer_in",
        "transfer_out",
        "adjustment",
        "stocktake",
        "opening",
        "gift",
        "void",
        "sale_return",
      ],
      item_type: ["inventory", "service", "fixed_asset"],
      pricing_policy: [
        "real",
        "max",
        "average",
        "last_purchase",
        "default",
      ],
      journal_source_type: [
        "sale",
        "purchase",
        "payment",
        "transfer",
        "manual",
        "reversal",
        "sale_return",
      ],
      payment_method: ["cash", "card", "bank_transfer", "credit"],
      pos_session_status: ["open", "closed", "z_reported"],
      purchase_status: ["draft", "ordered", "received", "posted", "void"],
      return_status: ["pending", "approved"],
      sale_status: ["draft", "posted", "void", "refunded"],
      subscription_plan: ["p1", "p2", "p3", "p4", "p5"],
      user_role: [
        "owner",
        "admin",
        "manager",
        "cashier",
        "accountant",
        "viewer",
      ],
    },
  },
} as const
