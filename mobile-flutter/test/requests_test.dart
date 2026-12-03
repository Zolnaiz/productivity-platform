// Widget tests for requests_screen.dart (deciding a request from the phone) and the feeling in the weekly check-in.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/email_choices.dart';
import 'package:productivity_mobile/screens/requests_screen.dart';
import 'package:productivity_mobile/screens/weekly_checkin_screen.dart';

import 'support/fake_api.dart';

Widget host(Widget child) => MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: child,
    );

void main() {
  testWidgets('a manager approves one request and returns another with a reason', (tester) async {
    var decided = <String>[];
    final (api, adapter, _) = await makeApi((request) {
      if (request.method == 'POST') {
        decided = [...decided, request.path];
        return jsonReply(envelope({}));
      }
      final waiting = [
        {
          'id': 'r1', 'type': 'skill', 'status': 'submitted', 'subject': 'Welding 4/5', 'reason': 'Certificate',
          // Decided in two steps; this is the first, a recommendation.
          'chain': ['own_department_manager', 'organization_admin'], 'stage': 0,
        },
        {'id': 'r2', 'type': 'cross_unit_task', 'status': 'submitted', 'subject': 'Calibrate the scale', 'reason': ''},
      ].where((row) => !decided.any((path) => path.contains('/${row['id']}/'))).toList();
      return jsonReply(envelope({'mine': [], 'toMe': waiting, 'waitingForMe': waiting.length}));
    });

    await tester.pumpWidget(host(RequestsScreen(api: api)));
    await settleUntil(tester, () => find.text('Welding 4/5').evaluate().isNotEmpty);
    expect(find.text('Work for your department'), findsOneWidget);
    expect(find.text('Step 1 of 2: your recommendation passes it on'), findsOneWidget);
    expect(find.byKey(const Key('step-r2')), findsNothing);

    await tester.tap(find.byKey(const Key('approve-r1')));
    await settleUntil(tester, () => find.text('Welding 4/5').evaluate().isEmpty);

    await tester.tap(find.byKey(const Key('return-r2')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('request-reason')), 'Not this week');
    await tester.tap(find.byKey(const Key('request-reason-send')));
    await settleUntil(tester, () => find.text('Nothing waiting for your decision.').evaluate().isNotEmpty);

    final returned = adapter.requests.lastWhere((r) => r.method == 'POST');
    expect(returned.path, '/requests/r2/return');
    expect(returned.data, {'note': 'Not this week'});
  });

  testWidgets('the weekly check-in carries an optional feeling and whether to share it', (tester) async {
    final (api, adapter, _) = await makeApi((request) => jsonReply(request.method == 'GET' ? {'success': true, 'data': null} : envelope({})));
    await tester.pumpWidget(host(WeeklyCheckinScreen(api: api, clock: () => DateTime(2026, 11, 26))));
    await settleUntil(tester, () => find.byKey(const Key('feeling-4')).evaluate().isNotEmpty);

    await tester.ensureVisible(find.byKey(const Key('feeling-4')));
    await tester.tap(find.byKey(const Key('feeling-4')));
    await tester.pump();
    await tester.ensureVisible(find.byKey(const Key('feeling-share')));
    await tester.tap(find.byKey(const Key('feeling-share')));
    await tester.pump();
    await tester.ensureVisible(find.byKey(const Key('week-save')));
    await tester.tap(find.byKey(const Key('week-save')));
    await settleUntil(tester, () => adapter.requests.any((r) => r.method == 'PUT'));

    final saved = adapter.requests.lastWhere((r) => r.method == 'PUT').data as Map;
    expect(saved['feeling'], 4);
    expect(saved['shareFeeling'], true);
  });

  testWidgets('e-mail choices: a kind is turned off, a must-reach kind cannot be', (tester) async {
    final (api, adapter, _) = await makeApi((request) => jsonReply(envelope([
          {'category': 'tasks', 'email': request.method != 'PUT', 'locked': false},
          {'category': 'requests', 'email': true, 'locked': true},
        ])));
    await tester.pumpWidget(host(Scaffold(body: EmailChoices(api: api))));
    await settleUntil(tester, () => find.byKey(const Key('email-tasks')).evaluate().isNotEmpty);

    expect(tester.widget<SwitchListTile>(find.byKey(const Key('email-requests'))).onChanged, isNull);
    await tester.tap(find.byKey(const Key('email-tasks')));
    await settleUntil(tester, () => adapter.requests.any((r) => r.method == 'PUT'));
    expect(adapter.requests.lastWhere((r) => r.method == 'PUT').data, {'tasks': false});
  });
}
