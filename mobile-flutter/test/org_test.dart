// Widget tests for org_screen.dart (the organisation as a list, M13) and leave_section.dart (my leave, M12).

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/leave_section.dart';
import 'package:productivity_mobile/screens/org_screen.dart';

import 'support/fake_api.dart';

Widget host(Widget child) => MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: child,
    );

Map<String, dynamic> place(String status, int people, {int over = 0, int late = 0}) => {
      'status': status,
      'counts': {'people': people, 'over': over, 'busy': 0, 'late': late},
    };

/// One building, one floor with a manager and a team of one, and one person in no department.
final orgMap = {
  'today': '2026-11-28',
  'showAge': false,
  'tree': {
    ...place('busy', 3, late: 1),
    'branches': [
      {
        'id': 'b1',
        'name': 'Main plant',
        ...place('busy', 2, late: 1),
        'departments': [
          {
            'id': 'd1',
            'name': 'Production',
            'managerId': 'u1',
            ...place('busy', 2, late: 1),
            'teams': [
              {'id': 't1', 'name': 'Welding', 'people': ['u2'], ...place('strained', 1, late: 1)},
            ],
            'noTeam': ['u1'],
          },
        ],
      },
    ],
    'unbranched': [],
    'noDepartment': ['u3'],
    'projectTeams': [],
  },
  'cards': [
    {'userId': 'u1', 'name': 'Bat Dorj', 'position': 'Head of production', 'level': 3, 'skills': [], 'projects': []},
    {
      'userId': 'u2',
      'name': 'Saraa Bold',
      'position': 'Welder',
      'department': {'id': 'd1', 'name': 'Production'},
      'team': {'id': 't1', 'name': 'Welding'},
      'level': 2,
      'skills': [
        {'name': 'TIG welding', 'level': 4}
      ],
      'projects': [
        {'id': 'p1', 'name': 'New line'}
      ],
      'workload': {'capacity': 40, 'hours': 46, 'open': 5, 'overdue': 1},
    },
    {'userId': 'u3', 'name': 'Tuya Gan', 'position': 'Driver', 'level': 1, 'skills': [], 'projects': []},
  ],
};

void main() {
  testWidgets('the organisation opens level by level and a person shows their card', (tester) async {
    final (api, _, _) = await makeApi((request) => jsonReply(envelope(orgMap)));
    await tester.pumpWidget(host(OrgScreen(api: api)));
    await settleUntil(tester, () => find.text('Main plant').evaluate().isNotEmpty);

    // The whole organisation and each level say how they are doing in words.
    expect(find.text('Busy'), findsOneWidget);
    expect(find.textContaining('Busy · 2 people · 1 with late work'), findsOneWidget);

    await tester.tap(find.text('Main plant'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Production'));
    await tester.pumpAndSettle();
    // The department's manager is listed first, marked as such.
    expect(find.textContaining('Manager · Head of production'), findsOneWidget);
    await tester.tap(find.text('Welding'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Strained'), findsOneWidget);

    await tester.tap(find.text('Saraa Bold'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('person-card')), findsOneWidget);
    expect(find.text('46 of 40 hours'), findsOneWidget);
    expect(find.text('TIG welding 4/5'), findsOneWidget);
    expect(find.text('• New line'), findsOneWidget);
  });

  testWidgets('a search finds people by skill and says when nobody matches', (tester) async {
    final (api, _, _) = await makeApi((request) => jsonReply(envelope(orgMap)));
    await tester.pumpWidget(host(OrgScreen(api: api)));
    await settleUntil(tester, () => find.text('Main plant').evaluate().isNotEmpty);

    await tester.enterText(find.byKey(const Key('org-search')), 'tig');
    await tester.pump();
    expect(find.text('Saraa Bold'), findsOneWidget);
    expect(find.textContaining('Production · Welding'), findsOneWidget);
    expect(find.text('Tuya Gan'), findsNothing);
    expect(find.text('Main plant'), findsNothing);

    await tester.enterText(find.byKey(const Key('org-search')), 'pilot');
    await tester.pump();
    expect(find.text('Nobody matches that.'), findsOneWidget);
  });

  test('searchPeople needs every word somewhere on the card', () {
    final cards = (orgMap['cards'] as List).cast<Map<String, dynamic>>();
    expect(searchPeople(cards, 'welder production').map((card) => card['userId']), ['u2']);
    expect(searchPeople(cards, '   '), isEmpty);
    expect(searchPeople(cards, 'a').length, 3);
  });

  testWidgets('my leave: recorded, refused when it overlaps, and removed', (tester) async {
    var entries = <Map<String, dynamic>>[];
    var posts = 0;
    final (api, adapter, _) = await makeApi((request) {
      if (request.method == 'POST') {
        posts += 1;
        if (posts > 1) return jsonReply({'success': false, 'errorCode': 'LEAVE_OVERLAP'}, status: 409);
        final body = (request.data as Map).cast<String, dynamic>();
        entries = [
          {'id': 'l1', 'userId': 'me', 'createdBy': 'me', ...body}
        ];
        return jsonReply(envelope(entries.first));
      }
      if (request.method == 'DELETE') {
        entries = [];
        return jsonReply(envelope({}));
      }
      return jsonReply(envelope({'entries': entries}));
    });
    await tester.pumpWidget(host(Scaffold(
        body: SingleChildScrollView(child: LeaveSection(api: api, clock: () => DateTime(2026, 12, 1, 9))))));
    await settleUntil(tester, () => find.text('No leave coming up.').evaluate().isNotEmpty);
    expect(adapter.requests.first.queryParameters, {'from': '2026-12-01'});

    await tester.tap(find.byKey(const Key('leave-kind')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Training').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('leave-note')), 'Safety course');
    await tester.tap(find.byKey(const Key('leave-add')));
    await settleUntil(tester, () => find.byKey(const Key('leave-l1')).evaluate().isNotEmpty);

    final sent = adapter.requests.firstWhere((r) => r.method == 'POST').data as Map;
    expect(sent, {'startsOn': '2026-12-01', 'endsOn': '2026-12-01', 'kind': 'training', 'note': 'Safety course'});
    expect(find.text('Leave recorded.'), findsOneWidget);
    expect(find.text('2026-12-01 – 2026-12-01 · Safety course'), findsOneWidget);

    await tester.tap(find.byKey(const Key('leave-add')));
    await settleUntil(tester, () => find.text('This person is already on leave on some of these days.').evaluate().isNotEmpty);
    expect(find.text('This person is already on leave on some of these days.'), findsOneWidget);

    await tester.tap(find.byKey(const Key('leave-remove-l1')));
    await settleUntil(tester, () => find.text('No leave coming up.').evaluate().isNotEmpty);
    expect(adapter.requests.last.method, 'GET');
    expect(adapter.requests.any((r) => r.method == 'DELETE' && r.path == '/leave/l1'), isTrue);
  });

  testWidgets('leave that cannot be read is said, not shown as no leave', (tester) async {
    final (api, _, _) = await makeApi((_) => jsonReply({'message': 'down'}, status: 500));
    await tester.pumpWidget(host(Scaffold(
        body: SingleChildScrollView(child: LeaveSection(api: api, clock: () => DateTime(2026, 12, 1, 9))))));
    await settleUntil(tester, () => find.byKey(const Key('leave-load-error')).evaluate().isNotEmpty);
    expect(find.byKey(const Key('leave-load-error')), findsOneWidget);
    expect(find.text('No leave coming up.'), findsNothing);
  });
}
