// api/index.php?action=... 호출 래퍼
// 상대 경로를 사용해 웹 루트(/)와 하위 폴더(/get-together/) 배포 모두 호환한다.
import { createAvatarBlob, createOptimizedThumb } from './imageUtils';
import { PHRASES } from './phrases';
import type {
  ChatMessage,
  DesiredDates,
  Feedback,
  FeedbackStatus,
  Gathering,
  GatheringComment,
  GatheringInput,
  Member,
  MemberUpdateInput,
  Photo,
  SessionData,
} from './types';

const API_BASE = './api/index.php';

/** 원본 사진 최대 용량 (서버 MAX_ORIGINAL_BYTES와 동일) */
export const MAX_ORIGINAL_BYTES = 26214400;
/** 썸네일 최대 용량 (서버 MAX_THUMB_BYTES와 동일) */
const MAX_THUMB_BYTES = 2097152;

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function actionUrl(action: string, params: Record<string, string> = {}): string {
  const search = new URLSearchParams({ action, ...params });
  return `${API_BASE}?${search.toString()}`;
}

async function parseResponse<T>(res: Response): Promise<T> {
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : PHRASES.api.requestFailed(res.status);
    throw new ApiError(res.status, message);
  }
  if (data === null) throw new ApiError(res.status, PHRASES.api.invalidResponse);
  return data as T;
}

async function request<T>(action: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(actionUrl(action), {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, PHRASES.api.networkError);
  }
  return parseResponse<T>(res);
}

// ---------------------------------------------------------------------------
// 세션
// ---------------------------------------------------------------------------

export function getSession(): Promise<SessionData> {
  return request<SessionData>('session');
}

export function login(password: string): Promise<SessionData> {
  return request<SessionData>('login', { password });
}

export async function logout(): Promise<void> {
  await request<{ ok: true }>('logout', {});
}

// ---------------------------------------------------------------------------
// 모임
// ---------------------------------------------------------------------------

export async function getGatherings(): Promise<Gathering[]> {
  const data = await request<{ ok: true; gatherings: Gathering[] }>('gatherings');
  return data.gatherings;
}

export async function createGathering(input: GatheringInput): Promise<Gathering> {
  const data = await request<{ ok: true; gathering: Gathering }>('create_gathering', input);
  return data.gathering;
}

export async function updateGathering(id: number, input: GatheringInput): Promise<Gathering> {
  const data = await request<{ ok: true; gathering: Gathering }>('update_gathering', { id, ...input });
  return data.gathering;
}

export async function deleteGathering(id: number): Promise<void> {
  await request<{ ok: true }>('delete_gathering', { id });
}

/** 장소 별점을 저장한다. `rating`이 null이면 내 별점을 삭제한다. */
export async function ratePlace(placeId: number, rating: number | null): Promise<Gathering> {
  const data = await request<{ ok: true; gathering: Gathering }>('rate_place', { placeId, rating });
  return data.gathering;
}

/** 모임 커멘트를 등록한다. (1~500자) */
export async function createComment(gatheringId: number, content: string): Promise<GatheringComment> {
  const data = await request<{ ok: true; comment: GatheringComment }>('create_comment', { gatheringId, content });
  return data.comment;
}

/** 모임 커멘트를 삭제한다. (작성자 본인 또는 관리자) */
export async function deleteComment(id: number): Promise<void> {
  await request<{ ok: true }>('delete_comment', { id });
}

/** 내 다음 모임 희망일(`YYYY-MM-DD` 목록)을 저장하고 전체 희망일 목록을 돌려준다. 빈 배열이면 등록을 해제한다. */
export async function updateMyDesiredDates(dates: string[]): Promise<DesiredDates[]> {
  const data = await request<{ ok: true; desiredDates: DesiredDates[] }>('update_my_desired_dates', { dates });
  return data.desiredDates;
}

// ---------------------------------------------------------------------------
// 사진
// ---------------------------------------------------------------------------

/**
 * 사진 한 장을 업로드한다.
 * 원본 파일은 그대로 전송하고, 브라우저에서 만든 최적화 썸네일을 함께 전송한다.
 * (썸네일 생성에 실패하면 원본만 전송하며, 서버는 표시 시 원본으로 대체한다.)
 */
export async function uploadPhoto(
  gatheringId: number,
  file: File,
  onProgress?: (ratio: number) => void,
): Promise<Photo> {
  if (file.size > MAX_ORIGINAL_BYTES) {
    throw new ApiError(413, PHRASES.api.fileTooLarge(file.name));
  }
  const { thumbBlob, width, height } = await createOptimizedThumb(file);

  const form = new FormData();
  form.append('gatheringId', String(gatheringId));
  form.append('caption', '');
  form.append('width', String(width));
  form.append('height', String(height));
  form.append('original', file, file.name);
  if (thumbBlob && thumbBlob.size <= MAX_THUMB_BYTES) {
    form.append('thumb', thumbBlob, 'thumb.jpg');
  }

  return new Promise<Photo>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', actionUrl('upload_photo'));
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) {
        onProgress(Math.min(1, event.loaded / event.total));
      }
    };
    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && data && typeof data === 'object' && 'photo' in data) {
        onProgress?.(1);
        resolve((data as { photo: Photo }).photo);
        return;
      }
      const message =
        data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
          ? data.error
          : xhr.status === 413
            ? PHRASES.api.uploadTooLarge
            : PHRASES.api.photoUploadFailed(xhr.status);
      reject(new ApiError(xhr.status, message));
    };
    xhr.onerror = () => reject(new ApiError(0, PHRASES.api.photoUploadNetworkError));
    xhr.onabort = () => reject(new ApiError(0, PHRASES.api.photoUploadAborted));
    xhr.send(form);
  });
}

