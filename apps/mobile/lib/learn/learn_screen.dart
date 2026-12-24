import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../logic/links.dart';
import '../services/api_client.dart';
import '../services/learn_api.dart';
import '../state/auth_controller.dart';
import '../state/learn_home_controller.dart';
import '../state/nav_controller.dart';
import 'assistant_page.dart';
import 'interview_page.dart';
import 'live/live_practice_list_page.dart';
import 'play/learn_home_page.dart';
import 'play/play_widgets.dart';
import 'play/review_page.dart';
import 'prep_list_page.dart';
import 'reading_page.dart';
import 'recall.dart';
import 'routine_page.dart';

/// The Learn tab: the new Learn (playground plugins: today's goal, streak
/// and routine, read-and-predict steps, review cards, explain it back, the
/// tutor and interview questions; docs/learn.md), interview prep for real
/// interviews, spoken mock interviews and live practice with a partner, then
/// the old Learn's routine, recall and reading until plan phase 8. Writing
/// code is absent on purpose, since it needs a keyboard and an editor, so
/// code steps are read and predicted here and passed on the desktop. Learn
/// is dark by default, as on the desktop.
class LearnScreen extends StatefulWidget {
  const LearnScreen({super.key});

  @override
  State<LearnScreen> createState() => _LearnScreenState();
}

class _LearnScreenState extends State<LearnScreen> with SingleTickerProviderStateMixin {
  late final NavController _nav = context.read<NavController>();
  late final TabController _tabs = TabController(length: 8, vsync: this, initialIndex: _nav.learnPage);

  @override
  void initState() {
    super.initState();
    _nav.addListener(_onNav);
    _tabs.addListener(() {
      if (!_tabs.indexIsChanging) _nav.learnPage = _tabs.index;
    });
  }

  void _onNav() {
    if (_tabs.index != _nav.learnPage) _tabs.animateTo(_nav.learnPage);
  }

  LearnHomeController? _learn;
  ApiClient? _learnClient;

  /// One Learn controller per signed-in client, shared by Learn and Review.
  LearnHomeController _learnFor(ApiClient client) {
    if (_learn == null || !identical(_learnClient, client)) {
      _learn?.dispose();
      _learnClient = client;
      _learn = LearnHomeController(LearnApi(client));
    }
    return _learn!;
  }

  @override
  void dispose() {
    _nav.removeListener(_onNav);
    _tabs.dispose();
    _learn?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final api = context.select<AuthController, Object?>((a) => a.api);
    return LearnDark(
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Learn'),
          actions: [
            if (api != null)
              IconButton(
                tooltip: 'Ask Offerpath',
                icon: const Icon(Icons.auto_awesome),
                onPressed: () => openAssistant(context, context.read<AuthController>().api!),
              ),
          ],
          bottom: TabBar(
            controller: _tabs,
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            tabs: const [
              Tab(text: 'Learn'),
              Tab(text: 'Review'),
              Tab(text: 'Interview prep'),
              Tab(text: 'Interviews'),
              Tab(text: 'Live practice'),
              Tab(text: 'Routine'),
              Tab(text: 'Recall'),
              Tab(text: 'Read'),
            ],
          ),
        ),
        body: api == null
            ? const SizedBox.shrink()
            : Builder(builder: (context) {
                final client = context.read<AuthController>().api!;
                final learn = _learnFor(client);
                return TabBarView(
                  controller: _tabs,
                  children: [
                    LearnHomePage(controller: learn, onOpenReview: () => _nav.openLearn(learnReview)),
                    ReviewPage(controller: learn),
                    PrepListPage(api: client),
                    InterviewPage(api: client),
                    LivePracticeListPage(api: client),
                    RoutinePage(api: client, onOpenInterviews: () => _nav.openLearn(learnInterviews)),
                    RecallPage(api: client),
                    ReadingPage(api: client),
                  ],
                );
              }),
      ),
    );
  }
}
