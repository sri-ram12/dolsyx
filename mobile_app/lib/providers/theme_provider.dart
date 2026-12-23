import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;
import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../theme/chat_theme_model.dart';
import '../theme/theme_manager.dart';

class ThemeProvider extends ChangeNotifier {
  static const String _prefsKey = 'dolsyx_appearance_prefs';
  static const String _dirtyKey = 'dolsyx_appearance_dirty';
  static const String _themeKey = 'selected_chat_theme';
  static const String _fontSizeKey = 'selected_font_size';
  static const String _opacityKey = 'wallpaper_opacity';
  static const String _blurKey = 'wallpaper_blur';
  static const MethodChannel _appIconChannel = MethodChannel('com.dolsyx/app_icon');

  String _themeMode = 'light'; // 'light', 'dark', 'system', 'schedule'
  String _selectedThemeId = 'dolsyx_original';
  String? _previewThemeId;
  String _scheduleStart = '22:00';
  String _scheduleEnd = '07:00';
  double _currentFontSize = 16.0; // 14=small, 16=default, 18=large, 20=xl
  String _displayDensity = 'comfortable'; // 'comfortable' | 'compact'
  String _appIcon = 'original';
  double _wallpaperOpacity = 1.0;
  double _wallpaperBlur = 0.0;
  int _updatedAt = 0;
  bool _isSyncing = false;
  bool _hasPendingSync = false;

  Brightness _platformBrightness = PlatformDispatcher.instance.platformBrightness;
  ChatThemeModel _currentTheme = ThemeManager.getThemeById('dolsyx_original');
  Timer? _scheduleTimer;
  Timer? _syncDebounceTimer;

  ChatThemeModel get currentTheme => _currentTheme;
  String get themeMode => _themeMode;
  String get selectedThemeId => _selectedThemeId;
  String? get previewThemeId => _previewThemeId;
  String get scheduleStart => _scheduleStart;
  String get scheduleEnd => _scheduleEnd;
  double get currentFontSize => _currentFontSize;
  String get displayDensity => _displayDensity;
  String get appIcon => _appIcon;
  double get wallpaperOpacity => _wallpaperOpacity;
  double get wallpaperBlur => _wallpaperBlur;
  bool get isSyncing => _isSyncing;
  bool get hasPendingSync => _hasPendingSync;

  double get bubbleVerticalPadding => _displayDensity == 'compact' ? 6.0 : 10.0;
  double get listRowVerticalPadding => _displayDensity == 'compact' ? 4.0 : 8.0;

