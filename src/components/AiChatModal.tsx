import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { KeyRound, RotateCcw, Send, Settings, X } from 'lucide-react';
import { ApiError, sendAiChat } from '../api';
import { PHRASES } from '../phrases';
import type { ChatMessage } from '../types';
import AiIcon from './AiIcon';
import { ReportIssueButton } from './IssueReportModal';

interface AiChatModalProps {
  hasGeminiKey: boolean;
  isAdmin: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onError: (error: unknown) => void;
  /** 헤더의 오류 신고 버튼을 눌렀을 때 */
  onReportIssue: (targetName: string) => void;
}

// 서버 검증 한도와 동일
const MAX_MESSAGES = 20;
const MAX_TEXT_LEN = 2000;

const SUGGESTIONS = PHRASES.aiChat.suggestions;

/**
 * 서버로 보낼 대화 기록을 한도에 맞게 줄인다.
 * 질문·답변이 번갈아 쌓이고 마지막이 질문이므로, 홀수 개로 잘라야 사용자 메시지부터 시작한다.
 */
function toRequestHistory(messages: ChatMessage[]): ChatMessage[] {
  return messages.slice(-(MAX_MESSAGES - 1)).map((m) => ({
    role: m.role,
    text: Array.from(m.text).slice(0, MAX_TEXT_LEN).join(''),
  }));
}

export default function AiChatModal({ hasGeminiKey, isAdmin, onClose, onOpenSettings, onError, onReportIssue }: AiChatModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  // 응답 대기 중인 요청 번호. 대화 초기화·창 닫기 후 도착한 응답은 버린다.
  const pendingRef = useRef<number | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    return () => {
      pendingRef.current = null;
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && messages.length > 0) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  async function send(text: string) {
    const question = text.trim();
    if (question === '' || pendingRef.current !== null) return;
    requestSeq.current += 1;
    const requestId = requestSeq.current;
    pendingRef.current = requestId;

    const previous = messages;
    const next: ChatMessage[] = [...previous, { role: 'user', text: question }];
    setMessages(next);
    setDraft('');
    setError('');
    setLoading(true);
    try {
      const reply = await sendAiChat(toRequestHistory(next));
      if (pendingRef.current !== requestId) return;
      setMessages([...next, { role: 'model', text: reply }]);
    } catch (err) {
      if (pendingRef.current !== requestId) return;
      // 실패한 질문은 대화에서 빼고 입력창에 되돌려 다시 보낼 수 있게 한다.
      setMessages(previous);
      setDraft((current) => (current === '' ? question : current));
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onError(err);
      else setError(err instanceof Error ? err.message : PHRASES.aiChat.replyFailed);
    } finally {
      if (pendingRef.current === requestId) {
        pendingRef.current = null;
        setLoading(false);
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return;
    // 한글 IME 조합 중의 Enter는 조합 확정용이므로 전송하지 않는다.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    void send(draft);
  }

  function handleReset() {
    pendingRef.current = null;
    setMessages([]);
    setDraft('');
    setError('');
    setLoading(false);
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-chat-title"
    >
      <div className="animate-sheet-in flex h-[94dvh] max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:h-[42rem] sm:rounded-3xl">
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="ai-chat-title" className="flex min-w-0 items-center gap-2 text-lg font-bold text-ink">
            <AiIcon className="size-6 shrink-0 text-accent-500" />
            <span className="truncate">{PHRASES.aiChat.title}</span>
          </h2>
          <div className="flex shrink-0 items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-stone-500 transition hover:bg-stone-100"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                {PHRASES.aiChat.reset}
              </button>
            )}
            <ReportIssueButton onClick={() => onReportIssue(PHRASES.aiChat.title)} />
            <button
              type="button"
              onClick={onClose}
              className="-mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100"
              aria-label={PHRASES.common.close}
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {!hasGeminiKey ? (
          <div className="scrollbar-thin flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center">
            <div className="my-auto flex flex-col items-center">
              <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-accent-100 text-accent-600">
                <KeyRound className="size-8" aria-hidden="true" />
              </div>
              <p className="text-lg font-bold text-ink">{PHRASES.aiChat.notReadyTitle}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-500">
                {isAdmin ? PHRASES.aiChat.notReadyAdmin : PHRASES.aiChat.notReadyMember}
              </p>
              {isAdmin && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-600"
                >
                  <Settings className="size-4" aria-hidden="true" />
                  {PHRASES.aiChat.openSettings}
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div
              ref={scrollRef}
              className="scrollbar-thin min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 sm:px-6"
              aria-live="polite"
            >
              {messages.length === 0 ? (
                <div className="flex flex-col items-center py-4 text-center">
                  <div className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-accent-100 text-accent-600">
                    <AiIcon className="size-9" />
                  </div>
                  <p className="text-lg font-bold text-ink">{PHRASES.aiChat.greeting}</p>
                  <p className="mt-1.5 text-sm text-stone-500">{PHRASES.aiChat.greetingDescription}</p>
                  <div className="mt-5 flex w-full max-w-md flex-col gap-2">
                    {SUGGESTIONS.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => void send(suggestion)}
                        className="w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-left text-sm font-medium text-stone-700 transition hover:border-accent-300 hover:text-accent-600"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <ul className="space-y-3">
                  {messages.map((message, index) => (
                    <li key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] min-w-0 rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap ${
                          message.role === 'user'
                            ? 'rounded-br-md bg-accent-500 text-white'
                            : 'rounded-bl-md border border-stone-200/80 bg-white text-stone-700 shadow-sm'
                        }`}
                      >
                        {message.text}
                      </div>
                    </li>
                  ))}
                  {loading && (
                    <li className="flex justify-start">
                      <div
                        className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-stone-200/80 bg-white px-4 py-3.5 shadow-sm"
                        role="status"
                        aria-label={PHRASES.aiChat.typing}
                      >
                        {[0, 150, 300].map((delay) => (
                          <span
                            key={delay}
                            className="size-2 animate-bounce rounded-full bg-accent-400"
                            style={{ animationDelay: `${delay}ms` }}
                          />
                        ))}
                      </div>
                    </li>
                  )}
                </ul>
              )}
            </div>

            <div className="border-t border-stone-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
              {error && (
                <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600" role="alert">
                  {error}
                </p>
              )}
              <form onSubmit={handleSubmit} className="flex min-w-0 items-end gap-2">
                <textarea
                  rows={2}
                  maxLength={MAX_TEXT_LEN}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={PHRASES.aiChat.inputPlaceholder}
                  aria-label={PHRASES.aiChat.inputLabel}
                  className="max-h-32 w-full min-w-0 flex-1 resize-none rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-base leading-snug text-ink outline-none transition placeholder:text-stone-400 focus:border-accent-400 focus:ring-4 focus:ring-accent-100"
                />
                <button
                  type="submit"
                  disabled={loading || draft.trim() === ''}
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-500 text-white shadow-sm transition hover:bg-accent-600 disabled:opacity-60"
                  aria-label={PHRASES.aiChat.send}
                >
                  <Send className="size-5" aria-hidden="true" />
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
