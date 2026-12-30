import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/employer_waiting.dart';
import '../screens/application_detail_screen.dart';
import '../services/api_client.dart';
import '../state/auth_controller.dart';
import '../theme/theme.dart';
import 'op.dart';

/// "Employers waiting for you", first on Today: every question, test and
/// deadline from the user's applications, until they mark it done. Nothing
/// shows when nobody waits, or when the server doesn't have it yet.
class EmployersCard extends StatefulWidget {
  const EmployersCard({required this.now, super.key});

  final DateTime now;

  @override
  State<EmployersCard> createState() => EmployersCardState();
}

class EmployersCardState extends State<EmployersCard> with WidgetsBindingObserver {
  List<EmployerWaiting> _items = const [];
  String? _busy;
  ApiClient? _api;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final api = Provider.of<AuthController>(context).api;
    if (identical(api, _api)) return;
    _api = api;
    _items = const [];
    reload();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) reload();
  }

  Future<void> reload() async {
    final api = _api;
    if (api == null) return;
    try {
      _show(api, await api.get('/today/employers'));
    } on ApiException {
      // Offline, or an older server: what's shown stays.
    }
  }

  void _show(ApiClient api, dynamic reply) {
    if (!mounted || !identical(api, _api)) return;
    setState(() => _items = EmployerWaiting.listFrom(reply).where((e) => !e.older).toList());
  }

  Future<void> _setDone(EmployerWaiting e, {required bool done}) async {
    final api = _api;
    if (api == null || _busy != null) return;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = e.applicationId);
    try {
      final path = '/today/employers/${Uri.encodeComponent(e.applicationId)}/done';
      _show(api, done ? await api.post(path) : await api.delete(path));
      messenger.clearSnackBars();
      if (done) {
        messenger.showSnackBar(SnackBar(
          content: Text('${e.who} is done. It comes back if they write again.'),
          action: SnackBarAction(label: 'Undo', onPressed: () => _setDone(e, done: false)),
        ));
      }
    } on ApiException catch (err) {
      messenger.showSnackBar(SnackBar(content: Text(err.message)));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_items.isEmpty) return const SizedBox.shrink();
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: OpCard(
        tone: OpTone.needsYou,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Employers waiting for you', style: text.titleLarge?.copyWith(fontSize: 19)),
            for (final e in _items) _row(context, e),
          ],
        ),
      ),
    );
  }

  Widget _row(BuildContext context, EmployerWaiting e) {
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: InkWell(
              borderRadius: BorderRadius.circular(8),
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ApplicationDetailScreen(applicationId: e.applicationId))),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(e.who, style: text.titleMedium?.copyWith(fontSize: 16)),
                  Text(
                    [e.kindLabel, e.when(widget.now), if (e.inSpam) 'in Spam'].join(' · '),
                    style: text.bodySmall?.copyWith(color: c.needsYouText, fontWeight: FontWeight.w600),
                  ),
                  Text(e.summary, maxLines: 3, overflow: TextOverflow.ellipsis, style: text.bodySmall),
                ],
              ),
            ),
          ),
          const SizedBox(width: 10),
          OutlinedButton(
            onPressed: _busy == null ? () => _setDone(e, done: true) : null,
            child: Text('Done', semanticsLabel: 'Done: ${e.who}'),
          ),
        ],
      ),
    );
  }
}
