import 'package:flutter/material.dart';

/// Offerpath's look on the phone: "night ink, one blue, a little gold"
/// (docs/design-system.md). The tokens mirror `packages/ui/src/styles.css`
/// so the phone, the desktop and the web app read as one product. Dark is
/// the default; light has the same tokens.

/// The brand constants (the logo, light buttons; gold means "needs you").
const brandSeed = Color(0xFF1F4FD8);
const brandGold = Color(0xFFFFD34D);

/// The bundled fonts (`assets/fonts`): Space Grotesk for titles and numbers,
/// Inter for reading, JetBrains Mono for code.
const fontDisplay = 'SpaceGrotesk';
const fontUi = 'Inter';
const fontCode = 'JetBrainsMono';

/// The smallest touch target (44 px), as on the desktop's `--control-h`.
const touchTarget = 44.0;

/// Large text (Settings → Appearance), as the web's `--text-scale`.
const largeTextScale = 1.15;

/// The design tokens for one theme, read with `OpColors.of(context)`.
@immutable
class OpColors extends ThemeExtension<OpColors> {
  const OpColors({
    required this.bg,
    required this.surface,
    required this.surface2,
    required this.elevated,
    required this.border,
    required this.borderStrong,
    required this.textPrimary,
    required this.textBody,
    required this.textSecondary,
    required this.textMuted,
    required this.primary,
    required this.onPrimary,
    required this.primarySubtle,
    required this.link,
    required this.highlight,
    required this.highlightSubtle,
    required this.highlightBorder,
    required this.onHighlight,
    required this.needsYouText,
    required this.success,
    required this.successSubtle,
    required this.warning,
    required this.warningSubtle,
    required this.error,
    required this.errorSubtle,
    required this.info,
    required this.infoSubtle,
    required this.codeBg,
  });

  final Color bg;
  final Color surface;
  final Color surface2;
  final Color elevated;
  final Color border;
  final Color borderStrong;
  final Color textPrimary;
  final Color textBody;
  final Color textSecondary;
  final Color textMuted;
  final Color primary;
  final Color onPrimary;
  final Color primarySubtle;
  final Color link;

  /// Gold: a background or a mark only. Never text in light ([needsYouText] is).
  final Color highlight;
  final Color highlightSubtle;
  final Color highlightBorder;
  final Color onHighlight;

  /// "Needs you" as text: gold in dark, dark ink in light.
  final Color needsYouText;
  final Color success;
  final Color successSubtle;
  final Color warning;
  final Color warningSubtle;
  final Color error;
  final Color errorSubtle;
  final Color info;
  final Color infoSubtle;
  final Color codeBg;

  static OpColors of(BuildContext context) => Theme.of(context).extension<OpColors>() ?? dark;

  static const dark = OpColors(
    bg: Color(0xFF0B0E15),
    surface: Color(0xFF121722),
    surface2: Color(0xFF181E2B),
    elevated: Color(0xFF1D2434),
    border: Color(0xFF262E3F),
    borderStrong: Color(0xFF364055),
    textPrimary: Color(0xFFEDF0F6),
    textBody: Color(0xFFCED5E1),
    textSecondary: Color(0xFFA9B2C3),
    textMuted: Color(0xFF8A95A8),
    primary: Color(0xFF7896F8),
    onPrimary: Color(0xFF07102B),
    primarySubtle: Color(0x247896F8),
    link: Color(0xFFA3B8FA),
    highlight: brandGold,
    highlightSubtle: Color(0x1FFFD34D),
    highlightBorder: Color(0x59FFD34D),
    onHighlight: Color(0xFF2B2100),
    needsYouText: brandGold,
    success: Color(0xFF46B985),
    successSubtle: Color(0x2446B985),
    warning: Color(0xFFEBA640),
    warningSubtle: Color(0x24EBA640),
    error: Color(0xFFF0716F),
    errorSubtle: Color(0x24F0716F),
    info: Color(0xFF56B8DC),
    infoSubtle: Color(0x2456B8DC),
    codeBg: Color(0xFF0E1219),
  );

  static const light = OpColors(
    bg: Color(0xFFF4F6FA),
    surface: Color(0xFFFFFFFF),
    surface2: Color(0xFFF0F3F8),
    elevated: Color(0xFFFFFFFF),
    border: Color(0xFFE0E5EE),
    borderStrong: Color(0xFFC9D1DE),
    textPrimary: Color(0xFF0F1626),
    textBody: Color(0xFF2A3446),
    textSecondary: Color(0xFF465166),
    textMuted: Color(0xFF5D687C),
    primary: brandSeed,
    onPrimary: Color(0xFFFFFFFF),
    primarySubtle: Color(0x141F4FD8),
    link: brandSeed,
    highlight: brandGold,
    highlightSubtle: Color(0x47FFD34D),
    highlightBorder: Color(0xFFE3B524),
    onHighlight: Color(0xFF2B2100),
    needsYouText: Color(0xFF0F1626),
    success: Color(0xFF13774A),
    successSubtle: Color(0x1A13774A),
    warning: Color(0xFF9A5208),
    warningSubtle: Color(0x1A9A5208),
    error: Color(0xFFC2323A),
    errorSubtle: Color(0x14C2323A),
    info: Color(0xFF0B6E87),
    infoSubtle: Color(0x1A0B6E87),
    codeBg: Color(0xFFF6F8FB),
  );

