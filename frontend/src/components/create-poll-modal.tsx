"use client";

import React, { useState } from "react";
import { X, Plus, Trash2, ArrowUp, ArrowDown, BarChart3 } from "lucide-react";

interface CreatePollModalProps {
  open: boolean;
  onClose: () => void;
  onCreatePoll: (payload: {
    question: string;
    options: string[];
    allowMultipleAnswers: boolean;
    hideVoterIdentities: boolean;
    allowAddingOptions: boolean;
    expiresAt: string | null;
  }) => Promise<void>;
}

export default function CreatePollModal({ open, onClose, onCreatePoll }: CreatePollModalProps) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [allowMultipleAnswers, setAllowMultipleAnswers] = useState(true);
  const [hideVoterIdentities, setHideVoterIdentities] = useState(false);
  const [allowAddingOptions, setAllowAddingOptions] = useState(false);
  const [closingAt, setClosingAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const moveOption = (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= options.length) return;
    const copy = [...options];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    setOptions(copy);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanQ = question.trim();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);

    if (!cleanQ) {
      setError("Poll question is required.");
      return;
    }
    if (cleanQ.length > 255) {
      setError("Poll question cannot exceed 255 characters.");
      return;
    }
    if (cleanOpts.length < 2) {
      setError("Please add at least 2 options.");
      return;
    }
    if (cleanOpts.length > 12) {
      setError("Maximum 12 options allowed.");
      return;
    }

    let isoExpiry: string | null = null;
    if (closingAt) {
      const dt = new Date(closingAt);
      if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
        setError("Closing date must be in the future.");
        return;
      }
      isoExpiry = dt.toISOString();
    }

    setSubmitting(true);
    try {
      await onCreatePoll({
        question: cleanQ,
        options: cleanOpts,
        allowMultipleAnswers,
        hideVoterIdentities,
        allowAddingOptions,
        expiresAt: isoExpiry,
      });
      setQuestion("");
      setOptions(["", ""]);
      setClosingAt("");
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to create poll");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--theme-border-color)]">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#00A884]" />
            <h3 className="font-bold text-base text-[var(--theme-text-primary)]">Create Poll</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--theme-bg-sidebar-item-hover)] text-[var(--theme-text-secondary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-400 font-medium">
              {error}
            </div>
          )}

          <div>
            <div className="flex justify-between text-xs text-[var(--theme-text-secondary)] mb-1">
              <span className="font-semibold">Question</span>
              <span>{question.length}/255</span>
            </div>
            <textarea
              rows={2}
              maxLength={255}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a question..."
              className="w-full rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] px-3 py-2.5 text-sm text-[var(--theme-text-primary)] focus:outline-none focus:border-[#00A884]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs text-[var(--theme-text-secondary)]">
              <span className="font-semibold">Options</span>
              <span>{options.length}/12</span>
            </div>

            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <div className="flex flex-col">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveOption(idx, -1)}
                    className="p-0.5 text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] disabled:opacity-30 cursor-pointer"
                    title="Move up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === options.length - 1}
                    onClick={() => moveOption(idx, 1)}
                    className="p-0.5 text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] disabled:opacity-30 cursor-pointer"
                    title="Move down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  maxLength={100}
                  value={opt}
                  onChange={(e) => {
                    const copy = [...options];
                    copy[idx] = e.target.value;
                    setOptions(copy);
                  }}
                  placeholder={`Option ${idx + 1}`}
                  className="flex-1 rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] px-3 py-2 text-sm text-[var(--theme-text-primary)] focus:outline-none focus:border-[#00A884]"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                    className="p-2 text-rose-400 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}

            {options.length < 12 && (
              <button
                type="button"
                onClick={() => setOptions([...options, ""])}
                className="w-full py-2 rounded-xl border border-dashed border-[var(--theme-border-color)] text-xs font-semibold text-[#00A884] hover:bg-[#00A884]/10 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Option ({options.length}/12)</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[var(--theme-border-color)]">
            <label className="flex items-center justify-between text-sm text-[var(--theme-text-primary)] cursor-pointer">
              <span>Allow multiple answers</span>
              <input
                type="checkbox"
                checked={allowMultipleAnswers}
                onChange={(e) => setAllowMultipleAnswers(e.target.checked)}
                className="accent-[#00A884] w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-[var(--theme-text-primary)] cursor-pointer">
              <span>Hide voter identities in results</span>
              <input
                type="checkbox"
                checked={hideVoterIdentities}
                onChange={(e) => setHideVoterIdentities(e.target.checked)}
                className="accent-[#00A884] w-4 h-4"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-[var(--theme-text-primary)] cursor-pointer">
              <span>Allow participants to add options</span>
              <input
                type="checkbox"
                checked={allowAddingOptions}
                onChange={(e) => setAllowAddingOptions(e.target.checked)}
                className="accent-[#00A884] w-4 h-4"
              />
            </label>
            <div>
              <label className="block text-xs font-semibold text-[var(--theme-text-secondary)] mb-1">
                Optional closing date &amp; time
              </label>
              <input
                type="datetime-local"
                value={closingAt}
                onChange={(e) => setClosingAt(e.target.value)}
                className="w-full rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] px-3 py-2 text-xs text-[var(--theme-text-primary)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-[#00A884] hover:bg-[#019675] text-white font-bold text-sm transition cursor-pointer disabled:opacity-50"
          >
            {submitting ? "Creating Poll..." : "Create Poll"}
          </button>
        </form>
      </div>
    </div>
  );
}
