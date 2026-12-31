List<String> buildMenu({
  required bool signedIn,
  bool isAdmin = false,
  List<String>? pinned,
}) {
  return [
    'Home',
    for (final name in pinned ?? const <String>[]) 'Pinned: $name',
    if (signedIn) ...[
      'Profile',
      if (isAdmin) 'Admin',
    ] else
      'Sign in',
    'Help',
  ];
}
