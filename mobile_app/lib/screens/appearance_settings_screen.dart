import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/theme_provider.dart';
import '../providers/wallpaper_provider.dart';
import '../theme/app_theme.dart';
import '../theme/chat_theme_model.dart';
import '../theme/theme_manager.dart';
import 'wallpaper_settings_screen.dart';

class AppearanceSettingsScreen extends StatefulWidget {
  const AppearanceSettingsScreen({super.key});

  @override
  State<AppearanceSettingsScreen> createState() => _AppearanceSettingsScreenState();
}

class _AppearanceSettingsScreenState extends State<AppearanceSettingsScreen> {
  bool _showAllThemes = false;
  String? _iconStatusMessage;
  bool _isUpdatingIcon = false;

  TimeOfDay _parseTime(String hhmm) {
    final parts = hhmm.split(':');
    final h = int.tryParse(parts.isNotEmpty ? parts[0] : '22') ?? 22;
    final m = int.tryParse(parts.length > 1 ? parts[1] : '00') ?? 0;
    return TimeOfDay(hour: h.clamp(0, 23), minute: m.clamp(0, 59));
  }

  String _formatTime(TimeOfDay t) {
    return '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
  }

  Future<void> _pickScheduleTime(BuildContext context, ThemeProvider provider, bool isStart) async {
    final initial = _parseTime(isStart ? provider.scheduleStart : provider.scheduleEnd);
    final picked = await showTimePicker(
      context: context,
      initialTime: initial,
    );
    if (picked == null) return;
    final formatted = _formatTime(picked);
    if (isStart) {
      await provider.setSchedule(formatted, provider.scheduleEnd);
    } else {
      await provider.setSchedule(provider.scheduleStart, formatted);
    }
  }

