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
      actions: {
        Row: {
          action: Database["public"]["Enums"]["guard_action"]
          automatic: boolean
          created_at: string
          decided_by: string
          executed_at: string | null
          id: string
          incident_id: string
          reason: string
          status: string
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          action: Database["public"]["Enums"]["guard_action"]
          automatic?: boolean
          created_at?: string
          decided_by?: string
          executed_at?: string | null
          id?: string
          incident_id: string
          reason?: string
          status: string
          undone_at?: string | null
        }
        Update: {
          action?: Database["public"]["Enums"]["guard_action"]
          automatic?: boolean
          created_at?: string
          decided_by?: string
          executed_at?: string | null
          id?: string
          incident_id?: string
          reason?: string
          status?: string
          undone_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "actions_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "incidents"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals: {
        Row: {
          action_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          incident_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          action_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          incident_id: string
          status?: string
        }
        Update: {
          action_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          incident_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: true
            referencedRelation: "actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "incidents"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action_id: string | null
          actor: string
          created_at: string
          details: NonNullable<Json>
          event: string
          id: string
          incident_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_id?: string | null
          actor: string
          created_at?: string
          details?: NonNullable<Json>
          event: string
          id?: string
          incident_id?: string | null
        }
        Update: {
          action_id?: string | null
          actor?: string
          created_at?: string
          details?: NonNullable<Json>
          event?: string
          id?: string
          incident_id?: string | null
        }
        Relationships: []
      }
      blocks: {
        Row: {
          action_id: string
          created_at: string
          expires_at: string
          id: string
          incident_id: string
          kind: Database["public"]["Enums"]["guard_action"]
          revoked_at: string | null
          target: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          action_id: string
          created_at?: string
          expires_at: string
          id?: string
          incident_id: string
          kind: Database["public"]["Enums"]["guard_action"]
          revoked_at?: string | null
          target: string
          target_type: string
        }
        Update: {
          action_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          incident_id?: string
          kind?: Database["public"]["Enums"]["guard_action"]
          revoked_at?: string | null
          target?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "actions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "incidents"
            referencedColumns: ["id"]
          },
        ]
      }
      carbon_forecasts: {
        Row: {
          fetched_at: string
          intensity: number
          intensity_index: string | null
          slot_end: string
          slot_start: string
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          intensity: number
          intensity_index?: string | null
          slot_end: string
          slot_start: string
        }
        Update: {
          fetched_at?: string
          intensity?: number
          intensity_index?: string | null
          slot_end?: string
          slot_start?: string
        }
        Relationships: []
      }
      event_labels: {
        Row: {
          event_id: string
          truth: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          truth: string
        }
        Update: {
          event_id?: string
          truth?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_labels_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          account: string | null
          ai_confidence: number | null
          ai_flag: boolean | null
          ai_label: string | null
          ai_reason: string | null
          content: string | null
          created_at: string
          final_flag: boolean
          id: string
          incident_id: string | null
          kind: string
          lat: number | null
          lon: number | null
          matched_rules: string[]
          outcome: string
          rules_flag: boolean
          rules_ms: number | null
          session_id: string | null
          simulated: boolean
          source: string
          source_label: string | null
          total_ms: number | null
        }
        ComputedFields: never
        Insert: {
          account?: string | null
          ai_confidence?: number | null
          ai_flag?: boolean | null
          ai_label?: string | null
          ai_reason?: string | null
          content?: string | null
          created_at?: string
          final_flag?: boolean
          id?: string
          incident_id?: string | null
          kind: string
          lat?: number | null
          lon?: number | null
          matched_rules?: string[]
          outcome: string
          rules_flag?: boolean
          rules_ms?: number | null
          session_id?: string | null
          simulated?: boolean
          source: string
          source_label?: string | null
          total_ms?: number | null
        }
        Update: {
          account?: string | null
          ai_confidence?: number | null
          ai_flag?: boolean | null
          ai_label?: string | null
          ai_reason?: string | null
          content?: string | null
          created_at?: string
          final_flag?: boolean
          id?: string
          incident_id?: string | null
          kind?: string
          lat?: number | null
          lon?: number | null
          matched_rules?: string[]
          outcome?: string
          rules_flag?: boolean
          rules_ms?: number | null
          session_id?: string | null
          simulated?: boolean
          source?: string
          source_label?: string | null
          total_ms?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "events_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "incidents"
            referencedColumns: ["id"]
          },
        ]
      }
      incidents: {
        Row: {
          account: string | null
          created_at: string
          detected_by: string
          evidence: NonNullable<Json>
          id: string
          reasoning: string
          response_ms: number | null
          risk_level: string
          risk_score: number
          session_id: string | null
          source: string
          source_label: string | null
          status: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account?: string | null
          created_at?: string
          detected_by: string
          evidence?: NonNullable<Json>
          id?: string
          reasoning?: string
          response_ms?: number | null
          risk_level: string
          risk_score: number
          session_id?: string | null
          source: string
          source_label?: string | null
          status: string
          type: string
          updated_at?: string
        }
        Update: {
          account?: string | null
          created_at?: string
          detected_by?: string
          evidence?: NonNullable<Json>
          id?: string
          reasoning?: string
          response_ms?: number | null
          risk_level?: string
          risk_score?: number
          session_id?: string | null
          source?: string
          source_label?: string | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      job_runs: {
        Row: {
          baseline_co2_g: number | null
          baseline_intensity: number | null
          created_at: string
          decision: string
          finished_at: string | null
          id: string
          job_id: string
          planned_co2_g: number | null
          planned_end: string
          planned_intensity: number | null
          planned_start: string
          reason: string
          saved_co2_g: number | null
          started_at: string | null
        }
        ComputedFields: never
        Insert: {
          baseline_co2_g?: number | null
          baseline_intensity?: number | null
          created_at?: string
          decision: string
          finished_at?: string | null
          id?: string
          job_id: string
          planned_co2_g?: number | null
          planned_end: string
          planned_intensity?: number | null
          planned_start: string
          reason: string
          saved_co2_g?: number | null
          started_at?: string | null
        }
        Update: {
          baseline_co2_g?: number | null
          baseline_intensity?: number | null
          created_at?: string
          decision?: string
          finished_at?: string | null
          id?: string
          job_id?: string
          planned_co2_g?: number | null
          planned_end?: string
          planned_intensity?: number | null
          planned_start?: string
          reason?: string
          saved_co2_g?: number | null
          started_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "job_runs_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: true
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          created_at: string
          created_by: string | null
          deadline: string
          duration_minutes: number
          energy_kwh: number
          id: string
          job_type: Database["public"]["Enums"]["pipeline_job_type"]
          name: string
          status: Database["public"]["Enums"]["pipeline_job_status"]
          urgency: Database["public"]["Enums"]["pipeline_job_urgency"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deadline: string
          duration_minutes: number
          energy_kwh: number
          id?: string
          job_type: Database["public"]["Enums"]["pipeline_job_type"]
          name: string
          status?: Database["public"]["Enums"]["pipeline_job_status"]
          urgency?: Database["public"]["Enums"]["pipeline_job_urgency"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deadline?: string
          duration_minutes?: number
          energy_kwh?: number
          id?: string
          job_type?: Database["public"]["Enums"]["pipeline_job_type"]
          name?: string
          status?: Database["public"]["Enums"]["pipeline_job_status"]
          urgency?: Database["public"]["Enums"]["pipeline_job_urgency"]
        }
        Relationships: []
      }
      settings: {
        Row: {
          agent_enabled: boolean
          ai_confidence_threshold: number
          ai_enabled: boolean
          bf_threshold: number
          bf_window_seconds: number
          block_minutes: number
          high_risk_threshold: number
          id: boolean
          medium_risk_threshold: number
          rate_limit_per_minute: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_enabled?: boolean
          ai_confidence_threshold?: number
          ai_enabled?: boolean
          bf_threshold?: number
          bf_window_seconds?: number
          block_minutes?: number
          high_risk_threshold?: number
          id?: boolean
          medium_risk_threshold?: number
          rate_limit_per_minute?: number
          updated_at?: string
        }
        Update: {
          agent_enabled?: boolean
          ai_confidence_threshold?: number
          ai_enabled?: boolean
          bf_threshold?: number
          bf_window_seconds?: number
          block_minutes?: number
          high_risk_threshold?: number
          id?: boolean
          medium_risk_threshold?: number
          rate_limit_per_minute?: number
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
      guard_action:
        | "log"
        | "rate_limit"
        | "temporary_block"
        | "block_prompt"
        | "lock_session"
      pipeline_job_status: "queued" | "running" | "completed"
      pipeline_job_type: "hotfix" | "nightly_build" | "test_suite"
      pipeline_job_urgency: "normal" | "urgent"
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
      app_role: ["admin", "user"],
      guard_action: [
        "log",
        "rate_limit",
        "temporary_block",
        "block_prompt",
        "lock_session",
      ],
      pipeline_job_status: ["queued", "running", "completed"],
      pipeline_job_type: ["hotfix", "nightly_build", "test_suite"],
      pipeline_job_urgency: ["normal", "urgent"],
    },
  },
} as const
