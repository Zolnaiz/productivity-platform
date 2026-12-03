// My calendar on the phone (PLAN_V2 M3): everything dated that is mine - tasks, directives, development goals,
// pinned notes and leave - from today for about a month, one heading per day. The server merges the sources and
// marks what is late or done (backend operations/my-calendar.ts); this only lays it out. Reading needs a
// connection; the items are changed where they live (a task on the Today tab, leave on the profile).

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';

/// Items grouped under their day, in the order the server sent them (by day, tasks first within a day).
List<MapEntry<String, List<Map<String, dynamic>>>> byDay(List<Map<String, dynamic>> items) {
  final days = <String, List<Map<String, dynamic>>>{};
  for (final item in items) {
    days.putIfAbsent('${item['date']}', () => []).add(item);
  }
  return days.entries.toList();
}

IconData kindIcon(String? kind) => switch (kind) {
      'task' => Icons.check_box_outlined,
      'directive' => Icons.flag_outlined,
      'goal' => Icons.school_outlined,
      'pin' => Icons.push_pin_outlined,
      'leave' => Icons.beach_access_outlined,
      _ => Icons.event,
    };

class CalendarScreen extends StatefulWidget {
  const CalendarScreen({super.key, required this.api});
  final ApiService api;

  @override
  State<CalendarScreen> createState() => _CalendarScreenState();
}

class _CalendarScreenState extends State<CalendarScreen> {
  List<Map<String, dynamic>>? _items;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final items = await widget.api.getMyCalendar();
      if (mounted) {
        setState(() {
          _items = items;
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  /// A leave item's title is its kind (vacation, sick, ...), worded here; the others carry their own title.
  String _title(Map<String, dynamic> item, PhaseOneStrings strings) {
    if (item['kind'] != 'leave') return item['title'] as String? ?? '';
    final kind = strings.text('leave.kind.${item['title']}');
    return item['until'] == null ? kind : '$kind · ${strings.text('calendar.until').replaceAll('{day}', '${item['until']}')}';
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final items = _items;
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('calendar.title'))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.symmetric(vertical: 8), children: [
          if (_error != null)
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(strings.error(_error!),
                  key: const Key('calendar-error'), style: TextStyle(color: theme.colorScheme.error)),
            ),
          if (items == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (items != null && items.isEmpty)
            Padding(padding: const EdgeInsets.all(16), child: Text(strings.text('calendar.none'))),
          for (final day in byDay(items ?? const []))
            ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Text(day.key, style: theme.textTheme.titleSmall),
              ),
              for (final item in day.value)
                ListTile(
                  key: Key('calendar-${item['kind']}-${item['id']}'),
                  leading: Icon(kindIcon(item['kind'] as String?)),
                  title: Text(
                    _title(item, strings),
                    style: item['done'] == true ? const TextStyle(decoration: TextDecoration.lineThrough) : null,
                  ),
                  subtitle: Text([
                    strings.text('calendar.kind.${item['kind']}'),
                    if (item['late'] == true) strings.text('calendar.late'),
                    if (item['done'] == true) strings.text('calendar.done'),
                  ].join(' · ')),
                  trailing: item['late'] == true ? Icon(Icons.warning_amber, color: theme.colorScheme.error) : null,
                ),
            ],
        ]),
      ),
    );
  }
}
