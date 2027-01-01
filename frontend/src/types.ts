export type AgentVoiceState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'interrupted'
  | 'error';

export interface DemoScenario {
  id: string;
  title: string;
  subtitle: string;
  borough: string;
  mobility_profile: 'wheelchair' | 'cyclist' | 'stroller' | 'pedestrian';
  hazard_type: string;
  location_query: string;
  latitude: number;
  longitude: number;
  image_url: string;
  resident_quote: string;
  barge_in_prompt: string;
  barge_in_label: string;
}

export interface LifeSafetyAlert {
  trigger: string;
  directive: string;
  timestamp: string;
}

export interface TranscriptEntry {
  id: string;
  role: 'user' | 'agent';
  text: string;
  finished: boolean;
  timestamp: string;
}

export interface TraceItem {
  id: string;
  type: 'session' | 'demo' | 'tool' | 'interrupted' | 'emergency' | 'error' | 'complete';
  timestamp: string;
  title: string;
  detail: string;
  status: 'running' | 'done' | 'info' | 'error';
  toolCallId?: string;
  toolName?: string;
  startedAtMs?: number;
  durationMs?: number;
  verified?: boolean;
  fallback?: boolean;
  parallel?: boolean;
  args?: Record<string, unknown>;
  response?: Record<string, unknown>;
}

export interface DetourArtifact {
  status: string;
  mode: string;
  data_source?: string;
  avoid_street?: string;
  intersection: string;
  resolved_address: string;
  borough_hint: string;
  latitude: number;
  longitude: number;
  hazard_type: string;
  mobility_profile: string;
  detour_summary: string;
  detour_distance_meters: number;
  detour_duration_minutes: number;
  detour_steps: string[];
  google_maps_detour_url: string;
  google_maps_pin_url: string;
}

export interface Sample311Row {
  unique_key: string;
  created_date: string;
  closed_date?: string;
  complaint_type: string;
  descriptor: string;
  status: string;
  agency: string;
  address: string;
  resolution_description: string;
  closed_no_action?: boolean;
}

export interface Audit311Artifact {
  status: string;
  total_complaints: number;
  closed_count: number;
  open_count: number;
  closed_ratio: number;
  street_infrastructure_count: number;
  street_closed_count?: number;
  relevant_count?: number;
  relevant_closed_count?: number;
  relevant_open_count?: number;
  no_action_closed_count?: number;
  chronic_issue_detected: boolean;
  chronic_assessment: string;
  borough: string;
  community_board: string;
  council_district: string;
  incident_zip?: string;
  top_complaint_types: Array<{ complaint_type: string; count: number }>;
  recent_samples: Sample311Row[];
  query_metadata?: {
    latitude: number;
    longitude: number;
    radius_meters: number;
    days_back: number;
    hazard_type?: string;
    dataset_id: string;
  };
}

export interface EscalationRecipient {
  office: string;
  role: string;
  routing_channel: string;
  contact_url?: string;
}

export interface IntakePacket311 {
  packet_id: string;
  generated_at_utc: string;
  suggested_311_category: string;
  suggested_311_descriptor: string;
  target_agency: string;
  severity: 'critical_911' | 'high_accessibility' | 'moderate_infrastructure' | 'routine';
  life_safety_alert: boolean;
  location_address: string;
  latitude: number;
  longitude: number;
  borough: string;
  community_board: string;
  council_district: string;
  mobility_impact: string;
  resident_description: string;
  visual_evidence?: string;
  nyc_311_portal_url: string;
  filing_checklist: string[];
}

export interface CivicEscalationBrief {
  subject_line: string;
  escalation_level: string;
  recipients: EscalationRecipient[];
  evidence_summary: string;
  chronic_311_context: string;
  requested_actions: string[];
  formal_letter_markdown: string;
  mailto_url?: string;
}

export interface EscalationArtifact {
  status: string;
  intake_packet: IntakePacket311;
  escalation_brief: CivicEscalationBrief;
}

export interface CivicArtifacts {
  detour: DetourArtifact | null;
  audit311: Audit311Artifact | null;
  escalation: EscalationArtifact | null;
}

export interface GpsPosition {
  latitude: number;
  longitude: number;
  accuracy?: number;
}
