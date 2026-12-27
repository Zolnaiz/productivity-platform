// My personal notes on the phone (web NotesPage, PLAN_V2 M3): jot something down on the floor, pin what matters
// (a pin with a day comes back as a reminder on that morning, backend operations/notes.service.ts `remindPins`),
// and turn a note into a task of mine when it becomes work. Notes are mine only; nobody else reads them.
// Writing needs a connection.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';
import 'leave_section.dart' show dayOf;
import '../widgets/may_write.dart';

class NotesScreen extends StatefulWidget {
  const NotesScreen({super.key, required this.api, this.clock});
  final ApiService api;

  /// Today, for tests; the phone's own clock otherwise.
  final DateTime Function()? clock;

  @override
  State<NotesScreen> createState() => _NotesScreenState();
}

class _NotesScreenState extends State<NotesScreen> {
  List<Map<String, dynamic>>? _notes;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final notes = await widget.api.getNotes();
      if (mounted) {
        setState(() {
          _notes = notes;
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  /// Runs a change, then reads the notes again; a refusal is shown above the list.
  Future<void> _change(Future<void> Function() action, {String? done}) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await action();
      if (done != null) messenger.showSnackBar(SnackBar(content: Text(done)));
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  /// Asks for a note and saves it. One that is not saved comes back as it was typed, with the reason under it.
  Future<void> _write() async {
    Map<String, dynamic>? typed;
    Object? refused;
    while (mounted) {
      typed = await showDialog<Map<String, dynamic>>(
          context: context, builder: (_) => _NoteDialog(typed: typed, error: refused));
      if (typed == null) return;
      try {
        await widget.api.createNote(typed);
      } catch (error) {
        refused = error;
        continue;
      }
      if (mounted) await _load();
      return;
    }
  }

  /// A pin may carry a reminder day; tomorrow is offered first, the most common "remind me".
  Future<void> _remind(Map<String, dynamic> note) async {
    final now = (widget.clock ?? DateTime.now)();
    final today = DateTime(now.year, now.month, now.day);
    final day = await showDatePicker(
      context: context,
      initialDate: today.add(const Duration(days: 1)),
      firstDate: today,
      lastDate: today.add(const Duration(days: 366)),
    );
    if (day == null) return;
    await _change(() => widget.api.updateNote(note['id'] as String, {'pinned': true, 'remindOn': dayOf(day)}));
  }

  Future<void> _delete(Map<String, dynamic> note) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final sure = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(strings.text('notes.deleteAsk')),
        content: Text(note['title'] as String? ?? ''),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(strings.text('cancel'))),
          FilledButton(
            key: const Key('note-delete-confirm'),
            onPressed: () => Navigator.of(dialog).pop(true),
            child: Text(strings.text('notes.delete')),
          ),
        ],
      ),
    );
    if (sure == true) await _change(() => widget.api.deleteNote(note['id'] as String));
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final notes = _notes;
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('notes.title'))),
      // Worded, as on the tasks and ideas screens, rather than a bare "+".
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('note-new'),
        onPressed: _write,
        icon: const Icon(Icons.add),
        label: Text(strings.text('notes.new')),
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(strings.error(_error!),
                  key: const Key('notes-error'), style: TextStyle(color: theme.colorScheme.error)),
            ),
          if (notes == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (notes != null && notes.isEmpty) Text(strings.text('notes.none')),
          for (final note in notes ?? <Map<String, dynamic>>[]) _card(note, strings, theme),
        ]),
      ),
    );
  }

  Widget _card(Map<String, dynamic> note, PhaseOneStrings strings, ThemeData theme) {
    final id = note['id'] as String;
    final pinned = note['pinned'] == true;
    final remindOn = note['remindOn'] as String?;
    final isTask = note['taskId'] != null;
    return Card(
      key: Key('note-$id'),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 4, 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            if (pinned) const Padding(padding: EdgeInsets.only(right: 6), child: Icon(Icons.push_pin, size: 18)),
            Expanded(child: Text(note['title'] as String? ?? '', style: theme.textTheme.titleMedium)),
            PopupMenuButton<String>(
              key: Key('note-menu-$id'),
              onSelected: (choice) => switch (choice) {
                'pin' => _change(() => widget.api.updateNote(id, {'pinned': !pinned, if (pinned) 'remindOn': null})),
                'remind' => _remind(note),
                'task' => _change(() => widget.api.noteToTask(id), done: strings.text('notes.madeTask')),
                _ => _delete(note),
              },
              itemBuilder: (_) => [
                PopupMenuItem(value: 'pin', child: Text(strings.text(pinned ? 'notes.unpin' : 'notes.pin'))),
                PopupMenuItem(value: 'remind', child: Text(strings.text('notes.remind'))),
                if (!isTask && mayWrite(context)) PopupMenuItem(value: 'task', child: Text(strings.text('notes.toTask'))),
                PopupMenuItem(value: 'delete', child: Text(strings.text('notes.delete'))),
              ],
            ),
          ]),
          if ((note['content'] as String? ?? '').isNotEmpty)
            Padding(padding: const EdgeInsets.only(right: 8), child: Text(note['content'] as String)),
          if (remindOn != null || isTask)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                [
                  if (remindOn != null) strings.text('notes.remindOn').replaceAll('{day}', remindOn.substring(0, 10)),
                  if (isTask) strings.text('notes.isTask'),
                ].join(' · '),
                style: theme.textTheme.bodySmall,
              ),
            ),
        ]),
      ),
    );
  }
}

/// The new-note form. It owns its text fields, so they live until the dialog has finished closing.
class _NoteDialog extends StatefulWidget {
  const _NoteDialog({this.typed, this.error});

  /// What was typed before, and why it was not saved; both null for a new note.
  final Map<String, dynamic>? typed;
  final Object? error;

  @override
  State<_NoteDialog> createState() => _NoteDialogState();
}

class _NoteDialogState extends State<_NoteDialog> {
  late final _title = TextEditingController(text: widget.typed?['title'] as String?);
  late final _content = TextEditingController(text: widget.typed?['content'] as String?);

  @override
  void dispose() {
    _title.dispose();
    _content.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    return AlertDialog(
      title: Text(strings.text('notes.new')),
      content: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(
            key: const Key('note-title'),
            controller: _title,
            autofocus: true,
            maxLength: 200,
            decoration: InputDecoration(labelText: strings.text('notes.titleLabel')),
          ),
          TextField(
            key: const Key('note-content'),
            controller: _content,
            minLines: 3,
            maxLines: 6,
            decoration: InputDecoration(labelText: strings.text('notes.content')),
          ),
          if (widget.error != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(strings.error(widget.error!),
                  key: const Key('note-not-saved'), style: TextStyle(color: Theme.of(context).colorScheme.error)),
            ),
        ]),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(strings.text('cancel'))),
        FilledButton(
          key: const Key('note-save'),
          onPressed: () {
            if (_title.text.trim().isEmpty) return;
            Navigator.of(context).pop({'title': _title.text.trim(), 'content': _content.text.trim()});
          },
          child: Text(strings.text('notes.save')),
        ),
      ],
    );
  }
}
