// A new task from the phone: what, by when, and for whom. Opened from the task list and from a day on the
// calendar (which fills in the date). Someone who gives out work (a planner role) picks the person from the
// organisation's cards (/org/map); everybody else writes a task for themselves. The server decides what is
// allowed (operations.controller.ts POST /tasks) and its refusal is shown here, not guessed at in advance.
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../providers/auth_provider.dart';
import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';
import 'leave_section.dart' show dayOf;
import 'team_workload_screen.dart' show plannerRoles;

/// Opens the sheet; true once a task was created, so the caller reloads its list.
Future<bool> showNewTaskSheet(BuildContext context, {required ApiService api, DateTime? day}) async {
  final created = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (_) => Padding(
      // Keeps the form above the keyboard.
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: _NewTaskForm(api: api, day: day),
    ),
  );
  return created == true;
}

class _NewTaskForm extends StatefulWidget {
  const _NewTaskForm({required this.api, this.day});
  final ApiService api;
  final DateTime? day;

  @override
  State<_NewTaskForm> createState() => _NewTaskFormState();
}

class _NewTaskFormState extends State<_NewTaskForm> {
  final _title = TextEditingController();
  final _description = TextEditingController();
  late DateTime? _due = widget.day;
  String? _assigneeId;
  bool _canAssign = false;
  String? _myId;

  /// userId -> name, for the person picker; empty until /org/map answers (or for non-planners).
  Map<String, String> _people = const {};
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final user = context.read<AuthProvider>().user;
    _myId = user?.id;
    _assigneeId = _myId;
    _canAssign = plannerRoles.contains(user?.role);
    if (_canAssign) _loadPeople();
  }

  Future<void> _loadPeople() async {
    try {
      final map = await widget.api.getOrgMap();
      final people = <String, String>{
        for (final card in ((map['cards'] as List?) ?? const []).whereType<Map>())
          if (card['userId'] != null) '${card['userId']}': '${card['name'] ?? card['userId']}',
      };
      if (mounted) setState(() => _people = people);
    } catch (_) {
      // Without the cards the task is still mine; the picker just stays hidden.
    }
  }

  @override
  void dispose() {
    _title.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _pickDay() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _due ?? now,
      firstDate: DateTime(now.year - 1),
      lastDate: DateTime(now.year + 3),
    );
    if (picked != null) setState(() => _due = picked);
  }

  Future<void> _save(PhaseOneStrings strings) async {
    final title = _title.text.trim();
    if (title.length < 2) {
      setState(() => _error = strings.text('newTask.titleNeeded'));
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.api.createTask({
        'title': title,
        if (_description.text.trim().isNotEmpty) 'description': _description.text.trim(),
        if (_due != null) 'dueDate': dayOf(_due!),
        if (_assigneeId != null) 'assigneeId': _assigneeId,
        'status': 'todo',
      });
      if (mounted) Navigator.of(context).pop(true);
    } catch (error) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = strings.error(error);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Text(strings.text('newTask.title'), style: theme.textTheme.titleLarge),
        const SizedBox(height: 16),
        TextField(
          key: const Key('new-task-title'),
          controller: _title,
          autofocus: true,
          textCapitalization: TextCapitalization.sentences,
          decoration: InputDecoration(labelText: strings.text('newTask.what'), border: const OutlineInputBorder()),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _description,
          minLines: 1,
          maxLines: 4,
          decoration: InputDecoration(labelText: strings.text('newTask.details'), border: const OutlineInputBorder()),
        ),
        const SizedBox(height: 12),
        // The deadline: what puts the task on the calendar.
        OutlinedButton.icon(
          key: const Key('new-task-due'),
          onPressed: _pickDay,
          icon: const Icon(Icons.event),
          label: Text(_due == null ? strings.text('newTask.pickDue') : strings.dueOn(dayOf(_due!))),
        ),
        if (_canAssign && _people.isNotEmpty) ...[
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            key: const Key('new-task-assignee'),
            initialValue: _people.containsKey(_assigneeId) ? _assigneeId : null,
            isExpanded: true,
            decoration: InputDecoration(labelText: strings.text('newTask.for'), border: const OutlineInputBorder()),
            items: [
              for (final entry in (_people.entries.toList()..sort((a, b) => a.value.compareTo(b.value))))
                DropdownMenuItem(
                  value: entry.key,
                  child: Text(entry.key == _myId ? '${entry.value} (${strings.text('newTask.me')})' : entry.value),
                ),
            ],
            onChanged: (value) => setState(() => _assigneeId = value),
          ),
        ],
        if (_error != null) ...[
          const SizedBox(height: 12),
          Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
        ],
        const SizedBox(height: 16),
        FilledButton(
          key: const Key('new-task-save'),
          onPressed: _saving ? null : () => _save(strings),
          child: _saving
              ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
              : Text(strings.text('newTask.save')),
        ),
      ]),
    );
  }
}
