"use client";

import React, { useEffect, useState } from "react";
import { X, MapPin, Navigation, Radio, UserCheck, Loader2, RefreshCw } from "lucide-react";

interface LocationShareModalProps {
  open: boolean;
  onClose: () => void;
  onSendCurrent: (coords: { latitude: number; longitude: number; accuracy: number; title?: string }) => Promise<void>;
  onStartLive: (params: {
    latitude: number;
    longitude: number;
    accuracy: number;
    speed?: number | null;
    heading?: number | null;
    durationMinutes: number;
    caption?: string;
  }) => Promise<void>;
  onRequestLocation: (note?: string) => Promise<void>;
}

export default function LocationShareModal({
  open,
  onClose,
  onSendCurrent,
  onStartLive,
  onRequestLocation,
}: LocationShareModalProps) {
  const [tab, setTab] = useState<"current" | "live" | "request">("current");
  const [coords, setCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
    speed: number | null;
    heading: number | null;
  } | null>(null);
  const [loadingGps, setLoadingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [caption, setCaption] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchBrowserLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Geolocation is not supported by this browser.");
      return;
    }
    setLoadingGps(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          speed: pos.coords.speed,
          heading: pos.coords.heading,
        });
        setLoadingGps(false);
      },
      (err) => {
        setGpsError(err.message || "Unable to read your location. Please grant browser location permission.");
        setLoadingGps(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  };

  useEffect(() => {
    if (open) {
      fetchBrowserLocation();
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      if (tab === "request") {
        await onRequestLocation(requestNote.trim() || undefined);
        onClose();
        return;
      }
      if (!coords) {
        setGpsError("Waiting for valid GPS coordinates before sharing.");
        return;
      }
      if (tab === "current") {
        await onSendCurrent({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          title: caption.trim() || "Current Location",
        });
      } else {
        await onStartLive({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
          speed: coords.speed,
          heading: coords.heading,
          durationMinutes,
          caption: caption.trim() || undefined,
        });
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--theme-border-color)]">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-[#00A884]" />
            <h3 className="font-bold text-base text-[var(--theme-text-primary)]">Share Location</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--theme-bg-sidebar-item-hover)] text-[var(--theme-text-secondary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1 p-2 bg-[var(--theme-bg-chat)] border-b border-[var(--theme-border-color)]">
          <button
            type="button"
            onClick={() => setTab("current")}
            className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
              tab === "current"
                ? "bg-[#00A884] text-white"
                : "text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-sidebar-item-hover)]"
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Current</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("live")}
            className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
              tab === "live"
                ? "bg-[#00A884] text-white"
                : "text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-sidebar-item-hover)]"
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Live</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("request")}
            className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
              tab === "request"
                ? "bg-[var(--theme-accent)] text-white"
                : "text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-sidebar-item-hover)]"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Request</span>
          </button>
        </div>

        <div className="p-5 space-y-4">
          {tab !== "request" ? (
            <>
              {/* Coordinates / OSM Static Frame Preview */}
              <div className="rounded-xl overflow-hidden border border-[var(--theme-border-color)] bg-[var(--theme-bg-chat)] p-3.5">
                {loadingGps ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-[var(--theme-text-secondary)]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#00A884]" />
                    <span>Reading GPS position...</span>
                  </div>
                ) : gpsError ? (
                  <div className="text-center py-4 space-y-2">
                    <p className="text-xs text-rose-400">{gpsError}</p>
                    <button
                      type="button"
                      onClick={fetchBrowserLocation}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] text-xs font-semibold text-[var(--theme-text-primary)] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Location</span>
                    </button>
                  </div>
                ) : coords ? (
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#00A884]">GPS Locked</p>
                      <p className="text-xs text-[var(--theme-text-primary)] font-mono mt-0.5">
                        {coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)}
                      </p>
                      <p className="text-[11px] text-[var(--theme-text-secondary)]">
                        Accurate to ±{Math.round(coords.accuracy)} meters
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={fetchBrowserLocation}
                      className="p-2 rounded-lg hover:bg-[var(--theme-bg-sidebar)] text-[var(--theme-text-secondary)] cursor-pointer"
                      title="Refresh GPS"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                ) : null}
              </div>

              {tab === "live" && (
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-[var(--theme-text-secondary)]">
                    Live duration
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { mins: 15, label: "15 minutes" },
                      { mins: 60, label: "1 hour" },
                      { mins: 480, label: "8 hours" },
                    ].map((opt) => (
                      <button
                        key={opt.mins}
                        type="button"
                        onClick={() => setDurationMinutes(opt.mins)}
                        className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                          durationMinutes === opt.mins
                            ? "bg-[#00A884]/20 border-[#00A884] text-[#00A884]"
                            : "border-[var(--theme-border-color)] text-[var(--theme-text-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-[var(--theme-text-secondary)]">
                  {tab === "live" ? "Comment (optional)" : "Label (optional)"}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder={tab === "live" ? "On my way..." : "Main entrance"}
                  className="mt-1 w-full rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] px-3 py-2 text-sm text-[var(--theme-text-primary)] focus:outline-none focus:border-[#00A884]"
                />
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[var(--theme-accent)]/10 text-xs text-[var(--theme-text-secondary)]">
                Send a location request card. The recipient can choose to share their Current Location, Live Location, or Decline.
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--theme-text-secondary)]">
                  Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  placeholder="Where have you reached?"
                  className="mt-1 w-full rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] px-3 py-2 text-sm text-[var(--theme-text-primary)] focus:outline-none focus:border-[var(--theme-accent)]"
                />
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={submitting || (tab !== "request" && !coords)}
            onClick={handleSubmit}
            className="w-full py-2.5 rounded-xl bg-[#00A884] hover:bg-[#019675] text-white font-bold text-sm transition cursor-pointer disabled:opacity-50"
          >
            {submitting
              ? "Sending..."
              : tab === "current"
              ? "Share Current Location"
              : tab === "live"
              ? "Start Sharing Live Location"
              : "Send Location Request"}
          </button>
        </div>
      </div>
    </div>
  );
}
