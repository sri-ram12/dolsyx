"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import {
  ChatTheme,
  DOLSYX_THEMES,
  getThemeById,
  resolveEffectiveTheme,
  applyThemeToDocument,
  WallpaperConfig,
  DEFAULT_WALLPAPER,
  ThemeModeType,
  FontSizeType,
  DisplayDensityType,
} from "@/utils/dolsyx-themes";

export type LegacyThemeType = "dolsy-dark" | "aqua-light" | "aqua-dark" | "radiant-blue";
export type ThemeType = LegacyThemeType | string;
export type { FontSizeType, ThemeModeType, DisplayDensityType };

export interface AppearancePreferences {
  themeMode: ThemeModeType;
  selectedTheme: string;
  accentColor: string;
  wallpaperMode: "global" | "per_chat";
  globalWallpaper: WallpaperConfig;
  chatWallpapers: Record<string, WallpaperConfig>;
  appIcon: string;
  fontSize: FontSizeType;
  displayDensity: DisplayDensityType;
  scheduleEnabled: boolean;
  scheduleStart: string;
  scheduleEnd: string;
  updatedAt: number;
}

const DEFAULT_APPEARANCE_PREFS: AppearancePreferences = {
  themeMode: "light",
  selectedTheme: "dolsyx_original",
  accentColor: "#0EA57A",
  wallpaperMode: "global",
  globalWallpaper: DEFAULT_WALLPAPER,
  chatWallpapers: {},
  appIcon: "original",
  fontSize: "default",
  displayDensity: "comfortable",
  scheduleEnabled: false,
  scheduleStart: "22:00",
  scheduleEnd: "07:00",
  updatedAt: 0,
};

interface ThemeContextType {
  theme: ThemeType;
  currentTheme: ChatTheme;
  setTheme: (themeId: ThemeType) => void;
  // Extended Theme Engine Controls
  themeMode: ThemeModeType;
  setThemeMode: (mode: ThemeModeType) => void;
  scheduleStart: string;
  scheduleEnd: string;
  setSchedule: (start: string, end: string) => void;
  previewThemeId: string | null;
  previewTheme: (themeId: string) => void;
  cancelPreview: () => void;
  applyPreviewedTheme: () => void;
  resetAppearance: () => void;
  // Typography & Density
  fontSize: FontSizeType;
  setFontSize: (size: FontSizeType) => void;
  displayDensity: DisplayDensityType;
  setDisplayDensity: (density: DisplayDensityType) => void;
  // App Icon
  appIcon: string;
  setAppIcon: (iconId: string) => void;
  // Wallpaper settings
  globalWallpaper: WallpaperConfig;
  setGlobalWallpaper: (config: WallpaperConfig) => void;
  getWallpaperForChat: (conversationId: string) => WallpaperConfig;
  setChatWallpaper: (conversationId: string, config: WallpaperConfig) => void;
  removeChatWallpaper: (conversationId: string) => void;
  wallpaperOpacity: number;
  setWallpaperOpacity: (opacity: number, conversationId?: string) => void;
  wallpaperBlur: number;
  setWallpaperBlur: (blur: number, conversationId?: string) => void;
  // Sync state
  syncStatus: "idle" | "syncing" | "synced" | "offline";
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const LEGACY_TO_THEME_MAP: Record<LegacyThemeType, string> = {
  "dolsy-dark": "midnight_black",
  "aqua-light": "dolsyx_original",
  "aqua-dark": "emerald_oasis",
  "radiant-blue": "ocean_blue",
};

const PREFS_STORAGE_KEY = "dolsyx_appearance_prefs";
const DIRTY_STORAGE_KEY = "dolsyx_appearance_dirty";

function getApiBase(): string {
  if (typeof window !== "undefined") {
    if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
      return process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
    }
    return process.env.NEXT_PUBLIC_API_URL || "";
  }
  return process.env.NEXT_PUBLIC_API_URL || "";
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [prefs, setPrefs] = useState<AppearancePreferences>(DEFAULT_APPEARANCE_PREFS);
  const [previewThemeId, setPreviewThemeId] = useState<string | null>(null);
  const [systemPrefersDark, setSystemPrefersDark] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "synced" | "offline">("idle");

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedTokenRef = useRef<string | null>(null);

