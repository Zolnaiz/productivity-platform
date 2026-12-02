// Widget/unit test: scoring, as the web scores.

import 'package:dio/dio.dart';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:productivity_mobile/models/five_s_model.dart';
import 'package:productivity_mobile/models/work_log_model.dart';
import 'package:productivity_mobile/providers/auth_provider.dart';
import 'package:productivity_mobile/providers/five_s_provider.dart';
import 'package:productivity_mobile/screens/five_s_screen.dart';
import 'package:productivity_mobile/services/api_service.dart';
import 'package:productivity_mobile/utils/phase_one_strings.dart';

import 'support/fake_api.dart';

const _template = {
  'id': 't-daily',
  'title': 'Daily 5S',
  'category': '5s',
  'isActive': true,
  'questions': [
    {'id': 'q1', 'text': 'Tools back on the shadow board', 'type': 'score', 'maxScore': 4},
    {'id': 'q2', 'text': 'Floor lines unbroken', 'type': 'yes_no'},
    {'id': 'q3', 'text': 'Anything else', 'type': 'text'},
  ],
};

const _supervisorTemplate = {
  'id': 't-weekly',
  'title': 'Weekly 5S',
  'category': '5s',
  'isActive': true,
  'questions': [
    {'id': 's1', 'text': 'Standard posted and current', 'type': 'yes_no'},
  ],
};

final _plan = {
  'id': 'plan-1',
  'name': 'Workshop',
  'site': 'Main',
  'floor': '1',
  'auditTiers': [
    {'tier': 1, 'name': 'Operator', 'role': 'user', 'frequency': 'daily', 'templateId': 't-daily'},
    {'tier': 2, 'name': 'Supervisor', 'role': 'manager', 'frequency': 'weekly', 'templateId': 't-weekly'},
  ],
  'zones': [
    {
      'id': 'z1',
      'code': 'A1',
      'name': 'Tool wall',
      'lastAuditScore': 62,
      'lastAuditAt': '2026-09-20T03:00:00.000Z',
      'lastCleanedAt': '2026-09-26',
      'redTags': [
        {'id': 'rt1', 'title': 'Broken pallet', 'disposition': 'Scrap it', 'status': 'open'},
        {'id': 'rt2', 'title': 'Old drill', 'status': 'open', 'closedAt': '2026-09-01'},
      ],
      // Written by the web editor when the plan was saved (P3-26).
      'room': {'key': 'a+b+c+d', 'name': 'Workshop floor', 'areaSquareMetres': 40},
    },
    {'id': 'z2', 'code': 'A2', 'name': 'Stores'},
  ],
};

Future<(ApiService, MockAdapter)> _server({int saveStatus = 201}) async {
  final (api, adapter, _) = await makeApi((request) {
    if (request.path == '/five-s-layouts') return jsonReply(envelope([_plan]));
    if (request.path == '/audit-templates') {
      return jsonReply(envelope([
        _template,
        _supervisorTemplate,
        {'id': 't-old', 'title': 'Retired', 'category': '5s', 'isActive': false, 'questions': []},
        {'id': 't-safety', 'title': 'Safety walk', 'category': 'safety', 'isActive': true, 'questions': []},
      ]));
    }
    if (request.path == '/attachments' && request.method == 'POST') {
      return jsonReply(envelope({'id': 'photo-1'}), status: 201);
    }
    if (request.path.endsWith('/red-tags') && request.method == 'POST') {
      return jsonReply(envelope({'id': 'rt3', 'title': 'Spare chair', 'status': 'open'}), status: 201);
    }
    if (request.path.endsWith('/cleaned') && request.method == 'POST') {
      return jsonReply(envelope({'zoneId': 'z1', 'lastCleanedAt': '2026-09-28'}), status: 201);
    }
    if (request.path == '/audit-runs' && request.method == 'POST') {
      return saveStatus < 300
          ? jsonReply(envelope({'id': 'run-1'}), status: saveStatus)
          : jsonReply({'success': false, 'errorCode': 'INTERNAL_ERROR'}, status: saveStatus);
    }
    return jsonReply(envelope([]));
  });
  return (api, adapter);
}

