// Widget test for changing a task from its card (tasks_screen _TaskCard → new_task_sheet showEditTaskSheet): only
// what changed is sent, with the value the card showed in X-Expected; a planner can give the task to somebody else.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:productivity_mobile/providers/auth_provider.dart';
import 'package:productivity_mobile/providers/task_provider.dart';
import 'package:productivity_mobile/screens/tasks_screen.dart';

import 'support/fake_api.dart';

const _task = {
  'id': 'task-1',
  'title': 'Order gloves',
  'dueDate': '2026-12-20',
  'assigneeId': 'me',
  'status': 'todo',
};

/// The task list for a person with [role], answering PATCH /tasks/task-1 with the task as changed.
Future<MockAdapter> _open(WidgetTester tester, {String role = 'user'}) async {
  final (api, adapter, _) = await makeApi((request) {
    if (request.method == 'PATCH') {
      return jsonReply(envelope({..._task, ...(request.data as Map).cast<String, dynamic>()}));
    }
    if (request.path.endsWith('/org/map')) {
      return jsonReply(envelope({
        'cards': [
          {'userId': 'me', 'name': 'Saraa'},
          {'userId': 'bat', 'name': 'Bat'},
        ]
      }));
    }
    return jsonReply(envelope([_task]));
  });
  final auth = AuthProvider(apiService: api);
  await auth.fromJson({
    'user': {'id': 'me', 'email': 'me@example.com', 'fullName': 'Saraa', 'role': role},
    'isAuthenticated': true,
  });
  await tester.pumpWidget(MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: TaskProvider(api)),
        ChangeNotifierProvider.value(value: auth),
      ],
      child: const MaterialApp(
          locale: Locale('en'),
          supportedLocales: [Locale('en'), Locale('mn')],
          localizationsDelegates: testDelegates,
          home: TasksScreen())));
  await tester.pumpAndSettle();
  return adapter;
}

Iterable<dynamic> _patches(MockAdapter adapter) => adapter.requests.where((request) => request.method == 'PATCH');

void main() {
  testWidgets('renames a task: only the title goes, with the one the card showed', (tester) async {
    final adapter = await _open(tester);

    await tester.tap(find.byKey(const Key('edit-task-1')));
    await tester.pumpAndSettle();
    expect(find.text('Edit task'), findsOneWidget);
    // A worker's task stays theirs: no person to pick.
    expect(find.byKey(const Key('new-task-assignee')), findsNothing);

    await tester.enterText(find.byKey(const Key('new-task-title')), 'Order safety gloves');
    await tester.tap(find.byKey(const Key('new-task-save')));
    await tester.pumpAndSettle();

    final patch = _patches(adapter).single;
    expect(patch.path, endsWith('/tasks/task-1'));
    expect(patch.data, {'title': 'Order safety gloves'});
    expect(jsonDecode(patch.headers['X-Expected'] as String), {'title': 'Order gloves'});
    expect(find.text('Order safety gloves'), findsOneWidget);
  });

  testWidgets('sends nothing when nothing was changed', (tester) async {
    final adapter = await _open(tester);

    await tester.tap(find.byKey(const Key('edit-task-1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('new-task-save')));
    await tester.pumpAndSettle();

    expect(_patches(adapter), isEmpty);
    expect(find.text('Order gloves'), findsOneWidget);
  });

  testWidgets('a planner gives the task to somebody else, and it leaves their own list', (tester) async {
    final adapter = await _open(tester, role: 'manager');

    await tester.tap(find.byKey(const Key('edit-task-1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('new-task-assignee')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Bat').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('new-task-save')));
    await tester.pumpAndSettle();

    final patch = _patches(adapter).single;
    expect(patch.data, {'assigneeId': 'bat'});
    expect(jsonDecode(patch.headers['X-Expected'] as String), {'assigneeId': 'me'});
    expect(find.text('Order gloves'), findsNothing);
  });
}
