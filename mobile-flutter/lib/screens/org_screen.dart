// The organisation on the phone (PLAN_V2 M13): the web draws it as buildings, floors and rooms; a phone is too
// narrow for that, so here it is the same tree as a list that opens level by level - branch, department, team,
// people - with the project teams after it. Each level says how it is doing (calm / busy / strained, the same rule
// as the web: backend operations/org-structure.ts `statusOf`), in words as well as colour.
//
// A search box turns the tree into one flat list of people, matched on name, position, department, team or skill,
// for somebody on the floor looking for "who welds". Tapping a person opens their card as the server lets this
// viewer see it (people.service.ts `cards`): workload only for themself and whoever plans work, age only if they
// chose to show it. Reading needs a connection; nothing here is changed from the phone.

import 'package:flutter/material.dart';

import '../services/api_service.dart';
import '../theme.dart';
import '../utils/phase_one_strings.dart';

typedef Json = Map<String, dynamic>;

/// The rows of a JSON list as maps; anything else as none.
List<Json> rowsOf(Object? value) =>
    ((value as List?) ?? const []).whereType<Map>().map((row) => row.cast<String, dynamic>()).toList();

List<String> idsOf(Object? value) => ((value as List?) ?? const []).whereType<String>().toList();

/// The people a search finds: every word must appear in the card's name, position, department, team or skills.
List<Json> searchPeople(Iterable<Json> cards, String query) {
  final words = query.toLowerCase().split(RegExp(r'\s+')).where((word) => word.isNotEmpty).toList();
  if (words.isEmpty) return const [];
  String haystack(Json card) => [
        card['name'],
        card['position'],
        (card['department'] as Map?)?['name'],
        (card['team'] as Map?)?['name'],
        ...rowsOf(card['skills']).map((skill) => skill['name']),
      ].whereType<String>().join(' ').toLowerCase();
  return cards.where((card) {
    final text = haystack(card);
    return words.every(text.contains);
  }).toList()
    ..sort((a, b) => '${a['name']}'.compareTo('${b['name']}'));
}

class OrgScreen extends StatefulWidget {
  const OrgScreen({super.key, required this.api});
  final ApiService api;

  @override
  State<OrgScreen> createState() => _OrgScreenState();
}

