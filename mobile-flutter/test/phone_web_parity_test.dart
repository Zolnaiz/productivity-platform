// Widget tests for the three screens brought from the web to the phone (projects and their plans, the morning
// huddle, my own requests) and for their places on the Today shortcut rows.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/huddle_screen.dart';
import 'package:productivity_mobile/screens/my_requests_screen.dart';
import 'package:productivity_mobile/screens/projects_screen.dart';
import 'package:productivity_mobile/screens/today_screen.dart';

import 'support/fake_api.dart';

Widget _app(Widget home) => MaterialApp(
    locale: const Locale('mn'),
    supportedLocales: const [Locale('en'), Locale('mn')],
    localizationsDelegates: testDelegates,
    home: home);

void main() {
  testWidgets('a project opens on its plan: progress, phases and my steps', (tester) async {
    final (api, _, _) = await makeApi((request) {
      if (request.path.endsWith('/plan')) {
        return jsonReply(envelope({
          'project': {'id': 'p1', 'name': 'Line 2 changeover'},
          'today': '2026-12-16',
          'phases': [
            {'id': 'ph1', 'name': 'Prepare', 'position': 0},
          ],
          'steps': [
            {'id': 's1', 'title': 'Order parts', 'status': 'done', 'phaseId': 'ph1', 'checklist': {'total': 2, 'done': 2}},
            {'id': 's2', 'title': 'Train the shift', 'status': 'todo', 'dueDate': '2026-12-10', 'waitingOn': 's9'},
          ],
          'progress': {
            'total': 2, 'done': 1, 'percent': 50, 'overdue': 1,
            'phases': [{'id': 'ph1', 'total': 1, 'done': 1, 'percent': 100}],
            'unphased': {'total': 1, 'done': 0, 'percent': 0},
          },
        }));
      }
      return jsonReply(envelope([
        {'id': 'p1', 'name': 'Line 2 changeover', 'dueDate': '2026-12-31'},
      ]));
    });
    await tester.pumpWidget(_app(ProjectsScreen(api: api)));
    await settleUntil(tester, () => find.byKey(const Key('project-p1')).evaluate().isNotEmpty);

    await tester.tap(find.byKey(const Key('project-p1')));
    await settleUntil(tester, () => find.byKey(const Key('plan-progress')).evaluate().isNotEmpty);

    expect(find.text('2 алхмаас 1 нь дууссан'), findsOneWidget);
    expect(find.text('1 хоцорсон'), findsOneWidget);
    expect(find.text('Prepare · 100%'), findsOneWidget);
    expect(find.text('Үе шатгүй · 0%'), findsOneWidget);
    expect(find.textContaining('☑ 2/2'), findsOneWidget);
    expect(find.textContaining('өмнөх алхмыг хүлээж байна'), findsOneWidget);
  });

  testWidgets('the huddle counts yesterday, today and late work', (tester) async {
    final (api, _, _) = await makeApi((request) {
      if (request.path.endsWith('/ideas')) {
        return jsonReply(envelope([
          {'id': 'i1', 'title': 'Label the shelves', 'status': 'submitted'},
        ]));
      }
      return jsonReply(envelope([
        {'id': 't1', 'title': 'Fix the press', 'status': 'done', 'completedAt': '2026-12-15T08:00:00.000Z', 'assigneeId': 'me'},
        {'id': 't2', 'title': 'Count the stock', 'status': 'todo', 'dueDate': '2026-12-16', 'assigneeId': 'me'},
        {'id': 't3', 'title': 'Old report', 'status': 'in_progress', 'dueDate': '2026-12-01', 'assigneeId': 'me'},
      ]));
    });
    await tester.pumpWidget(_app(HuddleScreen(api: api, clock: () => DateTime(2026, 12, 16, 9))));
    await settleUntil(tester, () => find.byKey(const Key('huddle-today-count')).evaluate().isNotEmpty);

    String count(String name) => (tester.widget(find.byKey(Key('huddle-$name-count'))) as Text).data!;
    expect(count('yesterday'), '1');
    expect(count('today'), '1');
    expect(count('late'), '1');
    expect(count('ideas'), '1');
    expect(find.text('• Old report'), findsOneWidget);
    // Nobody-on-it is left out when there is none.
    expect(find.byKey(const Key('huddle-nobody')), findsNothing);
  });

  testWidgets('my requests: where each stands, taking one back, and asking for a skill', (tester) async {
    final (api, server, _) = await makeApi((request) {
      if (request.method == 'POST') return jsonReply(envelope({'id': 'new', 'status': 'submitted'}));
      return jsonReply(envelope({
        'toMe': [],
        'mine': [
          {'id': 'r1', 'type': 'skill', 'status': 'submitted', 'subject': 'Welding 3/5', 'submittedAt': '2026-12-15'},
          {'id': 'r2', 'type': 'skill', 'status': 'returned', 'subject': 'Excel 4/5', 'decisionNote': 'Show a certificate', 'submittedAt': '2026-12-01'},
        ],
      }));
    });
    await tester.pumpWidget(_app(MyRequestsScreen(api: api)));
    await settleUntil(tester, () => find.byKey(const Key('status-r1')).evaluate().isNotEmpty);

    expect((tester.widget(find.byKey(const Key('status-r1'))) as Text).data, 'Хүлээгдэж буй');
    expect((tester.widget(find.byKey(const Key('status-r2'))) as Text).data, 'Буцаагдсан');
    expect(find.text('“Show a certificate”'), findsOneWidget);
    // Only a request nobody has decided can be taken back.
    expect(find.byKey(const Key('cancel-r2')), findsNothing);

    bool posted(String end) => server.requests.any((request) => request.method == 'POST' && request.path.endsWith(end));
    await tester.tap(find.byKey(const Key('cancel-r1')));
    await settleUntil(tester, () => posted('/requests/r1/cancel'));
    expect(posted('/requests/r1/cancel'), isTrue);

    await tester.tap(find.byKey(const Key('ask-skill')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('skill-name')), 'Forklift');
    await tester.enterText(find.byKey(const Key('skill-reason')), 'Licence since May');
    await tester.tap(find.byKey(const Key('skill-send')));
    await settleUntil(tester, () => posted('/requests'));

    final asked = server.requests.lastWhere((request) => request.method == 'POST' && request.path.endsWith('/requests'));
    expect(asked.data is String ? jsonDecode(asked.data as String) : asked.data,
        {'type': 'skill', 'name': 'Forklift', 'level': 3, 'reason': 'Licence since May'});
  });

  testWidgets('Today has a place for each new screen, three to a row', (tester) async {
    final (api, _, _) = await makeApi((_) => jsonReply(envelope([])));
    await tester.pumpWidget(_app(Scaffold(body: TodayShortcuts(api: api))));

    for (final label in ['projects.title', 'huddle.title', 'myRequests.title']) {
      expect(find.byKey(Key('shortcut-$label')), findsOneWidget);
    }
    // Six places (no second way to the task list): two rows of three.
    expect(find.byType(Row), findsNWidgets(2));

    await tester.tap(find.byKey(const Key('shortcut-projects.title')));
    await settleUntil(tester, () => find.textContaining('Та одоогоор ямар ч төсөлд ороогүй байна.').evaluate().isNotEmpty);
    expect(find.byType(ProjectsScreen), findsOneWidget);
  });
}
