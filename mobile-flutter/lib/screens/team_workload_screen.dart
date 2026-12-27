// The team's workload on the phone (PLAN_V2 M12), for whoever gives out work: each person's hours this week
// against their own capacity (lowered by leave on the server, backend operations/leave.ts), how much is late, and
// the server's suggested moves of unstarted work from somebody over capacity to somebody with room
// (workload.ts `suggestMoves`). A manager on the floor can see who is free before saying "you take it", and
// move a suggested task with one tap, after a yes. Nothing moves by itself.
//
// Names come from the people's cards (/org/map); the loads from /workload. Needs a connection.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../theme.dart';
import '../utils/phase_one_strings.dart';

/// Roles that hold workload:read (backend shared/roles.ts): the menu offers this screen only to them.
const plannerRoles = {'manager', 'admin', 'organization_admin', 'super_admin'};

/// The heaviest first, so the person who needs help is at the top; equal loads by name.
List<Map<String, dynamic>> heaviestFirst(List<Map<String, dynamic>> people, String Function(String) nameOf) =>
    [...people]..sort((a, b) {
        final byPercent = ((b['percent'] ?? 0) as num).compareTo((a['percent'] ?? 0) as num);
        return byPercent != 0 ? byPercent : nameOf('${a['userId']}').compareTo(nameOf('${b['userId']}'));
      });

class TeamWorkloadScreen extends StatefulWidget {
  const TeamWorkloadScreen({super.key, required this.api});
  final ApiService api;

  @override
  State<TeamWorkloadScreen> createState() => _TeamWorkloadScreenState();
}

class _TeamWorkloadScreenState extends State<TeamWorkloadScreen> {
  List<Map<String, dynamic>>? _people;
  List<Map<String, dynamic>> _moves = const [];
  Map<String, String> _names = const {};
  Object? _error;
  String? _busy;

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// The loads are needed; names and suggestions are not - without them the list still stands.
  Future<void> _load() async {
    try {
      final results = await Future.wait<Object?>([
        widget.api.getWorkload(),
        widget.api.getOrgMap().then<Object?>((map) => map).catchError((Object _) => null),
        widget.api.getWorkloadSuggestions().then<Object?>((moves) => moves).catchError((Object _) => null),
      ]);
      if (!mounted) return;
      final workload = results[0] as Map<String, dynamic>;
      final map = results[1] as Map<String, dynamic>?;
      setState(() {
        _people = ((workload['people'] as List?) ?? const []).whereType<Map>().map((row) => row.cast<String, dynamic>()).toList();
        _names = {
          for (final card in ((map?['cards'] as List?) ?? const []).whereType<Map>())
            '${card['userId']}': '${card['name']}',
        };
        _moves = (results[2] as List<Map<String, dynamic>>?) ?? const [];
        _error = null;
      });
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  String _nameOf(String userId) => _names[userId] ?? '…';

  Future<void> _move(Map<String, dynamic> move) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final to = _nameOf('${move['toUserId']}');
    final sure = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(strings.text('workload.moveAsk').replaceAll('{name}', to)),
        content: Text('${move['title']}'),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(false), child: Text(strings.text('cancel'))),
          FilledButton(
            key: const Key('move-confirm'),
            onPressed: () => Navigator.of(dialog).pop(true),
            child: Text(strings.text('workload.move').replaceAll('{name}', to)),
          ),
        ],
      ),
    );
    if (sure != true) return;
    setState(() => _busy = '${move['taskId']}');
    try {
      await widget.api.updateTask('${move['taskId']}', {'assigneeId': move['toUserId']});
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final people = _people;
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('workload.title'))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Text(strings.text('workload.hint'), style: theme.textTheme.bodySmall),
          const SizedBox(height: 8),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(strings.error(_error!), key: const Key('workload-error'), style: TextStyle(color: theme.colorScheme.error)),
            ),
          if (people == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (people != null && people.isEmpty) Text(strings.text('workload.none')),
          if (_moves.isNotEmpty) ...[
            Text(strings.text('workload.moves'), style: theme.textTheme.titleSmall),
            for (final move in _moves) _moveCard(move, strings, theme),
            const SizedBox(height: 12),
          ],
          for (final person in heaviestFirst(people ?? const [], _nameOf)) _personRow(person, strings, theme),
        ]),
      ),
    );
  }

  Widget _moveCard(Map<String, dynamic> move, PhaseOneStrings strings, ThemeData theme) {
    final line = strings
        .text('workload.moveLine')
        .replaceAll('{hours}', '${move['hours']}')
        .replaceAll('{from}', _nameOf('${move['fromUserId']}'))
        .replaceAll('{fromPercent}', '${move['fromPercent']}')
        .replaceAll('{to}', _nameOf('${move['toUserId']}'))
        .replaceAll('{toPercent}', '${move['toPercent']}');
    return Card(
      key: Key('move-${move['taskId']}'),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${move['title']}', style: theme.textTheme.titleMedium),
          Text(line),
          const SizedBox(height: 8),
          FilledButton.tonal(
            key: Key('move-button-${move['taskId']}'),
            onPressed: _busy == null ? () => _move(move) : null,
            child: Text(strings.text('workload.move').replaceAll('{name}', _nameOf('${move['toUserId']}'))),
          ),
        ]),
      ),
    );
  }

  /// One person: name, level in words, hours against capacity, a bar, and what is late.
  Widget _personRow(Map<String, dynamic> person, PhaseOneStrings strings, ThemeData theme) {
    final level = '${person['level'] ?? 'free'}';
    final percent = ((person['percent'] ?? 0) as num).toDouble();
    final color = switch (level) {
      'over' => theme.colorScheme.bad,
      'busy' => theme.colorScheme.watch,
      _ => theme.colorScheme.good,
    };
    final overdue = (person['overdue'] ?? 0) as num;
    return Padding(
      key: Key('load-${person['userId']}'),
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(_nameOf('${person['userId']}'), style: theme.textTheme.titleSmall)),
          Text(strings.text('workload.level.$level'), style: TextStyle(color: color, fontWeight: FontWeight.w600)),
        ]),
        const SizedBox(height: 4),
        LinearProgressIndicator(value: (percent / 100).clamp(0, 1).toDouble(), color: color, minHeight: 6),
        const SizedBox(height: 4),
        Text([
          strings
              .text('workload.hours')
              .replaceAll('{hours}', '${person['hours']}')
              .replaceAll('{capacity}', '${person['capacity']}')
              .replaceAll('{percent}', '${person['percent']}'),
          strings.text('workload.open').replaceAll('{count}', '${person['open'] ?? 0}'),
          if (overdue > 0) strings.text('workload.late').replaceAll('{count}', '$overdue'),
        ].join(' · ')),
      ]),
    );
  }
}
