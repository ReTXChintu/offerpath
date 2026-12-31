sealed class LoadState {
  const LoadState();
}

final class Loading extends LoadState {
  const Loading();
}

final class Loaded extends LoadState {
  const Loaded(this.items);
  final List<String> items;
}

final class Failed extends LoadState {
  const Failed(this.message, {this.canRetry = false});
  final String message;
  final bool canRetry;
}

String statusText(LoadState state) {
  return switch (state) {
    Loading() => 'Loading...',
    Loaded(:final items) when items.isEmpty => 'Nothing here yet',
    Loaded(:final items) when items.length == 1 => '1 item',
    Loaded(:final items) => '${items.length} items',
    Failed(:final message, canRetry: true) => 'Failed: $message. Tap to retry',
    Failed(:final message) => 'Failed: $message',
  };
}
