import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import 'screens/shell_screen.dart';
import 'screens/login_screen.dart';
import 'state/appearance_controller.dart';
import 'state/auth_controller.dart';
import 'theme/theme.dart';

/// Routes on [AuthController.status] alone: signed out shows the
/// sign-in/pairing screen, signed in shows the review shell. There is no
/// public route that skips this -- every screen past the login screen
/// assumes a live device token.
class OfferpathApp extends StatefulWidget {
  const OfferpathApp({super.key});

  @override
  State<OfferpathApp> createState() => _OfferpathAppState();
}

class _OfferpathAppState extends State<OfferpathApp> {
  late final GoRouter _router;
  static final _light = buildTheme(Brightness.light);
  static final _dark = buildTheme(Brightness.dark);

  @override
  void initState() {
    super.initState();
    final auth = context.read<AuthController>();
    _router = GoRouter(
      refreshListenable: auth,
      redirect: (context, state) {
        if (auth.status == AuthStatus.unknown) return null;
        final signedIn = auth.status == AuthStatus.signedIn;
        final onLogin = state.matchedLocation == '/login';
        if (!signedIn && !onLogin) return '/login';
        if (signedIn && onLogin) return '/';
        return null;
      },
      routes: [
        GoRoute(path: '/', builder: (context, state) => const AppShell()),
        GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthController>();
    // Dark first (docs/design-system.md); Settings → Appearance changes it.
    final look = Provider.of<AppearanceController?>(context);
    final mode = look?.mode ?? ThemeMode.dark;

    if (auth.status == AuthStatus.unknown) {
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: _light,
        darkTheme: _dark,
        themeMode: mode,
        home: const Scaffold(body: Center(child: CircularProgressIndicator())),
      );
    }

    return MaterialApp.router(
      title: 'Offerpath',
      debugShowCheckedModeBanner: false,
      theme: _light,
      darkTheme: _dark,
      themeMode: mode,
      builder: (context, child) => LargeText(scale: look?.textScale ?? 1, child: child ?? const SizedBox.shrink()),
      routerConfig: _router,
    );
  }
}

/// Large text (Settings → Appearance): every text grows by [scale] on top of
/// the phone's own text size.
class LargeText extends StatelessWidget {
  const LargeText({required this.scale, required this.child, super.key});

  final double scale;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (scale == 1) return child;
    final media = MediaQuery.of(context);
    final base = media.textScaler.scale(1);
    return MediaQuery(data: media.copyWith(textScaler: TextScaler.linear(base * scale)), child: child);
  }
}
