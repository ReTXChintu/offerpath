import 'package:flutter/foundation.dart';

import '../services/api_client.dart';
import '../services/learn_api.dart';
import 'auth_controller.dart';
import 'learn_home_controller.dart';

/// The one Learn controller for the signed-in account, shared by Today
/// (Start my day's review cards and lesson), Study and the pages they open.
/// A new sign-in gets a new controller; signing out drops it.
class LearnHub extends ChangeNotifier {
  LearnHub(this.auth) {
    auth.addListener(_onAuth);
    _onAuth();
  }

  final AuthController auth;
  LearnHomeController? learn;
  ApiClient? _client;

  void _onAuth() {
    final api = auth.status == AuthStatus.signedIn ? auth.api : null;
    if (identical(api, _client)) return;
    // The old controller holds no timers or streams: pages still showing it
    // let it go when they rebuild.
    _client = api;
    learn = api == null ? null : LearnHomeController(LearnApi(api));
    notifyListeners();
  }

  @override
  void dispose() {
    auth.removeListener(_onAuth);
    learn?.dispose();
    super.dispose();
  }
}
