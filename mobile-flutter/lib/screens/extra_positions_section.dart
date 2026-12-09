// My extra positions, on the phone's profile screen (PLAN_V2 M1): what I hold besides my main position - the 5S
// coordinator, a safety officer - with the day each began, and the ones that ended, with their dates (backend
// operations/positions.ts, GET /positions/extras?userId=). Read only: they are given and ended on the web by whoever
// manages people. Shown only when there is something to show; without a connection it is left out.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';

class ExtraPositionsSection extends StatefulWidget {
  const ExtraPositionsSection({super.key, required this.api});
  final ApiService api;

  @override
  State<ExtraPositionsSection> createState() => _ExtraPositionsSectionState();
}

class _ExtraPositionsSectionState extends State<ExtraPositionsSection> {
  List<Map<String, dynamic>>? _extras;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final extras = await widget.api.getMyExtraPositions();
      if (mounted) setState(() => _extras = extras);
    } catch (_) {
      // Left out when it cannot be read; the rest of the profile stands.
    }
  }

  /// "since 2026-12-01" for one I hold, "2026-03-01 – 2026-09-01" for one that ended.
  String _span(Map<String, dynamic> extra, PhaseOneStrings strings) {
    final from = '${extra['startedAt'] ?? ''}'.split('T').first;
    final ended = extra['endedAt'];
    if (ended == null) return strings.text('history.since').replaceAll('{from}', from);
    return '$from – ${'$ended'.split('T').first}';
  }

  @override
  Widget build(BuildContext context) {
    final extras = _extras;
    if (extras == null || extras.isEmpty) return const SizedBox.shrink();
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 16),
      child: Column(key: const Key('extra-positions'), crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(strings.text('extras.title'), style: theme.textTheme.titleMedium),
        for (final extra in extras)
          ListTile(
            key: Key('extra-${extra['id']}'),
            contentPadding: EdgeInsets.zero,
            dense: true,
            title: Text(
              '${extra['position'] ?? ''}',
              style: extra['endedAt'] == null ? null : TextStyle(color: theme.colorScheme.onSurfaceVariant),
            ),
            subtitle: Text(_span(extra, strings)),
          ),
      ]),
    );
  }
}
