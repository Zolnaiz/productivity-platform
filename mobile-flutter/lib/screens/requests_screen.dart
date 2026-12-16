// Requests waiting for my decision, on the phone (PLAN_V2 M1): a manager on the floor approves or returns work for
// their department, a skill, or work past the limit without opening the web. Returning needs a reason. The change
// asked for is made by the server when it is approved (backend operations/approvals.service.ts); a request decided in
// two steps says which one this is - approving an earlier step passes it on rather than deciding. Deciding needs a
// connection: a decision is not kept for later, because the request may be decided by somebody else meanwhile.
//
// At a committee step (PLAN_V2 M5) approving or returning is this member's vote: the card shows the votes so far
// against the majority needed, and once the member has voted the request leaves this list - it waits for the others.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../utils/phase_one_strings.dart';

class RequestsScreen extends StatefulWidget {
  const RequestsScreen({super.key, required this.api});
  final ApiService api;

  @override
  State<RequestsScreen> createState() => _RequestsScreenState();
}

class _RequestsScreenState extends State<RequestsScreen> {
  List<Map<String, dynamic>>? _toMe;
  Object? _error;
  String? _busy;
  /// Who is signed in, to leave out committee requests this member has already voted on.
  String? _myId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      _myId ??= await _whoAmI();
      final lists = await widget.api.getRequests();
      if (mounted) {
        setState(() {
          _toMe = ((lists['toMe'] as List?) ?? [])
              .cast<Map>()
              .map((row) => row.cast<String, dynamic>())
              .where((row) => row['status'] == 'submitted' && !_votedAlready(row))
              .toList();
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  /// The signed-in person's id; null if it cannot be read, so nothing is left out.
  Future<String?> _whoAmI() async {
    try {
      final me = await widget.api.getCurrentUser();
      final id = (me['data'] is Map ? me['data'] as Map : me)['id'];
      return id is String ? id : null;
    } catch (_) {
      return null;
    }
  }

  bool _votedAlready(Map<String, dynamic> request) =>
      _myId != null && ((request['votes'] as List?) ?? []).any((vote) => vote is Map && vote['userId'] == _myId);

  /// "Committee: 1 of 2 approvals needed (3 members)" for a request at a committee step; null otherwise.
  String? _tally(Map<String, dynamic> request, PhaseOneStrings strings) {
    final members = (request['committee'] as List?)?.length ?? 0;
    if (members == 0) return null;
    final approvals = ((request['votes'] as List?) ?? []).where((vote) => vote is Map && vote['vote'] == 'approve').length;
    return strings
        .text('requests.committee')
        .replaceAll('{approve}', '$approvals')
        .replaceAll('{needed}', '${members ~/ 2 + 1}')
        .replaceAll('{of}', '$members');
  }

  Future<void> _decide(Map<String, dynamic> request, bool approve) async {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    String? note;
    if (!approve) {
      note = await _askReason(strings);
      if (note == null) return;
    }
    setState(() => _busy = request['id'] as String);
    try {
      await widget.api.decideRequest(request['id'] as String, approve: approve, note: note);
      await _load();
    } catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<String?> _askReason(PhaseOneStrings strings) {
    final controller = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(strings.text('requests.return')),
        content: TextField(
          key: const Key('request-reason'),
          controller: controller,
          autofocus: true,
          decoration: InputDecoration(hintText: strings.text('requests.reason')),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialog).pop(), child: Text(strings.text('cancel'))),
          FilledButton(
            key: const Key('request-reason-send'),
            onPressed: () {
              final text = controller.text.trim();
              if (text.length >= 3) Navigator.of(dialog).pop(text);
            },
            child: Text(strings.text('requests.return')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final rows = _toMe;
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('requests.title'))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.all(16), children: [
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(strings.error(_error!),
                  key: const Key('requests-error'), style: TextStyle(color: Theme.of(context).colorScheme.error)),
            ),
          if (rows == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (rows != null && rows.isEmpty) Text(strings.text('empty.requests')),
          for (final request in rows ?? <Map<String, dynamic>>[])
            Card(
              key: Key('request-${request['id']}'),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(strings.text('requests.type.${request['type']}'), style: Theme.of(context).textTheme.labelSmall),
                  Text(request['subject'] as String? ?? '', style: Theme.of(context).textTheme.titleMedium),
                  if ((request['reason'] as String? ?? '').isNotEmpty) Text('“${request['reason']}”'),
                  if (((request['chain'] as List?)?.length ?? 1) > 1)
                    Text(
                      strings
                          .text(((request['stage'] as num?) ?? 0) + 1 < (request['chain'] as List).length ? 'requests.stepRecommend' : 'requests.stepLast')
                          .replaceAll('{step}', '${((request['stage'] as num?) ?? 0) + 1}')
                          .replaceAll('{of}', '${(request['chain'] as List).length}'),
                      key: Key('step-${request['id']}'),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  if (_tally(request, strings) != null)
                    Text(_tally(request, strings)!, key: Key('committee-${request['id']}'), style: Theme.of(context).textTheme.bodySmall),
                  const SizedBox(height: 8),
                  Row(children: [
                    FilledButton(
                      key: Key('approve-${request['id']}'),
                      onPressed: _busy == null ? () => _decide(request, true) : null,
                      child: Text(strings.text('requests.approve')),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton(
                      key: Key('return-${request['id']}'),
                      onPressed: _busy == null ? () => _decide(request, false) : null,
                      child: Text(strings.text('requests.return')),
                    ),
                  ]),
                ]),
              ),
            ),
        ]),
      ),
    );
  }
}