  ThemeProvider() {
    _loadTheme();
    _scheduleTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (_themeMode == 'schedule') {
        _recomputeEffectiveTheme(notify: true);
      }
    });
  }

  void updatePlatformBrightness(Brightness brightness) {
    if (_platformBrightness == brightness) return;
    _platformBrightness = brightness;
    if (_themeMode == 'system') {
      _recomputeEffectiveTheme(notify: true);
    }
  }

  String _fontDoubleToKey(double size) {
    if (size <= 14.5) return 'small';
    if (size <= 16.5) return 'default';
    if (size <= 18.5) return 'large';
    return 'xl';
  }

  double _fontKeyToDouble(String key) {
    switch (key) {
      case 'small':
        return 14.0;
      case 'large':
        return 18.0;
      case 'xl':
        return 20.0;
      case 'medium':
      case 'default':
      default:
        return 16.0;
    }
  }

  Map<String, dynamic> toAppearancePayload({
    Map<String, dynamic>? globalWallpaper,
    Map<String, dynamic>? chatWallpapers,
  }) {
    return {
      'themeMode': _themeMode,
      'selectedTheme': _selectedThemeId,
      'accentColor': '#${_currentTheme.primaryColor.value.toRadixString(16).padLeft(8, '0').substring(2).toUpperCase()}',
      'wallpaperMode': (chatWallpapers != null && chatWallpapers.isNotEmpty) ? 'per_chat' : 'global',
      if (globalWallpaper != null) 'globalWallpaper': globalWallpaper,
      if (chatWallpapers != null) 'chatWallpapers': chatWallpapers,
      'appIcon': _appIcon,
      'fontSize': _fontDoubleToKey(_currentFontSize),
      'displayDensity': _displayDensity,
      'scheduleEnabled': _themeMode == 'schedule',
      'scheduleStart': _scheduleStart,
      'scheduleEnd': _scheduleEnd,
      'updatedAt': _updatedAt,
    };
  }

  Future<void> _loadTheme() async {
    final prefs = await SharedPreferences.getInstance();
    final rawUnified = prefs.getString(_prefsKey);

    if (rawUnified != null && rawUnified.isNotEmpty) {
      try {
        final decoded = jsonDecode(rawUnified) as Map<String, dynamic>;
        _applyDecodedPrefs(decoded);
      } catch (_) {}
    } else {
      // Seamless migration from legacy keys without overwriting existing settings
      final legacyThemeId = prefs.getString(_themeKey);
      if (legacyThemeId != null && legacyThemeId.isNotEmpty) {
        _selectedThemeId = legacyThemeId;
        final legacyObj = ThemeManager.getThemeById(legacyThemeId);
        _themeMode = legacyObj.isDark ? 'dark' : 'light';
      }
      _currentFontSize = prefs.getDouble(_fontSizeKey) ?? 16.0;
      _wallpaperOpacity = prefs.getDouble(_opacityKey) ?? 1.0;
      _wallpaperBlur = prefs.getDouble(_blurKey) ?? 0.0;
    }

    _recomputeEffectiveTheme(notify: true);
    syncFromServer();
  }

  void _applyDecodedPrefs(Map<String, dynamic> decoded) {
    _themeMode = decoded['themeMode']?.toString() ?? 'light';
    _selectedThemeId = decoded['selectedTheme']?.toString() ?? 'dolsyx_original';
    _scheduleStart = decoded['scheduleStart']?.toString() ?? '22:00';
    _scheduleEnd = decoded['scheduleEnd']?.toString() ?? '07:00';
    _displayDensity = decoded['displayDensity']?.toString() ?? 'comfortable';
    _appIcon = decoded['appIcon']?.toString() ?? 'original';
    _updatedAt = (decoded['updatedAt'] is num) ? (decoded['updatedAt'] as num).toInt() : 0;
    final fs = decoded['fontSize']?.toString() ?? 'default';
    _currentFontSize = _fontKeyToDouble(fs);
  }

  Future<void> _persistLocalAndScheduleSync({bool force = false}) async {
    _updatedAt = DateTime.now().millisecondsSinceEpoch;
    final prefs = await SharedPreferences.getInstance();
    final payload = toAppearancePayload();
    await prefs.setString(_prefsKey, jsonEncode(payload));
    await prefs.setString(_themeKey, _selectedThemeId);
    await prefs.setDouble(_fontSizeKey, _currentFontSize);
    await prefs.setDouble(_opacityKey, _wallpaperOpacity);
    await prefs.setDouble(_blurKey, _wallpaperBlur);

    _hasPendingSync = true;
    notifyListeners();

    _syncDebounceTimer?.cancel();
    _syncDebounceTimer = Timer(const Duration(milliseconds: 450), () async {
      _isSyncing = true;
      notifyListeners();
      final result = await ApiService().updateAppearancePreferences(payload, force: force);
      _isSyncing = false;
      if (result == null) {
        await prefs.setBool(_dirtyKey, true);
        _hasPendingSync = true;
      } else {
        await prefs.remove(_dirtyKey);
        _hasPendingSync = false;
      }
      notifyListeners();
    });
  }

  Future<void> syncFromServer() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final isDirty = prefs.getBool(_dirtyKey) ?? false;
      _hasPendingSync = isDirty;
      if (isDirty) {
        _isSyncing = true;
        notifyListeners();
        final pushed = await ApiService().updateAppearancePreferences(toAppearancePayload());
        _isSyncing = false;
        if (pushed != null) {
          await prefs.remove(_dirtyKey);
          _hasPendingSync = false;
        }
        notifyListeners();
      }

      final remoteRes = await ApiService().getAppearancePreferences();
      if (remoteRes != null && remoteRes['exists'] == true && remoteRes['appearancePreferences'] is Map) {
        final remote = Map<String, dynamic>.from(remoteRes['appearancePreferences']);
        final remoteTs = (remote['updatedAt'] is num) ? (remote['updatedAt'] as num).toInt() : 0;
        if (remoteTs > _updatedAt) {
          final prevIcon = _appIcon;
          _applyDecodedPrefs(remote);
          await prefs.setString(_prefsKey, jsonEncode(remote));
          _recomputeEffectiveTheme(notify: true);
          if (_appIcon != prevIcon) {
            setAppIcon(_appIcon, syncServer: false);
          }
        }
      }
    } catch (_) {}
  }

  Future<void> setTheme(String themeId) async {
    _previewThemeId = null;
    _selectedThemeId = themeId;
    final chosen = ThemeManager.getThemeById(themeId);
    if (_themeMode != 'system' && _themeMode != 'schedule') {
      _themeMode = chosen.isDark ? 'dark' : 'light';
    }
    _recomputeEffectiveTheme(notify: true);
    await _persistLocalAndScheduleSync();
  }

  Future<void> setThemeMode(String mode) async {
    _previewThemeId = null;
    _themeMode = mode;
    _recomputeEffectiveTheme(notify: true);
    await _persistLocalAndScheduleSync();
  }

  Future<void> setSchedule(String start, String end) async {
    _previewThemeId = null;
    _themeMode = 'schedule';
    _scheduleStart = start;
    _scheduleEnd = end;
    _recomputeEffectiveTheme(notify: true);
    await _persistLocalAndScheduleSync();
  }

  void previewTheme(String themeId) {
    _previewThemeId = themeId;
    _recomputeEffectiveTheme(notify: true);
  }

  void cancelPreview() {
    _previewThemeId = null;
    _recomputeEffectiveTheme(notify: true);
  }

  Future<void> applyPreviewedTheme() async {
    if (_previewThemeId != null) {
      await setTheme(_previewThemeId!);
    }
  }

  Future<void> setFontSize(double size) async {
    _currentFontSize = size;
    notifyListeners();
    await _persistLocalAndScheduleSync();
  }

  Future<void> setDisplayDensity(String density) async {
    _displayDensity = density == 'compact' ? 'compact' : 'comfortable';
    notifyListeners();
    await _persistLocalAndScheduleSync();
  }

  Future<void> setWallpaperOpacity(double opacity) async {
    _wallpaperOpacity = opacity;
    notifyListeners();
    await _persistLocalAndScheduleSync();
  }

  Future<void> setWallpaperBlur(double blur) async {
    _wallpaperBlur = blur;
    notifyListeners();
    await _persistLocalAndScheduleSync();
  }

  Future<Map<String, dynamic>> setAppIcon(String iconId, {bool syncServer = true}) async {
    _appIcon = iconId;
    notifyListeners();
    if (syncServer) {
      await _persistLocalAndScheduleSync();
    }

    if (Platform.isAndroid || Platform.isIOS) {
      try {
        final res = await _appIconChannel.invokeMethod('setAppIcon', {'iconId': iconId});
        if (res is Map) {
          return {
            'success': res['success'] == true,
            'message': res['message']?.toString() ?? 'Launcher icon updated cleanly.',
          };
        }
        return {'success': true, 'message': 'App icon updated cleanly.'};
      } catch (e) {
        return {
          'success': false,
          'message': 'Saved icon preference ($iconId), though this device launcher may delay or restrict runtime icon changes.',
        };
      }
    }

    return {
      'success': false,
      'message': 'Saved preference ($iconId). Runtime native icon switching applies on Android and iOS builds.',
    };
  }

  Future<void> resetAppearance() async {
    _previewThemeId = null;
    _themeMode = 'light';
    _selectedThemeId = 'dolsyx_original';
    _scheduleStart = '22:00';
    _scheduleEnd = '07:00';
    _currentFontSize = 16.0;
    _displayDensity = 'comfortable';
    _wallpaperOpacity = 1.0;
    _wallpaperBlur = 0.0;
    _recomputeEffectiveTheme(notify: true);
    await setAppIcon('original', syncServer: false);
    await _persistLocalAndScheduleSync(force: true);
  }

  void _recomputeEffectiveTheme({bool notify = false}) {
    if (_previewThemeId != null) {
      _currentTheme = ThemeManager.getThemeById(_previewThemeId!);
    } else {
      _currentTheme = ThemeManager.resolveEffectiveTheme(
        selectedThemeId: _selectedThemeId,
        themeMode: _themeMode,
        scheduleStart: _scheduleStart,
        scheduleEnd: _scheduleEnd,
        platformBrightness: _platformBrightness,
      );
    }
    _applyTheme();
    if (notify) notifyListeners();
  }

  void _applyTheme() {
    AppTheme.primaryColor = _currentTheme.primaryColor;
    AppTheme.secondaryColor = _currentTheme.secondaryColor;
    AppTheme.backgroundColor = _currentTheme.backgroundColor;
    AppTheme.surfaceColor = _currentTheme.surfaceColor;
    AppTheme.cardColor = _currentTheme.cardBackground ?? _currentTheme.surfaceColor;
    AppTheme.navColor = _currentTheme.navBackground ?? _currentTheme.surfaceColor;
    AppTheme.textPrimary = _currentTheme.textPrimary;
    AppTheme.textSecondary = _currentTheme.textSecondary;
    AppTheme.iconColor = _currentTheme.iconColor ?? _currentTheme.textSecondary;
    AppTheme.bubbleSender = _currentTheme.bubbleSender;
    AppTheme.bubbleReceiver = _currentTheme.bubbleReceiver;
    AppTheme.borderColor = _currentTheme.borderColor ?? _currentTheme.dividerColor;
    AppTheme.dividerColor = _currentTheme.dividerColor;
    AppTheme.inputBarColor = _currentTheme.inputBarColor;
    AppTheme.isDark = _currentTheme.isDark;
    AppTheme.errorColor = _currentTheme.isDark ? const Color(0xFFF87171) : const Color(0xFFDC2626);
    AppTheme.successColor = _currentTheme.isDark ? const Color(0xFF34D399) : const Color(0xFF059669);
    AppTheme.warningColor = _currentTheme.isDark ? const Color(0xFFFBBF24) : const Color(0xFFD97706);
  }

  @override
  void dispose() {
    _scheduleTimer?.cancel();
    _syncDebounceTimer?.cancel();
    super.dispose();
  }
}
