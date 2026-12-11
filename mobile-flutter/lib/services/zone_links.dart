import 'package:flutter/foundation.dart';

/// Which area a 5S label names, read from the link its QR code carries.
///
/// The web prints `<site>/zone/<plan>/<zone>` on every label, so a label
/// stuck to a wall a year ago still names its area. Anything else - a code
/// from another system, a label from another site's app - names nothing.
/// Used by the camera (scan_label_screen.dart) and by links the phone hands
/// the app (Android App Links, app_router.dart).
({String planId, String zoneId})? zoneFromLabel(String raw) {
  final uri = Uri.tryParse(raw.trim());
  if (uri == null) return null;
  final segments = uri.pathSegments;
  final at = segments.indexOf('zone');
  if (at < 0 || segments.length < at + 3) return null;
  final planId = segments[at + 1];
  final zoneId = segments[at + 2];
  if (planId.isEmpty || zoneId.isEmpty) return null;
  return (planId: planId, zoneId: zoneId);
}

/// A zone a link asked the app to open, waiting for the 5S tab to open it.
///
/// A label's https link opens the app (Android App Links) at any moment:
/// before the saved session is read back, or on the sign-in screen. The
/// router keeps the zone here and goes on to the screen it would have shown;
/// the home screen takes it once somebody is signed in, and clears it.
final pendingZoneLink = ValueNotifier<({String planId, String zoneId})?>(null);
