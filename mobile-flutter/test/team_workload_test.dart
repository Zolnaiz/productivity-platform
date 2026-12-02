// Widget tests for team_workload_screen.dart: the team's load this week and a suggested move, made after a yes.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/team_workload_screen.dart';

import 'support/fake_api.dart';

Widget host(Widget child) => MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: child,
    );

void main() {
  testWidgets('the heaviest person is first and a suggested move is made after a yes', (tester) async {
    var moved = false;
    final (api, adapter, _) = await makeApi((request) {
      if (request.method == 'PATCH') {
        moved = true;
        return jsonReply(envelope({'id': 'task-9'}));
      }
      if (request.path == '/org/map') {
        return jsonReply(envelope({
          'tree': {},
          'cards': [
            {'userId': 'u1', 'name': 'Bat Dorj'},
            {'userId': 'u2', 'name': 'Saraa Bold'},
          ],
        }));
      }
      if (request.path == '/workload/suggestions') {
        return jsonReply(envelope({
          'today': '2026-12-01',
          'moves': moved
              ? []
              : [
                  {'taskId': 'task-9', 'title': 'Weld the frame', 'fromUserId': 'u2', 'toUserId': 'u1', 'hours': 6, 'fromPercent': 100, 'toPercent': 55}
                ],
        }));
      }
      return jsonReply(envelope({
        'today': '2026-12-01',
        'policy': {'mode': 'warn'},
        'people': [
          {'userId': 'u1', 'open': 2, 'inProgress': 0, 'overdue': 0, 'hours': 8, 'percent': 20, 'level': 'free', 'capacity': 40},
          {'userId': 'u2', 'open': 7, 'inProgress': 2, 'overdue': 2, 'hours': 46, 'percent': 115, 'level': 'over', 'capacity': 40},
        ],
      }));
    });
    await tester.pumpWidget(host(TeamWorkloadScreen(api: api)));
    await settleUntil(tester, () => find.text('Saraa Bold').evaluate().isNotEmpty);

    // Saraa, over capacity, comes before Bat.
    final saraa = tester.getTopLeft(find.byKey(const Key('load-u2'))).dy;
    final bat = tester.getTopLeft(find.byKey(const Key('load-u1'))).dy;
    expect(saraa, lessThan(bat));
    expect(find.text('Over capacity'), findsOneWidget);
    expect(find.text('46 of 40 h (115%) · 7 open · 2 late'), findsOneWidget);
    expect(find.text('6 h from Saraa Bold (100% after) to Bat Dorj (55% after)'), findsOneWidget);

    await tester.tap(find.byKey(const Key('move-button-task-9')));
    await tester.pumpAndSettle();
    expect(find.text('Give this task to Bat Dorj?'), findsOneWidget);
    await tester.tap(find.byKey(const Key('move-confirm')));
    await settleUntil(tester, () => find.byKey(const Key('move-task-9')).evaluate().isEmpty);

    final patch = adapter.requests.firstWhere((r) => r.method == 'PATCH');
    expect(patch.path, '/tasks/task-9');
    expect(patch.data, {'assigneeId': 'u1'});
  });

  testWidgets('the loads still show when names and suggestions cannot be read', (tester) async {
    final (api, _, _) = await makeApi((request) => request.path == '/workload'
        ? jsonReply(envelope({
            'people': [
              {'userId': 'u1', 'open': 1, 'overdue': 0, 'hours': 4, 'percent': 10, 'level': 'free', 'capacity': 40}
            ]
          }))
        : jsonReply({'success': false, 'errorCode': 'FORBIDDEN'}, status: 403));
    await tester.pumpWidget(host(TeamWorkloadScreen(api: api)));
    await settleUntil(tester, () => find.text('Has room').evaluate().isNotEmpty);
    expect(find.byKey(const Key('workload-error')), findsNothing);
    expect(find.text('Suggested moves'), findsNothing);
  });
}
