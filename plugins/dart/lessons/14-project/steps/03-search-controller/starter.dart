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

  /// Every change of state.
  Stream<SearchState> get states => _states.stream;

  /// The latest state.
  SearchState get state => _state;

  void onQueryChanged(String text) {
    // Searches on every key press, and a slow old answer can replace a newer one.
    _emit(SearchLoading(text));
    _search(text).then((items) => _emit(SearchResults(text, items)));
  }

  void _emit(SearchState state) {
    _state = state;
    _states.add(state);
  }

  void dispose() {
    _states.close();
  }
}
