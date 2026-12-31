class Version implements Comparable<Version> {
  const Version(this.major, this.minor, this.patch);

  factory Version.parse(String text) {
    final parts = text.trim().split('.');
    if (parts.length != 3)
      throw FormatException('Expected major.minor.patch', text);
    final numbers = [for (final part in parts) int.tryParse(part)];
    if (numbers.any((n) => n == null || n < 0)) {
      throw FormatException('Expected three whole numbers', text);
    }
    return Version(numbers[0]!, numbers[1]!, numbers[2]!);
  }

  final int major;
  final int minor;
  final int patch;

  @override
  bool operator ==(Object other) =>
      other is Version &&
      other.major == major &&
      other.minor == minor &&
      other.patch == patch;

  @override
  int get hashCode => Object.hash(major, minor, patch);

  @override
  int compareTo(Version other) {
    if (major != other.major) return major.compareTo(other.major);
    if (minor != other.minor) return minor.compareTo(other.minor);
    return patch.compareTo(other.patch);
  }

  @override
  String toString() => '$major.$minor.$patch';
}
