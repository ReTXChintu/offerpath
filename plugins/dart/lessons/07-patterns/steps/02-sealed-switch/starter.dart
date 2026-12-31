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
  // The wildcard hides the states that are missing. Replace it with real cases.
  return switch (state) {
    Loading() => 'Loading...',
    _ => 'Something else',
  };
}
