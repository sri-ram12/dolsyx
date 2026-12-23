export interface ChatTheme {
  id: string;
  name: string;
  isFeatured?: boolean;
  primaryColor: string;
  secondaryColor: string;
  accentColor?: string;
  backgroundColor: string;
  surfaceColor: string;
  cardBackground?: string;
  navBackground?: string;
  bubbleSender: string;
  bubbleReceiver: string;
  bubbleSenderText?: string;
  bubbleReceiverText?: string;
  textPrimary: string;
  textSecondary: string;
  iconColor?: string;
  inputBarColor: string;
  dividerColor: string;
  borderColor?: string;
  shadowColor?: string;
  gradientPrimary?: string;
  isDark: boolean;
}

export type ThemeModeType = "light" | "dark" | "system" | "schedule";
export type FontSizeType = "small" | "default" | "large" | "xl" | "medium";
export type DisplayDensityType = "comfortable" | "compact";

export interface AppIconOption {
  id: string;
  name: string;
  tagline: string;
  svgUrl: string;
  pngUrl: string;
  themeColor: string;
}

export const DOLSYX_APP_ICONS: AppIconOption[] = [
  { id: "original", name: "DOLSYX Original", tagline: "Crimson twin-wing chat", svgUrl: "/icons/dolsyx-original.svg", pngUrl: "/icons/dolsyx-original-192.png", themeColor: "#BE123C" },
  { id: "neon", name: "DOLSYX Neon", tagline: "Cyber cyan-magenta chat", svgUrl: "/icons/dolsyx-neon.svg", pngUrl: "/icons/dolsyx-neon-192.png", themeColor: "#00F0FF" },
  { id: "midnight", name: "DOLSYX Midnight", tagline: "Cobalt dual-chat overlap", svgUrl: "/icons/dolsyx-midnight.svg", pngUrl: "/icons/dolsyx-midnight-192.png", themeColor: "#1D4ED8" },
  { id: "minimal", name: "DOLSYX Minimal", tagline: "Swiss Bauhaus chat", svgUrl: "/icons/dolsyx-minimal.svg", pngUrl: "/icons/dolsyx-minimal-192.png", themeColor: "#FAF7F2" },
  { id: "gradient", name: "DOLSYX Gradient", tagline: "Sunset voicewave chat", svgUrl: "/icons/dolsyx-gradient.svg", pngUrl: "/icons/dolsyx-gradient-192.png", themeColor: "#DB2777" },
  { id: "premium", name: "DOLSYX Premium", tagline: "Titanium silver & 24k gold", svgUrl: "/icons/dolsyx-premium.svg", pngUrl: "/icons/dolsyx-premium-192.png", themeColor: "#18181B" },
  { id: "glass", name: "DOLSYX Glass", tagline: "Frosted check-receipt bubble", svgUrl: "/icons/dolsyx-glass.svg", pngUrl: "/icons/dolsyx-glass-192.png", themeColor: "#0284C7" },
  { id: "amoled", name: "DOLSYX AMOLED", tagline: "Pitch black & coral ping", svgUrl: "/icons/dolsyx-amoled.svg", pngUrl: "/icons/dolsyx-amoled-192.png", themeColor: "#000000" },
];

