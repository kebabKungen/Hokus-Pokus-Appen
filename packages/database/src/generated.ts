
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "achievements": {
                  Row: {
                    "code": string,"created_at": string,"description": string,"hidden": boolean,"icon": string,"metric": string,"threshold": number,"title": string,"xp_reward": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"description": string,"hidden"?: boolean,"icon": string,"metric": string,"threshold": number,"title": string,"xp_reward"?: number
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"description"?: string,"hidden"?: boolean,"icon"?: string,"metric"?: string,"threshold"?: number,"title"?: string,"xp_reward"?: number
                  }
                  Relationships: [
                    
                  ]
                },"ai_evaluations": {
                  Row: {
                    "cache_key": string | null,"cost_usd": number,"created_at": string,"id": string,"kind": string,"model": string,"output": NonNullable<Json>,"prompt_version": string,"question_id": string | null,"status": string,"tokens_in": number,"tokens_out": number,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cache_key"?: string | null,"cost_usd"?: number,"created_at"?: string,"id"?: string,"kind": string,"model": string,"output": NonNullable<Json>,"prompt_version": string,"question_id"?: string | null,"status"?: string,"tokens_in"?: number,"tokens_out"?: number,"user_id"?: string | null
                  }
                  Update: {
                    "cache_key"?: string | null,"cost_usd"?: number,"created_at"?: string,"id"?: string,"kind"?: string,"model"?: string,"output"?: NonNullable<Json>,"prompt_version"?: string,"question_id"?: string | null,"status"?: string,"tokens_in"?: number,"tokens_out"?: number,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_evaluations_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "published_questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_evaluations_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_evaluations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_question_reports": {
                  Row: {
                    "created_at": string,"id": string,"question_id": string,"reason": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"question_id": string,"reason"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"question_id"?: string,"reason"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_question_reports_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "published_questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_question_reports_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_question_reports_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"allowed_emails": {
                  Row: {
                    "added_by": string | null,"created_at": string,"email": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"created_at"?: string,"email": string
                  }
                  Update: {
                    "added_by"?: string | null,"created_at"?: string,"email"?: string
                  }
                  Relationships: [
                    
                  ]
                },"answer_keys": {
                  Row: {
                    "correct_option_id": string,"notes": string | null,"question_id": string,"question_version": number,"source": Database["public"]['Enums']["answer_key_source"],"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "correct_option_id": string,"notes"?: string | null,"question_id": string,"question_version": number,"source": Database["public"]['Enums']["answer_key_source"],"verified_at"?: string | null
                  }
                  Update: {
                    "correct_option_id"?: string,"notes"?: string | null,"question_id"?: string,"question_version"?: number,"source"?: Database["public"]['Enums']["answer_key_source"],"verified_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "answer_keys_correct_option_id_fkey"
      columns: ["correct_option_id"]
isOneToOne: false
      referencedRelation: "question_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "answer_keys_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "published_questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "answer_keys_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"app_config": {
                  Row: {
                    "key": string,"updated_at": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"challenge_participants": {
                  Row: {
                    "challenge_id": string,"declined_at": string | null,"finished_at": string | null,"score": number | null,"session_id": string | null,"time_ms": number | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "challenge_id": string,"declined_at"?: string | null,"finished_at"?: string | null,"score"?: number | null,"session_id"?: string | null,"time_ms"?: number | null,"user_id": string
                  }
                  Update: {
                    "challenge_id"?: string,"declined_at"?: string | null,"finished_at"?: string | null,"score"?: number | null,"session_id"?: string | null,"time_ms"?: number | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "challenge_participants_challenge_id_fkey"
      columns: ["challenge_id"]
isOneToOne: false
      referencedRelation: "challenges"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenge_participants_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "practice_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "challenge_participants_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"challenges": {
                  Row: {
                    "config": NonNullable<Json>,"created_at": string,"creator_id": string,"expires_at": string | null,"id": string,"question_ids": (string)[],"status": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "config": NonNullable<Json>,"created_at"?: string,"creator_id": string,"expires_at"?: string | null,"id"?: string,"question_ids": (string)[],"status"?: string,"type"?: string
                  }
                  Update: {
                    "config"?: NonNullable<Json>,"created_at"?: string,"creator_id"?: string,"expires_at"?: string | null,"id"?: string,"question_ids"?: (string)[],"status"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "challenges_creator_id_fkey"
      columns: ["creator_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"content_sources": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"license_note": string | null,"retrieved_at": string | null,"title": string,"url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"license_note"?: string | null,"retrieved_at"?: string | null,"title": string,"url"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"license_note"?: string | null,"retrieved_at"?: string | null,"title"?: string,"url"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"daily_challenges": {
                  Row: {
                    "created_at": string,"date": string,"question_ids": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"date": string,"question_ids": (string)[]
                  }
                  Update: {
                    "created_at"?: string,"date"?: string,"question_ids"?: (string)[]
                  }
                  Relationships: [
                    
                  ]
                },"daily_goals": {
                  Row: {
                    "completed_at": string | null,"date": string,"progress": number,"target": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"date": string,"progress"?: number,"target": number,"user_id": string
                  }
                  Update: {
                    "completed_at"?: string | null,"date"?: string,"progress"?: number,"target"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "daily_goals_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"exam_norm_distribution": {
                  Row: {
                    "exam_id": string,"normed": number,"part": Database["public"]['Enums']["exam_part"],"share": number,"test_takers": number
                  }
                  ComputedFields: never
                  Insert: {
                    "exam_id": string,"normed": number,"part": Database["public"]['Enums']["exam_part"],"share": number,"test_takers": number
                  }
                  Update: {
                    "exam_id"?: string,"normed"?: number,"part"?: Database["public"]['Enums']["exam_part"],"share"?: number,"test_takers"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "exam_norm_distribution_exam_id_fkey"
      columns: ["exam_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id"]
    }
                  ]
                },"exam_norms": {
                  Row: {
                    "exam_id": string,"id": string,"normed": number,"part": Database["public"]['Enums']["exam_part"],"raw_max": number,"raw_min": number,"source_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "exam_id": string,"id"?: string,"normed": number,"part": Database["public"]['Enums']["exam_part"],"raw_max": number,"raw_min": number,"source_id"?: string | null
                  }
                  Update: {
                    "exam_id"?: string,"id"?: string,"normed"?: number,"part"?: Database["public"]['Enums']["exam_part"],"raw_max"?: number,"raw_min"?: number,"source_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "exam_norms_exam_id_fkey"
      columns: ["exam_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exam_norms_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "content_sources"
      referencedColumns: ["id"]
    }
                  ]
                },"exam_part_stats": {
                  Row: {
                    "exam_id": string,"mean": number,"part": Database["public"]['Enums']["exam_part"],"sd": number,"test_takers": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "exam_id": string,"mean": number,"part": Database["public"]['Enums']["exam_part"],"sd": number,"test_takers": number,"updated_at"?: string
                  }
                  Update: {
                    "exam_id"?: string,"mean"?: number,"part"?: Database["public"]['Enums']["exam_part"],"sd"?: number,"test_takers"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exam_part_stats_exam_id_fkey"
      columns: ["exam_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id"]
    }
                  ]
                },"exam_sections": {
                  Row: {
                    "exam_id": string,"id": string,"is_normed": boolean,"minutes": number,"part": Database["public"]['Enums']["exam_part"],"pass": number,"position": number,"section": Database["public"]['Enums']["section_code"]
                  }
                  ComputedFields: never
                  Insert: {
                    "exam_id": string,"id"?: string,"is_normed"?: boolean,"minutes"?: number,"part": Database["public"]['Enums']["exam_part"],"pass": number,"position"?: number,"section": Database["public"]['Enums']["section_code"]
                  }
                  Update: {
                    "exam_id"?: string,"id"?: string,"is_normed"?: boolean,"minutes"?: number,"part"?: Database["public"]['Enums']["exam_part"],"pass"?: number,"position"?: number,"section"?: Database["public"]['Enums']["section_code"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "exam_sections_exam_id_fkey"
      columns: ["exam_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id"]
    }
                  ]
                },"exams": {
                  Row: {
                    "code": string,"created_at": string,"exam_date": string | null,"format_id": string,"id": string,"import_batch_id": string | null,"label": string,"notes": string | null,"provenance": Database["public"]['Enums']["provenance"],"rights_status": Database["public"]['Enums']["rights_status"],"source_id": string | null,"term": string,"year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"exam_date"?: string | null,"format_id"?: string,"id"?: string,"import_batch_id"?: string | null,"label": string,"notes"?: string | null,"provenance": Database["public"]['Enums']["provenance"],"rights_status"?: Database["public"]['Enums']["rights_status"],"source_id"?: string | null,"term": string,"year": number
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"exam_date"?: string | null,"format_id"?: string,"id"?: string,"import_batch_id"?: string | null,"label"?: string,"notes"?: string | null,"provenance"?: Database["public"]['Enums']["provenance"],"rights_status"?: Database["public"]['Enums']["rights_status"],"source_id"?: string | null,"term"?: string,"year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "exams_import_batch_id_fkey"
      columns: ["import_batch_id"]
isOneToOne: false
      referencedRelation: "import_batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "exams_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "content_sources"
      referencedColumns: ["id"]
    }
                  ]
                },"friend_cheers": {
                  Row: {
                    "created_at": string,"emote": string | null,"from_user": string,"id": string,"local_date": string,"to_user": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"emote"?: string | null,"from_user": string,"id"?: string,"local_date": string,"to_user": string
                  }
                  Update: {
                    "created_at"?: string,"emote"?: string | null,"from_user"?: string,"id"?: string,"local_date"?: string,"to_user"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friend_cheers_from_user_fkey"
      columns: ["from_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friend_cheers_to_user_fkey"
      columns: ["to_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"friend_requests": {
                  Row: {
                    "created_at": string,"from_user": string,"id": string,"responded_at": string | null,"status": string,"to_user": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"from_user": string,"id"?: string,"responded_at"?: string | null,"status"?: string,"to_user": string
                  }
                  Update: {
                    "created_at"?: string,"from_user"?: string,"id"?: string,"responded_at"?: string | null,"status"?: string,"to_user"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friend_requests_from_user_fkey"
      columns: ["from_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friend_requests_to_user_fkey"
      columns: ["to_user"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"friendships": {
                  Row: {
                    "created_at": string,"user_a": string,"user_b": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_a": string,"user_b": string
                  }
                  Update: {
                    "created_at"?: string,"user_a"?: string,"user_b"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friendships_user_a_fkey"
      columns: ["user_a"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friendships_user_b_fkey"
      columns: ["user_b"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"import_batches": {
                  Row: {
                    "created_at": string,"file_hash": string | null,"file_name": string | null,"id": string,"kind": string,"parser_version": string,"report": NonNullable<Json>,"source_id": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"file_hash"?: string | null,"file_name"?: string | null,"id"?: string,"kind": string,"parser_version": string,"report"?: NonNullable<Json>,"source_id"?: string | null,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"file_hash"?: string | null,"file_name"?: string | null,"id"?: string,"kind"?: string,"parser_version"?: string,"report"?: NonNullable<Json>,"source_id"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_batches_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "content_sources"
      referencedColumns: ["id"]
    }
                  ]
                },"item_statistics": {
                  Row: {
                    "a": number | null,"b": number | null,"b_sd": number | null,"correct": number,"model_version": string | null,"option_counts": NonNullable<Json>,"question_id": string,"responses": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "a"?: number | null,"b"?: number | null,"b_sd"?: number | null,"correct"?: number,"model_version"?: string | null,"option_counts"?: NonNullable<Json>,"question_id": string,"responses"?: number,"updated_at"?: string
                  }
                  Update: {
                    "a"?: number | null,"b"?: number | null,"b_sd"?: number | null,"correct"?: number,"model_version"?: string | null,"option_counts"?: NonNullable<Json>,"question_id"?: string,"responses"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_statistics_question_id_fkey"
      columns: ["question_id"]
isOneToOne: true
      referencedRelation: "published_questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_statistics_question_id_fkey"
      columns: ["question_id"]
isOneToOne: true
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"leaderboards": {
                  Row: {
                    "computed_at": string,"id": string,"kind": string,"period": string,"period_start": string,"scope": string,"snapshot": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "computed_at"?: string,"id"?: string,"kind": string,"period": string,"period_start": string,"scope"?: string,"snapshot": NonNullable<Json>
                  }
                  Update: {
                    "computed_at"?: string,"id"?: string,"kind"?: string,"period"?: string,"period_start"?: string,"scope"?: string,"snapshot"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"official_results": {
                  Row: {
                    "created_at": string,"exam_id": string,"id": string,"normed_quant": number | null,"normed_total": number | null,"normed_verbal": number | null,"raw_quant": number,"raw_verbal": number,"session_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"exam_id": string,"id"?: string,"normed_quant"?: number | null,"normed_total"?: number | null,"normed_verbal"?: number | null,"raw_quant": number,"raw_verbal": number,"session_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"exam_id"?: string,"id"?: string,"normed_quant"?: number | null,"normed_total"?: number | null,"normed_verbal"?: number | null,"raw_quant"?: number,"raw_verbal"?: number,"session_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "official_results_exam_id_fkey"
      columns: ["exam_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "official_results_session_id_fkey"
      columns: ["session_id"]
isOneToOne: true
      referencedRelation: "practice_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "official_results_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"passages": {
                  Row: {
                    "body": string,"created_at": string,"exam_id": string | null,"id": string,"owner_user_id": string | null,"provenance": Database["public"]['Enums']["provenance"],"rights_status": Database["public"]['Enums']["rights_status"],"section": Database["public"]['Enums']["section_code"],"source_note": string | null,"title": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"exam_id"?: string | null,"id"?: string,"owner_user_id"?: string | null,"provenance": Database["public"]['Enums']["provenance"],"rights_status"?: Database["public"]['Enums']["rights_status"],"section": Database["public"]['Enums']["section_code"],"source_note"?: string | null,"title"?: string | null
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"exam_id"?: string | null,"id"?: string,"owner_user_id"?: string | null,"provenance"?: Database["public"]['Enums']["provenance"],"rights_status"?: Database["public"]['Enums']["rights_status"],"section"?: Database["public"]['Enums']["section_code"],"source_note"?: string | null,"title"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "passages_exam_id_fkey"
      columns: ["exam_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "passages_owner_user_id_fkey"
      columns: ["owner_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"practice_answers": {
                  Row: {
                    "answered_at": string,"id": string,"is_correct": boolean,"local_date": string,"question_id": string,"question_version": number,"received_at": string,"section": Database["public"]['Enums']["section_code"],"selected_option_id": string | null,"session_id": string,"time_spent_ms": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at": string,"id": string,"is_correct": boolean,"local_date": string,"question_id": string,"question_version": number,"received_at"?: string,"section": Database["public"]['Enums']["section_code"],"selected_option_id"?: string | null,"session_id": string,"time_spent_ms": number,"user_id": string
                  }
                  Update: {
                    "answered_at"?: string,"id"?: string,"is_correct"?: boolean,"local_date"?: string,"question_id"?: string,"question_version"?: number,"received_at"?: string,"section"?: Database["public"]['Enums']["section_code"],"selected_option_id"?: string | null,"session_id"?: string,"time_spent_ms"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "practice_answers_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "published_questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "practice_answers_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "practice_answers_selected_option_id_fkey"
      columns: ["selected_option_id"]
isOneToOne: false
      referencedRelation: "question_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "practice_answers_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "practice_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "practice_answers_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"practice_sessions": {
                  Row: {
                    "active_device": string | null,"client_session_id": string | null,"completed_at": string | null,"config": NonNullable<Json>,"daily_challenge_date": string | null,"draft": NonNullable<Json>,"exam_id": string | null,"id": string,"items": NonNullable<Json>,"last_activity_at": string,"mode": Database["public"]['Enums']["session_mode"],"started_at": string,"state": Database["public"]['Enums']["session_state"],"summary": Json | null,"user_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active_device"?: string | null,"client_session_id"?: string | null,"completed_at"?: string | null,"config": NonNullable<Json>,"daily_challenge_date"?: string | null,"draft"?: NonNullable<Json>,"exam_id"?: string | null,"id"?: string,"items": NonNullable<Json>,"last_activity_at"?: string,"mode": Database["public"]['Enums']["session_mode"],"started_at"?: string,"state"?: Database["public"]['Enums']["session_state"],"summary"?: Json | null,"user_id": string,"version"?: number
                  }
                  Update: {
                    "active_device"?: string | null,"client_session_id"?: string | null,"completed_at"?: string | null,"config"?: NonNullable<Json>,"daily_challenge_date"?: string | null,"draft"?: NonNullable<Json>,"exam_id"?: string | null,"id"?: string,"items"?: NonNullable<Json>,"last_activity_at"?: string,"mode"?: Database["public"]['Enums']["session_mode"],"started_at"?: string,"state"?: Database["public"]['Enums']["session_state"],"summary"?: Json | null,"user_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "practice_sessions_exam_id_fkey"
      columns: ["exam_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "practice_sessions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "appearance": Json | null,"avatar_path": string | null,"cosmetics": NonNullable<Json>,"created_at": string,"daily_goal_questions": number,"display_name": string | null,"exam_date": string | null,"hide_from_global": boolean,"id": string,"is_admin": boolean,"onboarding_completed": boolean,"privacy_level": Database["public"]['Enums']["privacy_level"],"reminder_time": string | null,"reminders_enabled": boolean,"target_program": string | null,"target_score": number,"theme": string,"timezone": string,"updated_at": string,"username": string,"xp_total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "appearance"?: Json | null,"avatar_path"?: string | null,"cosmetics"?: NonNullable<Json>,"created_at"?: string,"daily_goal_questions"?: number,"display_name"?: string | null,"exam_date"?: string | null,"hide_from_global"?: boolean,"id": string,"is_admin"?: boolean,"onboarding_completed"?: boolean,"privacy_level"?: Database["public"]['Enums']["privacy_level"],"reminder_time"?: string | null,"reminders_enabled"?: boolean,"target_program"?: string | null,"target_score"?: number,"theme"?: string,"timezone"?: string,"updated_at"?: string,"username": string,"xp_total"?: number
                  }
                  Update: {
                    "appearance"?: Json | null,"avatar_path"?: string | null,"cosmetics"?: NonNullable<Json>,"created_at"?: string,"daily_goal_questions"?: number,"display_name"?: string | null,"exam_date"?: string | null,"hide_from_global"?: boolean,"id"?: string,"is_admin"?: boolean,"onboarding_completed"?: boolean,"privacy_level"?: Database["public"]['Enums']["privacy_level"],"reminder_time"?: string | null,"reminders_enabled"?: boolean,"target_program"?: string | null,"target_score"?: number,"theme"?: string,"timezone"?: string,"updated_at"?: string,"username"?: string,"xp_total"?: number
                  }
                  Relationships: [
                    
                  ]
                },"question_media": {
                  Row: {
                    "alt": string,"height": number | null,"id": string,"kind": Database["public"]['Enums']["media_kind"],"passage_id": string | null,"position": number,"question_id": string | null,"storage_path": string | null,"table_data": Json | null,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "alt": string,"height"?: number | null,"id"?: string,"kind": Database["public"]['Enums']["media_kind"],"passage_id"?: string | null,"position"?: number,"question_id"?: string | null,"storage_path"?: string | null,"table_data"?: Json | null,"width"?: number | null
                  }
                  Update: {
                    "alt"?: string,"height"?: number | null,"id"?: string,"kind"?: Database["public"]['Enums']["media_kind"],"passage_id"?: string | null,"position"?: number,"question_id"?: string | null,"storage_path"?: string | null,"table_data"?: Json | null,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "question_media_passage_id_fkey"
      columns: ["passage_id"]
isOneToOne: false
      referencedRelation: "passages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "question_media_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "published_questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "question_media_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"question_options": {
                  Row: {
                    "id": string,"label": string,"position": number,"question_id": string,"text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"label": string,"position"?: number,"question_id": string,"text": string
                  }
                  Update: {
                    "id"?: string,"label"?: string,"position"?: number,"question_id"?: string,"text"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "question_options_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "published_questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "question_options_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"question_versions": {
                  Row: {
                    "created_at": string,"question_id": string,"snapshot": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"question_id": string,"snapshot": NonNullable<Json>,"version": number
                  }
                  Update: {
                    "created_at"?: string,"question_id"?: string,"snapshot"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "question_versions_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "published_questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "question_versions_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"questions": {
                  Row: {
                    "created_at": string,"difficulty": string | null,"exam_id": string | null,"exam_section_id": string | null,"id": string,"import_batch_id": string | null,"is_active": boolean,"number": number | null,"owner_user_id": string | null,"pass": number | null,"passage_id": string | null,"provenance": Database["public"]['Enums']["provenance"],"rights_status": Database["public"]['Enums']["rights_status"],"section": Database["public"]['Enums']["section_code"],"source_id": string | null,"source_note": string | null,"statements": Json | null,"stem": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"difficulty"?: string | null,"exam_id"?: string | null,"exam_section_id"?: string | null,"id"?: string,"import_batch_id"?: string | null,"is_active"?: boolean,"number"?: number | null,"owner_user_id"?: string | null,"pass"?: number | null,"passage_id"?: string | null,"provenance": Database["public"]['Enums']["provenance"],"rights_status"?: Database["public"]['Enums']["rights_status"],"section": Database["public"]['Enums']["section_code"],"source_id"?: string | null,"source_note"?: string | null,"statements"?: Json | null,"stem": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "created_at"?: string,"difficulty"?: string | null,"exam_id"?: string | null,"exam_section_id"?: string | null,"id"?: string,"import_batch_id"?: string | null,"is_active"?: boolean,"number"?: number | null,"owner_user_id"?: string | null,"pass"?: number | null,"passage_id"?: string | null,"provenance"?: Database["public"]['Enums']["provenance"],"rights_status"?: Database["public"]['Enums']["rights_status"],"section"?: Database["public"]['Enums']["section_code"],"source_id"?: string | null,"source_note"?: string | null,"statements"?: Json | null,"stem"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "questions_exam_id_fkey"
      columns: ["exam_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_exam_section_id_fkey"
      columns: ["exam_section_id"]
isOneToOne: false
      referencedRelation: "exam_sections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_import_batch_id_fkey"
      columns: ["import_batch_id"]
isOneToOne: false
      referencedRelation: "import_batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_owner_user_id_fkey"
      columns: ["owner_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_passage_id_fkey"
      columns: ["passage_id"]
isOneToOne: false
      referencedRelation: "passages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "content_sources"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_questions": {
                  Row: {
                    "created_at": string,"explanation": Json | null,"note": string | null,"question_id": string,"selected_option_id": string | null,"session_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"explanation"?: Json | null,"note"?: string | null,"question_id": string,"selected_option_id"?: string | null,"session_id"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"explanation"?: Json | null,"note"?: string | null,"question_id"?: string,"selected_option_id"?: string | null,"session_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_questions_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "published_questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_questions_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_questions_selected_option_id_fkey"
      columns: ["selected_option_id"]
isOneToOne: false
      referencedRelation: "question_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_questions_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "practice_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_questions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"score_estimates": {
                  Row: {
                    "answers": number,"computed_at": string,"coverage": number,"id": string,"inputs_hash": string,"is_personal_best": boolean,"model_version": string,"norm_source": string,"quant": number,"quant_high": number,"quant_low": number,"reliability": string,"sections": NonNullable<Json>,"sufficient": boolean,"total": number,"total_high": number,"total_low": number,"total_median": number,"user_id": string,"verbal": number,"verbal_high": number,"verbal_low": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answers": number,"computed_at"?: string,"coverage": number,"id"?: string,"inputs_hash": string,"is_personal_best"?: boolean,"model_version": string,"norm_source": string,"quant": number,"quant_high": number,"quant_low": number,"reliability": string,"sections": NonNullable<Json>,"sufficient": boolean,"total": number,"total_high": number,"total_low": number,"total_median": number,"user_id": string,"verbal": number,"verbal_high": number,"verbal_low": number
                  }
                  Update: {
                    "answers"?: number,"computed_at"?: string,"coverage"?: number,"id"?: string,"inputs_hash"?: string,"is_personal_best"?: boolean,"model_version"?: string,"norm_source"?: string,"quant"?: number,"quant_high"?: number,"quant_low"?: number,"reliability"?: string,"sections"?: NonNullable<Json>,"sufficient"?: boolean,"total"?: number,"total_high"?: number,"total_low"?: number,"total_median"?: number,"user_id"?: string,"verbal"?: number,"verbal_high"?: number,"verbal_low"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "score_estimates_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"scoring_models": {
                  Row: {
                    "active_from": string,"description": string,"params": NonNullable<Json>,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_from"?: string,"description": string,"params": NonNullable<Json>,"version": string
                  }
                  Update: {
                    "active_from"?: string,"description"?: string,"params"?: NonNullable<Json>,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"streak_days": {
                  Row: {
                    "active": boolean,"answers": number,"date": string,"frozen": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"answers"?: number,"date": string,"frozen"?: boolean,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"answers"?: number,"date"?: string,"frozen"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "streak_days_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"streaks": {
                  Row: {
                    "current": number,"freezes_available": number,"last_active_date": string | null,"longest": number,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "current"?: number,"freezes_available"?: number,"last_active_date"?: string | null,"longest"?: number,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "current"?: number,"freezes_available"?: number,"last_active_date"?: string | null,"longest"?: number,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "streaks_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_achievements": {
                  Row: {
                    "achievement_code": string,"context": NonNullable<Json>,"unlocked_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "achievement_code": string,"context"?: NonNullable<Json>,"unlocked_at"?: string,"user_id": string
                  }
                  Update: {
                    "achievement_code"?: string,"context"?: NonNullable<Json>,"unlocked_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_achievements_achievement_code_fkey"
      columns: ["achievement_code"]
isOneToOne: false
      referencedRelation: "achievements"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "user_achievements_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_ai_keys": {
                  Row: {
                    "ciphertext": string,"created_at": string,"iv": string,"last4": string,"model": string | null,"provider": string,"tag": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ciphertext": string,"created_at"?: string,"iv": string,"last4": string,"model"?: string | null,"provider"?: string,"tag": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "ciphertext"?: string,"created_at"?: string,"iv"?: string,"last4"?: string,"model"?: string | null,"provider"?: string,"tag"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_ai_keys_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_ai_settings": {
                  Row: {
                    "instructions": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "instructions"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "instructions"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_ai_settings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_items": {
                  Row: {
                    "acquired_at": string,"item_code": string,"price": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "acquired_at"?: string,"item_code": string,"price": number,"user_id": string
                  }
                  Update: {
                    "acquired_at"?: string,"item_code"?: string,"price"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_items_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_statistics": {
                  Row: {
                    "answers": number,"correct": number,"date": string,"section": Database["public"]['Enums']["section_code"],"time_ms": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: number,"correct"?: number,"date": string,"section": Database["public"]['Enums']["section_code"],"time_ms"?: number,"user_id": string
                  }
                  Update: {
                    "answers"?: number,"correct"?: number,"date"?: string,"section"?: Database["public"]['Enums']["section_code"],"time_ms"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_statistics_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"wallet_entries": {
                  Row: {
                    "amount": number,"created_at": string,"id": string,"item_code": string | null,"kind": string,"local_date": string,"source_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"id"?: string,"item_code"?: string | null,"kind": string,"local_date": string,"source_id": string,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"id"?: string,"item_code"?: string | null,"kind"?: string,"local_date"?: string,"source_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "wallet_entries_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"xp_transactions": {
                  Row: {
                    "amount": number,"created_at": string,"id": string,"local_date": string,"reason": string,"rule_version": string,"source_id": string,"source_type": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"id"?: string,"local_date": string,"reason": string,"rule_version": string,"source_id": string,"source_type": string,"user_id": string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"id"?: string,"local_date"?: string,"reason"?: string,"rule_version"?: string,"source_id"?: string,"source_type"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "xp_transactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "published_questions": {
                  Row: {
                    "created_at": string,"difficulty": string | null,"exam_id": string | null,"exam_section_id": string | null,"id": string,"import_batch_id": string | null,"is_active": boolean,"number": number | null,"pass": number | null,"passage_id": string | null,"provenance": Database["public"]['Enums']["provenance"],"rights_status": Database["public"]['Enums']["rights_status"],"section": Database["public"]['Enums']["section_code"],"source_id": string | null,"source_note": string | null,"statements": Json | null,"stem": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                           "created_at"?: string | null,"difficulty"?: string | null,"exam_id"?: string | null,"exam_section_id"?: string | null,"id"?: string | null,"import_batch_id"?: string | null,"is_active"?: boolean | null,"number"?: number | null,"pass"?: number | null,"passage_id"?: string | null,"provenance"?: Database["public"]['Enums']["provenance"] | null,"rights_status"?: Database["public"]['Enums']["rights_status"] | null,"section"?: Database["public"]['Enums']["section_code"] | null,"source_id"?: string | null,"source_note"?: string | null,"statements"?: Json | null,"stem"?: string | null,"updated_at"?: string | null,"version"?: number | null
                         }
                        Update: {
                           "created_at"?: string | null,"difficulty"?: string | null,"exam_id"?: string | null,"exam_section_id"?: string | null,"id"?: string | null,"import_batch_id"?: string | null,"is_active"?: boolean | null,"number"?: number | null,"pass"?: number | null,"passage_id"?: string | null,"provenance"?: Database["public"]['Enums']["provenance"] | null,"rights_status"?: Database["public"]['Enums']["rights_status"] | null,"section"?: Database["public"]['Enums']["section_code"] | null,"source_id"?: string | null,"source_note"?: string | null,"statements"?: Json | null,"stem"?: string | null,"updated_at"?: string | null,"version"?: number | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "questions_exam_id_fkey"
      columns: ["exam_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_exam_section_id_fkey"
      columns: ["exam_section_id"]
isOneToOne: false
      referencedRelation: "exam_sections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_import_batch_id_fkey"
      columns: ["import_batch_id"]
isOneToOne: false
      referencedRelation: "import_batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_passage_id_fkey"
      columns: ["passage_id"]
isOneToOne: false
      referencedRelation: "passages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "content_sources"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "content_visible":
{ Args: { "r": Database["public"]['Enums']["rights_status"] }; Returns: boolean
                           },
"import_exam_document":
{ Args: { "doc": Json }; Returns: Json
                           },
"is_challenge_participant":
{ Args: { "cid": string }; Returns: boolean
                           },
"purchase_item":
{ Args: { "p_code": string,"p_date": string,"p_price": number,"p_user": string }; Returns: number
                           }
          }
          Enums: {
            "answer_key_source": "official_key"|"author"|"verified"|"ai_generated","exam_part": "verbal"|"quant","media_kind": "image"|"diagram"|"map"|"table","privacy_level": "private"|"friends"|"public","provenance": "OFFICIAL"|"ORIGINAL"|"IMPORTED"|"TEST"|"AI_GENERATED","rights_status": "unknown"|"personal_use"|"licensed"|"own","section_code": "ORD"|"LAS"|"MEK"|"ELF"|"XYZ"|"KVA"|"NOG"|"DTK","session_mode": "quick"|"targeted"|"timed"|"full_exam"|"daily_challenge"|"challenge"|"review"|"ai_practice","session_state": "active"|"paused"|"completed"|"abandoned"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "answer_key_source": ["official_key", "author", "verified", "ai_generated"],"exam_part": ["verbal", "quant"],"media_kind": ["image", "diagram", "map", "table"],"privacy_level": ["private", "friends", "public"],"provenance": ["OFFICIAL", "ORIGINAL", "IMPORTED", "TEST", "AI_GENERATED"],"rights_status": ["unknown", "personal_use", "licensed", "own"],"section_code": ["ORD", "LAS", "MEK", "ELF", "XYZ", "KVA", "NOG", "DTK"],"session_mode": ["quick", "targeted", "timed", "full_exam", "daily_challenge", "challenge", "review", "ai_practice"],"session_state": ["active", "paused", "completed", "abandoned"]
          }
        }
} as const
