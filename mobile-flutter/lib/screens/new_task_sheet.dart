// A task from the phone: what, by when, and for whom. Opened empty from the task list and from a day on the
// calendar (which fills in the date), and filled in from a task's card to change one that exists
// ([showEditTaskSheet]). Someone who gives out work (a planner role) picks the person from the organisation's cards
// (/org/map); everybody else's tasks are their own. The server decides what is allowed (operations.controller.ts
// POST and PATCH /tasks) and its refusal is shown here, not guessed at in advance.
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/task_model.dart';
import '../providers/auth_provider.dart';
import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';
import 'leave_section.dart' show dayOf;
import 'team_workload_screen.dart' show plannerRoles;

/// Opens the sheet; true once a task was created, so the caller reloads its list.
Future<bool> showNewTaskSheet(BuildContext context, {required ApiService api, DateTime? day}) async {
  final created = await _openSheet(context, _NewTaskForm(api: api, day: day));
  return created == true;
}

/// Opens the sheet on a task that exists, to change what it is called, when it is due and (for a planner) whose it
/// is. [shownTitle] is the title as the card shows it - a task the system raised reads in the person's language - so
/// it is what the field starts from. Returns the task as the server saved it, or null when nothing was changed.
Future<Map<String, dynamic>?> showEditTaskSheet(BuildContext context,
    {required ApiService api, required Task task, required String shownTitle}) async {
  final saved = await _openSheet(context, _NewTaskForm(api: api, editing: task, shownTitle: shownTitle));
  return saved is Map ? Map<String, dynamic>.from(saved) : null;
}

Future<Object?> _openSheet(BuildContext context, Widget form) => showModalBottomSheet<Object>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => Padding(
        // Keeps the form above the keyboard.
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: form,
      ),
    );

class _NewTaskForm extends StatefulWidget {
  const _NewTaskForm({required this.api, this.day, this.editing, this.shownTitle = ''});
  final ApiService api;
  final DateTime? day;

  /// The task being changed; null for a new one.
  final Task? editing;
  final String shownTitle;

  @override
  State<_NewTaskForm> createState() => _NewTaskFormState();
}

class _NewTaskFormState extends State<_NewTaskForm> {
  final _title = TextEditingController();
  final _description = TextEditingController();
  late DateTime? _due = widget.editing?.dueDate ?? widget.day;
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
    _assigneeId = widget.editing?.assigneeId ?? _myId;
    _canAssign = plannerRoles.contains(user?.role);
    if (widget.editing != null) _title.text = widget.shownTitle;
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
    // The sheet may have been closed while the date picker was open.
    if (picked != null && mounted) setState(() => _due = picked);
  }

  Future<void> _save(PhaseOneStrings strings) async {
    final title = _title.text.trim();
    if (title.length < 2) {
      setState(() => _error = strings.text('newTask.titleNeeded'));
      return;
    }
    final editing = widget.editing;
    if (editing != null) return _saveChanges(strings, editing, title);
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

  /// Sends only what was changed, each field with the value the card showed (X-Expected): a change somebody else
  /// made meanwhile to that same field is refused (EDIT_CONFLICT) rather than quietly undone, and one made to another
  /// field does not get in the way.
  Future<void> _saveChanges(PhaseOneStrings strings, Task task, String title) async {
    final changes = <String, dynamic>{};
    final expected = <String, dynamic>{};
    if (title != widget.shownTitle) {
      changes['title'] = title;
      expected['title'] = task.title;
    }
    final dueBefore = task.dueDate == null ? null : dayOf(task.dueDate!);
    final dueNow = _due == null ? null : dayOf(_due!);
    if (dueNow != dueBefore) {
      changes['dueDate'] = dueNow;
      expected['dueDate'] = dueBefore;
    }
    if (_canAssign && _assigneeId != task.assigneeId) {
      changes['assigneeId'] = _assigneeId;
      expected['assigneeId'] = task.assigneeId;
    }
    if (changes.isEmpty) {
      Navigator.of(context).pop();
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final saved = await widget.api.updateTask(task.id, changes, expected: expected);
      if (mounted) Navigator.of(context).pop(saved);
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
    final editing = widget.editing != null;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Text(strings.text(editing ? 'editTask.title' : 'newTask.title'), style: theme.textTheme.titleLarge),
        const SizedBox(height: 16),
        TextField(
          key: const Key('new-task-title'),
          controller: _title,
          autofocus: true,
          textCapitalization: TextCapitalization.sentences,
          decoration: InputDecoration(labelText: strings.text('newTask.what'), border: const OutlineInputBorder()),
        ),
        // The details of a task that exists stay as they are: one the system raised keeps its wording there.
        if (!editing) ...[
          const SizedBox(height: 12),
          TextField(
            controller: _description,
            minLines: 1,
            maxLines: 4,
            decoration: InputDecoration(labelText: strings.text('newTask.details'), border: const OutlineInputBorder()),
          ),
        ],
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
              : Text(strings.text(editing ? 'editTask.save' : 'newTask.save')),
        ),
      ]),
    );
  }
}
