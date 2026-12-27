// Widget tests for monitoring_screen.dart: the indicators under their pillar with status and forecast, and a
// department's output typed for the month.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/theme.dart';
import 'package:productivity_mobile/screens/monitoring_screen.dart';

import 'support/fake_api.dart';

Widget host(Widget child) => MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: child,
    );

final framework = {
  'month': '2026-12',
  'months': ['2026-11', '2026-12'],
  'pillars': [
    {'id': 'p1', 'name': 'Quality', 'composite': [{'period': '2026-11', 'value': 112, 'coverage': 1}]},
  ],
  'indicators': [
    {
      'id': 'i1',
      'name': 'Work done on time',
      'pillarId': 'p1',
      'unit': '%',
      'targetPeriod': '2026-12',
      'targetValue': 90,
      'reading': {
        'latest': {'period': '2026-11', 'value': 70},
        'atTarget': 72,
        'status': 'off_track',
      },
    },
  ],
  'composite': [
    {'period': '2026-10', 'value': 104, 'coverage': 1},
    {'period': '2026-11', 'value': 112, 'coverage': 1},
    {'period': '2026-12', 'value': null, 'coverage': 0},
  ],
};

void main() {
  test('values read as people read them, and the latest index is the last one measured', () {
    expect(meValue(1234567, '₮'), '1,234,567 ₮');
    expect(meValue(72.0, '%'), '72 %');
    expect(meValue(3.456), '3.46');
    expect(meValue(null), '-');
    expect(latestPoint(framework['composite'] as List)?['value'], 112);
    final colors = buildLightTheme().colorScheme;
    expect(statusColour(colors, 'off_track'), isNot(statusColour(colors, 'on_track')));
  });

  testWidgets('shows each indicator under its pillar and saves a department output', (tester) async {
    var typed = false;
    final (api, adapter, _) = await makeApi((request) {
      if (request.method == 'PUT') {
        typed = true;
        return jsonReply(envelope({'ok': true}));
      }
      if (request.path == '/monitoring/productivity') {
        return jsonReply(envelope({
          'months': ['2026-11', '2026-12'],
          'departments': [
            {'id': 'd1', 'name': 'Workshop'},
          ],
          'rows': [
            if (typed) {'departmentId': 'd1', 'period': '2026-12', 'output': 4000000, 'perHour': 50000},
          ],
          'benchmark': {},
        }));
      }
      return jsonReply(envelope(framework));
    });
    await tester.pumpWidget(host(MonitoringScreen(api: api)));
    await settleUntil(tester, () => find.text('Work done on time').evaluate().isNotEmpty);

    expect(find.text('Quality'), findsOneWidget);
    expect(find.text('Index 112'), findsOneWidget);
    expect(find.text('Off track'), findsOneWidget);
    expect(find.text('70 % in 2026-11\nTarget 90 % by 2026-12 · forecast 72 %'), findsOneWidget);
    expect(find.text('Not typed yet'), findsOneWidget);

    await tester.tap(find.byKey(const Key('me-output-d1')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('output-field')), '4000000');
    await tester.tap(find.byKey(const Key('output-save')));
    await settleUntil(tester, () => find.text('50,000 ₮ per hour').evaluate().isNotEmpty);

    final put = adapter.requests.firstWhere((r) => r.method == 'PUT');
    expect(put.path, '/monitoring/outputs/d1/2026-12');
    expect(put.data, {'output': 4000000.0});
  });

  testWidgets('a typed indicator takes this month’s value; a counted one only reads', (tester) async {
    final typedFramework = {
      ...framework,
      'indicators': [
        {...(framework['indicators'] as List).first as Map, 'source': 'k1_on_time'},
        {'id': 'i2', 'name': 'Customer complaints', 'pillarId': 'p1', 'unit': '', 'source': 'manual', 'reading': {'status': 'no_data'}},
      ],
    };
    final (api, adapter, _) = await makeApi((request) {
      if (request.method == 'PUT') return jsonReply(envelope({'indicatorId': 'i2', 'period': '2026-12', 'value': 3}));
      if (request.path == '/monitoring/productivity') return jsonReply(envelope({'months': [], 'departments': [], 'rows': []}));
      return jsonReply(envelope(typedFramework));
    });
    await tester.pumpWidget(host(MonitoringScreen(api: api)));
    await settleUntil(tester, () => find.text('Customer complaints').evaluate().isNotEmpty);

    expect(find.text('Tap to type 2026-12'), findsOneWidget);
    // The counted one opens nothing.
    await tester.tap(find.byKey(const Key('me-indicator-i1')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('output-field')), findsNothing);

    await tester.tap(find.byKey(const Key('me-indicator-i2')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('output-field')), '3');
    await tester.tap(find.byKey(const Key('output-save')));
    await tester.pumpAndSettle();

    final put = adapter.requests.firstWhere((r) => r.method == 'PUT');
    expect(put.path, '/monitoring/indicators/i2/values/2026-12');
    expect(put.data, {'value': 3.0});
  });

  // Seen on the demo workspace: an organisation with no departments got the
  // "tap a department" hint with nothing under it to tap.
  testWidgets('says where departments come from when there are none', (tester) async {
    final (api, _, _) = await makeApi((request) {
      if (request.path == '/monitoring/productivity') {
        return jsonReply(envelope({'months': ['2026-12'], 'departments': [], 'rows': []}));
      }
      return jsonReply(envelope(framework));
    });
    await tester.pumpWidget(host(MonitoringScreen(api: api)));
    await settleUntil(tester, () => find.text('Work done on time').evaluate().isNotEmpty);

    expect(find.byKey(const Key('me-no-departments')), findsOneWidget);
    expect(find.text('Tap a department to type what it produced this month.'), findsNothing);
  });
}
