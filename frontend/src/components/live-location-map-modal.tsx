"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { X, Navigation, Square, Plus, Minus, LocateFixed, Users } from "lucide-react";
import { API_URL } from "@/context/auth-context";

export interface LiveSessionInfo {
  id: string;
  sessionId?: string;
  userId: string;
  chatId: string;
  messageId?: string | null;
  caption?: string | null;
  status: string;
  latitude: number | null;
  longitude: number | null;
  accuracy?: number | null;
  speed?: number | null;
  heading?: number | null;
  expiresAt?: string | null;
  lastUpdatedAt?: string | null;
  user?: {
    id: string;
    username: string;
    avatarUrl?: string | null;
  };
}

interface LiveLocationMapModalProps {
  open: boolean;
  onClose: () => void;
  chatId?: string;
  chatName: string;
  isLiveMode: boolean;
  initialLat: number;
  initialLng: number;
  initialTitle?: string;
  focusSessionId?: string | null;
  sessions: LiveSessionInfo[];
  currentUserId: string;
  token?: string | null;
  isDark?: boolean;
  onStopSharing: (sessionId?: string, messageId?: string) => Promise<void>;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function LiveLocationMapModal({
  open,
  onClose,
  chatId,
  chatName,
  isLiveMode,
  initialLat,
  initialLng,
  initialTitle,
  focusSessionId,
  sessions,
  currentUserId,
  token,
  isDark = true,
  onStopSharing,
}: LiveLocationMapModalProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const circlesRef = useRef<Map<string, L.Circle>>(new Map());
  const trailLineRef = useRef<L.Polyline | null>(null);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(focusSessionId || null);
  const [tick, setTick] = useState(0);
  const [stopping, setStopping] = useState(false);
  const [resolvedArea, setResolvedArea] = useState<string>("");
  const [trailPoints, setTrailPoints] = useState<[number, number][]>([]);
  const [polledSessions, setPolledSessions] = useState<LiveSessionInfo[] | null>(null);

  const effectiveSessions =
    polledSessions && polledSessions.length > 0 ? polledSessions : sessions;

  useEffect(() => {
    setSelectedSessionId(focusSessionId || null);
  }, [focusSessionId]);

  useEffect(() => {
    if (!open || !isLiveMode) return;
    const t = setInterval(() => setTick((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, [open, isLiveMode]);

  useEffect(() => {
    if (!open || !mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: 16,
      zoomControl: false,
    });

    const tileUrl = isDark
      ? "https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
      : "https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";

    L.tileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap &copy; CARTO",
      subdomains: "abcd",
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    return () => {
      markersRef.current.clear();
      circlesRef.current.clear();
      trailLineRef.current?.remove();
      trailLineRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [open, initialLat, initialLng, isDark]);

  // Fetch initial + live-polling trail, active sessions & resolved area (crucial for Vercel serverless)
  useEffect(() => {
    if (!open || !token) return;
    let cancelled = false;

    const syncLive = async () => {
      try {
        if (isLiveMode && chatId) {
          const chatRes = await fetch(`${API_URL}/api/location/chat/${chatId}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (chatRes.ok && !cancelled) {
            const cData = await chatRes.json();
            if (Array.isArray(cData?.sessions)) {
              setPolledSessions(cData.sessions);
            }
          }
        }

        const activeTarget =
          (polledSessions || sessions).find((s) => (s.id || s.sessionId) === selectedSessionId) ||
          (polledSessions || sessions)[0];
        const targetLat = activeTarget?.latitude ?? initialLat;
        const targetLng = activeTarget?.longitude ?? initialLng;

        const revRes = await fetch(
          `${API_URL}/api/location/places/reverse?lat=${targetLat}&lng=${targetLng}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (revRes.ok && !cancelled) {
          const d = await revRes.json();
          if (d?.subtitle || d?.title) setResolvedArea(d.subtitle || d.title);
        }

        const sid = selectedSessionId || focusSessionId || activeTarget?.id || sessions[0]?.id;
        if (isLiveMode && sid) {
          const trailRes = await fetch(`${API_URL}/api/location/session/${sid}/trail`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (trailRes.ok && !cancelled) {
            const d = await trailRes.json();
            if (Array.isArray(d?.trail)) {
              setTrailPoints(
                d.trail
                  .filter((p: any) => typeof p.latitude === "number" && typeof p.longitude === "number")
                  .map((p: any) => [p.latitude, p.longitude] as [number, number])
              );
            }
          }
        }
      } catch {}
    };

    syncLive();
    if (!isLiveMode) return () => { cancelled = true; };
    const interval = setInterval(syncLive, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [open, isLiveMode, chatId, focusSessionId, selectedSessionId, token, initialLat, initialLng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!open || !map) return;

    const activeList =
      isLiveMode && effectiveSessions.length > 0
        ? effectiveSessions.filter((s) => s.latitude !== null && s.longitude !== null && s.status === "ACTIVE")
        : [
            {
              id: "static_pin",
              userId: "",
              chatId: "",
              status: isLiveMode ? "ENDED" : "STATIC",
              latitude: initialLat,
              longitude: initialLng,
              accuracy: null,
              user: { id: "", username: initialTitle || chatName, avatarUrl: null },
            } as LiveSessionInfo,
          ];

    const seenKeys = new Set<string>();
    for (const s of activeList) {
      const key = s.id || s.sessionId || s.userId || "pin";
      if (s.latitude === null || s.longitude === null) continue;
      seenKeys.add(key);

      const uname = s.user?.username || chatName || "User";
      const avatar = s.user?.avatarUrl;
      const isSelected = key === selectedSessionId || activeList.length === 1;
      const borderColor = s.status === "ACTIVE" ? "#00A884" : "#6366f1";

      if (isSelected && isLiveMode && s.status === "ACTIVE") {
        setTrailPoints((prev) => {
          const last = prev[prev.length - 1];
          if (!last || Math.abs(last[0] - s.latitude!) > 1e-5 || Math.abs(last[1] - s.longitude!) > 1e-5) {
            return [...prev, [s.latitude!, s.longitude!]];
          }
          return prev;
        });
      }

      const html = `
        <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-90%);">
          <div style="width:40px;height:40px;border-radius:50%;border:3px solid ${borderColor};background:#111827;overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:14px;">
            ${
              avatar
                ? `<img src="${escapeHtml(avatar)}" alt="${escapeHtml(uname)}" style="width:100%;height:100%;object-fit:cover;" />`
                : escapeHtml(uname[0]?.toUpperCase() || "U")
            }
          </div>
          <div style="margin-top:2px;padding:1px 6px;border-radius:999px;background:rgba(15,23,42,0.88);color:#fff;font-size:10px;font-weight:600;white-space:nowrap;">
            ${escapeHtml(uname)}
          </div>
        </div>
      `;

      const icon = L.divIcon({
        html,
        className: "",
        iconSize: [0, 0],
      });

      const existingMarker = markersRef.current.get(key);
      if (existingMarker) {
        existingMarker.setLatLng([s.latitude, s.longitude]);
        existingMarker.setIcon(icon);
      } else {
        const marker = L.marker([s.latitude, s.longitude], { icon }).addTo(map);
        marker.on("click", () => {
          setSelectedSessionId(key);
          map.panTo([s.latitude!, s.longitude!], { animate: true });
        });
        markersRef.current.set(key, marker);
      }

      if (s.accuracy && s.accuracy > 0 && s.accuracy < 1500) {
        const existingCircle = circlesRef.current.get(key);
        if (existingCircle) {
          existingCircle.setLatLng([s.latitude, s.longitude]);
          existingCircle.setRadius(s.accuracy);
        } else {
          const circle = L.circle([s.latitude, s.longitude], {
            radius: s.accuracy,
            color: borderColor,
            weight: 1.5,
            fillColor: borderColor,
            fillOpacity: 0.14,
          }).addTo(map);
          circlesRef.current.set(key, circle);
        }
      }

      if (isSelected && activeList.length === 1) {
        map.panTo([s.latitude, s.longitude], { animate: true });
      }
    }

    for (const [k, m] of markersRef.current.entries()) {
      if (!seenKeys.has(k)) {
        m.remove();
        markersRef.current.delete(k);
      }
    }
    for (const [k, c] of circlesRef.current.entries()) {
      if (!seenKeys.has(k)) {
        c.remove();
        circlesRef.current.delete(k);
      }
    }
  }, [open, sessions, isLiveMode, initialLat, initialLng, initialTitle, chatName, selectedSessionId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!open || !map) return;
    if (trailPoints.length >= 2) {
      if (trailLineRef.current) {
        trailLineRef.current.setLatLngs(trailPoints);
      } else {
        trailLineRef.current = L.polyline(trailPoints, {
          color: "#00A884",
          weight: 4,
          opacity: 0.85,
        }).addTo(map);
      }
    }
  }, [open, trailPoints]);

  if (!open) return null;

  const activeSessions = effectiveSessions.filter((s) => s.status === "ACTIVE");
  const focused =
    activeSessions.find((s) => (s.id || s.sessionId) === selectedSessionId) ||
    activeSessions[0] ||
    null;

  const dispLat = focused?.latitude ?? initialLat;
  const dispLng = focused?.longitude ?? initialLng;
  const dispAcc = focused?.accuracy ?? null;
  const dispName = focused?.user?.username || chatName;
  const amISharing = Boolean(focused && focused.userId === currentUserId);

  let remainingLabel = "Ended";
  if (focused?.expiresAt) {
    const ms = new Date(focused.expiresAt).getTime() - Date.now();
    if (ms > 0) {
      const mins = Math.floor(ms / 60000);
      const hrs = Math.floor(mins / 60);
      const secs = Math.floor((ms % 60000) / 1000);
      remainingLabel = hrs > 0 ? `${hrs}h ${mins % 60}m left` : `${mins}m ${secs}s left`;
    }
  }
  void tick;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6">
      <div className="relative w-full max-w-4xl h-[84vh] rounded-2xl overflow-hidden bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 bg-[var(--theme-bg-sidebar)] border-b border-[var(--theme-border-color)]">
          <div>
            <h3 className="font-bold text-[var(--theme-text-primary)] text-base">
              {isLiveMode ? "Live Location" : initialTitle || "Shared Location"}
            </h3>
            <p className="text-xs text-[var(--theme-text-secondary)]">{chatName}</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-[var(--theme-bg-sidebar-item-hover)] text-[var(--theme-text-secondary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative flex-1 min-h-0">
          <div ref={mapContainerRef} className="w-full h-full z-0" />

          <div className="absolute right-3 top-3 z-[400] flex flex-col gap-2">
            <button
              onClick={() => mapRef.current?.zoomIn()}
              className="w-9 h-9 rounded-full bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] shadow-lg flex items-center justify-center text-[var(--theme-text-primary)] hover:opacity-90 cursor-pointer"
              title="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              onClick={() => mapRef.current?.zoomOut()}
              className="w-9 h-9 rounded-full bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] shadow-lg flex items-center justify-center text-[var(--theme-text-primary)] hover:opacity-90 cursor-pointer"
              title="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              onClick={() => mapRef.current?.setView([dispLat, dispLng], 16, { animate: true })}
              className="w-9 h-9 rounded-full bg-[#00A884] text-white shadow-lg flex items-center justify-center hover:opacity-90 cursor-pointer"
              title="Center on participant"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 bg-[var(--theme-bg-sidebar)] border-t border-[var(--theme-border-color)] space-y-3">
          {activeSessions.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <Users className="w-4 h-4 text-[#00A884] shrink-0" />
              {activeSessions.map((s) => {
                const sid = s.id || s.sessionId || "";
                const active = sid === (focused?.id || focused?.sessionId);
                return (
                  <button
                    key={sid}
                    onClick={() => {
                      setSelectedSessionId(sid);
                      if (s.latitude && s.longitude) {
                        mapRef.current?.setView([s.latitude, s.longitude], 16, { animate: true });
                      }
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                      active
                        ? "bg-[#00A884] text-white border-[#00A884]"
                        : "bg-[var(--theme-bg-chat)] text-[var(--theme-text-primary)] border-[var(--theme-border-color)]"
                    }`}
                  >
                    {s.user?.username || "User"}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-[var(--theme-text-primary)]">{dispName}</span>
                {isLiveMode && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                      focused ? "bg-emerald-500/20 text-emerald-400" : "bg-rose-500/20 text-rose-400"
                    }`}
                  >
                    {remainingLabel}
                  </span>
                )}
              </div>
              {resolvedArea && (
                <p className="text-xs font-medium text-[var(--theme-text-primary)] truncate">{resolvedArea}</p>
              )}
              <p className="text-xs text-[var(--theme-text-secondary)]">
                {dispLat.toFixed(5)}, {dispLng.toFixed(5)}
                {dispAcc ? ` • Accuracy ±${Math.round(dispAcc)}m` : ""}
                {focused?.speed && focused.speed > 0.5 ? ` • ${Math.round(focused.speed * 3.6)} km/h` : ""}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  window.open(`https://www.google.com/maps/search/?api=1&query=${dispLat},${dispLng}`, "_blank")
                }
                className="px-3 py-2 rounded-xl border border-[var(--theme-border-color)] text-xs font-semibold text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-sidebar-item-hover)] flex items-center gap-1.5 cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Directions</span>
              </button>
              {amISharing && focused && (
                <button
                  disabled={stopping}
                  onClick={async () => {
                    setStopping(true);
                    try {
                      await onStopSharing(focused.id, focused.messageId || undefined);
                      onClose();
                    } finally {
                      setStopping(false);
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{stopping ? "Stopping..." : "Stop Sharing"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
