import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/app.dart';
import 'package:offerpath_mobile/state/appearance_controller.dart';
import 'package:offerpath_mobile/theme/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// docs/design-system.md on the phone.
void main() {
  test('the tokens mirror the design system, dark and light', () {
    expect(OpColors.dark.bg, const Color(0xFF0B0E15));
    expect(OpColors.dark.primary, const Color(0xFF7896F8));
    expect(OpColors.light.primary, const Color(0xFF1F4FD8));
    expect(buildTheme(Brightness.dark).extension<OpColors>(), OpColors.dark);
    expect(buildTheme(Brightness.light).extension<OpColors>(), OpColors.light);
  });

  test('gold is never text in light: "needs you" text is ink there, gold in dark', () {
    expect(OpColors.light.needsYouText, isNot(brandGold));
    expect(OpColors.light.needsYouText, OpColors.light.textPrimary);
    expect(OpColors.dark.needsYouText, brandGold);
    // No text role in the light theme is gold.
    final t = buildTheme(Brightness.light).textTheme;
    for (final style in [t.headlineSmall, t.titleLarge, t.titleMedium, t.bodyLarge, t.bodyMedium, t.bodySmall, t.labelLarge, t.labelSmall]) {
      expect(style?.color, isNot(brandGold));
    }
  });

  test('the fonts are the bundled families', () {
    final t = buildTheme(Brightness.dark).textTheme;
    expect(t.headlineSmall?.fontFamily, fontDisplay);
    expect(t.bodyMedium?.fontFamily, fontUi);
  });

  test('controls are at least 44 px', () {
    final theme = buildTheme(Brightness.dark);
    expect(theme.filledButtonTheme.style?.minimumSize?.resolve({}), const Size(touchTarget, touchTarget));
    expect(theme.outlinedButtonTheme.style?.minimumSize?.resolve({}), const Size(touchTarget, touchTarget));
    expect(theme.materialTapTargetSize, MaterialTapTargetSize.padded);
  });

  test('appearance: dark by default, kept on the phone', () async {
    SharedPreferences.setMockInitialValues({});
    final look = AppearanceController();
    await look.load();
    expect(look.mode, ThemeMode.dark);
    expect(look.textScale, 1);
    await look.setMode(ThemeMode.light);
    await look.setLargeText(true);
    final again = AppearanceController();
    await again.load();
    expect(again.mode, ThemeMode.light);
    expect(again.textScale, largeTextScale);
  });

  testWidgets('large text scales every text', (tester) async {
    late double scaled;
    await tester.pumpWidget(MaterialApp(
      home: LargeText(scale: largeTextScale, child: Builder(builder: (context) {
        scaled = MediaQuery.textScalerOf(context).scale(10);
        return const SizedBox();
      })),
    ));
    expect(scaled, closeTo(11.5, 0.001));
  });
}