Future<void> _pump(WidgetTester tester, ApiService api,
    {String role = 'user', Locale locale = const Locale('en')}) async {
  SharedPreferences.setMockInitialValues({
    'user': jsonEncode({'id': 'u1', 'email': 'op@example.com', 'role': role}),
  });
  final auth = AuthProvider(apiService: api);
  await tester.pumpWidget(MultiProvider(
    providers: [
      ChangeNotifierProvider.value(value: auth),
      ChangeNotifierProvider.value(value: FiveSProvider(api)),
    ],
    child: MaterialApp(
      locale: locale,
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: const FiveSScreen(),
    ),
  ));
  await tester.pumpAndSettle();
}

Map<String, dynamic> _posted(MockAdapter adapter) {
  final request = adapter.requests
      .lastWhere((request) => request.path == '/audit-runs' && request.method == 'POST');
  return (request.data as Map).cast<String, dynamic>();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('scoring, as the web scores', () {
    final template = AuditTemplate.fromJson(_template);

    test('counts score questions out of their maximum and yes as one', () {
      expect(scoreAnswers(template, {'q1': '3', 'q2': 'yes', 'q3': 'dusty'}), 80);
    });

    test('counts an unanswered question as nought, not as missing', () {
      expect(scoreAnswers(template, {'q1': '4'}), 80);
      expect(scoreAnswers(template, {}), 0);
    });

    test('scores a score question with no maximum out of five', () {
      final open = AuditTemplate.fromJson({
        'id': 'x',
        'title': 'x',
        'questions': [
          {'id': 'a', 'text': 'a', 'type': 'score'}
        ],
      });
      expect(scoreAnswers(open, {'a': '4'}), 80);
    });

    test('sends a number, a boolean and the words, one per question', () {
      expect(answersForRun(template, {'q1': '3', 'q2': 'no'}), [
        {'questionId': 'q1', 'value': 3},
        {'questionId': 'q2', 'value': false},
        {'questionId': 'q3', 'value': ''},
      ]);
    });
  });

  group('audit layers', () {
    final tiers = FiveSPlan.fromJson(_plan).auditTiers;

    test('defaults to the most senior layer the person covers', () {
      expect(tierForRole(tiers, 'user')?.tier, 1);
      expect(tierForRole(tiers, 'manager')?.tier, 2);
      expect(tierForRole(tiers, 'admin')?.tier, 2);
    });

    test('offers a viewer no layer to record', () {
      expect(tierForRole(tiers, 'viewer'), isNull);
    });

    test('uses the standard three layers when the plan sets none', () {
      expect(tiersForRole(const [], 'manager').map((tier) => tier.name),
          ['Operator', 'Supervisor']);
    });
  });

  test('dates a check on the phone’s calendar, not UTC’s', () {
    const strings = PhaseOneStrings(Locale('en'));
    const late = '2026-09-26T20:30:00.000Z';
    expect(strings.lastChecked(late),
        'Last checked ${localDay(DateTime.parse(late))}');
    // A bare date is already a day and is not shifted.
    expect(strings.lastChecked('2026-06-12'), 'Last checked 2026-06-12');
  });

  testWidgets('lists the areas with how they last scored', (tester) async {
    final (api, _) = await _server();
    await _pump(tester, api);

    expect(find.text('A1 - Tool wall'), findsOneWidget);
    expect(find.text('Last checked 2026-09-20'), findsOneWidget);
    expect(find.text('62'), findsOneWidget);
    expect(find.text('A2 - Stores'), findsOneWidget);
    expect(find.text('Not checked yet'), findsOneWidget);
  });

  testWidgets('records an operator’s walk against their layer’s checklist',
      (tester) async {
    final (api, adapter) = await _server();
    await _pump(tester, api);

    await tester.tap(find.text('A1 - Tool wall'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('zone-walk')));
    await tester.pumpAndSettle();

    // An operator covers one layer, so there is nothing to choose.
    expect(find.byKey(const Key('audit-layer')), findsNothing);
    expect(find.text('Tools back on the shadow board'), findsOneWidget);

    await tester.tap(find.byKey(const Key('answer-q1-3')));
    await tester.tap(find.byKey(const Key('answer-q2-yes')));
    await tester.enterText(find.byKey(const Key('answer-q3')), 'Two spanners missing');
    await tester.pump();
    expect(find.text('Score: 80%'), findsOneWidget);

    await tester.ensureVisible(find.byKey(const Key('audit-save')));
    await tester.tap(find.byKey(const Key('audit-save')));
    await tester.pumpAndSettle();

    expect(_posted(adapter), {
      'templateId': 't-daily',
      'zoneId': 'z1',
      'tier': 1,
      'location': 'A1 - Tool wall',
      'score': 80,
      'status': 'submitted',
      'answers': [
        {'questionId': 'q1', 'value': 3},
        {'questionId': 'q2', 'value': true},
        {'questionId': 'q3', 'value': 'Two spanners missing'},
      ],
    });
    expect(find.text('Check recorded: 80%'), findsOneWidget);
    // Three of four on the tools: a photograph of that is asked for next.
    expect(find.byKey(const Key('shortfall-q1')), findsOneWidget);
    expect(find.byKey(const Key('shortfall-q2')), findsNothing);
    await tester.tap(find.byKey(const Key('shortfall-done')));
    await tester.pumpAndSettle();
    // Back on the area, which was read again for its new score.
    expect(find.byKey(const Key('zone-walk')), findsOneWidget);
    expect(adapter.requests.where((r) => r.path == '/five-s-layouts').length, 2);
  });

  testWidgets('files a supervisor’s walk as the supervisor’s check',
      (tester) async {
    final (api, adapter) = await _server();
    await _pump(tester, api, role: 'manager');

    await tester.tap(find.text('A2 - Stores'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('zone-walk')));
    await tester.pumpAndSettle();

    expect(find.text('Supervisor'), findsOneWidget);
    expect(find.text('Standard posted and current'), findsOneWidget);
    await tester.tap(find.byKey(const Key('answer-s1-no')));
    await tester.tap(find.byKey(const Key('audit-save')));
    await tester.pumpAndSettle();

    final run = _posted(adapter);
    expect(run['tier'], 2);
    expect(run['templateId'], 't-weekly');
    expect(run['score'], 0);
  });

  testWidgets('keeps the answers on screen when the save fails', (tester) async {
    final (api, _) = await _server(saveStatus: 500);
    await _pump(tester, api);

    await tester.tap(find.text('A1 - Tool wall'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('zone-walk')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('answer-q1-4')));
    await tester.ensureVisible(find.byKey(const Key('audit-save')));
    await tester.tap(find.byKey(const Key('audit-save')));
    await tester.pumpAndSettle();

    expect(find.text('Something went wrong on the server. Try again.'), findsOneWidget);
    expect(find.text('Score: 80%'), findsOneWidget);
    expect(find.byKey(const Key('audit-save')), findsOneWidget);
  });

  testWidgets('reads in Mongolian', (tester) async {
    final (api, _) = await _server();
    await _pump(tester, api, locale: const Locale('mn'));

    expect(find.text('Одоогоор шалгаагүй'), findsOneWidget);
    await tester.tap(find.text('A1 - Tool wall'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('zone-walk')));
    await tester.pumpAndSettle();
    expect(find.text('Тийм'), findsOneWidget);
    expect(find.text('Шалгалтыг бүртгэх'), findsOneWidget);
  });

  group('an area, from where it is', () {
    testWidgets('shows what is still tagged there, not what was cleared',
        (tester) async {
      final (api, _) = await _server();
      await _pump(tester, api);
      await tester.tap(find.text('A1 - Tool wall'));
      await tester.pumpAndSettle();

      expect(find.text('Red tags (1)'), findsOneWidget);
      expect(find.text('Broken pallet'), findsOneWidget);
      expect(find.text('Scrap it'), findsOneWidget);
      expect(find.text('Old drill'), findsNothing);
      expect(find.text('Last cleaned 2026-09-26'), findsOneWidget);
      // One open tag in a 40 m² room.
      expect(find.text('Workshop floor · 40 m² · 2.5 open red tags per 100 m²'), findsOneWidget);
    });

    testWidgets('says nothing of a room for an area in none', (tester) async {
      final (api, _) = await _server();
      await _pump(tester, api);
      await tester.tap(find.text('A2 - Stores'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('zone-room')), findsNothing);
    });

    test('a room with no floor gives no density, and a malformed one is no room', () {
      const room = ZoneRoom(key: 'k', name: '', areaSquareMetres: 0);
      expect(const FiveSPlan(id: 'p', name: 'p').tagsPerHundred(room), isNull);
      expect(ZoneRoom.fromJson({'key': 'k'}), isNull);
      expect(const PhaseOneStrings(Locale('mn')).roomLine(room, null), 'Нэргүй өрөө · 0 м²');
    });

    testWidgets('tags something from the floor', (tester) async {
      final (api, adapter) = await _server();
      await _pump(tester, api);
      await tester.tap(find.text('A1 - Tool wall'));
      await tester.pumpAndSettle();

      await tester.enterText(find.byKey(const Key('redtag-title')), 'Spare chair');
      await tester.ensureVisible(find.byKey(const Key('redtag-save')));
      await tester.tap(find.byKey(const Key('redtag-save')));
      await tester.pumpAndSettle();

      final request = adapter.requests.lastWhere((r) => r.path.endsWith('/red-tags'));
      expect(request.path, '/five-s-layouts/plan-1/zones/z1/red-tags');
      expect(request.data, {'title': 'Spare chair'});
      expect(find.text('Red tag added.'), findsOneWidget);
    });

    testWidgets('says the area was cleaned today', (tester) async {
      final (api, adapter) = await _server();
      await _pump(tester, api);
      await tester.tap(find.text('A1 - Tool wall'));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const Key('zone-cleaned')));
      await tester.pumpAndSettle();

      expect(adapter.requests.map((r) => r.path),
          contains('/five-s-layouts/plan-1/zones/z1/cleaned'));
    });

    testWidgets('lets a viewer look, not act', (tester) async {
      final (api, _) = await _server();
      await _pump(tester, api, role: 'viewer');
      await tester.tap(find.text('A1 - Tool wall'));
      await tester.pumpAndSettle();

      expect(find.text('Broken pallet'), findsOneWidget);
      expect(find.byKey(const Key('zone-walk')), findsNothing);
      expect(find.byKey(const Key('redtag-save')), findsNothing);
    });
  });

  testWidgets('photographs a tagged item as it was found', (tester) async {
    final (api, adapter) = await _server();
    SharedPreferences.setMockInitialValues({
      'user': jsonEncode({'id': 'u1', 'email': 'op@example.com', 'role': 'user'}),
    });
    final plan = FiveSPlan.fromJson(_plan);
    await tester.pumpWidget(MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: AuthProvider(apiService: api)),
        ChangeNotifierProvider.value(value: FiveSProvider(api)),
      ],
      child: MaterialApp(
        locale: const Locale('en'),
        supportedLocales: const [Locale('en'), Locale('mn')],
        localizationsDelegates: testDelegates,
        home: FiveSZoneScreen(
          plan: plan,
          zone: plan.zones.first,
          pickPhoto: () async => (bytes: [0xff, 0xd8, 0xff, 0xe0], name: 'pallet.jpg'),
        ),
      ),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('redtag-photo-rt1')));
    await tester.pumpAndSettle();

    final upload = adapter.requests
        .lastWhere((r) => r.path == '/attachments' && r.method == 'POST');
    final fields = Map.fromEntries((upload.data as FormData).fields);
    expect(fields, {'ownerType': 'five_s_red_tag', 'ownerId': 'rt1', 'kind': 'before'});
    expect((upload.data as FormData).files.single.value.filename, 'pallet.jpg');
    expect(find.text('Photograph added.'), findsOneWidget);
    // The count on the camera, so the next person sees it has one.
    expect(find.text('1'), findsOneWidget);
  });

  testWidgets('photographs the question a walk fell short on', (tester) async {
    final (api, adapter) = await _server();
    SharedPreferences.setMockInitialValues({
      'user': jsonEncode({'id': 'u1', 'email': 'op@example.com', 'role': 'user'}),
    });
    final fiveS = FiveSProvider(api);
    await tester.runAsync(fiveS.load);
    final plan = FiveSPlan.fromJson(_plan);
    await tester.pumpWidget(MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: AuthProvider(apiService: api)),
        ChangeNotifierProvider.value(value: fiveS),
      ],
      child: MaterialApp(
        locale: const Locale('en'),
        supportedLocales: const [Locale('en'), Locale('mn')],
        localizationsDelegates: testDelegates,
        home: FiveSZoneScreen(
          plan: plan,
          zone: plan.zones.first,
          pickPhoto: () async => (bytes: [0xff, 0xd8, 0xff, 0xe0], name: 'tools.jpg'),
        ),
      ),
    ));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('zone-walk')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('answer-q1-2')));
    await tester.tap(find.byKey(const Key('answer-q2-yes')));
    await tester.ensureVisible(find.byKey(const Key('audit-save')));
    await tester.tap(find.byKey(const Key('audit-save')));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('shortfall-photo-q1')));
    await tester.pumpAndSettle();

    final upload = adapter.requests
        .lastWhere((r) => r.path == '/attachments' && r.method == 'POST');
    expect(Map.fromEntries((upload.data as FormData).fields), {
      'ownerType': 'audit_run',
      'ownerId': 'run-1',
      'kind': 'evidence',
      'part': 'q1',
    });
    // The count on that question's camera; the snackbar is still queued
    // behind the one that said the check was recorded.
    expect(fiveS.shortfallPhotoCounts['q1'], 1);
  });

  testWidgets('shows how the area should look at the top of its checklist', (tester) async {
    // A one-pixel PNG: enough for the picture to be drawn.
    const png = [
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
      137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5, 254, 2, 254, 167, 53, 129, 132, 0, 0, 0,
      0, 73, 69, 78, 68, 174, 66, 96, 130
    ];
    final (api, _, _) = await makeApi((request) {
      if (request.path == '/five-s-layouts') return jsonReply(envelope([_plan]));
      if (request.path == '/audit-templates') return jsonReply(envelope([_template]));
      if (request.path == '/attachments' && request.queryParameters['ownerType'] == 'five_s_zone') {
        return jsonReply(envelope([
          {'id': 'old', 'kind': 'standard'},
          {'id': 'std', 'kind': 'standard'},
          {'id': 'b1', 'kind': 'before'},
        ]));
      }
      if (request.path == '/attachments/std/file') {
        return ResponseBody.fromBytes(png, 200, headers: {
          Headers.contentTypeHeader: ['image/png']
        });
      }
      return jsonReply(envelope([]));
    });
    await _pump(tester, api);

    await tester.tap(find.text('A1 - Tool wall'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('zone-walk')));
    await settleUntil(
        tester, () => find.byKey(const Key('standard-photo')).evaluate().isNotEmpty);

    expect(find.byKey(const Key('standard-photo')), findsOneWidget);
    expect(find.text('As it should look - compare the area with this.'), findsOneWidget);
  });
}
