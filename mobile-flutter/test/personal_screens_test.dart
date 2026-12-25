// Widget tests for the phone's personal screens: calendar_screen.dart (my calendar, M3), notes_screen.dart (my
// notes) and goals_screen.dart (today's goals).

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/calendar_screen.dart';
import 'package:productivity_mobile/screens/goals_screen.dart';
import 'package:productivity_mobile/screens/notes_screen.dart';

import 'support/fake_api.dart';

Widget host(Widget child) => MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: child,
    );

void main() {
  testWidgets('my calendar groups items by day and words leave, late and done', (tester) async {
    final (api, _, _) = await makeApi((request) => jsonReply(envelope({
          'from': '2026-12-01',
          'to': '2026-12-31',
          'items': [
            {'id': 't1', 'kind': 'task', 'date': '2026-12-01', 'title': 'Check the press', 'done': false, 'late': true, 'path': '/tasks'},
            {'id': 'p1', 'kind': 'pin', 'date': '2026-12-01', 'title': 'Order gloves', 'done': true, 'late': false, 'path': '/notes'},
            {'id': 'l1', 'kind': 'leave', 'date': '2026-12-08', 'title': 'vacation', 'until': '2026-12-12', 'done': false, 'late': false, 'path': '/account'},
          ],
        })));
    await tester.pumpWidget(host(CalendarScreen(api: api)));
    await settleUntil(tester, () => find.text('Check the press').evaluate().isNotEmpty);

    expect(find.text('2026-12-01'), findsOneWidget);
    expect(find.text('2026-12-08'), findsOneWidget);
    expect(find.text('Task · Late'), findsOneWidget);
    expect(find.text('Pinned note · Done'), findsOneWidget);
    expect(find.text('Vacation · until 2026-12-12'), findsOneWidget);
  });

  testWidgets('a task the server raised is worded in the reader\'s language, not its stored English title', (tester) async {
    final (api, _, _) = await makeApi((request) => jsonReply(envelope({
          'from': '2026-12-01',
          'to': '2026-12-31',
          'items': [
            {'id': 't1', 'kind': 'task', 'date': '2026-12-01', 'title': '5S follow-up: A02', 'titleKey': 'raised.auditFollowUp', 'titleParams': {'place': 'A02'}, 'done': false, 'late': false, 'path': '/tasks'},
          ],
        })));
    await tester.pumpWidget(MaterialApp(
      locale: const Locale('mn'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: CalendarScreen(api: api),
    ));
    await settleUntil(tester, () => find.textContaining('A02').evaluate().isNotEmpty);

    expect(find.text('5S follow-up: A02'), findsNothing);
    expect(find.textContaining('A02'), findsOneWidget);
  });

  test('byDay keeps the server order and one group per day', () {
    final groups = byDay([
      {'id': 'a', 'date': '2026-12-01'},
      {'id': 'b', 'date': '2026-12-01'},
      {'id': 'c', 'date': '2026-12-02'},
    ]);
    expect(groups.map((group) => group.key), ['2026-12-01', '2026-12-02']);
    expect(groups.first.value.map((item) => item['id']), ['a', 'b']);
  });

  testWidgets('a note is written, made a task and deleted after asking', (tester) async {
    var notes = <Map<String, dynamic>>[];
    final (api, adapter, _) = await makeApi((request) {
      final path = request.path;
      if (request.method == 'POST' && path == '/notes') {
        notes = [
          {'id': 'n1', 'pinned': false, 'remindOn': null, 'taskId': null, ...(request.data as Map).cast<String, dynamic>()}
        ];
        return jsonReply(envelope(notes.first));
      }
      if (request.method == 'POST' && path == '/notes/n1/task') {
        notes = [
          {...notes.first, 'taskId': 'task-1'}
        ];
        return jsonReply(envelope({'note': notes.first, 'taskId': 'task-1'}));
      }
      if (request.method == 'DELETE') {
        notes = [];
        return jsonReply(envelope({'id': 'n1', 'deleted': true}));
      }
      return jsonReply(envelope(notes));
    });
    await tester.pumpWidget(host(NotesScreen(api: api)));
    await settleUntil(tester, () => find.text('No notes yet. Only you can see them.').evaluate().isNotEmpty);

    await tester.tap(find.byKey(const Key('note-new')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('note-title')), 'Order gloves');
    await tester.enterText(find.byKey(const Key('note-content')), 'Size L, ten pairs');
    await tester.tap(find.byKey(const Key('note-save')));
    await settleUntil(tester, () => find.byKey(const Key('note-n1')).evaluate().isNotEmpty);
    expect(adapter.requests.firstWhere((r) => r.method == 'POST').data, {'title': 'Order gloves', 'content': 'Size L, ten pairs'});

    await tester.tap(find.byKey(const Key('note-menu-n1')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Make it a task'));
    await settleUntil(tester, () => find.text('Made into a task').evaluate().isNotEmpty);
    expect(find.text('The note is now a task of yours.'), findsOneWidget);

    await tester.tap(find.byKey(const Key('note-menu-n1')));
    await tester.pumpAndSettle();
    expect(find.text('Make it a task'), findsNothing);
    await tester.tap(find.text('Delete'));
    await tester.pumpAndSettle();
    expect(find.text('Delete this note?'), findsOneWidget);
    await tester.tap(find.byKey(const Key('note-delete-confirm')));
    await settleUntil(tester, () => find.byKey(const Key('note-n1')).evaluate().isEmpty);
    expect(adapter.requests.any((r) => r.method == 'DELETE' && r.path == '/notes/n1'), isTrue);
  });

  testWidgets("today's goals: one added for today and ticked off; a refused tick is put back", (tester) async {
    var goals = <Map<String, dynamic>>[];
    var patches = 0;
    final (api, adapter, _) = await makeApi((request) {
      if (request.method == 'POST') {
        final body = (request.data as Map).cast<String, dynamic>();
        goals = [...goals, {'id': 'g${goals.length + 1}', 'completed': false, ...body}];
        return jsonReply(envelope(goals.last));
      }
      if (request.method == 'PATCH') {
        patches += 1;
        if (patches > 1) return jsonReply({'success': false, 'errorCode': 'INTERNAL_ERROR'}, status: 500);
        return jsonReply(envelope({}));
      }
      return jsonReply(envelope(goals));
    });
    await tester.pumpWidget(host(GoalsScreen(api: api, clock: () => DateTime(2026, 12, 2, 8))));
    await settleUntil(tester, () => find.text('No goals for today yet.').evaluate().isNotEmpty);
    expect(adapter.requests.first.queryParameters, {'date': '2026-12-02'});

    await tester.enterText(find.byKey(const Key('goal-title')), 'Finish the weld report');
    await tester.tap(find.byKey(const Key('goal-add')));
    await settleUntil(tester, () => find.byKey(const Key('goal-g1')).evaluate().isNotEmpty);
    expect(adapter.requests.firstWhere((r) => r.method == 'POST').data, {'title': 'Finish the weld report', 'date': '2026-12-02'});
    expect(find.text('0 of 1 done'), findsOneWidget);

    await tester.tap(find.byKey(const Key('goal-g1')));
    await settleUntil(tester, () => adapter.requests.any((r) => r.method == 'PATCH'));
    expect(find.text('1 of 1 done'), findsOneWidget);
    expect(adapter.requests.firstWhere((r) => r.method == 'PATCH').data, {'completed': true});

    await tester.tap(find.byKey(const Key('goal-g1')));
    await settleUntil(tester, () => find.byKey(const Key('goals-error')).evaluate().isNotEmpty);
    expect(find.text('1 of 1 done'), findsOneWidget);
  });

  testWidgets('a note that is not saved comes back as it was typed, with the reason', (tester) async {
    var refuse = true;
    final (api, adapter, _) = await makeApi((request) {
      if (request.method == 'POST' && refuse) return jsonReply({'message': 'refused'}, status: 500);
      if (request.method == 'POST') return jsonReply(envelope({'id': 'n1', 'title': 'Order gloves'}));
      return jsonReply(envelope(<Object>[]));
    });
    await tester.pumpWidget(host(NotesScreen(api: api)));
    await settleUntil(tester, () => find.text('No notes yet. Only you can see them.').evaluate().isNotEmpty);

    await tester.tap(find.byKey(const Key('note-new')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('note-title')), 'Order gloves');
    await tester.enterText(find.byKey(const Key('note-content')), 'Size L');
    await tester.tap(find.byKey(const Key('note-save')));
    await settleUntil(tester, () => find.byKey(const Key('note-not-saved')).evaluate().isNotEmpty);
    expect(find.text('Order gloves'), findsOneWidget);
    expect(find.text('Size L'), findsOneWidget);

    await tester.pumpAndSettle();
    refuse = false;
    await tester.tap(find.byKey(const Key('note-save')));
    await settleUntil(tester, () => adapter.requests.where((r) => r.method == 'POST').length == 2);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('note-title')), findsNothing);
  });

  testWidgets('a double tap adds a goal once', (tester) async {
    final (api, adapter, _) = await makeApi((request) =>
        jsonReply(envelope(request.method == 'POST' ? {'id': 'g1', 'title': 'Weld report'} : <Object>[])));
    await tester.pumpWidget(host(GoalsScreen(api: api)));
    await settleUntil(tester, () => find.text('No goals for today yet.').evaluate().isNotEmpty);

    await tester.enterText(find.byKey(const Key('goal-title')), 'Weld report');
    await tester.tap(find.byKey(const Key('goal-add')));
    await tester.tap(find.byKey(const Key('goal-add')));
    await settleUntil(tester, () => adapter.requests.any((r) => r.method == 'POST'));
    await tester.pumpAndSettle();
    expect(adapter.requests.where((r) => r.method == 'POST').length, 1);
  });
}
