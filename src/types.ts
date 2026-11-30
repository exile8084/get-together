// API 응답 및 도메인 타입 (public/api/index.php · dev-server.mjs 응답 구조와 동일)

export interface Member {
  id: number;
  name: string;
  isAdmin: boolean;
  isActive: boolean;
  nickname: string;
  /** `YYYY-MM-DD` 또는 빈 문자열 */
  birthday: string;
  /** 프로필 사진 ID (`<32자 hex>.<확장자>`, 없으면 빈 문자열) */
  avatarId: string;
}

export interface Me {
  id: number;
  name: string;
  isAdmin: boolean;
  nickname: string;
  /** `YYYY-MM-DD` 또는 빈 문자열 */
  birthday: string;
  /** 프로필 사진 ID (`<32자 hex>.<확장자>`, 없으면 빈 문자열) */
  avatarId: string;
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

export interface PlaceRating {
  memberId: number;
  memberName: string;
  /** 0.5~5.0 (0.5 단위) */
  rating: number;
}

export interface GatheringPlace {
  id: number;
  name: string;
  /** 평균 별점 (소수 둘째 자리 반올림, 평가가 없으면 null) */
  averageRating: number | null;
  ratingCount: number;
  /** 현재 로그인 멤버의 별점 (없으면 null) */
  myRating: number | null;
  ratings: PlaceRating[];
}

export interface GatheringPlaceInput {
  /** 기존 장소 id (새 장소는 생략) */
  id?: number;
  name: string;
}

export interface Gathering {
  id: number;
  /** `YYYY-MM-DD` 또는 `YYYY-MM-DDTHH:MM` */
  metAt: string;
  /** 헤어진 시간 `HH:MM` 또는 빈 문자열 */
  endedAt: string;
  /** 첫 번째 장소명 (하위 호환) */
  place: string;
  places: GatheringPlace[];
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

export type FeedbackStatus = 'open' | 'reviewing' | 'in_progress' | 'done' | 'needs_review' | 'rejected';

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
      /** 관리자에게만 '검토 필요' 개선 요청 수를 제공 (일반 멤버는 0) */
      needsReviewCount: number;
      /** 다음 모임 예정 정보 (설정되지 않았으면 null) */
      nextGathering: NextGathering | null;
    };

export interface NextGathering {
  /** `YYYY-MM-DD` 또는 `YYYY-MM-DDTHH:MM` */
  scheduledAt: string;
  place: string;
  memo: string;
  updatedByName: string;
  updatedAt: string;
}

export interface NextGatheringInput {
  /** `YYYY-MM-DD` 또는 `YYYY-MM-DDTHH:MM` (빈 문자열이면 예정일 해제) */
  scheduledAt: string;
  place: string;
  memo: string;
}

export type AuthenticatedSession = Extract<SessionData, { authenticated: true }>;

export type ChatMessage = { role: 'user' | 'model'; text: string };

export interface GatheringInput {
  metAt: string;
  /** 헤어진 시간 `HH:MM` 또는 빈 문자열 */
  endedAt: string;
  /** 첫 번째 장소명 */
  place: string;
  places: GatheringPlaceInput[];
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