// Core 10 Featured DOLSYX Themes + 26 Existing Built-In Android Themes (100% Backward Compatible)
export const DOLSYX_THEMES: ChatTheme[] = [
  // ── 10 FEATURED DOLSYX DESIGN SYSTEM THEMES ───────────────────────────
  {
    id: "dolsyx_original",
    name: "DOLSYX Original",
    isFeatured: true,
    primaryColor: "#0EA57A",
    secondaryColor: "#10B981",
    accentColor: "#0EA57A",
    backgroundColor: "#F4F7FA",
    surfaceColor: "#FFFFFF",
    cardBackground: "#FFFFFF",
    navBackground: "#F8FAFC",
    bubbleSender: "#D1FAE5",
    bubbleReceiver: "#FFFFFF",
    bubbleSenderText: "#064E3B",
    bubbleReceiverText: "#0F172A",
    textPrimary: "#0F172A",
    textSecondary: "#475569",
    iconColor: "#334155",
    inputBarColor: "#FFFFFF",
    dividerColor: "#E2E8F0",
    borderColor: "#E2E8F0",
    shadowColor: "rgba(15, 23, 42, 0.08)",
    gradientPrimary: "linear-gradient(135deg, #0EA57A, #10B981)",
    isDark: false,
  },
  // 2. Midnight Black (Charcoal Dark Default)
  {
    id: "midnight_black",
    name: "Midnight Black",
    isFeatured: true,
    primaryColor: "#10B981",
    secondaryColor: "#34D399",
    accentColor: "#10B981",
    backgroundColor: "#12171D",
    surfaceColor: "#1B222B",
    cardBackground: "#1F2732",
    navBackground: "#161C24",
    bubbleSender: "#065F46",
    bubbleReceiver: "#222B36",
    bubbleSenderText: "#ECFDF5",
    bubbleReceiverText: "#F1F5F9",
    textPrimary: "#F1F5F9",
    textSecondary: "#94A3B8",
    iconColor: "#CBD5E1",
    inputBarColor: "#1B222B",
    dividerColor: "#2B3544",
    borderColor: "#2B3544",
    shadowColor: "rgba(0, 0, 0, 0.45)",
    gradientPrimary: "linear-gradient(135deg, #059669, #10B981)",
    isDark: true,
  },
  // 3. Ocean Blue
  {
    id: "ocean_blue",
    name: "Ocean Blue",
    isFeatured: true,
    primaryColor: "#0284C7",
    secondaryColor: "#38BDF8",
    backgroundColor: "#EFF6FF",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#BAE6FD",
    bubbleReceiver: "#FFFFFF",
    bubbleSenderText: "#0C4A6E",
    textPrimary: "#0F172A",
    textSecondary: "#0369A1",
    inputBarColor: "#FFFFFF",
    dividerColor: "#DBEAFE",
    isDark: false,
  },
  // 4. Emerald Green
  {
    id: "emerald_green",
    name: "Emerald Green",
    isFeatured: true,
    primaryColor: "#059669",
    secondaryColor: "#34D399",
    backgroundColor: "#ECFDF5",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#A7F3D0",
    bubbleReceiver: "#FFFFFF",
    bubbleSenderText: "#064E3B",
    textPrimary: "#064E3B",
    textSecondary: "#047857",
    inputBarColor: "#FFFFFF",
    dividerColor: "#D1FAE5",
    isDark: false,
  },
  // 5. Royal Purple
  {
    id: "royal_purple",
    name: "Royal Purple",
    isFeatured: true,
    primaryColor: "#7C3AED",
    secondaryColor: "#A855F7",
    backgroundColor: "#161124",
    surfaceColor: "#211936",
    bubbleSender: "#5B21B6",
    bubbleReceiver: "#2B2145",
    bubbleSenderText: "#F5F3FF",
    textPrimary: "#F5F3FF",
    textSecondary: "#C4B5FD",
    inputBarColor: "#211936",
    dividerColor: "#3B2D5E",
    isDark: true,
  },
  // 6. Sunset Orange
  {
    id: "sunset_orange",
    name: "Sunset Orange",
    isFeatured: true,
    primaryColor: "#EA580C",
    secondaryColor: "#FB923C",
    backgroundColor: "#FFF7ED",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#FED7AA",
    bubbleReceiver: "#FFFFFF",
    bubbleSenderText: "#431407",
    textPrimary: "#431407",
    textSecondary: "#9A3412",
    inputBarColor: "#FFFFFF",
    dividerColor: "#FFEDD5",
    isDark: false,
  },
  // 7. Rose Pink
  {
    id: "rose_pink",
    name: "Rose Pink",
    isFeatured: true,
    primaryColor: "#DB2777",
    secondaryColor: "#F472B6",
    backgroundColor: "#FDF2F8",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#FBCFE8",
    bubbleReceiver: "#FFFFFF",
    bubbleSenderText: "#500724",
    textPrimary: "#500724",
    textSecondary: "#9D174D",
    inputBarColor: "#FFFFFF",
    dividerColor: "#FCE7F3",
    isDark: false,
  },
  // 8. Minimal Grey
  {
    id: "minimal_grey",
    name: "Minimal Grey",
    isFeatured: true,
    primaryColor: "#475569",
    secondaryColor: "#64748B",
    backgroundColor: "#F1F5F9",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#E2E8F0",
    bubbleReceiver: "#FFFFFF",
    bubbleSenderText: "#0F172A",
    textPrimary: "#0F172A",
    textSecondary: "#475569",
    inputBarColor: "#FFFFFF",
    dividerColor: "#CBD5E1",
    isDark: false,
  },
  // 9. AMOLED Black
  {
    id: "amoled_black",
    name: "AMOLED Black",
    isFeatured: true,
    primaryColor: "#22C55E",
    secondaryColor: "#4ADE80",
    backgroundColor: "#000000",
    surfaceColor: "#0A0A0D",
    cardBackground: "#101014",
    bubbleSender: "#14532D",
    bubbleReceiver: "#16161B",
    bubbleSenderText: "#F0FDF4",
    textPrimary: "#FAFAFA",
    textSecondary: "#A1A1AA",
    inputBarColor: "#0A0A0D",
    dividerColor: "#1F1F26",
    isDark: true,
  },
  // 10. Arctic White
  {
    id: "arctic_white",
    name: "Arctic White",
    isFeatured: true,
    primaryColor: "#2563EB",
    secondaryColor: "#60A5FA",
    backgroundColor: "#FAFCFF",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#DBEAFE",
    bubbleReceiver: "#FFFFFF",
    bubbleSenderText: "#1E3A8A",
    textPrimary: "#0F172A",
    textSecondary: "#64748B",
    inputBarColor: "#FFFFFF",
    dividerColor: "#E2E8F0",
    isDark: false,
  },

  // ── LEGACY BUILT-IN ANDROID THEMES (100% BACKWARD COMPATIBLE) ─────────
  // 1. WhatsApp Green (Default Legacy)
  {
    id: "default_whatsapp",
    name: "WhatsApp Green",
    primaryColor: "#128C7E",
    secondaryColor: "#25D366",
    backgroundColor: "#ECE5DD",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#E2FFC7",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#000000",
    textSecondary: "#757575",
    inputBarColor: "#FFFFFF",
    dividerColor: "#E0E0E0",
    isDark: false,
  },
  // 4. Purple Galaxy
  {
    id: "purple_galaxy",
    name: "Purple Galaxy",
    primaryColor: "#4A148C",
    secondaryColor: "#7B1FA2",
    backgroundColor: "#120024",
    surfaceColor: "#2A004F",
    bubbleSender: "#5E35B1",
    bubbleReceiver: "#311B92",
    textPrimary: "#FFFFFF",
    textSecondary: "#B39DDB",
    inputBarColor: "#2A004F",
    dividerColor: "#4527A0",
    isDark: true,
  },
  // 7. Cyber Neon
  {
    id: "cyber_neon",
    name: "Cyber Neon",
    primaryColor: "#00E5FF",
    secondaryColor: "#FF007F",
    backgroundColor: "#000000",
    surfaceColor: "#111111",
    bubbleSender: "#00838F",
    bubbleReceiver: "#212121",
    textPrimary: "#FFFFFF",
    textSecondary: "#00E5FF",
    inputBarColor: "#111111",
    dividerColor: "#333333",
    isDark: true,
  },
  // 8. Forest Green
  {
    id: "forest_green",
    name: "Forest Green",
    primaryColor: "#2E7D32",
    secondaryColor: "#4CAF50",
    backgroundColor: "#E8F5E9",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#C8E6C9",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#1B5E20",
    textSecondary: "#388E3C",
    inputBarColor: "#FFFFFF",
    dividerColor: "#A5D6A7",
    isDark: false,
  },
  // 9. Minimal White
  {
    id: "minimal_white",
    name: "Minimal White",
    primaryColor: "#000000",
    secondaryColor: "#333333",
    backgroundColor: "#F5F5F5",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#E0E0E0",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#000000",
    textSecondary: "#757575",
    inputBarColor: "#FFFFFF",
    dividerColor: "#EEEEEE",
    isDark: false,
  },
  // 10. Deep Space
  {
    id: "deep_space",
    name: "Deep Space",
    primaryColor: "#1A237E",
    secondaryColor: "#3949AB",
    backgroundColor: "#000000",
    surfaceColor: "#121212",
    bubbleSender: "#283593",
    bubbleReceiver: "#1C1C1C",
    textPrimary: "#E8EAF6",
    textSecondary: "#7986CB",
    inputBarColor: "#121212",
    dividerColor: "#303F9F",
    isDark: true,
  },
  // 11. Cherry Blossom
  {
    id: "cherry_blossom",
    name: "Cherry Blossom",
    primaryColor: "#F06292",
    secondaryColor: "#F48FB1",
    backgroundColor: "#FCE4EC",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#F8BBD0",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#880E4F",
    textSecondary: "#C2185B",
    inputBarColor: "#FFFFFF",
    dividerColor: "#F48FB1",
    isDark: false,
  },
  // 12. Golden Horizon
  {
    id: "golden_horizon",
    name: "Golden Horizon",
    primaryColor: "#FFB300",
    secondaryColor: "#FFCA28",
    backgroundColor: "#FFF8E1",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#FFE082",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#5D4037",
    textSecondary: "#8D6E63",
    inputBarColor: "#FFFFFF",
    dividerColor: "#FFE082",
    isDark: false,
  },
  // 13. Mint Breeze
  {
    id: "mint_breeze",
    name: "Mint Breeze",
    primaryColor: "#00BFA5",
    secondaryColor: "#1DE9B6",
    backgroundColor: "#E0F2F1",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#B2DFDB",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#004D40",
    textSecondary: "#00796B",
    inputBarColor: "#FFFFFF",
    dividerColor: "#80CBC4",
    isDark: false,
  },
  // 14. Titanium Eclipse
  {
    id: "titanium_eclipse",
    name: "Titanium Eclipse",
    primaryColor: "#38BDF8",
    secondaryColor: "#0EA5E9",
    backgroundColor: "#0F172A",
    surfaceColor: "#1E293B",
    bubbleSender: "#0369A1",
    bubbleReceiver: "#334155",
    textPrimary: "#F8FAFC",
    textSecondary: "#94A3B8",
    inputBarColor: "#1E293B",
    dividerColor: "#0284C7",
    isDark: true,
  },
  // 15. Royal Purple
  {
    id: "royal_purple",
    name: "Royal Purple",
    primaryColor: "#6200EA",
    secondaryColor: "#651FFF",
    backgroundColor: "#EDE7F6",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#D1C4E9",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#311B92",
    textSecondary: "#512DA8",
    inputBarColor: "#FFFFFF",
    dividerColor: "#B39DDB",
    isDark: false,
  },
  // 16. Slate Gray
  {
    id: "slate_gray",
    name: "Slate Gray",
    primaryColor: "#607D8B",
    secondaryColor: "#78909C",
    backgroundColor: "#ECEFF1",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#CFD8DC",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#263238",
    textSecondary: "#455A64",
    inputBarColor: "#FFFFFF",
    dividerColor: "#B0BEC5",
    isDark: false,
  },
  // 17. Emerald Oasis
  {
    id: "emerald_oasis",
    name: "Emerald Oasis",
    primaryColor: "#00695C",
    secondaryColor: "#00897B",
    backgroundColor: "#E0F2F1",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#80CBC4",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#004D40",
    textSecondary: "#00695C",
    inputBarColor: "#FFFFFF",
    dividerColor: "#B2DFDB",
    isDark: false,
  },
  // 18. Nordic Ice
  {
    id: "nordic_ice",
    name: "Nordic Ice",
    primaryColor: "#0288D1",
    secondaryColor: "#03A9F4",
    backgroundColor: "#E1F5FE",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#81D4FA",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#01579B",
    textSecondary: "#0288D1",
    inputBarColor: "#FFFFFF",
    dividerColor: "#B3E5FC",
    isDark: false,
  },
  // 19. Tokyo Cyberpunk
  {
    id: "tokyo_cyberpunk",
    name: "Tokyo Cyberpunk",
    primaryColor: "#FF007F",
    secondaryColor: "#00E5FF",
    backgroundColor: "#0D0221",
    surfaceColor: "#19053A",
    bubbleSender: "#5E0035",
    bubbleReceiver: "#260C4C",
    textPrimary: "#FFFFFF",
    textSecondary: "#FF007F",
    inputBarColor: "#19053A",
    dividerColor: "#4A0033",
    isDark: true,
  },
  // 20. Coffee Espresso
  {
    id: "coffee_espresso",
    name: "Coffee Espresso",
    primaryColor: "#4E342E",
    secondaryColor: "#6D4C41",
    backgroundColor: "#EFEBE9",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#D7CCC8",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#3E2723",
    textSecondary: "#5D4037",
    inputBarColor: "#FFFFFF",
    dividerColor: "#BCAAA4",
    isDark: false,
  },
  // 21. Nordic Aurora
  {
    id: "nordic_aurora",
    name: "Nordic Aurora",
    primaryColor: "#10B981",
    secondaryColor: "#06B6D4",
    backgroundColor: "#0A192F",
    surfaceColor: "#112240",
    bubbleSender: "#065F46",
    bubbleReceiver: "#1E3A5F",
    textPrimary: "#E2E8F0",
    textSecondary: "#64FFDA",
    inputBarColor: "#112240",
    dividerColor: "#0D9488",
    isDark: true,
  },
  // 22. Lavender Dreams
  {
    id: "lavender_dreams",
    name: "Lavender Dreams",
    primaryColor: "#7E57C2",
    secondaryColor: "#9575CD",
    backgroundColor: "#F3E5F5",
    surfaceColor: "#FFFFFF",
    bubbleSender: "#D1C4E9",
    bubbleReceiver: "#FFFFFF",
    textPrimary: "#4A148C",
    textSecondary: "#6A1B9A",
    inputBarColor: "#FFFFFF",
    dividerColor: "#E1BEE7",
    isDark: false,
  },
  // 23. Cyberpunk Neon
  {
    id: "cyberpunk_neon",
    name: "Cyberpunk Neon",
    primaryColor: "#EC4899",
    secondaryColor: "#A855F7",
    backgroundColor: "#0B0C16",
    surfaceColor: "#18152E",
    bubbleSender: "#701A75",
    bubbleReceiver: "#2E1065",
    textPrimary: "#FDF4FF",
    textSecondary: "#F472B6",
    inputBarColor: "#18152E",
    dividerColor: "#A855F7",
    isDark: true,
  },
  // 24. Amethyst Glow
  {
    id: "amethyst_glow",
    name: "Amethyst Glow",
    primaryColor: "#8E24AA",
    secondaryColor: "#AB47BC",
    backgroundColor: "#14031B",
    surfaceColor: "#260633",
    bubbleSender: "#6A1B9A",
    bubbleReceiver: "#380949",
    textPrimary: "#F3E5F5",
    textSecondary: "#CE93D8",
    inputBarColor: "#260633",
    dividerColor: "#4A148C",
    isDark: true,
  },
  // 25. Velvet Midnight
  {
    id: "velvet_midnight",
    name: "Velvet Midnight",
    primaryColor: "#8B5CF6",
    secondaryColor: "#C084FC",
    backgroundColor: "#130E26",
    surfaceColor: "#221742",
    bubbleSender: "#581C87",
    bubbleReceiver: "#3B1E6D",
    textPrimary: "#FAF5FF",
    textSecondary: "#D8B4FE",
    inputBarColor: "#221742",
    dividerColor: "#7C3AED",
    isDark: true,
  },
  // 26. Titanium Stealth
  {
    id: "titanium_stealth",
    name: "Titanium Stealth",
    primaryColor: "#37474F",
    secondaryColor: "#455A64",
    backgroundColor: "#101417",
    surfaceColor: "#1C2328",
    bubbleSender: "#263238",
    bubbleReceiver: "#1E272C",
    textPrimary: "#ECEFF1",
    textSecondary: "#90A4AE",
    inputBarColor: "#1C2328",
    dividerColor: "#37474F",
    isDark: true,
  },
];

