// My own requests, on the phone (web /requests "Mine"; PLAN_V2 M1): what I asked for and where it stands - waiting,
// approved, returned with the decider's reason, or taken back - and a request for a skill level on my profile,
// which my department's manager decides. Requests for others to decide stay on requests_screen.dart; the other kinds
// are raised where their check is made (a promotion on the career page, credits on the development page, and so on).
import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../theme.dart';
import '../utils/phase_one_strings.dart';

class MyRequestsScreen extends StatefulWidget {
  const MyRequestsScreen({super.key, required this.api});
  final ApiService api;

  @override
  State<MyRequestsScreen> createState() => _MyRequestsScreenState();
}

class _MyRequestsScreenState extends State<MyRequestsScreen> {
  List<Map<String, dynamic>>? _mine;
  Object? _error;
  String? _busy;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final lists = await widget.api.getRequests();
      final mine = ((lists['mine'] as List?) ?? const [])
          .whereType<Map>()
          .map((row) => row.cast<String, dynamic>())
          .toList()
        ..sort((a, b) => '${b['submittedAt'] ?? ''}'.compareTo('${a['submittedAt'] ?? ''}'));
      if (mounted) {
        setState(() {
          _mine = mine;
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  Future<void> _cancel(Map<String, dynamic> request) async {
    setState(() => _busy = '${request['id']}');
    try {
      await widget.api.cancelRequest('${request['id']}');
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  /// Asks for a skill level: the skill's name, the level 1-5, and why.
  Future<void> _askSkill(PhaseOneStrings strings) async {
    final asked = await showDialog<({String name, int level, String reason})>(
      context: context,
      builder: (_) => _SkillDialog(strings: strings),
    );
    if (asked == null) return;
    try {
      await widget.api.askSkill(name: asked.name, level: asked.level, reason: asked.reason);
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  Color? _statusColour(BuildContext context, String status) => switch (status) {
        'approved' => Theme.of(context).colorScheme.good,
        'returned' => Theme.of(context).colorScheme.watch,
        'submitted' => Theme.of(context).colorScheme.primary,
        _ => null,
      };

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final rows = _mine;
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('myRequests.title'))),
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('ask-skill'),
        onPressed: () => _askSkill(strings),
        icon: const Icon(Icons.add),
        label: Text(strings.text('myRequests.askSkill')),
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 88), children: [
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(strings.error(_error!), style: TextStyle(color: Theme.of(context).colorScheme.error)),
            ),
          if (rows == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (rows != null && rows.isEmpty) Text(strings.text('empty.myRequests')),
          for (final request in rows ?? const <Map<String, dynamic>>[])
            Card(
              key: Key('mine-${request['id']}'),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(
                      child: Text(strings.text('requests.type.${request['type']}'),
                          style: Theme.of(context).textTheme.labelSmall),
                    ),
                    Text(strings.text('myRequests.status.${request['status']}'),
                        key: Key('status-${request['id']}'),
                        style: TextStyle(color: _statusColour(context, '${request['status']}'))),
                  ]),
                  Text('${request['subject'] ?? ''}', style: Theme.of(context).textTheme.titleMedium),
                  // Why it came back: the decider's words, what the person needs to try again.
                  if ('${request['decisionNote'] ?? ''}'.isNotEmpty) Text('“${request['decisionNote']}”'),
                  if (request['status'] == 'submitted')
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        key: Key('cancel-${request['id']}'),
                        onPressed: _busy == null ? () => _cancel(request) : null,
                        child: Text(strings.text('myRequests.cancel')),
                      ),
                    ),
                ]),
              ),
            ),
        ]),
      ),
    );
  }
}

class _SkillDialog extends StatefulWidget {
  const _SkillDialog({required this.strings});
  final PhaseOneStrings strings;

  @override
  State<_SkillDialog> createState() => _SkillDialogState();
}

class _SkillDialogState extends State<_SkillDialog> {
  final _name = TextEditingController();
  final _reason = TextEditingController();
  int _level = 3;

  @override
  void dispose() {
    _name.dispose();
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final strings = widget.strings;
    return AlertDialog(
      title: Text(strings.text('myRequests.askSkill')),
      content: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(
            key: const Key('skill-name'),
            controller: _name,
            autofocus: true,
            decoration: InputDecoration(labelText: strings.text('myRequests.skillName')),
          ),
          DropdownButtonFormField<int>(
            key: const Key('skill-level'),
            initialValue: _level,
            decoration: InputDecoration(labelText: strings.text('myRequests.level')),
            items: [for (var level = 1; level <= 5; level++) DropdownMenuItem(value: level, child: Text('$level / 5'))],
            onChanged: (value) => setState(() => _level = value ?? _level),
          ),
          TextField(
            key: const Key('skill-reason'),
            controller: _reason,
            decoration: InputDecoration(labelText: strings.text('myRequests.reason')),
          ),
        ]),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(strings.text('cancel'))),
        FilledButton(
          key: const Key('skill-send'),
          onPressed: () {
            final name = _name.text.trim();
            if (name.isEmpty) return;
            Navigator.of(context).pop((name: name, level: _level, reason: _reason.text.trim()));
          },
          child: Text(strings.text('myRequests.send')),
        ),
      ],
    );
  }
}
