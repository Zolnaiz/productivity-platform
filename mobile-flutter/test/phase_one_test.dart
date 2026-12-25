// Widget/unit test.


import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:productivity_mobile/app_router.dart';
import 'package:productivity_mobile/providers/auth_provider.dart';
import 'package:productivity_mobile/providers/task_provider.dart';
import 'package:productivity_mobile/screens/login_screen.dart';
import 'package:productivity_mobile/screens/tasks_screen.dart';
import 'package:productivity_mobile/utils/phase_one_strings.dart';

import 'support/fake_api.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('unknown server error codes fall back to a reader-friendly sentence',
      () {
    expect(
        const PhaseOneStrings(Locale('en'))
            .error('error.AUTH_CODE_FROM_THE_FUTURE'),
        'Something went wrong. Try again.');
  });

  testWidgets('shows the server wording for a wrong password', (tester) async {
    final (api, _, _) = await makeApi((_) => jsonReply({
          'statusCode': 401,
          'errorCode': 'AUTH_INVALID_CREDENTIALS',
          'message': 'Invalid email or password'
        }, status: 401));
    await tester.pumpWidget(ChangeNotifierProvider(
        create: (_) => AuthProvider(apiService: api),
        child: const MaterialApp(
            locale: Locale('en'),
            supportedLocales: [Locale('en'), Locale('mn')],
            localizationsDelegates: testDelegates,
            home: LoginScreen())));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField).at(0), 'worker@example.com');
    await tester.enterText(find.byType(TextFormField).at(1), 'incorrect');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(find.text('Email or password is incorrect.'), findsOneWidget);
  });

  // Seen on an emulator: the keyboard's key on the email field only closed the
  // keyboard, so signing in meant closing it and finding the button.
  testWidgets('signs in from the keyboard: next to the password, done to send',
      (tester) async {
    var asked = 0;
    final (api, _, _) = await makeApi((_) {
      asked++;
      return jsonReply({'statusCode': 401, 'errorCode': 'AUTH_INVALID_CREDENTIALS'},
          status: 401);
    });
    await tester.pumpWidget(ChangeNotifierProvider(
        create: (_) => AuthProvider(apiService: api),
        child: const MaterialApp(
            locale: Locale('en'),
            supportedLocales: [Locale('en'), Locale('mn')],
            localizationsDelegates: testDelegates,
            home: LoginScreen())));
    await tester.pumpAndSettle();

    await tester.showKeyboard(find.byType(TextFormField).at(0));
    tester.testTextInput.enterText('worker@example.com');
    await tester.testTextInput.receiveAction(TextInputAction.next);
    await tester.pumpAndSettle();
    final password = tester.widget<EditableText>(find.descendant(
        of: find.byType(TextFormField).at(1), matching: find.byType(EditableText)));
    expect(password.focusNode.hasFocus, isTrue);

    tester.testTextInput.enterText('incorrect');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(asked, 1);
    expect(find.text('Email or password is incorrect.'), findsOneWidget);

    // Still there once a snackbar would have gone, and gone once they retype.
    await tester.pump(const Duration(seconds: 5));
    expect(find.byKey(const Key('sign-in-failure')), findsOneWidget);
    await tester.enterText(find.byType(TextFormField).at(1), 'incorrect2');
    await tester.pump();
    expect(find.byKey(const Key('sign-in-failure')), findsNothing);
  });

  testWidgets('keeps the form and says why when the real router is in place',
      (tester) async {
    // The router sent the sign-in screen to the splash while it waited, so a
    // wrong password came back to an empty form and the message was lost.
    final (api, _, _) = await makeApi((_) => jsonReply({
          'statusCode': 401,
          'errorCode': 'AUTH_INVALID_CREDENTIALS',
          'message': 'Invalid email or password'
        }, status: 401));
    final auth = AuthProvider(apiService: api);
    await tester.pumpWidget(ChangeNotifierProvider.value(
        value: auth,
        child: MaterialApp.router(
            locale: const Locale('en'),
            supportedLocales: const [Locale('en'), Locale('mn')],
            localizationsDelegates: testDelegates,
            routerConfig: AppRouter.createRouter(auth))));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField).at(0), 'worker@example.com');
    await tester.enterText(find.byType(TextFormField).at(1), 'incorrect');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(find.text('Email or password is incorrect.'), findsOneWidget);
    expect(find.text('worker@example.com'), findsOneWidget);
  });

  testWidgets('explains a network failure in the selected language',
      (tester) async {
    final (api, _, _) = await makeApi((request) =>
        throw DioException.connectionError(
            requestOptions: request, reason: 'offline'));
    await tester.pumpWidget(ChangeNotifierProvider(
        create: (_) => AuthProvider(apiService: api),
        child: const MaterialApp(
            locale: Locale('mn'),
            supportedLocales: [Locale('en'), Locale('mn')],
            localizationsDelegates: testDelegates,
            home: LoginScreen())));
    await tester.pumpAndSettle();
    await tester.enterText(
        find.byType(TextFormField).at(0), 'worker@example.com');
    await tester.enterText(find.byType(TextFormField).at(1), 'secret');
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(find.text('Сервертэй холбогдож чадсангүй. Сүлжээгээ шалгана уу.'),
        findsOneWidget);
  });

  testWidgets('renders server tasks and lets the operator change status',
      (tester) async {
    final (api, adapter, _) = await makeApi((request) {
      if (request.method == 'PATCH')
        return jsonReply(envelope({
          'id': 'task-1',
          'title': 'Tier 1 5S audit due: A03 - Storage',
          'titleKey': 'raised.tierAuditDue',
          'titleParams': {'layer': 'Tier 1', 'place': 'A03 - Storage'},
          'assigneeId': 'worker-id',
          'status': 'done'
        }));
      return jsonReply(envelope([
        {
          'id': 'task-1',
          'title': 'Tier 1 5S audit due: A03 - Storage',
          'titleKey': 'raised.tierAuditDue',
          'titleParams': {'layer': 'Tier 1', 'place': 'A03 - Storage'},
          'description': 'Layer: tier 1 (Tier 1)',
          'descriptionKey': 'raised.tierAuditDueBody.weekly',
          'descriptionParams': {
            'tier': 1,
            'layer': 'Tier 1',
            'lastChecked': '-',
            'due': '2026-09-28'
          },
          'assigneeId': 'worker-id',
          'status': 'todo'
        },
        {
          'id': 'task-2',
          'title': 'Another operator task',
          'assigneeId': 'another-worker',
          'status': 'todo'
        },
      ]));
    });
    final auth = AuthProvider(apiService: api);
    await auth.fromJson({
      'user': {
        'id': 'worker-id',
        'email': 'worker@example.com',
        'fullName': 'Worker'
      },
      'isAuthenticated': true
    });
    await tester.pumpWidget(MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: TaskProvider(api)),
          ChangeNotifierProvider.value(value: auth)
        ],
        child: const MaterialApp(
            locale: Locale('mn'),
            supportedLocales: [Locale('en'), Locale('mn')],
            localizationsDelegates: testDelegates,
            home: TasksScreen())));
    await tester.pumpAndSettle();
    expect(find.text('Tier 1-ын 5S аудитын хугацаа болсон: A03 - Storage'),
        findsOneWidget);
    // The description under it reads in the same language as the title.
    expect(find.textContaining('Давтамж: долоо хоног бүр'), findsOneWidget);
    expect(find.textContaining('Дуусах: 2026-09-28'), findsOneWidget);
    await tester.tap(find.byType(DropdownButton<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Дууссан').last);
    await tester.pumpAndSettle();
    expect(
        adapter.requests.any((request) =>
            request.method == 'PATCH' &&
            request.path.endsWith('/tasks/task-1')),
        isTrue);
    expect(find.text('Дууссан'), findsOneWidget);
  });

  testWidgets('shows tasks after the expired token refreshes successfully',
      (tester) async {
    final (api, _, tokens) = await makeApi((request) {
      if (request.path.endsWith('/auth/refresh'))
        return jsonReply(envelope({
          'access_token': 'fresh-access',
          'refresh_token': 'fresh-refresh',
          'token_type': 'Bearer',
          'user': {}
        }));
      if (request.headers['Authorization'] == 'Bearer fresh-access')
        return jsonReply(envelope([]));
      return jsonReply({'errorCode': 'AUTH_TOKEN_INVALID'}, status: 401);
    });
    await tokens.write('access_token', 'stale-access');
    await tokens.write('refresh_token', 'refresh-me');
    final auth = AuthProvider(apiService: api);
    await auth.fromJson({
      'user': {
        'id': 'worker-id',
        'email': 'worker@example.com',
        'fullName': 'Worker'
      },
      'isAuthenticated': true
    });
    await tester.pumpWidget(MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: TaskProvider(api)),
          ChangeNotifierProvider.value(value: auth)
        ],
        child: const MaterialApp(
            locale: Locale('en'),
            supportedLocales: [Locale('en'), Locale('mn')],
            localizationsDelegates: testDelegates,
            home: TasksScreen())));
    await tester.pumpAndSettle();
    expect(find.text('No tasks assigned to you.'), findsOneWidget);
    expect(await tokens.read('access_token'), 'fresh-access');
  });

  testWidgets(
      'returns to signed-out state when an expired session cannot refresh',
      (tester) async {
    final (api, _, tokens) = await makeApi(
        (_) => jsonReply({'errorCode': 'AUTH_SESSION_EXPIRED'}, status: 401));
    await tokens.write('access_token', 'stale-access');
    await tokens.write('refresh_token', 'expired-refresh');
    final auth = AuthProvider(apiService: api);
    await auth.fromJson({
      'user': {
        'id': 'user-1',
        'email': 'worker@example.com',
        'fullName': 'Worker'
      },
      'isAuthenticated': true
    });
    await tester.pumpWidget(MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: TaskProvider(api)),
          ChangeNotifierProvider.value(value: auth)
        ],
        child: const MaterialApp(
            locale: Locale('en'),
            supportedLocales: [Locale('en'), Locale('mn')],
            localizationsDelegates: testDelegates,
            home: TasksScreen())));
    await tester.pumpAndSettle();
    expect(auth.isAuthenticated, isFalse);
    expect(find.text('Your session expired. Sign in again.'), findsOneWidget);
  });

  test('retries a task request once after refreshing an expired access token',
      () async {
    final (api, adapter, tokens) = await makeApi((request) {
      if (request.path.endsWith('/auth/refresh'))
        return jsonReply(envelope({
          'access_token': 'new-access',
          'refresh_token': 'new-refresh',
          'token_type': 'Bearer',
          'user': {}
        }));
      if (request.headers['Authorization'] == 'Bearer new-access')
        return jsonReply(envelope([]));
      return jsonReply({'errorCode': 'AUTH_TOKEN_INVALID'}, status: 401);
    });
    await tokens.write('access_token', 'expired');
    await tokens.write('refresh_token', 'valid-refresh');
    expect(await api.getTasks(), isEmpty);
    expect(adapter.requests.map((r) => r.path).toList(),
        ['/tasks', '/auth/refresh', '/tasks']);
    expect(adapter.requests[1].data['refreshToken'], 'valid-refresh');
    expect(await tokens.read('access_token'), 'new-access');
  });

  test('stays signed in when the server cannot answer the refresh', () async {
    for (final status in [503, 429]) {
      final (api, _, tokens) = await makeApi((request) =>
          jsonReply({'errorCode': 'X'},
              status: request.path.endsWith('/auth/refresh') ? status : 401));
      await tokens.write('access_token', 'expired');
      await tokens.write('refresh_token', 'still-good');

      await expectLater(api.getTasks(), throwsA(anything));

      expect(await tokens.read('refresh_token'), 'still-good');
    }
  });

  test('lets concurrent expired requests share one refresh operation',
      () async {
    var refreshRequests = 0;
    final (api, _, tokens) = await makeApi((request) {
      if (request.path.endsWith('/auth/refresh')) {
        refreshRequests++;
        return jsonReply(envelope({
          'access_token': 'shared-access',
          'refresh_token': 'shared-refresh',
          'token_type': 'Bearer',
          'user': {},
        }));
      }
      if (request.headers['Authorization'] == 'Bearer shared-access') {
        return jsonReply(envelope([]));
      }
      return jsonReply({'errorCode': 'AUTH_TOKEN_INVALID'}, status: 401);
    });
    await tokens.write('access_token', 'old-access');
    await tokens.write('refresh_token', 'valid-refresh');

    await Future.wait([api.getTasks(), api.getTasks()]);

    expect(refreshRequests, 1);
    expect(await tokens.read('access_token'), 'shared-access');
  });

  test('clears the refreshed credentials when the server rejects the retry',
      () async {
    final (api, adapter, tokens) = await makeApi((request) {
      if (request.path.endsWith('/auth/refresh')) {
        return jsonReply(envelope({
          'access_token': 'fresh-but-rejected',
          'refresh_token': 'rotated-refresh',
          'token_type': 'Bearer',
          'user': {},
        }));
      }
      return jsonReply({'errorCode': 'AUTH_TOKEN_INVALID'}, status: 401);
    });
    await tokens.write('access_token', 'expired-access');
    await tokens.write('refresh_token', 'valid-refresh');

    await expectLater(api.getTasks(), throwsA(isA<DioException>()));

    expect(adapter.requests.map((request) => request.path), [
      '/tasks',
      '/auth/refresh',
      '/tasks',
    ]);
    expect(await tokens.read('access_token'), isNull);
    expect(await tokens.read('refresh_token'), isNull);
  });

  test('clears credentials after refresh fails rather than retrying forever',
      () async {
    final (api, adapter, tokens) = await makeApi((request) =>
        jsonReply({'errorCode': 'AUTH_SESSION_EXPIRED'}, status: 401));
    await tokens.write('access_token', 'expired');
    await tokens.write('refresh_token', 'expired-refresh');
    await expectLater(api.getTasks(), throwsA(isA<DioException>()));
    expect(adapter.requests.map((r) => r.path).toList(),
        ['/tasks', '/auth/refresh']);
    expect(await tokens.read('access_token'), isNull);
    expect(await tokens.read('refresh_token'), isNull);
  });

  testWidgets('asks the administrators to delete the account, after asking the person', (tester) async {
    final (api, adapter, _) = await makeApi((request) => jsonReply(envelope(request.method == 'GET' ? [] : {'requested': true})));
    final auth = AuthProvider(apiService: api);
    await auth.fromJson({
      'user': {'id': 'worker-id', 'email': 'worker@example.com', 'fullName': 'Worker'},
      'isAuthenticated': true
    });
    await tester.pumpWidget(MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: TaskProvider(api)),
          ChangeNotifierProvider.value(value: auth)
        ],
        child: const MaterialApp(
            locale: Locale('en'),
            supportedLocales: [Locale('en'), Locale('mn')],
            localizationsDelegates: testDelegates,
            home: TasksScreen())));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('account-menu')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Request account deletion'));
    await tester.pumpAndSettle();
    expect(adapter.requests.where((request) => request.path == '/account/deletion-request'), isEmpty);

    await tester.tap(find.byKey(const Key('confirm-delete-account')));
    await tester.pumpAndSettle();

    expect(adapter.requests.where((request) => request.path == '/account/deletion-request' && request.method == 'POST'), hasLength(1));
    expect(find.text('Your request was sent to the administrators.'), findsOneWidget);
  });
}
