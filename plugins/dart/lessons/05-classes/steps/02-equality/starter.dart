class Version {
  const Version(this.major, this.minor, this.patch);

  // TODO: factory Version.parse(text)

  final int major;
  final int minor;
  final int patch;

  @override
  bool operator ==(Object other) =>
      other is Version &&
      other.major == major &&
      other.minor == minor &&
      other.patch == patch;

  // TODO: the hashCode that goes with ==.
  // TODO: implement Comparable<Version>.

  @override
  String toString() => '$major.$minor.$patch';
}
