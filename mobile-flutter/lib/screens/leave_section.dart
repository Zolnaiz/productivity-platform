// My leave, on the phone's profile screen (PLAN_V2 M12): the coming days away, a short form to record new ones and
// a way to take one back. Leave lowers my hours in the workload week on the server (backend operations/leave.ts),
// so whoever gives out work sees it without being told, and my approvals pass to a substitute while I am away.
// The server refuses leave that overlaps leave already recorded (LEAVE_OVERLAP). Recording needs a connection.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../theme.dart';
import '../utils/phase_one_strings.dart';

const leaveKinds = ['vacation', 'sick', 'training', 'other'];

/// A day as the server writes it: yyyy-mm-dd.
String dayOf(DateTime day) =>
    '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';

class LeaveSection extends StatefulWidget {
  const LeaveSection({super.key, required this.api, this.clock});
  final ApiService api;

  /// Today, for tests; the phone's own clock otherwise.
  final DateTime Function()? clock;

  @override
  State<LeaveSection> createState() => _LeaveSectionState();
}

class _LeaveSectionState extends State<LeaveSection> {
  List<Map<String, dynamic>>? _entries;
  Object? _loadError;
  late DateTime _from;
  late DateTime _to;
  String _kind = 'vacation';
  final _note = TextEditingController();
  String? _message;
  bool _failed = false;
  bool _busy = false;

  DateTime get _today {
    final now = (widget.clock ?? DateTime.now)();
    return DateTime(now.year, now.month, now.day);
  }

  @override
  void initState() {
    super.initState();
    _from = _today;
    _to = _today;
    _load();
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final entries = await widget.api.getLeave(from: dayOf(_today));
      if (mounted) {
        setState(() {
          _entries = entries;
          _loadError = null;
        });
      }
    } catch (error) {
      // Said, not shown as "no leave": somebody would record the same days again.
      if (mounted) setState(() => _loadError = error);
    }
  }

  /// Picks a day from today on; a start after the end moves the end with it.
  Future<void> _pick({required bool start}) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: start ? _from : _to,
      firstDate: start ? _today : _from,
      lastDate: _today.add(const Duration(days: 366)),
    );
    if (picked == null || !mounted) return;
    setState(() {
      if (start) {
        _from = picked;
        if (_to.isBefore(picked)) _to = picked;
      } else {
        _to = picked;
      }
    });
  }

  Future<void> _record() async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await widget.api.createLeave({
        'startsOn': dayOf(_from),
        'endsOn': dayOf(_to),
        'kind': _kind,
        'note': _note.text.trim(),
      });
      _note.clear();
      if (mounted) {
        setState(() {
          _message = strings.text('leave.saved');
          _failed = false;
        });
      }
      await _load();
    } catch (error) {
      if (mounted) {
        setState(() {
          _message = strings.error(error);
          _failed = true;
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _remove(String id) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    try {
      await widget.api.removeLeave(id);
      await _load();
    } catch (error) {
      if (mounted) {
        setState(() {
          _message = strings.error(error);
          _failed = true;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(strings.text('leave.title'), style: theme.textTheme.titleMedium),
      Text(strings.text('leave.hint'), style: theme.textTheme.bodySmall),
      const SizedBox(height: 8),
      if (_loadError != null)
        Text(strings.error(_loadError!),
            key: const Key('leave-load-error'), style: TextStyle(color: Theme.of(context).colorScheme.error)),
      if (_entries == null && _loadError == null) const LinearProgressIndicator(),
      if (_entries != null && _entries!.isEmpty) Text(strings.text('leave.none')),
      for (final entry in _entries ?? <Map<String, dynamic>>[])
        ListTile(
          key: Key('leave-${entry['id']}'),
          contentPadding: EdgeInsets.zero,
          title: Text(strings.text('leave.kind.${entry['kind']}')),
          subtitle: Text([
            '${entry['startsOn']} – ${entry['endsOn']}',
            if ((entry['note'] as String? ?? '').isNotEmpty) entry['note'] as String,
          ].join(' · ')),
          trailing: IconButton(
            key: Key('leave-remove-${entry['id']}'),
            tooltip: strings.text('leave.remove'),
            icon: const Icon(Icons.delete_outline),
            onPressed: () => _remove(entry['id'] as String),
          ),
        ),
      const SizedBox(height: 8),
      Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
        OutlinedButton.icon(
          key: const Key('leave-from'),
          onPressed: () => _pick(start: true),
          icon: const Icon(Icons.event),
          label: Text('${strings.text('leave.from')}: ${dayOf(_from)}'),
        ),
        OutlinedButton.icon(
          key: const Key('leave-to'),
          onPressed: () => _pick(start: false),
          icon: const Icon(Icons.event),
          label: Text('${strings.text('leave.to')}: ${dayOf(_to)}'),
        ),
      ]),
      DropdownButtonFormField<String>(
        key: const Key('leave-kind'),
        initialValue: _kind,
        decoration: InputDecoration(labelText: strings.text('leave.kindLabel')),
        items: [
          for (final kind in leaveKinds) DropdownMenuItem(value: kind, child: Text(strings.text('leave.kind.$kind'))),
        ],
        onChanged: (value) => setState(() => _kind = value ?? 'vacation'),
      ),
      TextField(
        key: const Key('leave-note'),
        controller: _note,
        maxLength: 200,
        decoration: InputDecoration(labelText: strings.text('leave.note')),
      ),
      FilledButton.tonal(
        key: const Key('leave-add'),
        onPressed: _busy ? null : _record,
        child: Text(strings.text('leave.add')),
      ),
      if (_message != null)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Text(_message!,
              key: const Key('leave-message'),
              style: TextStyle(color: _failed ? theme.colorScheme.error : theme.colorScheme.good)),
        ),
    ]);
  }
}
