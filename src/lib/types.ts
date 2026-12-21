export type GradeOption = { code: string; label: string };

export type CampaignStats = { stations: number; challenges: number; total_points: number; rewards: number };

export type PublicCampaign = {
  slug: string;
  title: string;
  tagline: string | null;
  description: string | null;
  occasion: string | null;
  school_name: string;
  department: string;
  organizer_name: string | null;
  cover_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  status: 'active' | 'closed';
  registration_open: boolean;
  participation_policy: 'single' | 'multiple';
  max_attempts: number;
  certificate_enabled: boolean;
  instructions: string[];
  theme: { hero_letter?: string } & Record<string, unknown>;
  stats: CampaignStats;
  grades: GradeOption[];
};

export type ChallengeKind = 'choice' | 'true_false' | 'order' | 'spot_error' | 'complete' | 'match';

export type Item = { id: string; text: string };

export type ChallengePayload = {
  options?: Item[];
  tokens?: Item[];
  left?: Item[];
  right?: Item[];
  before?: string;
  after?: string;
};

export type Reveal = {
  correct?: string | boolean;
  sequence?: string[];
  error?: string;
  correction?: string;
  pairs?: Record<string, string>;
};

export type ChallengeResponse =
  | { choice: string }
  | { value: boolean }
  | { sequence: string[] }
  | { token: string }
  | { pairs: Record<string, string> };

export type StoredAnswer = {
  response: Record<string, unknown>;
  is_correct: boolean;
  points_awarded: number;
  answered_at: string;
  reveal: Reveal;
  explanation: string | null;
};

export type Challenge = {
  id: string;
  position: number;
  kind: ChallengeKind;
  skill: string | null;
  prompt: string;
  instructions: string | null;
  payload: ChallengePayload;
  hint: string | null;
  points: number;
  answer: StoredAnswer | null;
  answer_key?: Record<string, unknown>;
  explanation?: string | null;
};

export type Station = {
  id: string;
  position: number;
  title: string;
  subtitle: string | null;
  intro: string | null;
  icon: string | null;
  total: number;
  answered: number;
  correct: number;
  points_total: number;
  points_earned: number;
  completed: boolean;
  unlocked: boolean;
  challenges: Challenge[];
};

export type RewardState = {
  code: string;
  title: string;
  description: string | null;
  icon: string | null;
  rule: string;
  station_position: number | null;
  threshold: number | null;
  earned: boolean;
  earned_at: string | null;
};

export type Certificate = {
  student_name: string;
  grade_label: string;
  campaign_title: string;
  tagline: string | null;
  occasion: string | null;
  school_name: string;
  department: string;
  organizer_name: string | null;
  /** name of the games section, e.g. «رحلة الضاد» (added on the page, not stored on the certificate) */
  games_title?: string;
  score: number;
  max_score: number;
  completed_at: string;
  code: string;
};

export type AttemptState = {
  campaign: {
    slug: string;
    title: string;
    tagline: string | null;
    occasion: string | null;
    status: string;
    school_name: string;
    department: string;
    organizer_name: string | null;
    sequential_stations: boolean;
    certificate_enabled: boolean;
    certificate_upload_url: string | null;
    theme: { hero_letter?: string } & Record<string, unknown>;
  };
  student: { full_name: string; grade_code: string; grade_label: string };
  attempt: {
    attempt_no: number;
    status: 'in_progress' | 'completed';
    score: number;
    max_score: number;
    correct_count: number;
    answered_count: number;
    total_challenges: number;
    started_at: string;
    completed_at: string | null;
  };
  stations: Station[];
  rewards: RewardState[];
  certificate: Certificate | null;
};

export type SubmitResult = {
  duplicate: boolean;
  is_correct: boolean;
  points_awarded: number;
  detail?: { correct_pairs?: number; total_pairs?: number };
  reveal: Reveal;
  explanation: string | null;
  score: number;
  answered_count: number;
  new_rewards: { code: string; title: string; description: string | null; icon: string | null }[];
  attempt_completed: boolean;
  station?: { id: string; completed: boolean; points_earned: number; points_total: number };
};

// ---------- admin ----------
export type StaffProfile = { user_id: string; email: string; full_name: string | null; role: 'admin' | 'teacher' };

export type AdminCampaign = {
  id: string;
  slug: string;
  title: string;
  tagline: string | null;
  description: string | null;
  occasion: string | null;
  school_name: string;
  department: string;
  organizer_name: string | null;
  cover_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  status: 'draft' | 'active' | 'closed' | 'archived';
  registration_open: boolean;
  registration_is_open: boolean;
  allowed_grades: string[];
  participation_policy: 'single' | 'multiple';
  max_attempts: number;
  certificate_enabled: boolean;
  certificate_min_score: number;
  certificate_upload_url: string | null;
  instructions: string[];
  content_version: number;
  created_at: string;
  updated_at: string;
  stats: CampaignStats;
  attempts: number;
  completed: number;
};

export type AttemptRow = {
  id: string;
  status: 'in_progress' | 'completed';
  score: number;
  max_score: number;
  attempt_no: number;
  started_at: string;
  completed_at: string | null;
  certificate_code: string | null;
  answered_count: number;
  full_name: string;
  grade_code: string;
  grade_label: string;
  campaign_id: string;
  campaign_title: string;
  campaign_slug: string;
};

export type Overview = {
  total: number;
  completed: number;
  in_progress: number;
  avg_score_completed: number | null;
  avg_percent_completed: number | null;
  by_grade: { code: string; label: string; total: number; completed: number; avg_score: number | null }[];
  last_activity: string | null;
};

export type ExportRow = {
  full_name: string;
  grade_label: string;
  campaign_title: string;
  attempt_no: number;
  status: string;
  score: number;
  max_score: number;
  correct_count: number;
  answered_count: number;
  started_at: string;
  completed_at: string | null;
  certificate_code: string | null;
  station_points: Record<string, number> | null;
  rewards: string | null;
};

export type AuditEntry = {
  id: number;
  actor_email: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};
