// API 응답 및 도메인 타입 (public/api/index.php · dev-server.mjs 응답 구조와 동일)

export interface Member {
  id: number;
  name: string;
  isAdmin: boolean;
  isActive: boolean;
}

export interface Me {
  id: number;
  name: string;
  isAdmin: boolean;
}

export interface Photo {
  id: string;
  gatheringId: number;
  originalName: string;
  mimeType: string;
  fileSize: number;
  hasThumb: boolean;
  width: number;
  height: number;
  caption: string;
  uploadedByName: string;
  createdAt: string;
}

export interface Gathering {
  id: number;
  /** `YYYY-MM-DD` 또는 `YYYY-MM-DDTHH:MM` */
  metAt: string;
  place: string;
  title: string;
  memo: string;
  attendees: string[];
  menus: string[];
  createdByName: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
  photos: Photo[];
}

export type FeedbackStatus = 'open' | 'in_progress' | 'done' | 'needs_review' | 'rejected';

export interface Feedback {
  id: number;
  title: string;
  content: string;
  status: FeedbackStatus;
  aiNote: string;
  commitSha: string;
  createdBy: number;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type SessionData =
  | {
      ok: true;
      authenticated: false;
      appTitle: string;
    }
  | {
      ok: true;
      authenticated: true;
      appTitle: string;
      me: Me;
      members: Member[];
      hasGeminiKey: boolean;
    };

export type AuthenticatedSession = Extract<SessionData, { authenticated: true }>;

export type ChatMessage = { role: 'user' | 'model'; text: string };

export interface GatheringInput {
  metAt: string;
  place: string;
  title: string;
  memo: string;
  attendees: string[];
  menus: string[];
}

export interface MemberUpdateInput {
  id: number;
  name?: string;
  password?: string;
  isAdmin?: boolean;
  isActive?: boolean;
}