class _OrgScreenState extends State<OrgScreen> {
  Json? _map;
  Map<String, Json> _cards = const {};
  Object? _error;
  String _query = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final map = await widget.api.getOrgMap();
      if (!mounted) return;
      setState(() {
        _map = map;
        _cards = {for (final card in rowsOf(map['cards'])) card['userId'] as String: card};
        _error = null;
      });
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final tree = (_map?['tree'] as Map?)?.cast<String, dynamic>();
    return Scaffold(
      appBar: AppBar(title: Text(strings.text('org.title'))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.symmetric(vertical: 8), children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: TextField(
              key: const Key('org-search'),
              decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: strings.text('org.search')),
              onChanged: (value) => setState(() => _query = value),
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.all(16),
              child: Text(strings.error(_error!),
                  key: const Key('org-error'), style: TextStyle(color: Theme.of(context).colorScheme.error)),
            ),
          if (tree == null && _error == null) const Center(child: CircularProgressIndicator()),
          if (tree != null && _query.trim().isNotEmpty) ..._found(strings),
          if (tree != null && _query.trim().isEmpty) ..._tree(tree, strings),
        ]),
      ),
    );
  }

  List<Widget> _found(PhaseOneStrings strings) {
    final found = searchPeople(_cards.values, _query);
    if (found.isEmpty) return [Padding(padding: const EdgeInsets.all(16), child: Text(strings.text('org.noneFound')))];
    return [for (final card in found) _person(card['userId'] as String, strings, showPlace: true)];
  }

  List<Widget> _tree(Json tree, PhaseOneStrings strings) => [
        _summary(tree, strings),
        for (final branch in rowsOf(tree['branches']))
          _place(
            key: 'branch-${branch['id']}',
            icon: Icons.apartment,
            title: branch['name'] as String,
            place: branch,
            strings: strings,
            children: [for (final department in rowsOf(branch['departments'])) _department(department, strings)],
          ),
        for (final department in rowsOf(tree['unbranched'])) _department(department, strings),
        if (idsOf(tree['noDepartment']).isNotEmpty)
          _group('no-department', strings.text('org.noDepartment'), idsOf(tree['noDepartment']), strings),
        if (rowsOf(tree['projectTeams']).isNotEmpty) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
            child: Text(strings.text('org.projectTeams'), style: Theme.of(context).textTheme.titleSmall),
          ),
          for (final team in rowsOf(tree['projectTeams']))
            _place(
              key: 'project-${team['projectId']}',
              icon: Icons.rocket_launch_outlined,
              title: team['name'] as String,
              place: team,
              strings: strings,
              children: [for (final id in idsOf(team['people'])) _person(id, strings)],
            ),
        ],
      ];

  /// The whole organisation in one line: how many people, and how it is doing.
  Widget _summary(Json tree, PhaseOneStrings strings) {
    final counts = (tree['counts'] as Map?) ?? const {};
    return ListTile(
      key: const Key('org-summary'),
      leading: _StatusDot(status: tree['status'] as String?),
      title: Text(strings.text('org.status.${tree['status'] ?? 'calm'}')),
      subtitle: Text(_countsLine(counts, strings)),
    );
  }

  Widget _department(Json department, PhaseOneStrings strings) {
    final managerId = department['managerId'] as String?;
    return _place(
      key: 'department-${department['id']}',
      icon: Icons.layers_outlined,
      title: department['name'] as String,
      place: department,
      strings: strings,
      children: [
        if (managerId != null && _cards.containsKey(managerId)) _person(managerId, strings, manager: true),
        for (final team in rowsOf(department['teams']))
          _place(
            key: 'team-${team['id']}',
            icon: Icons.groups_outlined,
            title: team['name'] as String,
            place: team,
            strings: strings,
            children: [for (final id in idsOf(team['people']).where((id) => id != managerId)) _person(id, strings)],
          ),
        for (final id in idsOf(department['noTeam']).where((id) => id != managerId)) _person(id, strings),
      ],
    );
  }

  /// A level of the tree that opens: its name, its status in words and colour, and its head count.
  Widget _place({
    required String key,
    required IconData icon,
    required String title,
    required Json place,
    required PhaseOneStrings strings,
    required List<Widget> children,
  }) {
    final status = place['status'] as String? ?? 'calm';
    final counts = (place['counts'] as Map?) ?? const {};
    return ExpansionTile(
      key: Key(key),
      leading: Icon(icon),
      title: Text(title),
      subtitle: Row(children: [
        _StatusDot(status: status),
        const SizedBox(width: 6),
        Flexible(child: Text('${strings.text('org.status.$status')} · ${_countsLine(counts, strings)}')),
      ]),
      childrenPadding: const EdgeInsets.only(left: 16),
      children: children.isEmpty ? [ListTile(title: Text(strings.text('org.empty')))] : children,
    );
  }

  Widget _group(String key, String title, List<String> ids, PhaseOneStrings strings) => ExpansionTile(
        key: Key(key),
        leading: const Icon(Icons.person_off_outlined),
        title: Text(title),
        subtitle: Text(_people(strings, ids.length)),
        childrenPadding: const EdgeInsets.only(left: 16),
        children: [for (final id in ids) _person(id, strings)],
      );

  String _countsLine(Map counts, PhaseOneStrings strings) {
    final parts = [_people(strings, counts['people'] ?? 0)];
    if ((counts['over'] ?? 0) > 0) parts.add(strings.text('org.over').replaceAll('{count}', '${counts['over']}'));
    if ((counts['late'] ?? 0) > 0) parts.add(strings.text('org.late').replaceAll('{count}', '${counts['late']}'));
    return parts.join(' · ');
  }

  Widget _person(String userId, PhaseOneStrings strings, {bool manager = false, bool showPlace = false}) {
    final card = _cards[userId];
    if (card == null) return const SizedBox.shrink();
    final place = [(card['department'] as Map?)?['name'], (card['team'] as Map?)?['name']].whereType<String>().join(' · ');
    final subtitle = [
      if (manager) strings.text('org.manager'),
      if ((card['position'] as String? ?? '').isNotEmpty) card['position'] as String,
      if (showPlace && place.isNotEmpty) place,
    ].join(' · ');
    return ListTile(
      key: Key('person-$userId'),
      leading: CircleAvatar(child: Text(_initials(card['name'] as String? ?? '?'))),
      title: Text(card['name'] as String? ?? ''),
      subtitle: subtitle.isEmpty ? null : Text(subtitle),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (_) => PersonCardSheet(card: card),
      ),
    );
  }
}

