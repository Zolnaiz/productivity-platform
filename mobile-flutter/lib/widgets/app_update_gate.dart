// Tells the person to update the app: around every screen (main.dart), it asks the server which versions it works with
// (GET /version, set by the operator with APP_MIN_VERSION, APP_LATEST_VERSION and APP_DOWNLOAD_URL).

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_version.dart';
import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';

/// Below the oldest version that works, the update is all there is; below the newest, a line over the app that can be
/// put away. Without an answer (offline, an older server) the app is simply used. Work waiting in the outbox stays on
/// the phone through an update.
class AppUpdateGate extends StatefulWidget {
  const AppUpdateGate(
      {super.key,
      required this.api,
      required this.child,
      this.version = appVersion,
      this.open = _openInBrowser});

  final ApiService api;
  final Widget child;
  final String version;

  /// Opens the download page; replaced in tests.
  final Future<void> Function(Uri page) open;

  static Future<void> _openInBrowser(Uri page) =>
      launchUrl(page, mode: LaunchMode.externalApplication);

  @override
  State<AppUpdateGate> createState() => _AppUpdateGateState();
}

class _AppUpdateGateState extends State<AppUpdateGate>
    with WidgetsBindingObserver {
  /// How long an answer is good for: an app left open for days still hears of an update.
  static const _askAgainAfter = Duration(hours: 1);

  AppRequirements _asked = const AppRequirements();
  DateTime? _askedAt;
  bool _putAway = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _ask();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _ask();
  }

  Future<void> _ask() async {
    final last = _askedAt;
    if (last != null && DateTime.now().difference(last) < _askAgainAfter) {
      return;
    }
    final answer = await widget.api.appRequirements();
    if (answer == null || !mounted) return;
    setState(() {
      _asked = answer;
      _askedAt = DateTime.now();
    });
  }

  bool _olderThan(String? version) =>
      version != null && isOlderVersion(widget.version, version);

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final required = _olderThan(_asked.minimum);
    final offered = !_putAway && _olderThan(_asked.latest);
    final page = _asked.downloadPage;
    final button = page == null
        ? null
        : FilledButton(
            key: const Key('app-update'),
            onPressed: () => widget.open(page),
            child: Text(strings.text('appUpdateButton')));

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (offered && !required)
        Material(
          color: Theme.of(context).colorScheme.secondaryContainer,
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 4, 4),
              child: Row(children: [
                Expanded(child: Text(strings.text('appUpdateOffered'))),
                if (button != null) button,
                // No tooltip: this is above the navigator, where there is no overlay to show one in.
                IconButton(
                    key: const Key('app-update-later'),
                    onPressed: () => setState(() => _putAway = true),
                    icon: Icon(Icons.close,
                        semanticLabel: strings.text('appUpdateLater'))),
              ]),
            ),
          ),
        ),
      Expanded(
        // Filled whatever is in it: the hidden app underneath has no size to give it.
        child: Stack(fit: StackFit.expand, children: [
          // Kept underneath, not replaced: what was being written is there after all if the operator lowers the version.
          // The line above already keeps clear of the status bar, so the screens need not again.
          MediaQuery.removePadding(
            context: context,
            removeTop: offered && !required,
            child: Offstage(offstage: required, child: widget.child),
          ),
          if (required)
            Positioned.fill(
              child: Material(
                child: Center(
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(32),
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      const Icon(Icons.system_update, size: 56),
                      const SizedBox(height: 16),
                      Text(strings.text('appUpdateTitle'),
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.titleLarge),
                      const SizedBox(height: 8),
                      Text(
                          strings.text(page == null
                              ? 'appUpdateAskAdmin'
                              : 'appUpdateRequired'),
                          textAlign: TextAlign.center),
                      const SizedBox(height: 24),
                      if (button != null) button,
                    ]),
                  ),
                ),
              ),
            ),
        ]),
      ),
    ]);
  }
}
