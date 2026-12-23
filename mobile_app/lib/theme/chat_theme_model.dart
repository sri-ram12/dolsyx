import 'package:flutter/material.dart';

class ChatThemeModel {
  final String id;
  final String name;
  final bool isFeatured;
  final Color primaryColor;
  final Color secondaryColor;
  final Color? accentColor;
  final Color backgroundColor;
  final Color surfaceColor;
  final Color? cardBackground;
  final Color? navBackground;
  final Color bubbleSender;
  final Color bubbleReceiver;
  final Color textPrimary;
  final Color textSecondary;
  final Color? iconColor;
  final Color inputBarColor;
  final Color dividerColor;
  final Color? borderColor;
  final String? wallpaperUrl;

  const ChatThemeModel({
    required this.id,
    required this.name,
    this.isFeatured = false,
    required this.primaryColor,
    required this.secondaryColor,
    this.accentColor,
    required this.backgroundColor,
    required this.surfaceColor,
    this.cardBackground,
    this.navBackground,
    required this.bubbleSender,
    required this.bubbleReceiver,
    required this.textPrimary,
    required this.textSecondary,
    this.iconColor,
    required this.inputBarColor,
    required this.dividerColor,
    this.borderColor,
    this.wallpaperUrl,
  });

  bool get isDark => backgroundColor.computeLuminance() < 0.5;
}