// Map of 20 Solid Colors identical to Android WallpaperSelectionScreen
export const WALLPAPER_SOLID_COLORS = [
  "#000000", "#FFFFFF", "#004D40", "#01579B", "#4DD0E1",
  "#4A148C", "#9C27B0", "#1A237E", "#E65100", "#FF7043",
  "#E91E63", "#FFAB91", "#00BFA5", "#827717", "#4E342E",
  "#006064", "#00BCD4", "#3F51B5", "#212121", "#424242",
];

// Map of 30 Gradient Patterns identical to Android WallpaperSelectionScreen
export const WALLPAPER_GRADIENT_PATTERNS = [
  { id: "sunset", label: "Sunset", colors: ["#ff7e5f", "#feb47b"] },
  { id: "ocean", label: "Ocean", colors: ["#00c6ff", "#0072ff"] },
  { id: "mint", label: "Mint", colors: ["#f79d00", "#64f38c"] },
  { id: "pink", label: "Pink", colors: ["#f953c6", "#b91d73"] },
  { id: "green", label: "Green", colors: ["#11998e", "#38ef7d"] },
  { id: "purple", label: "Purple", colors: ["#8e2de2", "#4a00e0"] },
  { id: "sky", label: "Sky", colors: ["#4ca1af", "#c4e0e5"] },
  { id: "contrast", label: "Contrast", colors: ["#108dc7", "#ef8e38"] },
  { id: "fire", label: "Fire", colors: ["#fc4a1a", "#f7b733"] },
  { id: "deep", label: "Deep", colors: ["#2b5876", "#4e4376"] },
  { id: "neon_violet", label: "Neon Violet", colors: ["#7f00ff", "#e100ff"] },
  { id: "cyber_cyan", label: "Cyber Cyan", colors: ["#00f2fe", "#4facfe"] },
  { id: "peach_sorbet", label: "Peach Sorbet", colors: ["#fa709a", "#fee140"] },
  { id: "teal_midnight", label: "Teal Midnight", colors: ["#30cfd0", "#330867"] },
  { id: "aurora_mint", label: "Aurora Mint", colors: ["#a8ff78", "#78ffd6"] },
  { id: "flamingo_red", label: "Flamingo Red", colors: ["#ff0844", "#ffb199"] },
  { id: "nordic_sky", label: "Nordic Sky", colors: ["#0f172a", "#38bdf8"] },
  { id: "electric_indigo", label: "Electric Indigo", colors: ["#b92b27", "#1565c0"] },
  { id: "velvet_dusk", label: "Velvet Dusk", colors: ["#3a1c71", "#d76d77"] },
  { id: "emerald_glow", label: "Emerald Glow", colors: ["#43e97b", "#38f9d7"] },
  { id: "rose_pastel", label: "Rose Pastel", colors: ["#ff9a9e", "#fecfef"] },
  { id: "royal_orbit", label: "Royal Orbit", colors: ["#6a11cb", "#2575fc"] },
  { id: "titanium_slate", label: "Titanium Slate", colors: ["#0f172a", "#1e293b"] },
  { id: "night_shadow", label: "Night Shadow", colors: ["#141e30", "#243b55"] },
  { id: "obsidian_dark", label: "Obsidian Dark", colors: ["#000000", "#434343"] },
  { id: "crimson_pulse", label: "Crimson Pulse", colors: ["#f857a6", "#ff5858"] },
  { id: "lavender_mist", label: "Lavender Mist", colors: ["#e0c3fc", "#8ec5fc"] },
  { id: "ice_cloud", label: "Ice Cloud", colors: ["#c2e9fb", "#a1c4fd"] },
  { id: "gold_rush", label: "Gold Rush", colors: ["#ffd269", "#ff4500"] },
  { id: "cosmic_rose", label: "Cosmic Rose", colors: ["#1d2b64", "#f8cdda"] },
];

