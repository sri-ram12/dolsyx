import 'package:flutter/material.dart';
import 'chat_theme_model.dart';

class DolsyxAppIconOption {
  final String id;
  final String name;
  final String tagline;
  final Color bgStart;
  final Color bgEnd;
  final Color bubbleColor;
  final Color markColor;

  const DolsyxAppIconOption({
    required this.id,
    required this.name,
    required this.tagline,
    required this.bgStart,
    required this.bgEnd,
    required this.bubbleColor,
    required this.markColor,
  });
}

class ThemeManager {
  static const List<DolsyxAppIconOption> appIcons = [
    DolsyxAppIconOption(id: 'original', name: 'DOLSYX Original', tagline: 'Crimson twin-wing chat', bgStart: Color(0xFF4C0519), bgEnd: Color(0xFFFB7185), bubbleColor: Color(0xFFFFFFFF), markColor: Color(0xFFBE123C)),
    DolsyxAppIconOption(id: 'neon', name: 'DOLSYX Neon', tagline: 'Cyber cyan-magenta chat', bgStart: Color(0xFF070710), bgEnd: Color(0xFF1E1B4B), bubbleColor: Color(0xFF00F0FF), markColor: Color(0xFFD946EF)),
    DolsyxAppIconOption(id: 'midnight', name: 'DOLSYX Midnight', tagline: 'Cobalt dual-chat overlap', bgStart: Color(0xFF0F172A), bgEnd: Color(0xFF7C3AED), bubbleColor: Color(0xFFFFFFFF), markColor: Color(0xFF38BDF8)),
    DolsyxAppIconOption(id: 'minimal', name: 'DOLSYX Minimal', tagline: 'Swiss Bauhaus chat', bgStart: Color(0xFFFAF7F2), bgEnd: Color(0xFFEDE9FE), bubbleColor: Color(0xFF1D4ED8), markColor: Color(0xFFF59E0B)),
    DolsyxAppIconOption(id: 'gradient', name: 'DOLSYX Gradient', tagline: 'Sunset voicewave chat', bgStart: Color(0xFF500724), bgEnd: Color(0xFFFB923C), bubbleColor: Color(0xFFFFFFFF), markColor: Color(0xFFDB2777)),
    DolsyxAppIconOption(id: 'premium', name: 'DOLSYX Premium', tagline: 'Titanium & 24k gold', bgStart: Color(0xFF27272A), bgEnd: Color(0xFF09090B), bubbleColor: Color(0xFFF4F4F5), markColor: Color(0xFFF59E0B)),
    DolsyxAppIconOption(id: 'glass', name: 'DOLSYX Glass', tagline: 'Frosted receipt bubble', bgStart: Color(0xFF082F49), bgEnd: Color(0xFF4F46E5), bubbleColor: Color(0xFFFFFFFF), markColor: Color(0xFF38BDF8)),
    DolsyxAppIconOption(id: 'amoled', name: 'DOLSYX AMOLED', tagline: 'Pitch black & coral ping', bgStart: Color(0xFF000000), bgEnd: Color(0xFF09090B), bubbleColor: Color(0xFFF4F4F5), markColor: Color(0xFFF43F5E)),
  ];

