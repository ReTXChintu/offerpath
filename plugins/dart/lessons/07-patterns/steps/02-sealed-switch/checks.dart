import 'lab.dart';
import 'main.dart';

void checks() {
  check("Loading is 'Loading...'", () {
    expect(statusText(const Loading()), 'Loading...', 'statusText(Loading())');
  });
  check("Loaded with no items is 'Nothing here yet'", () {
    expect(
      statusText(const Loaded([])),
      'Nothing here yet',
      'statusText(Loaded([]))',
    );
  });
  check("Loaded with one item is '1 item'", () {
    expect(
      statusText(const Loaded(['a'])),
      '1 item',
      "statusText(Loaded(['a']))",
    );
  });
  check('Loaded with more items counts them', () {
    expect(
      statusText(const Loaded(['a', 'b', 'c'])),
      '3 items',
      "statusText(Loaded(['a', 'b', 'c']))",
    );
  });
  check('Failed shows the message', () {
    expect(
      statusText(const Failed('No network')),
      'Failed: No network',
      "statusText(Failed('No network'))",
    );
  });
  check('Failed with canRetry offers a retry', () {
    expect(
      statusText(const Failed('Timeout', canRetry: true)),
      'Failed: Timeout. Tap to retry',
      "statusText(Failed('Timeout', canRetry: true))",
    );
  });
}