export interface WallpaperConfig {
  type: "default" | "solid" | "pattern" | "custom";
  value: string; // Hex color, comma-separated gradient hexes, or image data URL/url
  opacity: number; // 0.05 to 1.0
  blur: number; // 0 to 10px
}

export const DEFAULT_WALLPAPER: WallpaperConfig = {
  type: "default",
  value: "",
  opacity: 1.0,
  blur: 0,
};

export function getThemeById(id: string): ChatTheme {
  const found = DOLSYX_THEMES.find((t) => t.id === id);
  return found || DOLSYX_THEMES[0];
}

export function isScheduleDarkNow(scheduleStart = "22:00", scheduleEnd = "07:00", nowDate = new Date()): boolean {
  const parseMin = (hhmm: string): number => {
    const parts = hhmm.split(":");
    const h = Number(parts[0] ?? 0);
    const m = Number(parts[1] ?? 0);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const currentMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const startMin = parseMin(scheduleStart);
  const endMin = parseMin(scheduleEnd);

  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight window (e.g. 22:00 -> 07:00)
  return currentMin >= startMin || currentMin < endMin;
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const parse = (h: string) => {
    const clean = h.replace("#", "");
    const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
    const n = parseInt(full, 16);
    if (Number.isNaN(n)) return [14, 165, 122];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  const mix = (a: number, b: number) => Math.round(a * (1 - w) + b * w).toString(16).padStart(2, "0");
  return `#${mix(r1, r2)}${mix(g1, g2)}${mix(b1, b2)}`;
}

export function resolveEffectiveTheme(
  selectedThemeId: string,
  themeMode: ThemeModeType,
  scheduleStart = "22:00",
  scheduleEnd = "07:00",
  systemPrefersDark = false
): ChatTheme {
  const chosen = getThemeById(selectedThemeId);
  let targetDark = chosen.isDark;

  if (themeMode === "light") targetDark = false;
  else if (themeMode === "dark") targetDark = true;
  else if (themeMode === "system") targetDark = systemPrefersDark;
  else if (themeMode === "schedule") targetDark = isScheduleDarkNow(scheduleStart, scheduleEnd);

  if (chosen.isDark === targetDark) {
    return chosen;
  }

  // Pair light <-> dark counterpart cleanly while preserving each theme's distinct chat bubble hue
  const baseDark = getThemeById("midnight_black");
  const baseLight = getThemeById("dolsyx_original");

  if (targetDark) {
    const adaptedBubble = chosen.id === "midnight_black" || chosen.id === "amoled_black"
      ? chosen.bubbleSender
      : mixHex(chosen.primaryColor, "#0B1120", 0.32);
    return {
      ...baseDark,
      id: chosen.id,
      name: chosen.name,
      primaryColor: chosen.primaryColor,
      secondaryColor: chosen.secondaryColor,
      accentColor: chosen.accentColor || chosen.primaryColor,
      bubbleSender: adaptedBubble,
      bubbleSenderText: "#FFFFFF",
      isDark: true,
    };
  }

  const adaptedLightBubble = chosen.id === "dolsyx_original"
    ? chosen.bubbleSender
    : mixHex(chosen.primaryColor, "#FFFFFF", 0.78);
  return {
    ...baseLight,
    id: chosen.id,
    name: chosen.name,
    primaryColor: chosen.primaryColor,
    secondaryColor: chosen.secondaryColor,
    accentColor: chosen.accentColor || chosen.primaryColor,
    bubbleSender: adaptedLightBubble,
    bubbleSenderText: "#0F172A",
    isDark: false,
  };
}

export function applyDynamicAppIcon(appIconId: string) {
  if (typeof document === "undefined") return;
  const iconDef = DOLSYX_APP_ICONS.find((i) => i.id === appIconId) || DOLSYX_APP_ICONS[0]!;

  // Update browser tab favicon dynamically
  let linkEl = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!linkEl) {
    linkEl = document.createElement("link");
    linkEl.rel = "icon";
    document.head.appendChild(linkEl);
  }
  linkEl.type = "image/png";
  linkEl.href = iconDef.pngUrl;

  let appleTouch = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
  if (!appleTouch) {
    appleTouch = document.createElement("link");
    appleTouch.rel = "apple-touch-icon";
    document.head.appendChild(appleTouch);
  }
  appleTouch.href = iconDef.pngUrl;

  // Update browser address bar / PWA theme-color
  let metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!metaTheme) {
    metaTheme = document.createElement("meta");
    metaTheme.name = "theme-color";
    document.head.appendChild(metaTheme);
  }
  metaTheme.content = iconDef.themeColor;
}