  Future<void> _handleSelectAppIcon(BuildContext context, ThemeProvider provider, String iconId) async {
    if (_isUpdatingIcon) return;
    setState(() {
      _isUpdatingIcon = true;
      _iconStatusMessage = null;
    });
    final res = await provider.setAppIcon(iconId);
    if (!mounted) return;
    setState(() {
      _isUpdatingIcon = false;
      _iconStatusMessage = res['message']?.toString();
    });
    if (context.mounted && _iconStatusMessage != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(_iconStatusMessage!),
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 3),
        ),
      );
    }
  }

  Future<void> _confirmResetAppearance(BuildContext context, ThemeProvider provider) async {
    final wallpaperProvider = Provider.of<WallpaperProvider>(context, listen: false);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppTheme.surfaceColor,
        title: Text('Reset Appearance?', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w800)),
        content: Text(
          'This restores the default Light theme (DOLSYX Original), default wallpaper, normal font size (16px), comfortable density, and original app icon.',
          style: TextStyle(color: AppTheme.textSecondary, fontSize: 13),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text('Cancel', style: TextStyle(color: AppTheme.textSecondary)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.errorColor,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Reset'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await provider.resetAppearance();
      await wallpaperProvider.setGlobalWallpaper(WallpaperConfig());
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Appearance reset to DOLSYX default.')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final themeProvider = Provider.of<ThemeProvider>(context);
    final activeTheme = themeProvider.currentTheme;
    final themesToShow = _showAllThemes ? ThemeManager.builtInThemes : ThemeManager.featuredThemes;

    return Scaffold(
      backgroundColor: AppTheme.backgroundColor,
      appBar: AppBar(
        backgroundColor: AppTheme.navColor,
        foregroundColor: AppTheme.textPrimary,
        elevation: 0,
        title: const Text('Appearance', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          if (themeProvider.isSyncing)
            const Padding(
              padding: EdgeInsets.only(right: 16),
              child: Center(
                child: SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            )
          else if (themeProvider.hasPendingSync)
            Padding(
              padding: const EdgeInsets.only(right: 14),
              child: Tooltip(
                message: 'Saved locally — syncs when online',
                child: Icon(Icons.cloud_off_rounded, size: 18, color: AppTheme.warningColor),
              ),
            ),
        ],
      ),
      body: Column(
        children: [
          if (themeProvider.previewThemeId != null)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: BoxDecoration(
                color: AppTheme.primaryColor.withValues(alpha: 0.12),
                border: Border(bottom: BorderSide(color: AppTheme.primaryColor.withValues(alpha: 0.35))),
              ),
              child: Row(
                children: [
                  Icon(Icons.visibility_rounded, size: 18, color: AppTheme.primaryColor),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'Previewing "${activeTheme.name}"',
                      style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 13),
                    ),
                  ),
                  TextButton(
                    onPressed: () => themeProvider.cancelPreview(),
                    child: Text('Cancel', style: TextStyle(color: AppTheme.textSecondary)),
                  ),
                  const SizedBox(width: 4),
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.primaryColor,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                      minimumSize: Size.zero,
                    ),
                    onPressed: () => themeProvider.applyPreviewedTheme(),
                    child: const Text('Apply', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800)),
                  ),
                ],
              ),
            ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              children: [
                _SectionHeader(title: 'THEME MODE', subtitle: 'Switch Light, Dark, System, or Schedule'),
                const SizedBox(height: 8),
                _SectionCard(
                  children: [
                    Row(
                      children: [
                        _ModeChip(
                          label: 'Light',
                          icon: Icons.light_mode_rounded,
                          selected: themeProvider.themeMode == 'light',
                          onTap: () => themeProvider.setThemeMode('light'),
                        ),
                        const SizedBox(width: 8),
                        _ModeChip(
                          label: 'Dark',
                          icon: Icons.dark_mode_rounded,
                          selected: themeProvider.themeMode == 'dark',
                          onTap: () => themeProvider.setThemeMode('dark'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        _ModeChip(
                          label: 'System Default',
                          icon: Icons.brightness_auto_rounded,
                          selected: themeProvider.themeMode == 'system',
                          onTap: () => themeProvider.setThemeMode('system'),
                        ),
                        const SizedBox(width: 8),
                        _ModeChip(
                          label: 'Schedule',
                          icon: Icons.schedule_rounded,
                          selected: themeProvider.themeMode == 'schedule',
                          onTap: () => themeProvider.setThemeMode('schedule'),
                        ),
                      ],
                    ),
                    if (themeProvider.themeMode == 'schedule') ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppTheme.backgroundColor,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: AppTheme.borderColor),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: InkWell(
                                onTap: () => _pickScheduleTime(context, themeProvider, true),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text('Dark starts', style: TextStyle(color: AppTheme.textSecondary, fontSize: 11)),
                                    const SizedBox(height: 2),
                                    Text(
                                      themeProvider.scheduleStart,
                                      style: TextStyle(color: AppTheme.primaryColor, fontWeight: FontWeight.w800, fontSize: 16),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            Icon(Icons.arrow_forward_rounded, size: 18, color: AppTheme.textSecondary),
                            Expanded(
                              child: InkWell(
                                onTap: () => _pickScheduleTime(context, themeProvider, false),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text('Light starts', style: TextStyle(color: AppTheme.textSecondary, fontSize: 11)),
                                    const SizedBox(height: 2),
                                    Text(
                                      themeProvider.scheduleEnd,
                                      style: TextStyle(color: AppTheme.primaryColor, fontWeight: FontWeight.w800, fontSize: 16),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),

                const SizedBox(height: 20),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    _SectionHeader(
                      title: 'THEME GALLERY',
                      subtitle: '${themesToShow.length} curated DOLSYX themes (tap to preview)',
                    ),
                    TextButton(
                      onPressed: () => setState(() => _showAllThemes = !_showAllThemes),
                      child: Text(
                        _showAllThemes ? 'Featured (10)' : 'All (${ThemeManager.builtInThemes.length})',
                        style: TextStyle(color: AppTheme.primaryColor, fontWeight: FontWeight.w700, fontSize: 12),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    crossAxisSpacing: 10,
                    mainAxisSpacing: 10,
                    childAspectRatio: 1.45,
                  ),
                  itemCount: themesToShow.length,
                  itemBuilder: (context, index) {
                    final theme = themesToShow[index];
                    final isApplied = themeProvider.selectedThemeId == theme.id;
                    final isPreviewing = themeProvider.previewThemeId == theme.id;
                    return _ThemePreviewCard(
                      theme: theme,
                      isApplied: isApplied,
                      isPreviewing: isPreviewing,
                      onPreview: () => themeProvider.previewTheme(theme.id),
                      onApply: () => themeProvider.setTheme(theme.id),
                    );
                  },
                ),

                const SizedBox(height: 20),
                _SectionHeader(title: 'CHAT WALLPAPER', subtitle: 'Colors, gradients, gallery & per-chat custom backgrounds'),
                const SizedBox(height: 8),
                _SectionCard(
                  padding: EdgeInsets.zero,
                  children: [
                    ListTile(
                      leading: Container(
                        width: 38,
                        height: 38,
                        decoration: BoxDecoration(
                          color: AppTheme.primaryColor.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Icon(Icons.wallpaper_rounded, color: AppTheme.primaryColor, size: 20),
                      ),
                      title: Text('Customize Chat Wallpaper', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w700)),
                      subtitle: Text('Global backdrop, opacity, blur & photo gallery', style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
                      trailing: Icon(Icons.chevron_right_rounded, color: AppTheme.textSecondary),
                      onTap: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => const WallpaperSettingsScreen()),
                        );
                      },
                    ),
                  ],
                ),

                const SizedBox(height: 20),
                _SectionHeader(title: 'DOLSYX APP ICON', subtitle: 'Choose launcher badge style (native OS icon support)'),
                const SizedBox(height: 8),
                _SectionCard(
                  children: [
                    GridView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 4,
                        crossAxisSpacing: 10,
                        mainAxisSpacing: 12,
                        childAspectRatio: 0.78,
                      ),
                      itemCount: ThemeManager.appIcons.length,
                      itemBuilder: (context, index) {
                        final opt = ThemeManager.appIcons[index];
                        final selected = themeProvider.appIcon == opt.id;
                        return InkWell(
                          borderRadius: BorderRadius.circular(14),
                          onTap: _isUpdatingIcon ? null : () => _handleSelectAppIcon(context, themeProvider, opt.id),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: 54,
                                height: 54,
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                    colors: [opt.bgStart, opt.bgEnd],
                                    begin: Alignment.topLeft,
                                    end: Alignment.bottomRight,
                                  ),
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: selected ? AppTheme.primaryColor : AppTheme.borderColor,
                                    width: selected ? 2.5 : 1,
                                  ),
                                  boxShadow: selected
                                      ? [BoxShadow(color: AppTheme.primaryColor.withValues(alpha: 0.35), blurRadius: 8)]
                                      : null,
                                ),
                                child: ClipRRect(
                                  borderRadius: BorderRadius.circular(12),
                                  child: Image.asset(
                                    'assets/icon/app_icon_${opt.id}.png',
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) => Center(
                                      child: Icon(Icons.chat_bubble_rounded, color: opt.bubbleColor, size: 24),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 5),
                              Text(
                                opt.name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  color: selected ? AppTheme.primaryColor : AppTheme.textPrimary,
                                  fontSize: 11,
                                  fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                    if (_iconStatusMessage != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: AppTheme.backgroundColor,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: AppTheme.borderColor),
                        ),
                        child: Text(
                          _iconStatusMessage!,
                          style: TextStyle(color: AppTheme.textSecondary, fontSize: 11.5),
                        ),
                      ),
                    ],
                  ],
                ),

                const SizedBox(height: 20),
                _SectionHeader(title: 'TYPOGRAPHY & DISPLAY', subtitle: 'Adjust message font size & conversation spacing'),
                const SizedBox(height: 8),
                _SectionCard(
                  children: [
                    Text('Font Size', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 13.5)),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        for (final entry in const [
                          MapEntry('Small', 14.0),
                          MapEntry('Default', 16.0),
                          MapEntry('Large', 18.0),
                          MapEntry('XL', 20.0),
                        ])
                          Expanded(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 3),
                              child: InkWell(
                                borderRadius: BorderRadius.circular(10),
                                onTap: () => themeProvider.setFontSize(entry.value),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(vertical: 10),
                                  decoration: BoxDecoration(
                                    color: themeProvider.currentFontSize == entry.value
                                        ? AppTheme.primaryColor.withValues(alpha: 0.16)
                                        : AppTheme.backgroundColor,
                                    borderRadius: BorderRadius.circular(10),
                                    border: Border.all(
                                      color: themeProvider.currentFontSize == entry.value
                                          ? AppTheme.primaryColor
                                          : AppTheme.borderColor,
                                    ),
                                  ),
                                  child: Column(
                                    children: [
                                      Text(
                                        'Aa',
                                        style: TextStyle(
                                          color: themeProvider.currentFontSize == entry.value
                                              ? AppTheme.primaryColor
                                              : AppTheme.textPrimary,
                                          fontSize: entry.value * 0.85,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        entry.key,
                                        style: TextStyle(
                                          color: themeProvider.currentFontSize == entry.value
                                              ? AppTheme.primaryColor
                                              : AppTheme.textSecondary,
                                          fontSize: 10.5,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Text('Display Density', style: TextStyle(color: AppTheme.textPrimary, fontWeight: FontWeight.w700, fontSize: 13.5)),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        _ModeChip(
                          label: 'Comfortable',
                          icon: Icons.view_agenda_outlined,
                          selected: themeProvider.displayDensity == 'comfortable',
                          onTap: () => themeProvider.setDisplayDensity('comfortable'),
                        ),
                        const SizedBox(width: 8),
                        _ModeChip(
                          label: 'Compact',
                          icon: Icons.view_headline_rounded,
                          selected: themeProvider.displayDensity == 'compact',
                          onTap: () => themeProvider.setDisplayDensity('compact'),
                        ),
                      ],
                    ),
                  ],
                ),

                const SizedBox(height: 20),
                _SectionCard(
                  padding: EdgeInsets.zero,
                  children: [
                    ListTile(
                      leading: Icon(Icons.restore_rounded, color: AppTheme.errorColor),
                      title: Text('Reset Appearance', style: TextStyle(color: AppTheme.errorColor, fontWeight: FontWeight.w700)),
                      subtitle: Text('Restore Light theme, font size, density & icon', style: TextStyle(color: AppTheme.textSecondary, fontSize: 12)),
                      onTap: () => _confirmResetAppearance(context, themeProvider),
                    ),
                  ],
                ),
                const SizedBox(height: 28),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String title;
  final String subtitle;

  const _SectionHeader({required this.title, required this.subtitle});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: TextStyle(
            color: AppTheme.primaryColor,
            fontSize: 11.5,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.7,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          subtitle,
          style: TextStyle(color: AppTheme.textSecondary, fontSize: 11.5),
        ),
      ],
    );
  }
}

class _SectionCard extends StatelessWidget {
  final List<Widget> children;
  final EdgeInsetsGeometry padding;

  const _SectionCard({
    required this.children,
    this.padding = const EdgeInsets.all(14),
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: AppTheme.cardColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppTheme.borderColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: children,
      ),
    );
  }
}

class _ModeChip extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  const _ModeChip({
    required this.label,
    required this.icon,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 11),
          decoration: BoxDecoration(
            color: selected ? AppTheme.primaryColor.withValues(alpha: 0.14) : AppTheme.backgroundColor,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: selected ? AppTheme.primaryColor : AppTheme.borderColor,
              width: selected ? 1.5 : 1,
            ),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 17, color: selected ? AppTheme.primaryColor : AppTheme.textSecondary),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: selected ? AppTheme.primaryColor : AppTheme.textPrimary,
                    fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                    fontSize: 12.5,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ThemePreviewCard extends StatelessWidget {
  final ChatThemeModel theme;
  final bool isApplied;
  final bool isPreviewing;
  final VoidCallback onPreview;
  final VoidCallback onApply;

  const _ThemePreviewCard({
    required this.theme,
    required this.isApplied,
    required this.isPreviewing,
    required this.onPreview,
    required this.onApply,
  });

  @override
  Widget build(BuildContext context) {
    final borderColor = isApplied
        ? theme.primaryColor
        : (isPreviewing ? theme.secondaryColor : (theme.borderColor ?? theme.dividerColor));

    return Material(
      color: theme.backgroundColor,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onPreview,
        onDoubleTap: onApply,
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: borderColor,
              width: (isApplied || isPreviewing) ? 2 : 1,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      theme.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: theme.textPrimary,
                        fontWeight: FontWeight.w800,
                        fontSize: 12,
                      ),
                    ),
                  ),
                  if (isApplied)
                    Icon(Icons.check_circle_rounded, color: theme.primaryColor, size: 16)
                  else
                    GestureDetector(
                      onTap: onApply,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: theme.primaryColor.withValues(alpha: 0.16),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          'Apply',
                          style: TextStyle(color: theme.primaryColor, fontSize: 10, fontWeight: FontWeight.w800),
                        ),
                      ),
                    ),
                ],
              ),
              const Spacer(),
              Align(
                alignment: Alignment.centerLeft,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: theme.bubbleReceiver,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    'Hi! 👋',
                    style: TextStyle(
                      color: theme.bubbleReceiver.computeLuminance() > 0.5 ? Colors.black87 : Colors.white,
                      fontSize: 10,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 5),
              Align(
                alignment: Alignment.centerRight,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: theme.bubbleSender,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    'Bubble style ✨',
                    style: TextStyle(
                      color: theme.bubbleSender.computeLuminance() > 0.5 ? Colors.black87 : Colors.white,
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
