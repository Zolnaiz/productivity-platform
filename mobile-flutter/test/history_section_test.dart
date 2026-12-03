// Widget test for history_section.dart: my positions and departments over time on the profile screen.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/history_section.dart';

import 'support/fake_api.dart';

Widget host(Widget child) => MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: Scaffold(body: child),
    );

void main() {
  testWidgets('shows the current position first and when each one ended', (tester) async {
    final (api, adapter, _) = await makeApi((request) {
      if (request.path == '/auth/me') return jsonReply(envelope({'id': 'u1', 'firstName': 'Bat'}));
      return jsonReply(envelope({
        'userId': 'u1',
        'changes': 2,
        'periods': {
          'position': [
            {'label': 'Foreman', 'from': '2026-09-01', 'to': null},
            {'label': 'Welder', 'from': null, 'to': '2026-09-01'},
          ],
          'department': [
            {'label': 'Workshop', 'from': '2026-03-01', 'to': '2026-09-01'},
          ],
          'team': [],
        },
      }));
    });
    await tester.pumpWidget(host(HistorySection(api: api)));
    await settleUntil(tester, () => find.text('Foreman').evaluate().isNotEmpty);

    expect(find.text('Where I have worked'), findsOneWidget);
    expect(find.text('since 2026-09-01'), findsOneWidget);
    expect(find.text('until 2026-09-01'), findsOneWidget);
    expect(find.text('2026-03-01 – 2026-09-01'), findsOneWidget);
    expect(find.text('Team'), findsNothing);
    expect(adapter.requests.last.path, '/people/u1/history');
  });
}
