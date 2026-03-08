export type TabKey = "home" | "plan" | "focus" | "progress" | "parent";

export interface UserProfile {
  id: string;
  student_name: string;
  grade_level: string;
  parent_name?: string;
  points: number;
  streak: number;
  focus_minutes_total: number;
  badges: string[];
  created_at: string;
}

export interface Subject {
  id: string;
  user_id: string;
  name: string;
  exam_date: string;
  color: string;
  created_at: string;
}

export interface Chapter {
  id: string;
  user_id: string;
  subject_id: string;
  title: string;
  total_units: number;
  completed_units: number;
  difficulty_level: number;
  created_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  subject_id: string;
  chapter_id: string;
  title: string;
  planned_date: string;
  estimated_minutes: number;
  task_type: "study" | "revision";
  status: "pending" | "completed";
  revision_stage: number;
  created_at: string;
  completed_at?: string;
  subject_name?: string;
}

export interface Habit {
  id: string;
  user_id: string;
  title: string;
  completed_dates: string[];
  created_at: string;
}

export interface Progress {
  overall: {
    total_tasks: number;
    completed_tasks: number;
    completion_rate: number;
  };
  subject_stats: Array<{
    subject_id: string;
    subject_name: string;
    completion_rate: number;
    done_tasks: number;
    total_tasks: number;
  }>;
  chapter_progress: Array<{
    chapter_id: string;
    chapter_title: string;
    subject_id: string;
    completed_units: number;
    total_units: number;
    difficulty_level: number;
  }>;
  weak_subjects: string[];
}

export interface ParentDashboard {
  student_name: string;
  grade_level: string;
  streak: number;
  points: number;
  overall_completion_rate: number;
  weak_subjects: string[];
  habits_completed_today: number;
  total_habits: number;
}

export interface MonthlyProgress {
  month: string;
  weekly_breakdown: Array<{
    label: string;
    tasks_completed: number;
    focus_minutes: number;
  }>;
}

export interface Rewards {
  points: number;
  streak: number;
  badges: string[];
  focus_minutes_total: number;
}