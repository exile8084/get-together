import { useEffect, useMemo } from 'react';
import { ChevronRight, UserRound, X } from 'lucide-react';
import { getAvatarUrl } from '../api';
import type { Gathering, Me, Member } from '../types';

/** `YYYY-MM-DD` → `M월 D일` (형식이 다르면 빈 문자열) */
function formatBirthday(birthday: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(birthday);
  return m ? `${Number(m[1])}월 ${Number(m[2])}일` : '';
}

interface MemberListModalProps {
  me: Me;
  members: Member[];
  gatherings: Gathering[];
  onClose: () => void;
  onSelectMember: (name: string) => void;
}

export default function MemberListModal({ me, members, gatherings, onClose, onSelectMember }: MemberListModalProps) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    [members],
  );

  const attendCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of gatherings) {
      for (const name of g.attendees) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return counts;
  }, [gatherings]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-list-title"
    >
      <div className="animate-sheet-in flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-paper shadow-xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3.5 sm:px-6">
          <h2 id="member-list-title" className="flex items-baseline gap-2 text-lg font-bold text-ink">
            멤버 명단
            <span className="text-xs font-medium text-stone-400">{activeMembers.length}명</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="-mr-1 flex size-9 shrink-0 items-center justify-center rounded-full text-stone-500 transition hover:bg-stone-100"
            aria-label="닫기"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="scrollbar-thin flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
          <p className="mb-3 text-xs text-stone-400">멤버를 누르면 참석한 모임만 모아 볼 수 있어요.</p>
          <ul className="space-y-2.5">
            {activeMembers.map((member) => (
              <li key={member.id}>
                <button
                  type="button"
                  onClick={() => onSelectMember(member.name)}
                  className="flex w-full min-w-0 items-center gap-3 rounded-2xl border border-stone-200/80 bg-white p-3 text-left transition hover:border-accent-300 sm:px-4"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-100 text-accent-600">
                    {member.avatarId ? (
                      <img
                        src={getAvatarUrl(member.avatarId)}
                        alt=""
                        loading="lazy"
                        className="size-10 rounded-full object-cover"
                      />
                    ) : (
                      <UserRound className="size-5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="min-w-0 truncate font-bold text-ink">{member.name}</span>
                      {member.nickname && (
                        <span className="min-w-0 shrink-[2] truncate text-sm text-stone-500">({member.nickname})</span>
                      )}
                      {member.id === me.id && (
                        <span className="shrink-0 rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-white">
                          나
                        </span>
                      )}
                      {member.isAdmin && (
                        <span className="shrink-0 rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-semibold text-accent-600">
                          관리자
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-stone-500">
                      모임 {attendCounts.get(member.name) ?? 0}회 참석
                      {formatBirthday(member.birthday) && ` · ${formatBirthday(member.birthday)} 생일`}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-stone-400" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
