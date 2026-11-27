export type UserRole = 'admin' | 'student';
export type AccountStatus = 'active' | 'inactive';
export type QuestionDifficulty = 'Easy' | 'Intermediate' | 'Advanced';
export type QuestionStatus = 'active' | 'inactive' | 'archived';
export type AssignmentMode = 'random' | 'manual';
export type EvaluationStatus = 'pending' | 'evaluated' | 'needs_revision';

export interface EvaluationCriterion {
  key: string;
  label: string;
  description: string;
  maxScore: number;
}

export interface AuthenticatedUser {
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

export interface SystemSettings {
  question_assignment_mode: AssignmentMode;
  default_prep_seconds: number;
  allow_transcript_edit_before_submit: boolean;
  evaluation_criteria: EvaluationCriterion[];
}
