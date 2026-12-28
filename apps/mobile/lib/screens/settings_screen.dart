import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../services/hub_client.dart';
import '../logic/morning.dart';
import '../state/appearance_controller.dart';
import '../state/auth_controller.dart';
import '../state/connection_controller.dart';
import '../state/update_controller.dart';
import '../widgets/op.dart';
import 'about_screen.dart';

/// Connection status and sign-out. This phone never manages other paired
/// devices or account settings -- that stays on the desktop's own Settings
/// > Mobile app tab, which is the source of truth for the account.
class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  String _socketLabel(SocketState s) => switch (s) {
        SocketState.connected => 'Connected',
        SocketState.connecting => 'Connecting…',
        SocketState.disconnected => 'Disconnected',
      };

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthController>();
    final connection = context.watch<ConnectionController>();

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ListView(
        children: [
          const SizedBox(height: 8),
          const _Appearance(),
          const _MorningReminder(),
          const Divider(height: 24),
          ListTile(
            leading: const Icon(Icons.cloud_outlined),
            title: const Text('Server'),
            subtitle: Text(auth.serverUrl ?? 'Not connected'),
          ),
          if (auth.accountEmail != null && auth.accountEmail!.isNotEmpty)
            ListTile(leading: const Icon(Icons.person_outline), title: const Text('Account'), subtitle: Text(auth.accountEmail!)),
          ListTile(leading: const Icon(Icons.phone_iphone), title: const Text('This device'), subtitle: Text(auth.deviceName ?? '')),
          ListTile(
            leading: Icon(connection.socketState == SocketState.connected ? Icons.wifi : Icons.wifi_off, color: connection.socketState == SocketState.connected ? Colors.green : Colors.orange),
            title: const Text('Connection'),
            subtitle: Text(_socketLabel(connection.socketState)),
          ),
          ListTile(
            leading: Icon(connection.desktopOnline ? Icons.desktop_windows : Icons.desktop_access_disabled, color: connection.desktopOnline ? Colors.green : Colors.orange),
            title: const Text('Desktop'),
            subtitle: Text(connection.desktopOnline ? 'Online' : 'Offline'),
          ),
          ListTile(
            leading: const Icon(Icons.info_outline),
            title: const Text('About'),
            subtitle: Text(context.watch<UpdateController>().showBanner ? 'Update available' : 'Version and updates'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AboutScreen())),
          ),
          const Divider(height: 32),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: OutlinedButton.icon(
              onPressed: () async {
                final authController = context.read<AuthController>();
                final confirmed = await showDialog<bool>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    title: const Text('Sign out?'),
                    content: const Text('This signs this phone out of your account and forgets it here. Your account and its data are unaffected.'),
                    actions: [
                      TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
                      FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Sign out')),
                    ],
                  ),
                );
                if (confirmed == true) {
                  await authController.signOut();
                }
              },
              icon: const Icon(Icons.logout),
              label: const Text('Sign out'),
            ),
          ),
          const SizedBox(height: 24),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(
              'No AI runs on this phone: tutor answers, interview questions and the job hunt all run on your own desktop, with your own Claude. Approvals still go through the desktop’s own checks.',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant),
            ),
          ),
        ],
      ),
    );
  }
}

/// Settings → Appearance: Dark (the default), Light or Match the system, and
/// large text. Kept on this phone.
class _Appearance extends StatelessWidget {
  const _Appearance();

  @override
  Widget build(BuildContext context) {
    final look = Provider.of<AppearanceController?>(context);
    if (look == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Eyebrow('Appearance'),
          const SizedBox(height: 10),
          SegmentedButton<ThemeMode>(
            segments: const [
              ButtonSegment(value: ThemeMode.dark, label: Text('Dark')),
              ButtonSegment(value: ThemeMode.light, label: Text('Light')),
              ButtonSegment(value: ThemeMode.system, label: Text('System')),
            ],
            selected: {look.mode},
            showSelectedIcon: false,
            onSelectionChanged: (s) => look.setMode(s.first),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Large text'),
            subtitle: const Text('Every text 15% bigger, on top of your phone\'s own size'),
            value: look.largeText,
            onChanged: look.setLargeText,
          ),
        ],
      ),
    );
  }
}

/// The morning notification that offers Start my day.
class _MorningReminder extends StatefulWidget {
  const _MorningReminder();

  @override
  State<_MorningReminder> createState() => _MorningReminderState();
}

class _MorningReminderState extends State<_MorningReminder> {
  bool? _on;

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((p) {
      if (mounted) setState(() => _on = p.getBool(morningEnabledKey) ?? true);
    });
  }

  @override
  Widget build(BuildContext context) {
    return SwitchListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16),
      title: const Text('Morning reminder'),
      subtitle: const Text('Once a day between 7 and 11: your 10-minute plan. Tapping it opens the plan; it never starts by itself.'),
      value: _on ?? true,
      onChanged: _on == null
          ? null
          : (v) async {
              setState(() => _on = v);
              await (await SharedPreferences.getInstance()).setBool(morningEnabledKey, v);
            },
    );
  }
}
