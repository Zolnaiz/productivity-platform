/// The version of this app, as in pubspec.yaml (app_update_test.dart keeps the two the same): sent with every request
/// and compared with what the server asks for (widgets/app_update_gate.dart).
const appVersion = '1.1.0';

/// Whether [version] is older than [other], number by number ("1.9.0" is older than "1.10.0"). Something that is not a
/// version is never compared: a server's mistake must not lock anybody out.
bool isOlderVersion(String version, String other) {
  final ours = _numbers(version), theirs = _numbers(other);
  if (ours == null || theirs == null) return false;
  for (var i = 0; i < 3; i++) {
    if (ours[i] != theirs[i]) return ours[i] < theirs[i];
  }
  return false;
}

List<int>? _numbers(String version) {
  final match = RegExp(r'^(\d+)\.(\d+)\.(\d+)$').firstMatch(version.trim());
  return match == null
      ? null
      : [for (var i = 1; i <= 3; i++) int.parse(match.group(i)!)];
}
