// My calendar on the phone (PLAN_V2 M3): everything dated that is mine - tasks, directives, development goals,
// pinned notes and leave - from today for about a month, one heading per day. The server merges the sources and
// marks what is late or done (backend operations/my-calendar.ts); this only lays it out. Reading needs a
// connection; the items are changed where they live (a task on the Today tab, leave on the profile).

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';
import 'leave_section.dart' show dayOf;
import 'new_task_sheet.dart';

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

  /// The day tapped on the month grid: the list then shows only that day, and a new task lands on it.
  /// Null shows everything, in the order the server sent it.
  String? _selected;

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

  /// A leave item's title is its kind (vacation, sick, ...), worded here; a task the server raised
  /// (a 5S follow-up...) comes with its title as a key and is worded in the reader's language;
  /// the others carry their own title.
  String _title(Map<String, dynamic> item, PhaseOneStrings strings) {
    if (item['kind'] != 'leave') {
      return strings.taskTitle(
        title: item['title'] as String? ?? '',
        key: item['titleKey'] as String?,
        params: (item['titleParams'] as Map?)?.cast<String, dynamic>() ?? const {},
      );
    }
    final kind = strings.text('leave.kind.${item['title']}');
    return item['until'] == null ? kind : '$kind · ${strings.text('calendar.until').replaceAll('{day}', '${item['until']}')}';
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final items = _items;
    final shown = byDay(items ?? const []).where((day) => _selected == null || day.key == _selected).toList();
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('calendar.title'))),
      // A task on the chosen day (today when none is chosen): the deadline is what puts it here.
      // Worded: a bare "+" did not say that it adds a task, not an event.
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('calendar-add'),
        onPressed: () async {
          final day = _selected == null ? DateTime.now() : DateTime.parse(_selected!);
          if (await showNewTaskSheet(context, api: widget.api, day: day)) await _load();
        },
        icon: const Icon(Icons.add),
        label: Text(strings.text('calendar.add')),
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.symmetric(vertical: 8), children: [
          if (items != null)
            _MonthGrid(
              busyDays: {for (final item in items) '${item['date']}'},
              lateDays: {for (final item in items) if (item['late'] == true) '${item['date']}'},
              selected: _selected,
              onSelect: (day) => setState(() => _selected = _selected == day ? null : day),
            ),
          if (_selected != null && shown.isEmpty)
            Padding(padding: const EdgeInsets.all(16), child: Text(strings.text('calendar.dayEmpty'))),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(strings.error(_error!),
                  key: const Key('calendar-error'), style: TextStyle(color: theme.colorScheme.error)),
            ),
          if (items == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (items != null && items.isEmpty)
            Padding(padding: const EdgeInsets.all(16), child: Text(strings.text('empty.calendar'))),
          for (final day in shown)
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

/// Five weeks from this week's Monday - the stretch the server sends (about a month ahead) - as a grid:
/// a dot under a day with something on it, red when something there is late; today outlined.
class _MonthGrid extends StatelessWidget {
  const _MonthGrid({required this.busyDays, required this.lateDays, required this.selected, required this.onSelect});
  final Set<String> busyDays;
  final Set<String> lateDays;
  final String? selected;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final start = today.subtract(Duration(days: today.weekday - 1));
    final mn = Localizations.localeOf(context).languageCode == 'mn';
    final weekdays = mn ? const ['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'] : const ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
      child: Column(children: [
        Row(children: [
          for (final name in weekdays)
            Expanded(child: Center(child: Text(name, style: theme.textTheme.labelSmall))),
        ]),
        const SizedBox(height: 4),
        for (var week = 0; week < 5; week++)
          Row(children: [
            for (var weekday = 0; weekday < 7; weekday++)
              Expanded(child: _cell(context, start.add(Duration(days: week * 7 + weekday)), today)),
          ]),
      ]),
    );
  }

  Widget _cell(BuildContext context, DateTime day, DateTime today) {
    final theme = Theme.of(context);
    final key = dayOf(day);
    final isSelected = key == selected;
    final isToday = day == today;
    return InkWell(
      key: Key('calendar-day-$key'),
      borderRadius: BorderRadius.circular(8),
      onTap: () => onSelect(key),
      child: Container(
        height: 44,
        margin: const EdgeInsets.all(2),
        decoration: BoxDecoration(
          color: isSelected ? theme.colorScheme.primary : null,
          borderRadius: BorderRadius.circular(8),
          border: isToday && !isSelected ? Border.all(color: theme.colorScheme.primary) : null,
        ),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Text('${day.day}',
              style: TextStyle(
                color: isSelected ? theme.colorScheme.onPrimary : (day.isBefore(today) ? theme.disabledColor : null),
                fontWeight: isToday ? FontWeight.bold : null,
              )),
          const SizedBox(height: 2),
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: !busyDays.contains(key)
                  ? Colors.transparent
                  : lateDays.contains(key)
                      ? theme.colorScheme.error
                      : (isSelected ? theme.colorScheme.onPrimary : theme.colorScheme.primary),
            ),
          ),
        ]),
      ),
    );
  }
}
