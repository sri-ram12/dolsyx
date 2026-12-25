"use client";

import React, { useEffect, useState } from "react";
import { X, EyeOff, Lock, Edit3, Trash2, CheckCircle2 } from "lucide-react";
import { API_URL } from "@/context/auth-context";

interface ViewPollVotesModalProps {
  open: boolean;
  onClose: () => void;
  poll: any;
  currentUserId: string;
  token?: string | null;
  onEditQuestion: (pollId: string, question: string) => Promise<void>;
  onClosePoll: (pollId: string) => Promise<void>;
  onDeletePoll: (pollId: string, scope: "EVERYONE" | "ME") => Promise<void>;
}

export default function ViewPollVotesModal({
  open,
  onClose,
  poll,
  currentUserId,
  token,
  onEditQuestion,
  onClosePoll,
  onDeletePoll,
}: ViewPollVotesModalProps) {
  const [livePoll, setLivePoll] = useState<any>(poll);
  const [editing, setEditing] = useState(false);
  const [draftQuestion, setDraftQuestion] = useState(poll?.question || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLivePoll(poll);
    setDraftQuestion(poll?.question || "");
    setEditing(false);
    setError(null);
  }, [poll]);

  useEffect(() => {
    const pid = poll?.pollId || poll?.id;
    if (!open || !token || !pid) return;
    fetch(`${API_URL}/api/polls/${pid}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.poll) setLivePoll(d.poll);
      })
      .catch(() => {});
  }, [open, token, poll?.pollId, poll?.id]);

  const activePoll = livePoll || poll;
  if (!open || !activePoll) return null;

  const isCreator = activePoll.creatorId === currentUserId;
  const status = String(activePoll.status || "OPEN").toUpperCase();
  const isOpen = status === "OPEN";
  const canEdit = isCreator && Boolean(activePoll.canEditQuestion);
  const isAnonymous = Boolean(activePoll.hideVoterIdentities);
  const options: any[] = Array.isArray(activePoll.options) ? activePoll.options : [];
  const pollId = activePoll.pollId || activePoll.id;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--theme-border-color)]">
          <div>
            <h3 className="font-bold text-base text-[var(--theme-text-primary)]">Poll Results</h3>
            <p className="text-xs text-[var(--theme-text-secondary)]">
              {activePoll.totalParticipants ?? 0} participant{(activePoll.totalParticipants ?? 0) === 1 ? "" : "s"} • {status}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--theme-bg-sidebar-item-hover)] text-[var(--theme-text-secondary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 text-xs text-rose-400">{error}</div>
          )}

          {editing ? (
            <div className="space-y-2">
              <input
                type="text"
                maxLength={255}
                value={draftQuestion}
                onChange={(e) => setDraftQuestion(e.target.value)}
                className="w-full rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] px-3 py-2 text-sm text-[var(--theme-text-primary)]"
              />
              <div className="flex gap-2">
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await onEditQuestion(pollId, draftQuestion.trim());
                      setEditing(false);
                    } catch (e: any) {
                      setError(e?.message || "Failed to edit question");
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#00A884] text-white text-xs font-bold cursor-pointer"
                >
                  Save
                </button>
                <button
                  onClick={() => setEditing(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--theme-border-color)] text-xs text-[var(--theme-text-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div>
              <h4 className="font-bold text-base text-[var(--theme-text-primary)]">{activePoll.question}</h4>
              {activePoll.creatorName && (
                <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                  Created by {activePoll.creatorName}
                </p>
              )}
              {activePoll.expiresAt && (
                <p className="text-xs text-[var(--theme-text-secondary)] mt-0.5">
                  Closes: {new Date(activePoll.expiresAt).toLocaleString()}
                </p>
              )}
            </div>
          )}

          {isAnonymous && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-[var(--theme-accent)]/10 text-xs text-[var(--theme-text-primary)]">
              <EyeOff className="w-4 h-4 text-[var(--theme-accent)] shrink-0" />
              <span>Anonymous poll — individual voter identities are hidden.</span>
            </div>
          )}

          <div className="space-y-3">
            {options.map((opt: any) => {
              const voters: any[] = isAnonymous ? [] : Array.isArray(opt.voters) ? opt.voters : [];
              const count = opt.voteCount ?? voters.length ?? 0;
              const pct = opt.percentage ?? 0;
              return (
                <div
                  key={opt.id}
                  className="p-3.5 rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[var(--theme-text-primary)]">
                      {opt.text ?? opt.optionText}
                    </span>
                    <span className="text-xs font-bold text-[#00A884]">
                      {count} votes ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#00A884] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {!isAnonymous && voters.length > 0 && (
                    <div className="pt-1 space-y-1.5">
                      {voters.map((v: any) => (
                        <div key={v.id} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-[#00A884]/20 text-[#00A884] font-bold flex items-center justify-center overflow-hidden">
                              {v.avatarUrl ? (
                                <img src={v.avatarUrl} alt={v.username} className="w-full h-full object-cover" />
                              ) : (
                                (v.username?.[0] || "U").toUpperCase()
                              )}
                            </div>
                            <span className="text-[var(--theme-text-primary)]">{v.username}</span>
                          </div>
                          {v.votedAt && (
                            <span className="text-[11px] text-[var(--theme-text-secondary)]">
                              {new Date(v.votedAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Management Footer */}
        <div className="px-5 py-3 bg-[var(--theme-bg-chat)] border-t border-[var(--theme-border-color)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {canEdit && !editing && (
              <button
                disabled={busy}
                onClick={() => setEditing(true)}
                className="px-3 py-1.5 rounded-lg border border-[var(--theme-border-color)] text-xs font-semibold text-[var(--theme-text-primary)] flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Question</span>
              </button>
            )}
            {isCreator && isOpen && (
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onClosePoll(pollId);
                  } catch (e: any) {
                    setError(e?.message || "Failed to close poll");
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-xs font-semibold text-amber-400 flex items-center gap-1 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Close Poll</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onDeletePoll(pollId, "ME");
                  onClose();
                } finally {
                  setBusy(false);
                }
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs text-[var(--theme-text-secondary)] hover:bg-white/5 cursor-pointer"
            >
              Delete for me
            </button>
            {isCreator && (
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onDeletePoll(pollId, "EVERYONE");
                    onClose();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600/20 text-rose-400 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Poll</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
