export type UserRole = 'admin' | 'student';
export type AccountStatus = 'active' | 'inactive';
export type QuestionDifficulty = 'Easy' | 'Intermediate' | 'Advanced';
export type QuestionStatus = 'active' | 'inactive' | 'archived';

export interface User {
  id: number;
  email: string;
  username: string;
  role: UserRole;
  fullName: string;
  status: AccountStatus;
  studentIdNumber: string | null;
  gradeLevel: string | null;
  section: string | null;
  bio: string | null;
  avatarColor: string | null;
  createdAt: string;
}

export interface PublicSettings {
  questionAssignmentMode: 'random' | 'manual';
  defaultPrepSeconds: number;
  allowTranscriptEditBeforeSubmit: boolean;
}

export interface EvaluationCriterion {
  key: string;
  label: string;
  description: string;
  maxScore: number;
}

export interface QuestionCategory {
  id: number;
  name: string;
  slug: string;
  description?: string;
}

export interface AssignedQuestion {
  id: number;
  assignment_id?: number;
  assignment_mode?: 'random' | 'manual';
  assignment_status?: string;
  allow_resubmit?: number;
  title: string;
  content: string;
  category_id: number;
  category_name: string;
  difficulty: QuestionDifficulty;
  prep_seconds: number;
  created_at: string;
  attempt_count?: number;
  last_submitted_at?: string | null;
}

export interface VoiceResponseItem {
  id: number;
  student_user_id?: number;
  question_id: number;
  attempt_number: number;
  duration_seconds: number;
  status: 'pending_review' | 'evaluated' | 'needs_revision';
  submitted_at: string;
  student_name?: string;
  student_email?: string;
  student_username?: string;
  student_id_number?: string;
  grade_level?: string;
  section?: string;
  question_title: string;
  question_content: string;
  difficulty: QuestionDifficulty;
  category_name: string;
  mime_type?: string;
  file_size_bytes?: number;
  raw_transcript: string;
  final_transcript: string;
  language_code: string;
  recognition_method: string;
  word_count: number;
  was_edited: number;
  score: number | null;
  rating_label: string | null;
  criteria_scores_json: string;
  evaluation_status: 'pending' | 'evaluated' | 'needs_revision';
  evaluated_at: string | null;
  feedback_text: string | null;
  allow_resubmit?: number;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  related_entity_type: string | null;
  related_entity_id: number | null;
  is_read: number;
  created_at: string;
}