export async function deletePhoto(id: string): Promise<void> {
  await request<{ ok: true }>('delete_photo', { id });
}

export function getPhotoUrl(id: string, variant: 'thumb' | 'original', download?: boolean): string {
  const params: Record<string, string> = { id, variant };
  if (download) params.download = '1';
  return actionUrl('photo', params);
}

// ---------------------------------------------------------------------------
// 개선 요청
// ---------------------------------------------------------------------------

export async function getFeedbacks(): Promise<Feedback[]> {
  const data = await request<{ ok: true; feedbacks: Feedback[] }>('feedbacks');
  return data.feedbacks;
}

export async function createFeedback(title: string, content: string): Promise<Feedback> {
  const data = await request<{ ok: true; feedback: Feedback }>('create_feedback', { title, content });
  return data.feedback;
}

export async function deleteFeedback(id: number): Promise<void> {
  await request<{ ok: true }>('delete_feedback', { id });
}

/** 관리자 전용. `aiNote`·`commitSha`를 생략하면 기존 값을 유지한다. */
export async function updateFeedbackStatus(
  id: number,
  status: FeedbackStatus,
  options: { aiNote?: string; commitSha?: string } = {},
): Promise<Feedback> {
  const data = await request<{ ok: true; feedback: Feedback }>('update_feedback_status', { id, status, ...options });
  return data.feedback;
}

// ---------------------------------------------------------------------------
// AI 채팅
// ---------------------------------------------------------------------------

/** 관리자 전용. 빈 문자열을 보내면 연동을 해제한다. 저장 후의 `hasGeminiKey`를 반환한다. */
export async function updateGeminiKey(apiKey: string): Promise<boolean> {
  const data = await request<{ ok: true; hasGeminiKey: boolean }>('update_gemini_key', { apiKey });
  return data.hasGeminiKey;
}

export async function sendAiChat(messages: ChatMessage[]): Promise<string> {
  const data = await request<{ ok: true; reply: string }>('ai_chat', { messages });
  return data.reply;
}

// ---------------------------------------------------------------------------
// 계정 / 관리자
// ---------------------------------------------------------------------------

export async function changeMyPassword(currentPassword: string, newPassword: string): Promise<void> {
  await request<{ ok: true }>('change_my_password', { currentPassword, newPassword });
}

/** 본인 닉네임·생일 변경. 생일은 `YYYY-MM-DD` 또는 빈 문자열. */
export async function updateMyProfile(nickname: string, birthday: string): Promise<Member> {
  const data = await request<{ ok: true; member: Member }>('update_my_profile', { nickname, birthday });
  return data.member;
}

/** 본인 프로필 사진 업로드. 브라우저에서 정사각형으로 잘라 축소한 뒤 전송하고 새 `avatarId`를 반환한다. */
export async function uploadMyAvatar(file: File): Promise<string> {
  const blob = await createAvatarBlob(file);
  if (blob.size > MAX_THUMB_BYTES) {
    throw new ApiError(413, PHRASES.api.avatarTooLarge);
  }
  const form = new FormData();
  form.append('avatar', blob, blob === file ? file.name : 'avatar.jpg');
  let res: Response;
  try {
    res = await fetch(actionUrl('upload_my_avatar'), {
      method: 'POST',
      credentials: 'same-origin',
      body: form,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, PHRASES.api.avatarUploadNetworkError);
  }
  const data = await parseResponse<{ ok: true; avatarId: string }>(res);
  return data.avatarId;
}

export async function deleteMyAvatar(): Promise<void> {
  await request<{ ok: true }>('delete_my_avatar', {});
}

export function getAvatarUrl(avatarId: string): string {
  return actionUrl('avatar', { id: avatarId });
}

export async function updateAppTitle(appTitle: string): Promise<string> {
  const data = await request<{ ok: true; appTitle: string }>('update_app_title', { appTitle });
  return data.appTitle;
}

export async function createMember(name: string, password: string, isAdmin: boolean): Promise<Member> {
  const data = await request<{ ok: true; member: Member }>('create_member', { name, password, isAdmin });
  return data.member;
}

export async function updateMember(input: MemberUpdateInput): Promise<Member> {
  const data = await request<{ ok: true; member: Member }>('update_member', input);
  return data.member;
}

export async function deleteMember(id: number): Promise<void> {
  await request<{ ok: true }>('delete_member', { id });
}
