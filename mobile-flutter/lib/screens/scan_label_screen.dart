import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../services/zone_links.dart';
import '../utils/phase_one_strings.dart';

// The label parser lives with the links the phone hands the app; kept
// reachable from here for the code that scans.
export '../services/zone_links.dart' show zoneFromLabel;

/// The camera, pointed at a zone's label.
///
/// The label's code opened the web page in a browser, where the person had
/// to sign in again on a phone that already had the app. Scanned here, it
/// opens the area in the app, walk and red tags one tap away.
class ScanLabelScreen extends StatefulWidget {
  const ScanLabelScreen({super.key});

  @override
  State<ScanLabelScreen> createState() => _ScanLabelScreenState();
}

class _ScanLabelScreenState extends State<ScanLabelScreen> {
  bool _done = false;
  String? _notALabel;

  void _onDetect(BarcodeCapture capture) {
    if (_done) return;
    for (final code in capture.barcodes) {
      final raw = code.rawValue;
      if (raw == null) continue;
      final zone = zoneFromLabel(raw);
      if (zone != null) {
        _done = true;
        Navigator.of(context).pop(zone);
        return;
      }
      setState(() => _notALabel = raw);
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('scanLabel'))),
      body: Stack(children: [
        MobileScanner(
          onDetect: _onDetect,
          errorBuilder: (context, error) => Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(strings.text('cameraUnavailable'), textAlign: TextAlign.center),
            ),
          ),
        ),
        Positioned(
          left: 16,
          right: 16,
          bottom: 32,
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Text(
                _notALabel == null ? strings.text('scanHint') : strings.text('notALabel'),
                textAlign: TextAlign.center,
              ),
            ),
          ),
        ),
      ]),
    );
  }
}