  @override
  OpColors copyWith() => this;

  @override
  OpColors lerp(ThemeExtension<OpColors>? other, double t) => t < 0.5 || other is! OpColors ? this : other;
}

/// The type scale (docs/design-system.md → Type), on [c]'s colours.
TextTheme _textTheme(OpColors c) {
  TextStyle display(double size, double height) => TextStyle(fontFamily: fontDisplay, fontSize: size, height: height / size, fontWeight: FontWeight.w600, color: c.textPrimary, letterSpacing: -0.2);
  TextStyle ui(double size, double height, FontWeight weight, Color color) => TextStyle(fontFamily: fontUi, fontSize: size, height: height / size, fontWeight: weight, color: color);
  return TextTheme(
    displaySmall: display(36, 44),
    headlineMedium: display(28, 36),
    // The phone's page title ("Today", "Study").
    headlineSmall: display(26, 32),
    titleLarge: display(20, 28),
    titleMedium: ui(16, 24, FontWeight.w600, c.textPrimary),
    titleSmall: ui(15, 22, FontWeight.w600, c.textPrimary),
    bodyLarge: ui(16, 24, FontWeight.w400, c.textBody),
    bodyMedium: ui(15, 22, FontWeight.w400, c.textBody),
    bodySmall: ui(13, 20, FontWeight.w400, c.textSecondary),
    labelLarge: ui(15, 20, FontWeight.w600, c.textPrimary),
    labelMedium: ui(13, 18, FontWeight.w600, c.textSecondary),
    // The eyebrow: small caps labels over cards.
    labelSmall: ui(12, 16, FontWeight.w600, c.textSecondary).copyWith(letterSpacing: 0.7),
  );
}

/// The theme for [brightness]: dark first, light with the same tokens.
ThemeData buildTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final c = dark ? OpColors.dark : OpColors.light;
  final scheme = ColorScheme(
    brightness: brightness,
    primary: c.primary,
    onPrimary: c.onPrimary,
    primaryContainer: c.primarySubtle,
    onPrimaryContainer: c.link,
    secondary: c.link,
    onSecondary: c.onPrimary,
    secondaryContainer: c.surface2,
    onSecondaryContainer: c.textPrimary,
    tertiary: c.highlight,
    onTertiary: c.onHighlight,
    error: c.error,
    onError: dark ? const Color(0xFF2B0B0B) : Colors.white,
    errorContainer: c.errorSubtle,
    onErrorContainer: c.error,
    surface: c.surface,
    onSurface: c.textPrimary,
    onSurfaceVariant: c.textSecondary,
    surfaceContainerLowest: c.bg,
    surfaceContainerLow: c.surface2,
    surfaceContainer: c.surface2,
    surfaceContainerHigh: c.elevated,
    surfaceContainerHighest: c.elevated,
    outline: c.borderStrong,
    outlineVariant: c.border,
    inverseSurface: c.textPrimary,
    onInverseSurface: c.bg,
    inversePrimary: c.link,
    shadow: Colors.black,
    scrim: Colors.black,
    surfaceTint: Colors.transparent,
  );
  final text = _textTheme(c);
  const radius = 18.0;
  const control = 12.0;
  const minSize = Size(touchTarget, touchTarget);

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    fontFamily: fontUi,
    textTheme: text,
    extensions: [c],
    scaffoldBackgroundColor: c.bg,
    canvasColor: c.bg,
    dividerColor: c.border,
    materialTapTargetSize: MaterialTapTargetSize.padded,
    visualDensity: VisualDensity.standard,
    splashFactory: InkSparkle.splashFactory,
    appBarTheme: AppBarTheme(
      backgroundColor: c.bg,
      foregroundColor: c.textPrimary,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: text.titleLarge,
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: c.surface,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(radius), side: BorderSide(color: c.border)),
    ),
    dividerTheme: DividerThemeData(color: c.border, thickness: 1, space: 1),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: c.surface2,
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      hintStyle: TextStyle(color: c.textMuted),
      labelStyle: TextStyle(color: c.textSecondary),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(control), borderSide: BorderSide(color: c.borderStrong)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(control), borderSide: BorderSide(color: c.borderStrong)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(control), borderSide: BorderSide(color: c.primary, width: 2)),
    ),
    chipTheme: ChipThemeData(
      side: BorderSide(color: c.borderStrong),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
      labelStyle: TextStyle(fontFamily: fontUi, fontSize: 13, fontWeight: FontWeight.w600, color: c.textSecondary),
      secondaryLabelStyle: TextStyle(fontFamily: fontUi, fontSize: 13, fontWeight: FontWeight.w600, color: c.textPrimary),
      selectedColor: c.border,
      backgroundColor: Colors.transparent,
      showCheckmark: false,
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: minSize,
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(control)),
        textStyle: const TextStyle(fontFamily: fontUi, fontWeight: FontWeight.w700, fontSize: 15),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(style: ElevatedButton.styleFrom(minimumSize: minSize, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(control)))),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: minSize,
        foregroundColor: c.textPrimary,
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(control)),
        side: BorderSide(color: c.borderStrong),
        textStyle: const TextStyle(fontFamily: fontUi, fontWeight: FontWeight.w600, fontSize: 15),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        minimumSize: minSize,
        foregroundColor: c.link,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        textStyle: const TextStyle(fontFamily: fontUi, fontWeight: FontWeight.w600),
      ),
    ),
    iconButtonTheme: IconButtonThemeData(style: IconButton.styleFrom(minimumSize: minSize)),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: c.surface,
      indicatorColor: c.primary.withValues(alpha: 0.18),
      surfaceTintColor: Colors.transparent,
      height: 72,
      iconTheme: WidgetStateProperty.resolveWith((states) => IconThemeData(size: 22, color: states.contains(WidgetState.selected) ? c.primary : c.textSecondary)),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontFamily: fontUi,
          fontSize: 11.5,
          fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
          color: states.contains(WidgetState.selected) ? c.textPrimary : c.textSecondary,
        ),
      ),
    ),
    tabBarTheme: TabBarThemeData(labelColor: c.textPrimary, unselectedLabelColor: c.textSecondary, indicatorColor: c.primary, dividerColor: c.border),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: c.elevated,
      contentTextStyle: TextStyle(fontFamily: fontUi, color: c.textPrimary, fontSize: 14),
      actionTextColor: c.link,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
    dialogTheme: DialogThemeData(backgroundColor: c.elevated, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20))),
    bottomSheetTheme: BottomSheetThemeData(backgroundColor: c.elevated, shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24)))),
    listTileTheme: ListTileThemeData(contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 2), minTileHeight: touchTarget, iconColor: c.textSecondary),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? c.onPrimary : c.textSecondary),
      trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? c.primary : c.surface2),
    ),
    badgeTheme: BadgeThemeData(backgroundColor: c.highlight, textColor: c.onHighlight),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: c.primary, linearTrackColor: c.surface2, borderRadius: BorderRadius.circular(4)),
  );
}

