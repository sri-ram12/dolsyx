"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { X, MapPin, Navigation, Radio, UserCheck, Loader2, RefreshCw, Search, LocateFixed } from "lucide-react";
import { API_URL } from "@/context/auth-context";

interface PlaceItem {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  category: string;
  distanceMeters: number | null;
}

interface LocationShareModalProps {
  open: boolean;
  onClose: () => void;
  token?: string | null;
  isDark?: boolean;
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
  token,
  isDark = true,
  onSendCurrent,
  onStartLive,
  onRequestLocation,
}: LocationShareModalProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const poiMarkersRef = useRef<L.Marker[]>([]);
  const gpsDotRef = useRef<L.CircleMarker | null>(null);
  const panDebounceRef = useRef<NodeJS.Timeout | null>(null);

  const [tab, setTab] = useState<"pin" | "live" | "request">("pin");
  const [gpsCoords, setGpsCoords] = useState<{
    latitude: number;
    longitude: number;
    accuracy: number;
    speed: number | null;
    heading: number | null;
  } | null>(null);
  const [pinCoords, setPinCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [pinTitle, setPinTitle] = useState("Send this location");
  const [pinAddress, setPinAddress] = useState("Pan map to select exact location");
  const [nearbyPlaces, setNearbyPlaces] = useState<PlaceItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PlaceItem[]>([]);
  const [loadingGps, setLoadingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [caption, setCaption] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const refreshPinPlaces = async (lat: number, lng: number) => {
    if (!token) return;
    try {
      const [revRes, nearRes] = await Promise.all([
        fetch(`${API_URL}/api/location/places/reverse?lat=${lat}&lng=${lng}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/location/places/nearby?lat=${lat}&lng=${lng}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (revRes.ok) {
        const rev = await revRes.json();
        setPinTitle(rev.title || "Send this location");
        setPinAddress(rev.subtitle || rev.displayName || `${lat.toFixed(5)}, ${lng.toFixed(5)}`);
      }
      if (nearRes.ok) {
        const near = await nearRes.json();
        if (Array.isArray(near.places)) setNearbyPlaces(near.places);
      }
    } catch {}
  };

  const fetchBrowserLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Geolocation is not supported by this browser.");
      return;
    }
    setLoadingGps(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          speed: pos.coords.speed,
          heading: pos.coords.heading,
        };
        setGpsCoords(next);
        setPinCoords({ latitude: next.latitude, longitude: next.longitude });
        setLoadingGps(false);
        mapRef.current?.setView([next.latitude, next.longitude], 16, { animate: true });
        refreshPinPlaces(next.latitude, next.longitude);
      },
      (err) => {
        setGpsError(err.message || "Unable to read your location.");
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

  useEffect(() => {
    if (!open || tab === "request" || !mapElRef.current || !pinCoords) return;
    if (mapRef.current) return;

    const map = L.map(mapElRef.current, {
      center: [pinCoords.latitude, pinCoords.longitude],
      zoom: 16,
      zoomControl: true,
    });
    const tileUrl = isDark
      ? "https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
      : "https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";
    L.tileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap &copy; CARTO",
      subdomains: "abcd",
      maxZoom: 19,
    }).addTo(map);

    map.on("moveend", () => {
      const c = map.getCenter();
      setPinCoords({ latitude: c.lat, longitude: c.lng });
      setPinAddress(`${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}...`);
      if (panDebounceRef.current) clearTimeout(panDebounceRef.current);
      panDebounceRef.current = setTimeout(() => {
        refreshPinPlaces(c.lat, c.lng);
      }, 450);
    });

    mapRef.current = map;

    return () => {
      poiMarkersRef.current.forEach((m) => m.remove());
      poiMarkersRef.current = [];
      gpsDotRef.current?.remove();
      gpsDotRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [open, tab, Boolean(pinCoords), isDark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    poiMarkersRef.current.forEach((m) => m.remove());
    poiMarkersRef.current = [];
    for (const p of nearbyPlaces) {
      const dot = L.divIcon({
        html: `<div style="width:14px;height:14px;border-radius:50%;background:#00A884;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>`,
        className: "",
        iconSize: [14, 14],
      });
      const m = L.marker([p.latitude, p.longitude], { icon: dot }).addTo(map);
      m.bindTooltip(p.name);
      m.on("click", () => {
        setPinCoords({ latitude: p.latitude, longitude: p.longitude });
        setPinTitle(p.name);
        setPinAddress(p.address || p.name);
        map.panTo([p.latitude, p.longitude], { animate: true });
      });
      poiMarkersRef.current.push(m);
    }

    if (gpsCoords) {
      gpsDotRef.current?.remove();
      gpsDotRef.current = L.circleMarker([gpsCoords.latitude, gpsCoords.longitude], {
        radius: 7,
        color: "#fff",
        weight: 2,
        fillColor: "#4285F4",
        fillOpacity: 1,
      }).addTo(map);
    }
  }, [nearbyPlaces, gpsCoords]);

  useEffect(() => {
    if (!token || searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const near = pinCoords ? `&lat=${pinCoords.latitude}&lng=${pinCoords.longitude}` : "";
        const res = await fetch(
          `${API_URL}/api/location/places/search?q=${encodeURIComponent(searchQuery.trim())}${near}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.places)) setSearchResults(data.places);
        }
      } catch {}
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, token, pinCoords]);

  if (!open) return null;

  const sendPinNow = async (lat?: number, lng?: number, customTitle?: string) => {
    const fLat = lat ?? pinCoords?.latitude ?? gpsCoords?.latitude;
    const fLng = lng ?? pinCoords?.longitude ?? gpsCoords?.longitude;
    if (fLat === undefined || fLng === undefined) return;
    setSubmitting(true);
    try {
      await onSendCurrent({
        latitude: fLat,
        longitude: fLng,
        accuracy: gpsCoords?.accuracy ?? 15,
        title: customTitle || pinAddress || pinTitle,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4">
      <div className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-2xl bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--theme-border-color)]">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-[#00A884]" />
            <h3 className="font-bold text-base text-[var(--theme-text-primary)]">Send location</h3>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={fetchBrowserLocation}
              className="p-1.5 rounded-full hover:bg-[var(--theme-bg-sidebar-item-hover)] text-[var(--theme-text-secondary)] cursor-pointer"
              title="Refresh GPS"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-[var(--theme-bg-sidebar-item-hover)] text-[var(--theme-text-secondary)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 p-2 bg-[var(--theme-bg-chat)] border-b border-[var(--theme-border-color)]">
          <button
            type="button"
            onClick={() => setTab("pin")}
            className={`py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
              tab === "pin"
                ? "bg-[#00A884] text-white"
                : "text-[var(--theme-text-secondary)] hover:bg-[var(--theme-bg-sidebar-item-hover)]"
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Pin &amp; Nearby</span>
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

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab !== "request" ? (
            <>
              {tab === "pin" && (
                <div className="relative">
                  <div className="flex items-center gap-2 rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] px-3 py-2">
                    <Search className="w-4 h-4 text-[var(--theme-text-secondary)]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search place, road, or landmark..."
                      className="flex-1 bg-transparent text-xs text-[var(--theme-text-primary)] focus:outline-none"
                    />
                  </div>
                  {searchResults.length > 0 && (
                    <div className="absolute left-0 right-0 top-11 z-[450] max-h-44 overflow-y-auto rounded-xl bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] shadow-xl divide-y divide-[var(--theme-border-color)]">
                      {searchResults.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setPinCoords({ latitude: p.latitude, longitude: p.longitude });
                            setPinTitle(p.name);
                            setPinAddress(p.address || p.name);
                            setSearchQuery("");
                            setSearchResults([]);
                            mapRef.current?.setView([p.latitude, p.longitude], 17, { animate: true });
                            refreshPinPlaces(p.latitude, p.longitude);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-[var(--theme-bg-sidebar-item-hover)] cursor-pointer"
                        >
                          <div className="text-xs font-semibold text-[var(--theme-text-primary)]">{p.name}</div>
                          <div className="text-[11px] text-[var(--theme-text-secondary)] truncate">{p.address}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Interactive Pan Map with Center Red Pin */}
              <div className="relative h-56 w-full rounded-2xl overflow-hidden border border-[var(--theme-border-color)] bg-slate-900">
                {loadingGps && !pinCoords ? (
                  <div className="h-full flex items-center justify-center gap-2 text-xs text-[var(--theme-text-secondary)]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#00A884]" />
                    <span>Reading GPS position...</span>
                  </div>
                ) : gpsError && !pinCoords ? (
                  <div className="h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
                    <p className="text-xs text-rose-400">{gpsError}</p>
                    <button
                      type="button"
                      onClick={fetchBrowserLocation}
                      className="px-3 py-1.5 rounded-lg bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] text-xs font-semibold cursor-pointer"
                    >
                      Retry Location
                    </button>
                  </div>
                ) : (
                  <>
                    <div ref={mapElRef} className="w-full h-full z-0" />
                    <div className="pointer-events-none absolute inset-0 z-[400] flex flex-col items-center justify-center -translate-y-5">
                      <div className="px-2.5 py-1 rounded-lg bg-[#1F2C34]/95 text-white shadow-lg max-w-[210px] mb-0.5">
                        <div className="text-[11px] font-bold">Send this location</div>
                        <div className="text-[10px] text-white/75 truncate">{pinAddress}</div>
                      </div>
                      <MapPin className="w-7 h-7 text-rose-500 drop-shadow-md fill-rose-500/30" />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (gpsCoords) {
                          setPinCoords({ latitude: gpsCoords.latitude, longitude: gpsCoords.longitude });
                          mapRef.current?.setView([gpsCoords.latitude, gpsCoords.longitude], 16, { animate: true });
                          refreshPinPlaces(gpsCoords.latitude, gpsCoords.longitude);
                        }
                      }}
                      className="absolute right-2.5 top-2.5 z-[400] w-8 h-8 rounded-full bg-[var(--theme-bg-sidebar)] border border-[var(--theme-border-color)] shadow flex items-center justify-center text-[var(--theme-text-primary)] cursor-pointer"
                      title="Recenter to my GPS"
                    >
                      <LocateFixed className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>

              {tab === "pin" ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled={submitting || !pinCoords}
                    onClick={() => sendPinNow()}
                    className="w-full flex items-center gap-3 p-3 rounded-xl bg-[#00A884]/15 border border-[#00A884]/40 hover:bg-[#00A884]/25 text-left cursor-pointer disabled:opacity-50"
                  >
                    <div className="w-9 h-9 rounded-full bg-[#00A884] text-white flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[var(--theme-text-primary)]">Send this location</div>
                      <div className="text-[11px] text-[var(--theme-text-secondary)] truncate">{pinAddress}</div>
                    </div>
                  </button>

                  {nearbyPlaces.length > 0 && (
                    <div className="pt-1">
                      <div className="text-[11px] font-semibold text-[var(--theme-text-secondary)] px-1 pb-1">
                        Nearby places
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {nearbyPlaces.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              sendPinNow(
                                p.latitude,
                                p.longitude,
                                p.address ? `${p.name} — ${p.address}` : p.name
                              )
                            }
                            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-[var(--theme-bg-chat)] text-left cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[var(--theme-text-primary)] truncate">{p.name}</div>
                              <div className="text-[11px] text-[var(--theme-text-secondary)] truncate">{p.address}</div>
                            </div>
                            {p.distanceMeters !== null && (
                              <span className="text-[10px] text-[var(--theme-text-secondary)] shrink-0">
                                {p.distanceMeters < 1000 ? `${p.distanceMeters}m` : `${(p.distanceMeters / 1000).toFixed(1)}km`}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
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
                  <input
                    type="text"
                    maxLength={120}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Comment (optional)"
                    className="w-full rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] px-3 py-2 text-xs text-[var(--theme-text-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={submitting || !gpsCoords}
                    onClick={async () => {
                      if (!gpsCoords) return;
                      setSubmitting(true);
                      try {
                        await onStartLive({
                          ...gpsCoords,
                          durationMinutes,
                          caption: caption.trim() || undefined,
                        });
                        onClose();
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-[#00A884] hover:bg-[#019675] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? "Starting..." : "Start Sharing Live Location"}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-[var(--theme-accent)]/10 text-xs text-[var(--theme-text-secondary)]">
                Send a location request card. The recipient explicitly chooses Current Location, Live Location, or Decline.
              </div>
              <input
                type="text"
                maxLength={140}
                value={requestNote}
                onChange={(e) => setRequestNote(e.target.value)}
                placeholder="Note (optional): Where have you reached?"
                className="w-full rounded-xl bg-[var(--theme-bg-chat)] border border-[var(--theme-border-color)] px-3 py-2 text-xs text-[var(--theme-text-primary)]"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  try {
                    await onRequestLocation(requestNote.trim() || undefined);
                    onClose();
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-[var(--theme-accent)] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                {submitting ? "Sending..." : "Send Location Request"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