  static const List<ChatThemeModel> builtInThemes = [
    // ── 10 FEATURED DOLSYX COLLECTION THEMES ──────────────────────────
    ChatThemeModel(
      id: 'dolsyx_original',
      name: 'DOLSYX Original',
      isFeatured: true,
      primaryColor: Color(0xFF0EA57A),
      secondaryColor: Color(0xFF10B981),
      accentColor: Color(0xFF0EA57A),
      backgroundColor: Color(0xFFF4F7FA),
      surfaceColor: Color(0xFFFFFFFF),
      cardBackground: Color(0xFFFFFFFF),
      navBackground: Color(0xFFF8FAFC),
      bubbleSender: Color(0xFFD1FAE5),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF0F172A),
      textSecondary: Color(0xFF475569),
      iconColor: Color(0xFF334155),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFE2E8F0),
      borderColor: Color(0xFFE2E8F0),
    ),
    ChatThemeModel(
      id: 'midnight_black',
      name: 'Midnight Black',
      isFeatured: true,
      primaryColor: Color(0xFF10B981),
      secondaryColor: Color(0xFF34D399),
      accentColor: Color(0xFF10B981),
      backgroundColor: Color(0xFF12171D),
      surfaceColor: Color(0xFF1B222B),
      cardBackground: Color(0xFF1F2732),
      navBackground: Color(0xFF161C24),
      bubbleSender: Color(0xFF065F46),
      bubbleReceiver: Color(0xFF222B36),
      textPrimary: Color(0xFFF1F5F9),
      textSecondary: Color(0xFF94A3B8),
      iconColor: Color(0xFFCBD5E1),
      inputBarColor: Color(0xFF1B222B),
      dividerColor: Color(0xFF2B3544),
      borderColor: Color(0xFF2B3544),
    ),
    ChatThemeModel(
      id: 'ocean_blue',
      name: 'Ocean Blue',
      isFeatured: true,
      primaryColor: Color(0xFF0284C7),
      secondaryColor: Color(0xFF38BDF8),
      backgroundColor: Color(0xFFEFF6FF),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFBAE6FD),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF0F172A),
      textSecondary: Color(0xFF0369A1),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFDBEAFE),
    ),
    ChatThemeModel(
      id: 'emerald_green',
      name: 'Emerald Green',
      isFeatured: true,
      primaryColor: Color(0xFF059669),
      secondaryColor: Color(0xFF34D399),
      backgroundColor: Color(0xFFECFDF5),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFA7F3D0),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF064E3B),
      textSecondary: Color(0xFF047857),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFD1FAE5),
    ),
    ChatThemeModel(
      id: 'royal_purple',
      name: 'Royal Purple',
      isFeatured: true,
      primaryColor: Color(0xFF7C3AED),
      secondaryColor: Color(0xFFA855F7),
      backgroundColor: Color(0xFF161124),
      surfaceColor: Color(0xFF211936),
      bubbleSender: Color(0xFF5B21B6),
      bubbleReceiver: Color(0xFF2B2145),
      textPrimary: Color(0xFFF5F3FF),
      textSecondary: Color(0xFFC4B5FD),
      inputBarColor: Color(0xFF211936),
      dividerColor: Color(0xFF3B2D5E),
    ),
    ChatThemeModel(
      id: 'sunset_orange',
      name: 'Sunset Orange',
      isFeatured: true,
      primaryColor: Color(0xFFEA580C),
      secondaryColor: Color(0xFFFB923C),
      backgroundColor: Color(0xFFFFF7ED),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFFED7AA),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF431407),
      textSecondary: Color(0xFF9A3412),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFFFEDD5),
    ),
    ChatThemeModel(
      id: 'rose_pink',
      name: 'Rose Pink',
      isFeatured: true,
      primaryColor: Color(0xFFDB2777),
      secondaryColor: Color(0xFFF472B6),
      backgroundColor: Color(0xFFFDF2F8),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFFBCFE8),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF500724),
      textSecondary: Color(0xFF9D174D),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFFCE7F3),
    ),
    ChatThemeModel(
      id: 'minimal_grey',
      name: 'Minimal Grey',
      isFeatured: true,
      primaryColor: Color(0xFF475569),
      secondaryColor: Color(0xFF64748B),
      backgroundColor: Color(0xFFF1F5F9),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFE2E8F0),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF0F172A),
      textSecondary: Color(0xFF475569),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFCBD5E1),
    ),
    ChatThemeModel(
      id: 'amoled_black',
      name: 'AMOLED Black',
      isFeatured: true,
      primaryColor: Color(0xFF22C55E),
      secondaryColor: Color(0xFF4ADE80),
      backgroundColor: Color(0xFF000000),
      surfaceColor: Color(0xFF0A0A0D),
      cardBackground: Color(0xFF101014),
      bubbleSender: Color(0xFF14532D),
      bubbleReceiver: Color(0xFF16161B),
      textPrimary: Color(0xFFFAFAFA),
      textSecondary: Color(0xFFA1A1AA),
      inputBarColor: Color(0xFF0A0A0D),
      dividerColor: Color(0xFF1F1F26),
    ),
    ChatThemeModel(
      id: 'arctic_white',
      name: 'Arctic White',
      isFeatured: true,
      primaryColor: Color(0xFF2563EB),
      secondaryColor: Color(0xFF60A5FA),
      backgroundColor: Color(0xFFFAFCFF),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFDBEAFE),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF0F172A),
      textSecondary: Color(0xFF64748B),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFE2E8F0),
    ),
    // ── LEGACY BUILT-IN THEMES (100% BACKWARD COMPATIBLE) ────────────
    // 1. WhatsApp Green (Default Legacy)
    ChatThemeModel(
      id: 'default_whatsapp',
      name: 'WhatsApp Green',
      primaryColor: Color(0xFF128C7E),
      secondaryColor: Color(0xFF25D366),
      backgroundColor: Color(0xFFECE5DD),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFE2FFC7), // Light green
      bubbleReceiver: Color(0xFFFFFFFF), // White
      textPrimary: Color(0xFF000000),
      textSecondary: Color(0xFF757575),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFE0E0E0),
    ),
    // 4. Purple Galaxy
    ChatThemeModel(
      id: 'purple_galaxy',
      name: 'Purple Galaxy',
      primaryColor: Color(0xFF4A148C),
      secondaryColor: Color(0xFF7B1FA2),
      backgroundColor: Color(0xFF120024),
      surfaceColor: Color(0xFF2A004F),
      bubbleSender: Color(0xFF5E35B1),
      bubbleReceiver: Color(0xFF311B92),
      textPrimary: Color(0xFFFFFFFF),
      textSecondary: Color(0xFFB39DDB),
      inputBarColor: Color(0xFF2A004F),
      dividerColor: Color(0xFF4527A0),
    ),
    // 7. Cyber Neon
    ChatThemeModel(
      id: 'cyber_neon',
      name: 'Cyber Neon',
      primaryColor: Color(0xFF00E5FF),
      secondaryColor: Color(0xFFFF007F),
      backgroundColor: Color(0xFF000000),
      surfaceColor: Color(0xFF111111),
      bubbleSender: Color(0xFF00838F),
      bubbleReceiver: Color(0xFF212121),
      textPrimary: Color(0xFFFFFFFF),
      textSecondary: Color(0xFF00E5FF),
      inputBarColor: Color(0xFF111111),
      dividerColor: Color(0xFF333333),
    ),
    // 8. Forest Green
    ChatThemeModel(
      id: 'forest_green',
      name: 'Forest Green',
      primaryColor: Color(0xFF2E7D32),
      secondaryColor: Color(0xFF4CAF50),
      backgroundColor: Color(0xFFE8F5E9),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFC8E6C9),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF1B5E20),
      textSecondary: Color(0xFF388E3C),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFA5D6A7),
    ),
    // 9. Minimal White
    ChatThemeModel(
      id: 'minimal_white',
      name: 'Minimal White',
      primaryColor: Color(0xFF000000),
      secondaryColor: Color(0xFF333333),
      backgroundColor: Color(0xFFF5F5F5),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFE0E0E0),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF000000),
      textSecondary: Color(0xFF757575),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFEEEEEE),
    ),
    // 10. Deep Space
    ChatThemeModel(
      id: 'deep_space',
      name: 'Deep Space',
      primaryColor: Color(0xFF1A237E),
      secondaryColor: Color(0xFF3949AB),
      backgroundColor: Color(0xFF000000),
      surfaceColor: Color(0xFF121212),
      bubbleSender: Color(0xFF283593),
      bubbleReceiver: Color(0xFF1C1C1C),
      textPrimary: Color(0xFFE8EAF6),
      textSecondary: Color(0xFF7986CB),
      inputBarColor: Color(0xFF121212),
      dividerColor: Color(0xFF303F9F),
    ),
    // 11. Cherry Blossom
    ChatThemeModel(
      id: 'cherry_blossom',
      name: 'Cherry Blossom',
      primaryColor: Color(0xFFF06292),
      secondaryColor: Color(0xFFF48FB1),
      backgroundColor: Color(0xFFFCE4EC),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFF8BBD0),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF880E4F),
      textSecondary: Color(0xFFC2185B),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFF48FB1),
    ),
    // 12. Golden Horizon
    ChatThemeModel(
      id: 'golden_horizon',
      name: 'Golden Horizon',
      primaryColor: Color(0xFFFFB300),
      secondaryColor: Color(0xFFFFCA28),
      backgroundColor: Color(0xFFFFF8E1),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFFFE082),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF5D4037),
      textSecondary: Color(0xFF8D6E63),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFFFE082),
    ),
    // 13. Mint Breeze
    ChatThemeModel(
      id: 'mint_breeze',
      name: 'Mint Breeze',
      primaryColor: Color(0xFF00BFA5),
      secondaryColor: Color(0xFF1DE9B6),
      backgroundColor: Color(0xFFE0F2F1),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFB2DFDB),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF004D40),
      textSecondary: Color(0xFF00796B),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFF80CBC4),
    ),
    // 14. Titanium Eclipse
    ChatThemeModel(
      id: 'titanium_eclipse',
      name: 'Titanium Eclipse',
      primaryColor: Color(0xFF38BDF8),
      secondaryColor: Color(0xFF0EA5E9),
      backgroundColor: Color(0xFF0F172A),
      surfaceColor: Color(0xFF1E293B),
      bubbleSender: Color(0xFF0369A1),
      bubbleReceiver: Color(0xFF334155),
      textPrimary: Color(0xFFF8FAFC),
      textSecondary: Color(0xFF94A3B8),
      inputBarColor: Color(0xFF1E293B),
      dividerColor: Color(0xFF0284C7),
    ),
    // 15. Royal Purple
    ChatThemeModel(
      id: 'royal_purple',
      name: 'Royal Purple',
      primaryColor: Color(0xFF6200EA),
      secondaryColor: Color(0xFF651FFF),
      backgroundColor: Color(0xFFEDE7F6),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFD1C4E9),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF311B92),
      textSecondary: Color(0xFF512DA8),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFB39DDB),
    ),
    // 16. Slate Gray
    ChatThemeModel(
      id: 'slate_gray',
      name: 'Slate Gray',
      primaryColor: Color(0xFF607D8B),
      secondaryColor: Color(0xFF78909C),
      backgroundColor: Color(0xFFECEFF1),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFCFD8DC),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF263238),
      textSecondary: Color(0xFF455A64),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFB0BEC5),
    ),
    // 17. Emerald Oasis
    ChatThemeModel(
      id: 'emerald_oasis',
      name: 'Emerald Oasis',
      primaryColor: Color(0xFF00695C),
      secondaryColor: Color(0xFF00897B),
      backgroundColor: Color(0xFFE0F2F1),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFF80CBC4),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF004D40),
      textSecondary: Color(0xFF00695C),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFB2DFDB),
    ),
    // 18. Nordic Ice
    ChatThemeModel(
      id: 'nordic_ice',
      name: 'Nordic Ice',
      primaryColor: Color(0xFF0288D1),
      secondaryColor: Color(0xFF03A9F4),
      backgroundColor: Color(0xFFE1F5FE),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFF81D4FA),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF01579B),
      textSecondary: Color(0xFF0288D1),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFB3E5FC),
    ),
    // 19. Tokyo Cyberpunk
    ChatThemeModel(
      id: 'tokyo_cyberpunk',
      name: 'Tokyo Cyberpunk',
      primaryColor: Color(0xFFFF007F),
      secondaryColor: Color(0xFF00E5FF),
      backgroundColor: Color(0xFF0D0221),
      surfaceColor: Color(0xFF19053A),
      bubbleSender: Color(0xFF5E0035),
      bubbleReceiver: Color(0xFF260C4C),
      textPrimary: Color(0xFFFFFFFF),
      textSecondary: Color(0xFFFF007F),
      inputBarColor: Color(0xFF19053A),
      dividerColor: Color(0xFF4A0033),
    ),
    // 20. Coffee Espresso
    ChatThemeModel(
      id: 'coffee_espresso',
      name: 'Coffee Espresso',
      primaryColor: Color(0xFF4E342E),
      secondaryColor: Color(0xFF6D4C41),
      backgroundColor: Color(0xFFEFEBE9),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFD7CCC8),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF3E2723),
      textSecondary: Color(0xFF5D4037),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFBCAAA4),
    ),
    // 21. Nordic Aurora
    ChatThemeModel(
      id: 'nordic_aurora',
      name: 'Nordic Aurora',
      primaryColor: Color(0xFF10B981),
      secondaryColor: Color(0xFF06B6D4),
      backgroundColor: Color(0xFF0A192F),
      surfaceColor: Color(0xFF112240),
      bubbleSender: Color(0xFF065F46),
      bubbleReceiver: Color(0xFF1E3A5F),
      textPrimary: Color(0xFFE2E8F0),
      textSecondary: Color(0xFF64FFDA),
      inputBarColor: Color(0xFF112240),
      dividerColor: Color(0xFF0D9488),
    ),
    // 22. Lavender Dreams
    ChatThemeModel(
      id: 'lavender_dreams',
      name: 'Lavender Dreams',
      primaryColor: Color(0xFF7E57C2),
      secondaryColor: Color(0xFF9575CD),
      backgroundColor: Color(0xFFF3E5F5),
      surfaceColor: Color(0xFFFFFFFF),
      bubbleSender: Color(0xFFD1C4E9),
      bubbleReceiver: Color(0xFFFFFFFF),
      textPrimary: Color(0xFF4A148C),
      textSecondary: Color(0xFF6A1B9A),
      inputBarColor: Color(0xFFFFFFFF),
      dividerColor: Color(0xFFE1BEE7),
    ),
    // 23. Cyberpunk Neon
    ChatThemeModel(
      id: 'cyberpunk_neon',
      name: 'Cyberpunk Neon',
      primaryColor: Color(0xFFEC4899),
      secondaryColor: Color(0xFFA855F7),
      backgroundColor: Color(0xFF0B0C16),
      surfaceColor: Color(0xFF18152E),
      bubbleSender: Color(0xFF701A75),
      bubbleReceiver: Color(0xFF2E1065),
      textPrimary: Color(0xFFFDF4FF),
      textSecondary: Color(0xFFF472B6),
      inputBarColor: Color(0xFF18152E),
      dividerColor: Color(0xFFA855F7),
    ),
    // 24. Amethyst Glow
    ChatThemeModel(
      id: 'amethyst_glow',
      name: 'Amethyst Glow',
      primaryColor: Color(0xFF8E24AA),
      secondaryColor: Color(0xFFAB47BC),
      backgroundColor: Color(0xFF14031B),
      surfaceColor: Color(0xFF260633),
      bubbleSender: Color(0xFF6A1B9A),
      bubbleReceiver: Color(0xFF380949),
      textPrimary: Color(0xFFF3E5F5),
      textSecondary: Color(0xFFCE93D8),
      inputBarColor: Color(0xFF260633),
      dividerColor: Color(0xFF4A148C),
    ),
    // 25. Velvet Midnight
    ChatThemeModel(
      id: 'velvet_midnight',
      name: 'Velvet Midnight',
      primaryColor: Color(0xFF8B5CF6),
      secondaryColor: Color(0xFFC084FC),
      backgroundColor: Color(0xFF130E26),
      surfaceColor: Color(0xFF221742),
      bubbleSender: Color(0xFF581C87),
      bubbleReceiver: Color(0xFF3B1E6D),
      textPrimary: Color(0xFFFAF5FF),
      textSecondary: Color(0xFFD8B4FE),
      inputBarColor: Color(0xFF221742),
      dividerColor: Color(0xFF7C3AED),
    ),
    // 26. Titanium Stealth
    ChatThemeModel(
      id: 'titanium_stealth',
      name: 'Titanium Stealth',
      primaryColor: Color(0xFF37474F),
      secondaryColor: Color(0xFF455A64),
      backgroundColor: Color(0xFF101417),
      surfaceColor: Color(0xFF1C2328),
      bubbleSender: Color(0xFF263238),
      bubbleReceiver: Color(0xFF1E272C),
      textPrimary: Color(0xFFECEFF1),
      textSecondary: Color(0xFF90A4AE),
      inputBarColor: Color(0xFF1C2328),
      dividerColor: Color(0xFF37474F),
    ),
  ];

  static List<ChatThemeModel> get featuredThemes =>
      builtInThemes.where((t) => t.isFeatured).toList();

  static ChatThemeModel getThemeById(String id) {
    return builtInThemes.firstWhere((theme) => theme.id == id, orElse: () => builtInThemes[0]);
  }

  static bool isScheduleDarkNow(String start, String end, [DateTime? now]) {
    final dt = now ?? DateTime.now();
    int parseMin(String hhmm) {
      final parts = hhmm.split(':');
      final h = int.tryParse(parts[0]) ?? 0;
      final m = parts.length > 1 ? (int.tryParse(parts[1]) ?? 0) : 0;
      return h * 60 + m;
    }

    final current = dt.hour * 60 + dt.minute;
    final startMin = parseMin(start);
    final endMin = parseMin(end);
    if (startMin == endMin) return false;
    if (startMin < endMin) return current >= startMin && current < endMin;
    return current >= startMin || current < endMin;
  }

  static ChatThemeModel resolveEffectiveTheme({
    required String selectedThemeId,
    required String themeMode,
    required String scheduleStart,
    required String scheduleEnd,
    required Brightness platformBrightness,
  }) {
    final chosen = getThemeById(selectedThemeId);
    bool targetDark = chosen.isDark;
    if (themeMode == 'light') targetDark = false;
    else if (themeMode == 'dark') targetDark = true;
    else if (themeMode == 'system') targetDark = platformBrightness == Brightness.dark;
    else if (themeMode == 'schedule') targetDark = isScheduleDarkNow(scheduleStart, scheduleEnd);

    if (chosen.isDark == targetDark) return chosen;

    final baseDark = getThemeById('midnight_black');
    final baseLight = getThemeById('dolsyx_original');

    if (targetDark) {
      // Preserve the selected theme's signature color hue for dark-mode sent bubbles
      final adaptedDarkBubble = chosen.id == 'midnight_black' || chosen.id == 'amoled_black'
          ? chosen.bubbleSender
          : Color.lerp(chosen.primaryColor, const Color(0xFF0B1120), 0.32)!;
      return ChatThemeModel(
        id: chosen.id,
        name: chosen.name,
        isFeatured: chosen.isFeatured,
        primaryColor: chosen.primaryColor,
        secondaryColor: chosen.secondaryColor,
        accentColor: chosen.accentColor ?? chosen.primaryColor,
        backgroundColor: chosen.id == 'amoled_black' ? chosen.backgroundColor : baseDark.backgroundColor,
        surfaceColor: chosen.id == 'amoled_black' ? chosen.surfaceColor : baseDark.surfaceColor,
        cardBackground: chosen.id == 'amoled_black' ? chosen.cardBackground : baseDark.cardBackground,
        navBackground: chosen.id == 'amoled_black' ? chosen.navBackground : baseDark.navBackground,
        bubbleSender: adaptedDarkBubble,
        bubbleReceiver: baseDark.bubbleReceiver,
        textPrimary: baseDark.textPrimary,
        textSecondary: baseDark.textSecondary,
        iconColor: baseDark.iconColor,
        inputBarColor: baseDark.inputBarColor,
        dividerColor: baseDark.dividerColor,
        borderColor: baseDark.borderColor,
      );
    }

    // Preserve the selected theme's signature color hue for light-mode sent bubbles
    final adaptedLightBubble = chosen.id == 'dolsyx_original'
        ? chosen.bubbleSender
        : Color.lerp(chosen.primaryColor, Colors.white, 0.78)!;
    return ChatThemeModel(
      id: chosen.id,
      name: chosen.name,
      isFeatured: chosen.isFeatured,
      primaryColor: chosen.primaryColor,
      secondaryColor: chosen.secondaryColor,
      accentColor: chosen.accentColor ?? chosen.primaryColor,
      backgroundColor: baseLight.backgroundColor,
      surfaceColor: baseLight.surfaceColor,
      cardBackground: baseLight.cardBackground,
      navBackground: baseLight.navBackground,
      bubbleSender: adaptedLightBubble,
      bubbleReceiver: baseLight.bubbleReceiver,
      textPrimary: baseLight.textPrimary,
      textSecondary: baseLight.textSecondary,
      iconColor: baseLight.iconColor,
      inputBarColor: baseLight.inputBarColor,
      dividerColor: baseLight.dividerColor,
      borderColor: baseLight.borderColor,
    );
  }
}
