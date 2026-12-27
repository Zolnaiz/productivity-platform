// A task's checklist on the phone (PLAN_V2 M2): short lines ticked off as the work is done, each showing when it
// was ticked. Ticking works without a connection: the tick is kept in the outbox and sent with the network, like a
// status change - it sets a value, so a copy arriving twice changes nothing. Adding a line needs a connection.
// Who may change it is decided by the server (backend operations/project-plan.ts checklistRefusal).

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../services/outbox.dart';
import '../utils/phase_one_strings.dart';
import '../widgets/may_write.dart';

Future<void> showChecklistSheet(BuildContext context,
        {required ApiService api, required String taskId, Outbox? outbox}) =>
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => ChecklistSheet(api: api, taskId: taskId, outbox: outbox),
    );

class ChecklistSheet extends StatefulWidget {
  const ChecklistSheet(
      {super.key, required this.api, required this.taskId, this.outbox});
  final ApiService api;
  final String taskId;

  /// Where a tick goes when the server cannot be reached; none in tests that do not need it.
  final Outbox? outbox;

  @override
  State<ChecklistSheet> createState() => _ChecklistSheetState();
}

class _ChecklistSheetState extends State<ChecklistSheet> {
  List<Map<String, dynamic>>? _lines;
  Object? _error;
  bool _busy = false;
  final _draft = TextEditingController();

  @override
  void initState() {
    super.initState();
    _run(() => widget.api.getChecklist(widget.taskId));
  }

  @override
  void dispose() {
    _draft.dispose();
    super.dispose();
  }

  Future<bool> _run(Future<List<Map<String, dynamic>>> Function() step) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final next = await step();
      if (mounted) setState(() => _lines = next);
      return true;
    } catch (error) {
      if (mounted) setState(() => _error = error);
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Ticks or unticks; offline, it is shown ticked at once and kept to send later.
  Future<void> _tick(Map<String, dynamic> line, bool done) async {
    final path = '/tasks/${widget.taskId}/checklist/${line['id']}';
    try {
      // It was ticked the other way when the person touched it; a line somebody else changed meanwhile is refused.
      final seen = {'done': line['doneAt'] != null};
      final next = await widget.api.updateChecklistLine(
          widget.taskId, line['id'] as String,
          done: done, expected: seen);
      if (mounted) setState(() => _lines = next);
    } catch (error) {
      if (widget.outbox != null && unanswered(error)) {
        await widget.outbox!.keep(
            method: 'PATCH',
            path: path,
            kind: 'checklist',
            data: {'done': done},
            expected: {'done': line['doneAt'] != null});
        if (!mounted) return;
        setState(() {
          _lines = [
            for (final item in _lines ?? <Map<String, dynamic>>[])
              item['id'] == line['id']
                  ? {
                      ...item,
                      'doneAt': done ? DateTime.now().toIso8601String() : null
                    }
                  : item
          ];
        });
        final strings = PhaseOneStrings(Localizations.localeOf(context));
        ScaffoldMessenger.maybeOf(context)
            ?.showSnackBar(SnackBar(content: Text(strings.text('keptNow'))));
      } else if (mounted) {
        setState(() => _error = error);
      }
    }
  }

  Future<void> _add() async {
    final text = _draft.text.trim();
    if (text.isEmpty) return;
    if (await _run(() => widget.api.addChecklistLine(widget.taskId, text))) {
      _draft.clear();
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final lines = _lines ?? const <Map<String, dynamic>>[];
    final done = lines.where((line) => line['doneAt'] != null).length;

    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(
            16, 16, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Expanded(
                  child: Text(strings.text('checklist.title'),
                      style: theme.textTheme.titleMedium)),
              if (_lines != null)
                Text('$done/${lines.length}',
                    key: const Key('checklist-count')),
            ]),
            if (_lines == null && _error == null)
              const Padding(
                  padding: EdgeInsets.all(24),
                  child: Center(child: CircularProgressIndicator())),
            if (_lines != null && lines.isEmpty)
              Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text(strings.text('checklist.empty'))),
            for (final line in lines)
              CheckboxListTile(
                key: Key('line-${line['id']}'),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: line['doneAt'] != null,
                title: Text(line['text'] as String? ?? '',
                    style: line['doneAt'] != null
                        ? const TextStyle(
                            decoration: TextDecoration.lineThrough)
                        : null),
                onChanged:
                    _busy || !mayWrite(context) ? null : (value) => _tick(line, value ?? false),
              ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(strings.error(_error!),
                    key: const Key('checklist-error'),
                    style: TextStyle(color: theme.colorScheme.error)),
              ),
            const SizedBox(height: 8),
            if (mayWrite(context)) Row(children: [
              Expanded(
                child: TextField(
                  key: const Key('checklist-new'),
                  controller: _draft,
                  maxLength: 300,
                  decoration: InputDecoration(
                      hintText: strings.text('checklist.add'), counterText: ''),
                  onSubmitted: (_) => _add(),
                ),
              ),
              IconButton(
                key: const Key('checklist-add'),
                onPressed: _busy ? null : _add,
                icon: const Icon(Icons.add),
                tooltip: strings.text('checklist.add'),
              ),
            ]),
          ],
        ),
      ),
    );
  }
}