/// "1 person", "3 people": one count of people on a unit, team or the unplaced list.
String _people(PhaseOneStrings strings, num count) =>
    strings.text(count == 1 ? 'org.person' : 'org.people').replaceAll('{count}', '$count');

String _initials(String name) {
  final parts = name.trim().split(RegExp(r'\s+')).where((part) => part.isNotEmpty).toList();
  if (parts.isEmpty) return '?';
  return parts.take(2).map((part) => part.characters.first.toUpperCase()).join();
}

/// A small circle in the status colour. The status is also said in words beside it, so colour is never the only
/// signal.
class _StatusDot extends StatelessWidget {
  const _StatusDot({required this.status});
  final String? status;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final color = switch (status) {
      'strained' => colors.bad,
      'busy' => colors.watch,
      _ => colors.good,
    };
    return Container(width: 10, height: 10, decoration: BoxDecoration(color: color, shape: BoxShape.circle));
  }
}

/// One person's card, as much of it as the server sent this viewer.
class PersonCardSheet extends StatelessWidget {
  const PersonCardSheet({super.key, required this.card});
  final Json card;

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    final theme = Theme.of(context);
    final workload = (card['workload'] as Map?)?.cast<String, dynamic>();
    final skills = rowsOf(card['skills']);
    final projects = rowsOf(card['projects']);
    final place = [(card['department'] as Map?)?['name'], (card['team'] as Map?)?['name']].whereType<String>().join(' · ');
    return SafeArea(
      child: SingleChildScrollView(
        key: const Key('person-card'),
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(card['name'] as String? ?? '', style: theme.textTheme.titleLarge),
          if ((card['position'] as String? ?? '').isNotEmpty) Text(card['position'] as String),
          if (place.isNotEmpty) Text(place, style: theme.textTheme.bodySmall),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            Chip(label: Text(strings.text('org.level').replaceAll('{level}', '${card['level'] ?? 1}'))),
            if (card['qLevel'] != null) Chip(label: Text('${card['qLevel']}')),
            if (card['age'] != null) Chip(label: Text(strings.text('org.age').replaceAll('{age}', '${card['age']}'))),
          ]),
          if (workload != null) ...[
            const SizedBox(height: 12),
            Text(strings.text('org.workload'), style: theme.textTheme.titleSmall),
            Text(
              strings
                  .text('org.hours')
                  .replaceAll('{hours}', '${workload['hours'] ?? 0}')
                  .replaceAll('{capacity}', '${workload['capacity'] ?? 0}'),
              key: const Key('person-workload'),
            ),
            if ((workload['overdue'] ?? 0) > 0)
              Text(strings.text('org.late').replaceAll('{count}', '${workload['overdue']}'),
                  style: TextStyle(color: theme.colorScheme.error)),
          ],
          if (skills.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(strings.text('org.skills'), style: theme.textTheme.titleSmall),
            const SizedBox(height: 4),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final skill in skills) Chip(label: Text('${skill['name']} ${skill['level']}/5')),
            ]),
          ],
          if (projects.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(strings.text('org.projects'), style: theme.textTheme.titleSmall),
            for (final project in projects) Text('• ${project['name']}'),
          ],
        ]),
      ),
    );
  }
}