export function applyThemeToDocument(
  theme: ChatTheme,
  fontSize: FontSizeType = "default",
  displayDensity: DisplayDensityType = "comfortable",
  appIconId = "original"
) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  const accent = theme.accentColor || theme.primaryColor;

  // Centralized Design Tokens
  root.style.setProperty("--theme-primary", theme.primaryColor);
  root.style.setProperty("--theme-secondary", theme.secondaryColor);
  root.style.setProperty("--theme-accent", accent);
  root.style.setProperty("--theme-accent-hover", theme.secondaryColor);
  root.style.setProperty("--theme-accent-text", "#ffffff");

  root.style.setProperty("--theme-bg-app", theme.backgroundColor);
  root.style.setProperty("--theme-bg-container", theme.isDark ? "rgba(255, 255, 255, 0.02)" : "rgba(255, 255, 255, 0.85)");
  root.style.setProperty("--theme-surface", theme.surfaceColor);
  root.style.setProperty("--theme-card-bg", theme.cardBackground || theme.surfaceColor);
  root.style.setProperty("--theme-nav-bg", theme.navBackground || theme.surfaceColor);
  root.style.setProperty("--theme-bg-sidebar", theme.surfaceColor);
  root.style.setProperty("--theme-bg-sidebar-header", theme.navBackground || theme.surfaceColor);
  root.style.setProperty("--theme-bg-sidebar-search", theme.isDark ? "rgba(255, 255, 255, 0.06)" : "rgba(15, 23, 42, 0.05)");
  root.style.setProperty("--theme-bg-sidebar-item-active", theme.isDark ? "rgba(255, 255, 255, 0.09)" : "rgba(15, 23, 42, 0.06)");
  root.style.setProperty("--theme-bg-sidebar-item-hover", theme.isDark ? "rgba(255, 255, 255, 0.05)" : "rgba(15, 23, 42, 0.04)");

  root.style.setProperty("--theme-divider", theme.dividerColor);
  root.style.setProperty("--theme-border-color", theme.borderColor || theme.dividerColor);

  root.style.setProperty("--theme-text-primary", theme.textPrimary);
  root.style.setProperty("--theme-text-secondary", theme.textSecondary);
  root.style.setProperty("--theme-icon-color", theme.iconColor || theme.textSecondary);

  root.style.setProperty("--theme-bubble-sent", theme.bubbleSender);
  root.style.setProperty("--theme-bubble-received", theme.bubbleReceiver);
  root.style.setProperty("--theme-bubble-sent-text", theme.bubbleSenderText || theme.textPrimary);
  root.style.setProperty("--theme-bubble-received-text", theme.bubbleReceiverText || theme.textPrimary);
  root.style.setProperty("--theme-checkmark-color", theme.secondaryColor);

  root.style.setProperty("--theme-bg-chat", theme.backgroundColor);
  root.style.setProperty("--theme-bg-chat-header", theme.navBackground || theme.surfaceColor);
  root.style.setProperty("--theme-bg-chat-input", theme.inputBarColor);
  root.style.setProperty("--theme-bg-chat-input-field", theme.isDark ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.05)");
  root.style.setProperty("--theme-button-bg", theme.primaryColor);
  root.style.setProperty("--theme-button-text", "#ffffff");
  root.style.setProperty("--theme-selection-bg", theme.isDark ? "rgba(16, 185, 129, 0.22)" : "rgba(14, 165, 122, 0.14)");

  // Semantic state tokens
  root.style.setProperty("--theme-error", theme.isDark ? "#F87171" : "#DC2626");
  root.style.setProperty("--theme-success", theme.isDark ? "#34D399" : "#059669");
  root.style.setProperty("--theme-warning", theme.isDark ? "#FBBF24" : "#D97706");
  root.style.setProperty("--theme-shadow", theme.shadowColor || (theme.isDark ? "rgba(0, 0, 0, 0.45)" : "rgba(15, 23, 42, 0.08)"));
  root.style.setProperty("--theme-gradient", theme.gradientPrimary || `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})`);
  root.style.setProperty("--theme-radius", "14px");

  // Font Scale Classes
  const normalizedFont = fontSize === "medium" ? "default" : fontSize;
  root.classList.remove("font-scale-small", "font-scale-medium", "font-scale-default", "font-scale-large", "font-scale-xl");
  root.classList.add(`font-scale-${normalizedFont}`);

  // Display Density Classes & Spacing Variables
  root.classList.remove("density-comfortable", "density-compact");
  root.classList.add(`density-${displayDensity}`);
  if (displayDensity === "compact") {
    root.style.setProperty("--chat-density-gap", "0.25rem");
    root.style.setProperty("--chat-bubble-pad-y", "0.35rem");
    root.style.setProperty("--chat-bubble-pad-x", "0.65rem");
    root.style.setProperty("--list-row-pad-y", "0.5rem");
  } else {
    root.style.setProperty("--chat-density-gap", "0.55rem");
    root.style.setProperty("--chat-bubble-pad-y", "0.55rem");
    root.style.setProperty("--chat-bubble-pad-x", "0.9rem");
    root.style.setProperty("--list-row-pad-y", "0.75rem");
  }

  root.style.colorScheme = theme.isDark ? "dark" : "light";
  root.setAttribute("data-theme-mode", theme.isDark ? "dark" : "light");

  applyDynamicAppIcon(appIconId);
}
