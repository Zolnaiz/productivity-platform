// Where I have worked, on the phone's profile screen (PLAN_V2 M1, M13): my positions, departments and teams with the
// dates each began and ended, newest first (backend operations/assignment-history.ts, GET /people/:id/history).
// Read only: moves are made on the organisation map and titles on the web. Needs a connection; without one the
// section is simply left out.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';

const historyFields = ['position', 'department', 'team'];

/// One period as a line: "since 2026-09-01", "2026-03-01 – 2026-09-01" or "until 2026-03-01".
String periodSpan(Map<String, dynamic> period, PhaseOneStrings strings) {
  final from = period['from'];
  final to = period['to'];
  if (from == null) return strings.text('history.until').replaceAll('{to}', '$to');
  if (to == null) return strings.text('history.since').replaceAll('{from}', '$from');
  return '$from – $to';
}

class HistorySection extends StatefulWidget {
  const HistorySection({super.key, required this.api});
  final ApiService api;

  @override
  State<HistorySection> createState() => _HistorySectionState();
}

class _HistorySectionState extends State<HistorySection> {
  Map<String, dynamic>? _history;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final me = await widget.api.getCurrentUser();
      final data = me['data'] is Map ? me['data'] as Map : me;
      final history = await widget.api.getAssignmentHistory('${data['id']}');
      if (mounted) setState(() => _history = history);
    } catch (_) {
      // Left out when it cannot be read; the rest of the profile stands.
    }
  }

  @override
  Widget build(BuildContext context) {
    final history = _history;
    if (history == null) return const SizedBox.shrink();
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final periods = (history['periods'] as Map?)?.cast<String, dynamic>() ?? const {};
    return Column(key: const Key('history-section'), crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(strings.text('history.title'), style: theme.textTheme.titleMedium),
      if ((history['changes'] ?? 0) == 0)
        Padding(padding: const EdgeInsets.only(top: 4), child: Text(strings.text('history.none'))),
      for (final field in historyFields)
        if (((periods[field] as List?) ?? const []).isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(strings.text('history.field.$field'), style: theme.textTheme.labelMedium),
          ),
          for (final period in (periods[field] as List).whereType<Map>().map((row) => row.cast<String, dynamic>()))
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(children: [
                Expanded(child: Text('${period['label'] ?? '-'}')),
                Text(periodSpan(period, strings), style: theme.textTheme.bodySmall),
              ]),
            ),
        ],
    ]);
  }
}
