import 'dart:async';

sealed class SearchState {
  const SearchState();
}

final class SearchIdle extends SearchState {
  const SearchIdle();
}

final class SearchLoading extends SearchState {
  const SearchLoading(this.query);
  final String query;
}

final class SearchResults extends SearchState {
  const SearchResults(this.query, this.items);
  final String query;
  final List<String> items;
}

final class SearchFailed extends SearchState {
  const SearchFailed(this.query, this.message);
  final String query;
  final String message;
}

typedef SearchFn = Future<List<String>> Function(String query);

class SearchController {
  SearchController(
    this._search, {
    this.delay = const Duration(milliseconds: 300),
    this.minLength = 2,
  });

  final SearchFn _search;
  final Duration delay;
  final int minLength;

  final StreamController<SearchState> _states =
      StreamController<SearchState>.broadcast();
  SearchState _state = const SearchIdle();
  Timer? _timer;
  String? _lastQuery;
  int _generation = 0;
  bool _disposed = false;

  /// Every change of state.
  Stream<SearchState> get states => _states.stream;

  /// The latest state.
  SearchState get state => _state;

  void onQueryChanged(String text) {
    if (_disposed) return;
    final query = text.trim();
    _timer?.cancel();
    if (query.length < minLength) {
      // Whatever is waiting or running is no longer wanted.
      _generation++;
      _lastQuery = null;
      if (_state is! SearchIdle) _emit(const SearchIdle());
      return;
    }
    _timer = Timer(delay, () => _run(query));
  }

  Future<void> _run(String query) async {
    if (query == _lastQuery) return;
    _lastQuery = query;
    final mine = ++_generation;
    _emit(SearchLoading(query));
    try {
      final items = await _search(query);
      if (mine != _generation || _disposed) return;
      _emit(SearchResults(query, items));
    } catch (error) {
      if (mine != _generation || _disposed) return;
      // The same text may be tried again after a failure.
      _lastQuery = null;
      _emit(SearchFailed(query, '$error'));
    }
  }

  void _emit(SearchState state) {
    _state = state;
    if (!_states.isClosed) _states.add(state);
  }

  void dispose() {
    _disposed = true;
    _timer?.cancel();
    _states.close();
  }
}
