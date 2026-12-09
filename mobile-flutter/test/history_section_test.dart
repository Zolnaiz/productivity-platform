// Widget tests for history_section.dart (my positions and departments over time) and extra_positions_section.dart
// (what I hold besides my main position), both on the profile screen.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/extra_positions_section.dart';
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

  testWidgets('extra positions: the one I hold with its start, an ended one with both dates', (tester) async {
    final (api, adapter, _) = await makeApi((request) {
      if (request.path == '/auth/me') return jsonReply(envelope({'id': 'u1'}));
      return jsonReply(envelope([
        {'id': 'x1', 'userId': 'u1', 'position': '5S coordinator', 'startedAt': '2026-12-01T03:00:00Z', 'endedAt': null},
        {'id': 'x2', 'userId': 'u1', 'position': 'Safety officer', 'startedAt': '2026-03-01T03:00:00Z', 'endedAt': '2026-09-01T03:00:00Z'},
      ]));
    });
    await tester.pumpWidget(host(ExtraPositionsSection(api: api)));
    await settleUntil(tester, () => find.text('5S coordinator').evaluate().isNotEmpty);

    expect(find.text('Extra positions I hold'), findsOneWidget);
    expect(find.text('since 2026-12-01'), findsOneWidget);
    expect(find.text('2026-03-01 – 2026-09-01'), findsOneWidget);
    final asked = adapter.requests.lastWhere((r) => r.path == '/positions/extras');
    expect(asked.queryParameters, {'userId': 'u1'});
  });

  testWidgets('extra positions: nothing held, nothing shown', (tester) async {
    final (api, _, _) = await makeApi((request) =>
        jsonReply(request.path == '/auth/me' ? envelope({'id': 'u1'}) : envelope([])));
    await tester.pumpWidget(host(ExtraPositionsSection(api: api)));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('extra-positions')), findsNothing);
  });
}