  const effectiveThemeId = previewThemeId || prefs.selectedTheme;
  const currentTheme = previewThemeId
    ? getThemeById(previewThemeId)
    : resolveEffectiveTheme(
        prefs.selectedTheme,
        prefs.themeMode,
        prefs.scheduleStart,
        prefs.scheduleEnd,
        systemPrefersDark
      );

  // Apply CSS design tokens & dynamic favicon whenever effective appearance changes
  useEffect(() => {
    applyThemeToDocument(currentTheme, prefs.fontSize, prefs.displayDensity, prefs.appIcon);
  }, [currentTheme, prefs.fontSize, prefs.displayDensity, prefs.appIcon]);

  // System Dark Mode & Scheduled Dark Mode reactive listeners
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemPrefersDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener("change", onChange);

    // Re-evaluate schedule every 30s when schedule mode is active
    const interval = setInterval(() => {
      if (prefsRef.current.themeMode === "schedule") {
        const nextTheme = resolveEffectiveTheme(
          prefsRef.current.selectedTheme,
          "schedule",
          prefsRef.current.scheduleStart,
          prefsRef.current.scheduleEnd,
          mq.matches
        );
        applyThemeToDocument(
          nextTheme,
          prefsRef.current.fontSize,
          prefsRef.current.displayDensity,
          prefsRef.current.appIcon
        );
      }
    }, 30_000);

