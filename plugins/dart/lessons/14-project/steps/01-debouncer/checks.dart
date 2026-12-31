import 'lab.dart';
import 'main.dart';

const ms = Duration(milliseconds: 1);

void checks() {
  check('The action runs once, after the delay', () {
    fakeAsync((time) {
      final ran = <String>[];
      final debouncer = Debouncer(ms * 300);
      debouncer.run(() => ran.add('a'));
      time.elapse(ms * 299);
      expect(ran, <String>[], 'After 299 ms');
      time.elapse(ms);
      expect(ran, ['a'], 'After 300 ms');
      time.elapse(ms * 5000);
      expect(ran, ['a'], 'Much later');
    });
  });
  check('A new call restarts the wait, and only the last action runs', () {
    fakeAsync((time) {
      final ran = <String>[];
      final debouncer = Debouncer(ms * 300);
      debouncer.run(() => ran.add('d'));
      time.elapse(ms * 100);
      debouncer.run(() => ran.add('da'));
      time.elapse(ms * 100);
      debouncer.run(() => ran.add('dar'));
      time.elapse(ms * 299);
      expect(ran, <String>[], '299 ms after the last call');
      time.elapse(ms);
      expect(ran, ['dar'], '300 ms after the last call');
    });
  });
  check('isPending is true only while an action waits', () {
    fakeAsync((time) {
      final debouncer = Debouncer(ms * 300);
      expect(debouncer.isPending, false, 'isPending before any call');
      debouncer.run(() {});
      expect(debouncer.isPending, true, 'isPending right after run');
      time.elapse(ms * 300);
      expect(debouncer.isPending, false, 'isPending after the action ran');
    });
  });
  check('cancel drops the waiting action', () {
    fakeAsync((time) {
      final ran = <String>[];
      final debouncer = Debouncer(ms * 300);
      debouncer.run(() => ran.add('a'));
      time.elapse(ms * 100);
      debouncer.cancel();
      expect(debouncer.isPending, false, 'isPending after cancel');
      expect(time.pendingTimers, 0, 'Timers still waiting after cancel');
      time.elapse(ms * 5000);
      expect(ran, <String>[], 'Actions run after cancel');
    });
  });
  check('It works again after it fired, and after a cancel', () {
    fakeAsync((time) {
      final ran = <String>[];
      final debouncer = Debouncer(ms * 300);
      debouncer.run(() => ran.add('first'));
      time.elapse(ms * 300);
      debouncer.run(() => ran.add('dropped'));
      debouncer.cancel();
      debouncer.cancel();
      debouncer.run(() => ran.add('second'));
      time.elapse(ms * 300);
      expect(ran, ['first', 'second'], 'The actions that ran');
    });
  });
  check('Two debouncers do not disturb each other', () {
    fakeAsync((time) {
      final ran = <String>[];
      final fast = Debouncer(ms * 100);
      final slow = Debouncer(ms * 500);
      slow.run(() => ran.add('slow'));
      fast.run(() => ran.add('fast'));
      time.elapse(ms * 100);
      expect(ran, ['fast'], 'After 100 ms');
      time.elapse(ms * 400);
      expect(ran, ['fast', 'slow'], 'After 500 ms');
    });
  });
}
