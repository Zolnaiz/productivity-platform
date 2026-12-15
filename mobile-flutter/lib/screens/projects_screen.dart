// The projects a person takes part in and their plans, on the phone (web /projects and /projects/:id/plan, PLAN_V2
// M2): where my steps sit in the project - which phase, what is due, what waits for what - without opening the web.
// Read-only on purpose: planning (phases, order, dependencies) stays on the web, where there is room for it. The
// server decides what is visible: a worker sees their own steps of a plan (backend project-plan.service.ts `plan`).
import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';

Map<String, dynamic> _map(Object? value) => value is Map ? value.cast<String, dynamic>() : const {};

List<Map<String, dynamic>> _list(Object? value) =>
    value is List ? value.whereType<Map>().map((row) => row.cast<String, dynamic>()).toList() : const [];

String? _day(Object? value) => value is String && value.length >= 10 ? value.substring(0, 10) : null;

class ProjectsScreen extends StatefulWidget {
  const ProjectsScreen({super.key, required this.api});
  final ApiService api;

  @override
  State<ProjectsScreen> createState() => _ProjectsScreenState();
}

class _ProjectsScreenState extends State<ProjectsScreen> {
  List<Map<String, dynamic>>? _projects;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final projects = await widget.api.getProjects();
      if (mounted) {
        setState(() {
          _projects = projects;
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
    final projects = _projects;
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('projects.title'))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          if (_error != null)
            Text(strings.error(_error!), style: TextStyle(color: Theme.of(context).colorScheme.error)),
          if (projects == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (projects != null && projects.isEmpty) Text(strings.text('empty.projects')),
          for (final project in projects ?? const <Map<String, dynamic>>[])
            Card(
              child: ListTile(
                key: Key('project-${project['id']}'),
                title: Text('${project['name'] ?? ''}'),
                subtitle: _day(project['dueDate']) == null ? null : Text(strings.dueOn(_day(project['dueDate'])!)),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => ProjectPlanScreen(
                        api: widget.api, projectId: '${project['id']}', name: '${project['name'] ?? ''}'))),
              ),
            ),
        ]),
      ),
    );
  }
}

/// One project's plan: how far along it is, then each phase and its steps.
class ProjectPlanScreen extends StatefulWidget {
  const ProjectPlanScreen({super.key, required this.api, required this.projectId, required this.name});
  final ApiService api;
  final String projectId;
  final String name;

  @override
  State<ProjectPlanScreen> createState() => _ProjectPlanScreenState();
}

class _ProjectPlanScreenState extends State<ProjectPlanScreen> {
  Map<String, dynamic>? _plan;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final plan = await widget.api.getProjectPlan(widget.projectId);
      if (mounted) {
        setState(() {
          _plan = plan;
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
    final plan = _plan;
    return Scaffold(
      appBar: AppBar(title: Text(widget.name)),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          if (_error != null)
            Text(strings.error(_error!), style: TextStyle(color: Theme.of(context).colorScheme.error)),
          if (plan == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (plan != null) ..._planView(context, strings, plan),
        ]),
      ),
    );
  }

  List<Widget> _planView(BuildContext context, PhaseOneStrings strings, Map<String, dynamic> plan) {
    final today = _day(plan['today']) ?? '';
    final progress = _map(plan['progress']);
    final steps = _list(plan['steps']);
    final phases = _list(plan['phases'])..sort((a, b) => ((a['position'] as num?) ?? 0).compareTo((b['position'] as num?) ?? 0));
    final phaseIds = {for (final phase in phases) phase['id']};
    final phaseProgress = {for (final row in _list(progress['phases'])) row['id']: row};

    // Each phase with its steps; steps in no phase (or in one since removed) last, as on the web.
    final groups = <(String, Map<String, dynamic>, List<Map<String, dynamic>>)>[
      for (final phase in phases)
        ('${phase['name'] ?? ''}', _map(phaseProgress[phase['id']]), steps.where((step) => step['phaseId'] == phase['id']).toList()),
      (strings.text('projects.noPhase'), _map(progress['unphased']),
          steps.where((step) => !phaseIds.contains(step['phaseId'])).toList()),
    ];

    return [
      Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(strings.text('projects.progress').replaceAll('{done}', '${progress['done'] ?? 0}').replaceAll('{total}', '${progress['total'] ?? 0}'),
                key: const Key('plan-progress'), style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            LinearProgressIndicator(value: ((progress['percent'] as num?) ?? 0) / 100),
            if (((progress['overdue'] as num?) ?? 0) > 0)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(strings.text('projects.overdue').replaceAll('{count}', '${progress['overdue']}'),
                    style: TextStyle(color: Theme.of(context).colorScheme.error)),
              ),
          ]),
        ),
      ),
      if (steps.isEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text(strings.text('projects.noSteps'))),
      for (final (name, counts, phaseSteps) in groups)
        if (phaseSteps.isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.only(top: 16, bottom: 4),
            child: Text('$name · ${counts['percent'] ?? 0}%', style: Theme.of(context).textTheme.titleSmall),
          ),
          for (final step in phaseSteps) _stepTile(context, strings, step, today),
        ],
    ];
  }

  Widget _stepTile(BuildContext context, PhaseOneStrings strings, Map<String, dynamic> step, String today) {
    final done = step['status'] == 'done';
    final due = _day(step['dueDate']);
    final late = !done && due != null && due.compareTo(today) < 0;
    final checklist = _map(step['checklist']);
    final details = [
      strings.text('${step['status'] ?? 'todo'}'),
      if (due != null) strings.dueOn(due),
      if (step['waitingOn'] != null) strings.text('projects.waiting'),
      if (((checklist['total'] as num?) ?? 0) > 0) '☑ ${checklist['done']}/${checklist['total']}',
    ];
    return Card(
      child: ListTile(
        key: Key('step-${step['id']}'),
        leading: Icon(done ? Icons.check_circle : Icons.radio_button_unchecked, color: done ? Colors.green.shade700 : null),
        title: Text(strings.taskTitle(
            title: '${step['title'] ?? ''}', key: step['titleKey'] as String?, params: _map(step['titleParams']))),
        subtitle: Text(details.join(' · '), style: late ? TextStyle(color: Theme.of(context).colorScheme.error) : null),
      ),
    );
  }
}
