// The morning huddle on the phone (web /huddle): the ten-minute stand-up read off one screen - what was finished
// yesterday, what is due today, what is late or at risk, work nobody has, and ideas waiting for a decision. The
// figures come from utils/huddle.dart; the web's 5S, audit and check-in parts stay on the wall screen.
import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/huddle.dart';
import '../utils/phase_one_strings.dart';
import 'leave_section.dart' show dayOf;

/// How many of each list the card names; the count says how many there are.
const _shown = 5;

class HuddleScreen extends StatefulWidget {
  const HuddleScreen({super.key, required this.api, this.clock});
  final ApiService api;

  /// Today, for tests; the phone's own clock otherwise.
  final DateTime Function()? clock;

  @override
  State<HuddleScreen> createState() => _HuddleScreenState();
}

class _HuddleScreenState extends State<HuddleScreen> {
  HuddleFigures? _figures;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final tasks = await widget.api.getTasks();
      // Ideas are a part of the huddle, not a reason to show none of it.
      final ideas = await widget.api.getIdeas().catchError((_) => <Map<String, dynamic>>[]);
      final today = dayOf((widget.clock ?? DateTime.now)());
      if (mounted) {
        setState(() {
          _figures = huddleFigures(today: today, tasks: tasks, ideas: ideas);
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final figures = _figures;
    final error = Theme.of(context).colorScheme.error;
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('huddle.title'))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          if (_error != null) Text(strings.error(_error!), style: TextStyle(color: error)),
          if (figures == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (figures != null) ...[
            _section(context, strings, 'yesterday', Icons.task_alt, figures.finishedYesterday),
            _section(context, strings, 'today', Icons.today, figures.dueToday),
            _section(context, strings, 'late', Icons.warning_amber, figures.late, colour: error),
            _section(context, strings, 'atRisk', Icons.schedule, figures.atRisk),
            if (figures.nobodyOnIt.isNotEmpty)
              _section(context, strings, 'nobody', Icons.person_off_outlined, figures.nobodyOnIt),
            _section(context, strings, 'ideas', Icons.lightbulb_outline, figures.ideasWaiting),
          ],
        ]),
      ),
    );
  }

  /// One question of the huddle: how many, and the first few by name.
  Widget _section(BuildContext context, PhaseOneStrings strings, String name, IconData icon,
      List<Map<String, dynamic>> rows,
      {Color? colour}) {
    String titleOf(Map<String, dynamic> row) => strings.taskTitle(
        title: '${row['title'] ?? ''}',
        key: row['titleKey'] as String?,
        params: row['titleParams'] is Map ? (row['titleParams'] as Map).cast<String, dynamic>() : const {});
    return Card(
      key: Key('huddle-$name'),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(icon, color: rows.isEmpty ? null : colour),
            const SizedBox(width: 8),
            Expanded(child: Text(strings.text('huddle.$name'), style: Theme.of(context).textTheme.titleSmall)),
            Text('${rows.length}', key: Key('huddle-$name-count'), style: Theme.of(context).textTheme.titleMedium),
          ]),
          for (final row in rows.take(_shown))
            Padding(padding: const EdgeInsets.only(left: 32, top: 4), child: Text('• ${titleOf(row)}')),
          if (rows.length > _shown)
            Padding(
              padding: const EdgeInsets.only(left: 32, top: 4),
              child: Text(strings.text('huddle.more').replaceAll('{count}', '${rows.length - _shown}'),
                  style: Theme.of(context).textTheme.bodySmall),
            ),
        ]),
      ),
    );
  }
}