    return () => {
      mq.removeEventListener("change", onChange);
      clearInterval(interval);
    };
  }, []);

  const persistLocal = useCallback((nextPrefs: AppearancePreferences) => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(nextPrefs));
      localStorage.setItem("dolsyx_theme", nextPrefs.selectedTheme);
      localStorage.setItem("dolsyx_fontsize", nextPrefs.fontSize);
      localStorage.setItem("dolsyx_global_wallpaper", JSON.stringify(nextPrefs.globalWallpaper));
      localStorage.setItem("dolsyx_chat_wallpapers_map", JSON.stringify(nextPrefs.chatWallpapers));
    } catch (_) {}
  }, []);

  const pushToBackend = useCallback(async (nextPrefs: AppearancePreferences, force = false) => {
    if (typeof window === "undefined") return;
    const token = localStorage.getItem("dolsyx_token");
    if (!token) return;

    setSyncStatus("syncing");
    try {
      const base = getApiBase();
      const res = await fetch(`${base}/api/auth/preferences/appearance`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ appearancePreferences: nextPrefs, force }),
      });
      if (res.ok) {
        const body = await res.json();
        localStorage.removeItem(DIRTY_STORAGE_KEY);
        if (body.conflict && body.appearancePreferences) {
          // Server had newer cross-device preferences; keep local custom oversized wallpaper if needed
          const merged = { ...DEFAULT_APPEARANCE_PREFS, ...body.appearancePreferences };
          setPrefs(merged);
          persistLocal(merged);
        }
        setSyncStatus("synced");
      } else {
        localStorage.setItem(DIRTY_STORAGE_KEY, "1");
        setSyncStatus("offline");
      }
    } catch {
      localStorage.setItem(DIRTY_STORAGE_KEY, "1");
      setSyncStatus("offline");
    }
  }, [persistLocal]);

  const scheduleBackendSync = useCallback((nextPrefs: AppearancePreferences, force = false) => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      pushToBackend(nextPrefs, force);
    }, 350);
  }, [pushToBackend]);

  const updatePreferences = useCallback(
    (updater: (prev: AppearancePreferences) => AppearancePreferences, force = false) => {
      setPrefs((prev) => {
        const next = {
          ...updater(prev),
          updatedAt: Date.now(),
        };
        persistLocal(next);
        scheduleBackendSync(next, force);
        return next;
      });
    },
    [persistLocal, scheduleBackendSync]
  );

  // Hydrate from localStorage on mount (with seamless migration from legacy keys)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const rawUnified = localStorage.getItem(PREFS_STORAGE_KEY);
      if (rawUnified) {
        const parsed = JSON.parse(rawUnified);
        const migrated: AppearancePreferences = {
          ...DEFAULT_APPEARANCE_PREFS,
          ...parsed,
          fontSize: parsed.fontSize === "medium" ? "default" : (parsed.fontSize || "default"),
        };
        setPrefs(migrated);
        return;
      }

      // Migrate legacy storage keys smoothly without losing existing settings
      const legacyTheme = localStorage.getItem("dolsyx_theme");
      const legacyFont = localStorage.getItem("dolsyx_fontsize");
      const legacyGlobalWp = localStorage.getItem("dolsyx_global_wallpaper");
      const legacyChatWp = localStorage.getItem("dolsyx_chat_wallpapers_map");

      if (legacyTheme || legacyFont || legacyGlobalWp || legacyChatWp) {
        const resolvedId = legacyTheme
          ? (LEGACY_TO_THEME_MAP[legacyTheme as LegacyThemeType] || legacyTheme)
          : "dolsyx_original";
        const themeObj = getThemeById(resolvedId);
        const migrated: AppearancePreferences = {
          ...DEFAULT_APPEARANCE_PREFS,
          selectedTheme: themeObj.id,
          themeMode: themeObj.isDark ? "dark" : "light",
          accentColor: themeObj.primaryColor,
          fontSize: (legacyFont === "medium" ? "default" : (legacyFont as FontSizeType)) || "default",
          globalWallpaper: legacyGlobalWp ? JSON.parse(legacyGlobalWp) : DEFAULT_WALLPAPER,
          chatWallpapers: legacyChatWp ? JSON.parse(legacyChatWp) : {},
          updatedAt: Date.now(),
        };
        setPrefs(migrated);
        persistLocal(migrated);
      }
    } catch (_) {}
  }, [persistLocal]);

  // Pull / reconcile cross-platform preferences when authenticated
  const syncFromServer = useCallback(async () => {
    if (typeof window === "undefined") return;
    const token = localStorage.getItem("dolsyx_token");
    if (!token) {
      lastSyncedTokenRef.current = null;
      return;
    }

    const isDirty = localStorage.getItem(DIRTY_STORAGE_KEY) === "1";
    if (isDirty) {
      await pushToBackend(prefsRef.current);
    }

    try {
      const base = getApiBase();
      const res = await fetch(`${base}/api/auth/preferences/appearance`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const body = await res.json();
      if (body.exists && body.appearancePreferences) {
        const remote: AppearancePreferences = {
          ...DEFAULT_APPEARANCE_PREFS,
          ...body.appearancePreferences,
        };
        if (remote.updatedAt > prefsRef.current.updatedAt) {
          setPrefs(remote);
          persistLocal(remote);
        }
      }
      setSyncStatus("synced");
      lastSyncedTokenRef.current = token;
    } catch {
      setSyncStatus("offline");
    }
  }, [persistLocal, pushToBackend]);

  useEffect(() => {
    syncFromServer();
    const checkTokenChange = setInterval(() => {
      const tok = typeof window !== "undefined" ? localStorage.getItem("dolsyx_token") : null;
      if (tok && tok !== lastSyncedTokenRef.current) {
        syncFromServer();
      }
    }, 3000);
    window.addEventListener("focus", syncFromServer);
    return () => {
      clearInterval(checkTokenChange);
      window.removeEventListener("focus", syncFromServer);
    };
  }, [syncFromServer]);

  const setTheme = (newThemeId: ThemeType) => {
    const resolvedId = LEGACY_TO_THEME_MAP[newThemeId as LegacyThemeType] || newThemeId;
    const themeObj = getThemeById(resolvedId);
    setPreviewThemeId(null);
    updatePreferences((prev) => ({
      ...prev,
      selectedTheme: themeObj.id,
      accentColor: themeObj.primaryColor,
      themeMode: (prev.themeMode === "system" || prev.themeMode === "schedule")
        ? prev.themeMode
        : (themeObj.isDark ? "dark" : "light"),
    }));
  };

  const setThemeMode = (mode: ThemeModeType) => {
    setPreviewThemeId(null);
    updatePreferences((prev) => ({
      ...prev,
      themeMode: mode,
      scheduleEnabled: mode === "schedule",
    }));
  };

  const setSchedule = (start: string, end: string) => {
    updatePreferences((prev) => ({
      ...prev,
      themeMode: "schedule",
      scheduleEnabled: true,
      scheduleStart: start,
      scheduleEnd: end,
    }));
  };

  const previewTheme = (themeId: string) => {
    setPreviewThemeId(themeId);
  };

  const cancelPreview = () => {
    setPreviewThemeId(null);
  };

  const applyPreviewedTheme = () => {
    if (previewThemeId) {
      setTheme(previewThemeId);
    }
  };

  const setFontSize = (size: FontSizeType) => {
    const normalized: FontSizeType = size === "medium" ? "default" : size;
    updatePreferences((prev) => ({ ...prev, fontSize: normalized }));
  };

  const setDisplayDensity = (density: DisplayDensityType) => {
    updatePreferences((prev) => ({ ...prev, displayDensity: density }));
  };

  const setAppIcon = (iconId: string) => {
    updatePreferences((prev) => ({ ...prev, appIcon: iconId }));
  };

  const setGlobalWallpaper = (config: WallpaperConfig) => {
    updatePreferences((prev) => ({
      ...prev,
      wallpaperMode: "global",
      globalWallpaper: config,
    }));
  };

  const getWallpaperForChat = (conversationId: string): WallpaperConfig => {
    return prefs.chatWallpapers[conversationId] || prefs.globalWallpaper;
  };

  const setChatWallpaper = (conversationId: string, config: WallpaperConfig) => {
    updatePreferences((prev) => ({
      ...prev,
      wallpaperMode: "per_chat",
      chatWallpapers: { ...prev.chatWallpapers, [conversationId]: config },
    }));
  };

  const removeChatWallpaper = (conversationId: string) => {
    updatePreferences((prev) => {
      const nextMap = { ...prev.chatWallpapers };
      delete nextMap[conversationId];
      return { ...prev, chatWallpapers: nextMap };
    });
  };

  const setWallpaperOpacity = (opacity: number, conversationId?: string) => {
    if (conversationId) {
      const current = getWallpaperForChat(conversationId);
      setChatWallpaper(conversationId, { ...current, opacity });
    } else {
      setGlobalWallpaper({ ...prefs.globalWallpaper, opacity });
    }
  };

  const setWallpaperBlur = (blur: number, conversationId?: string) => {
    if (conversationId) {
      const current = getWallpaperForChat(conversationId);
      setChatWallpaper(conversationId, { ...current, blur });
    } else {
      setGlobalWallpaper({ ...prefs.globalWallpaper, blur });
    }
  };

  const resetAppearance = () => {
    setPreviewThemeId(null);
    updatePreferences(() => ({ ...DEFAULT_APPEARANCE_PREFS }), true);
  };

  return (
    <ThemeContext.Provider
      value={{
        theme: effectiveThemeId,
        currentTheme,
        setTheme,
        themeMode: prefs.themeMode,
        setThemeMode,
        scheduleStart: prefs.scheduleStart,
        scheduleEnd: prefs.scheduleEnd,
        setSchedule,
        previewThemeId,
        previewTheme,
        cancelPreview,
        applyPreviewedTheme,
        resetAppearance,
        fontSize: prefs.fontSize,
        setFontSize,
        displayDensity: prefs.displayDensity,
        setDisplayDensity,
        appIcon: prefs.appIcon,
        setAppIcon,
        globalWallpaper: prefs.globalWallpaper,
        setGlobalWallpaper,
        getWallpaperForChat,
        setChatWallpaper,
        removeChatWallpaper,
        wallpaperOpacity: prefs.globalWallpaper.opacity,
        setWallpaperOpacity,
        wallpaperBlur: prefs.globalWallpaper.blur,
        setWallpaperBlur,
        syncStatus,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