/// Status colours shared with `packages/shared`'s `statusTone` so the same
/// status always reads the same way on every app.
Color statusColor(BuildContext context, String status) {
  final c = OpColors.of(context);
  switch (status) {
    case 'APPLIED':
    case 'INTERVIEW':
    case 'OFFER':
      return c.success;
    case 'READY_FOR_REVIEW':
    case 'APPROVED':
    case 'APPLYING':
      return c.primary;
    case 'MANUAL_ACTION_REQUIRED':
    case 'WAITING_FOR_USER':
      return c.warning;
    case 'REJECTED':
    case 'NOT_RELEVANT':
    case 'WITHDRAWN':
      return c.error;
    case 'SHORTLISTED':
    case 'ANALYZED':
      return c.info;
    default:
      return c.textSecondary;
  }
}

const statusLabels = <String, String>{
  'DISCOVERED': 'Discovered',
  'ANALYZED': 'Analyzed',
  'NOT_RELEVANT': 'Not relevant',
  'SHORTLISTED': 'Shortlisted',
  'READY_FOR_REVIEW': 'Awaiting approval',
  'APPROVED': 'Approved',
  'APPLYING': 'Applying',
  'APPLIED': 'Applied',
  'MANUAL_ACTION_REQUIRED': 'Manual action',
  'WAITING_FOR_USER': 'Needs your input',
  'REJECTED': 'Rejected',
  'INTERVIEW': 'Interview',
  'OFFER': 'Offer',
  'WITHDRAWN': 'Withdrawn',
};

String statusLabel(String status) => statusLabels[status] ?? status;

/// The colour of a match score, as on the desktop's MatchScore.
Color matchColor(int? score, bool? relevant) {
  if (score == null || relevant == false) return const Color(0xFF8A95A8);
  if (score >= 85) return OpColors.dark.success;
  if (score >= 60) return OpColors.dark.primary;
  return OpColors.dark.warning;
}

/// A score out of 10 in words, as the desktop's `ScoreChip` ("6/10 Almost").
/// Never colour alone: the chip always shows the number and the word.
enum ScoreLevel { strong, almost, missed }

ScoreLevel scoreLevel(double score10) => score10 >= 8 ? ScoreLevel.strong : (score10 >= 5 ? ScoreLevel.almost : ScoreLevel.missed);

String scoreWord(double score10) => switch (scoreLevel(score10)) {
  ScoreLevel.strong => 'Strong',
  ScoreLevel.almost => 'Almost',
  ScoreLevel.missed => 'Missed',
};
