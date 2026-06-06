export interface Chapter {
  time: string;
  title: string;
}

export interface Lecture {
  id: number;
  title: string;
  source_type: string; // 'youtube' | 'file' | 'sample'
  source_path: string;
  duration: string;
  chapters: string; // JSON string representing Chapter[]
  created_at: string;
}

export interface ChatMessage {
  id: number;
  lecture_id: number;
  role: 'user' | 'assistant';
  message: string;
  created_at: string;
}

export interface TranscriptSegment {
  time: string;
  seconds: number;
  text: string;
  matchScore?: number;
}

export interface SQLResult {
  columns: string[];
  rows: any[];
  message?: string;
  affectedRows?: number;
  error?: string;
} 
