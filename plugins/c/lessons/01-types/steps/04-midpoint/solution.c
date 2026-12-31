int midpoint(int lo, int hi) {
  return lo + (hi - lo) / 2;
}

int find(const int *sorted, int n, int target) {
  int lo = 0, hi = n - 1;
  while (lo <= hi) {
    int mid = midpoint(lo, hi);
    if (sorted[mid] == target) return mid;
    if (sorted[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}
