import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../theme/theme.dart';

/// Settings → Appearance on the phone: Dark (the default), Light or "Match
/// the system", and large text. Kept on this phone, like the web app keeps
/// them in the browser (`offerpath.theme`, `offerpath.textSize`).
class AppearanceController extends ChangeNotifier {
  static const themeKey = 'offerpath.theme';
  static const textKey = 'offerpath.textSize';

  ThemeMode mode = ThemeMode.dark;
  bool largeText = false;

  /// The text scale large text applies on top of the system's own.
  double get textScale => largeText ? largeTextScale : 1.0;

  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      mode = switch (prefs.getString(themeKey)) {
        'light' => ThemeMode.light,
        'system' => ThemeMode.system,
        _ => ThemeMode.dark,
      };
      largeText = prefs.getString(textKey) == 'large';
      notifyListeners();
    } catch (_) {
      // The defaults stand.
    }
  }

  Future<void> setMode(ThemeMode value) async {
    if (mode == value) return;
    mode = value;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(themeKey, switch (value) { ThemeMode.light => 'light', ThemeMode.system => 'system', ThemeMode.dark => 'dark' });
  }

  Future<void> setLargeText(bool value) async {
    if (largeText == value) return;
    largeText = value;
    notifyListeners();
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(textKey, value ? 'large' : 'normal');
  }
}
