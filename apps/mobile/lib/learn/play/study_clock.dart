import 'dart:async';

import 'package:flutter/widgets.dart';

/// Active study time on a page, as the desktop counts it: it runs while the
/// app is in front and the user touched the screen in the last two minutes.
/// [take] returns the milliseconds since the last take.
class StudyClock with WidgetsBindingObserver {
  StudyClock({this.onFull, DateTime Function()? now}) : _now = now ?? DateTime.now {
    _opened = _now();
    _lastTouch = _opened;
    WidgetsBinding.instance.addObserver(this);
    _timer = Timer.periodic(tick, (_) => _tick());
  }

  static const tick = Duration(seconds: 5);
  static const idleAfter = Duration(minutes: 2);

  /// An event may add at most five minutes, so the clock asks to be taken
  /// before it gets there.
  static const fullAfter = Duration(minutes: 4);

  /// Called when [fullAfter] has banked up; the page sends it then.
  final VoidCallback? onFull;
  final DateTime Function() _now;
  late final DateTime _opened;
  late DateTime _lastTouch;
  late final Timer _timer;
  bool _resumed = true;
  int _banked = 0;

  void touch() => _lastTouch = _now();

  void _tick() {
    if (!_resumed || _now().difference(_lastTouch) > idleAfter) return;
    _banked += tick.inMilliseconds;
    if (_banked >= fullAfter.inMilliseconds) onFull?.call();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _resumed = state == AppLifecycleState.resumed;
    if (_resumed) touch();
  }

  int take() {
    final ms = _banked;
    _banked = 0;
    return ms;
  }

  /// Seconds since the page opened (for the solution gate's ten minutes).
  int get secondsOpen => _now().difference(_opened).inSeconds;

  void dispose() {
    _timer.cancel();
    WidgetsBinding.instance.removeObserver(this);
  }
}
