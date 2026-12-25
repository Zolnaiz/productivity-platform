// Today's goals on the phone (web DailyGoalsPage): the few things I mean to get done today, written in the morning
// and ticked off during the shift. They are mine only; the server keeps them per day (backend
// operations.service.ts daily goals). Ticking needs a connection; a failed tick is put back.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';
import 'leave_section.dart' show dayOf;

class GoalsScreen extends StatefulWidget {
  const GoalsScreen({super.key, required this.api, this.clock});
  final ApiService api;

  /// Today, for tests; the phone's own clock otherwise.
  final DateTime Function()? clock;

  @override
  State<GoalsScreen> createState() => _GoalsScreenState();
}

class _GoalsScreenState extends State<GoalsScreen> {
  List<Map<String, dynamic>>? _goals;
  Object? _error;
  final _title = TextEditingController();

  String get _today => dayOf((widget.clock ?? DateTime.now)());

  @override
  void initState() {
    super.initState();
    _load();
  }

  bool _adding = false;

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final goals = await widget.api.getDailyGoals(_today);
      if (mounted) {
        setState(() {
          _goals = goals;
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  /// One at a time: a second tap on a slow connection wrote the goal twice.
  Future<void> _add() async {
    final title = _title.text.trim();
    if (title.isEmpty || _adding) return;
    setState(() => _adding = true);
    try {
      await widget.api.createDailyGoal(title, _today);
      if (!mounted) return;
      _title.clear();
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _adding = false);
    }
  }

  /// Ticked at once on the screen; put back if the server refuses.
  Future<void> _tick(Map<String, dynamic> goal, bool done) async {
    void mark(bool value) => setState(() {
          _goals = [for (final row in _goals ?? <Map<String, dynamic>>[]) row['id'] == goal['id'] ? {...row, 'completed': value} : row];
        });
    mark(done);
    try {
      await widget.api.setDailyGoalDone(goal['id'] as String, done);
    } catch (error) {
      if (mounted) {
        mark(!done);
        setState(() => _error = error);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final goals = _goals;
    final done = goals?.where((goal) => goal['completed'] == true).length ?? 0;
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('goals.title'))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Row(children: [
            Expanded(
              child: TextField(
                key: const Key('goal-title'),
                controller: _title,
                textInputAction: TextInputAction.done,
                onSubmitted: (_) => _add(),
                decoration: InputDecoration(hintText: strings.text('goals.add')),
              ),
            ),
            IconButton.filled(
              key: const Key('goal-add'),
              tooltip: strings.text('goals.add'),
              onPressed: _adding ? null : _add,
              icon: const Icon(Icons.add),
            ),
          ]),
          const SizedBox(height: 12),
          if (_error != null)
            Text(strings.error(_error!), key: const Key('goals-error'), style: TextStyle(color: theme.colorScheme.error)),
          if (goals == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (goals != null && goals.isEmpty) Text(strings.text('empty.goals')),
          if (goals != null && goals.isNotEmpty)
            Text(
              strings.text('goals.progress').replaceAll('{done}', '$done').replaceAll('{all}', '${goals.length}'),
              key: const Key('goals-progress'),
              style: theme.textTheme.titleSmall,
            ),
          for (final goal in goals ?? <Map<String, dynamic>>[])
            CheckboxListTile(
              key: Key('goal-${goal['id']}'),
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              value: goal['completed'] == true,
              title: Text(goal['title'] as String? ?? ''),
              onChanged: (value) => _tick(goal, value ?? false),
            ),
        ]),
      ),
    );
  }
}
