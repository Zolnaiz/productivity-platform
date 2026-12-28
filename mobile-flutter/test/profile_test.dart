// Widget/unit test.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/providers/auth_provider.dart';
import 'package:provider/provider.dart';
import 'package:productivity_mobile/screens/profile_screen.dart';
import 'package:productivity_mobile/services/api_service.dart';
import 'package:productivity_mobile/services/push_registrar.dart';

import 'support/fake_api.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Future<MockAdapter> pump(WidgetTester tester,
      {int passwordStatus = 201, String language = 'mn', AuthProvider? auth}) async {
    final (api, adapter, _) = await makeApi((request) {
      // Shaped as the server's /auth/me answers (AuthService.toAuthUser):
      // the number comes as `phoneNumber`. This fake once said `phone`,
      // which the server never sends, and the screen passed here while
      // showing an empty field - and erasing the number - on a real phone.
      if (request.path == '/auth/me') {
        return jsonReply(envelope({
          'id': 'u1',
          'firstName': 'Bat',
          'lastName': 'Dorj',
          'phoneNumber': '99112233',
          'language': language
        }));
      }
      if (request.path == '/auth/change-password' && passwordStatus != 201) {
        return jsonReply({
          'success': false,
          'errorCode': 'AUTH_CURRENT_PASSWORD_WRONG'
        }, status: passwordStatus);
      }
      return jsonReply(envelope({}), status: 200);
    });
    await tester.pumpWidget(MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: auth == null
          ? ProfileScreen(api: api)
          : ChangeNotifierProvider.value(
              value: auth, child: ProfileScreen(api: api)),
    ));
    await tester.pumpAndSettle();
    return adapter;
  }

  testWidgets('shows my details and saves an edited phone', (tester) async {
    final adapter = await pump(tester);

    expect(find.text('99112233'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('profile-phone')), '88001122');
    await tester.tap(find.byKey(const Key('profile-save')));
    await tester.pumpAndSettle();

    final patch = adapter.requests.firstWhere((r) => r.method == 'PATCH');
    expect(patch.path, '/users/profile/me');
    expect((patch.data as Map)['phone'], '88001122');
    expect(find.text('Saved'), findsOneWidget);
  });

  testWidgets('shows the app in the language just saved', (tester) async {
    final auth = AuthProvider();
    await auth.fromJson({
      'user': {'id': 'u1', 'email': 'bat@example.com', 'language': 'mn'},
      'isAuthenticated': true
    });
    expect(auth.locale, const Locale('mn'));

    await pump(tester, language: 'en', auth: auth);
    await tester.tap(find.byKey(const Key('profile-save')));
    await tester.pumpAndSettle();

    // main.dart hands this to MaterialApp, so the whole app turns to English.
    expect(auth.locale, const Locale('en'));
  });

  testWidgets('keeps the stored phone when only the language is changed',
      (tester) async {
    final adapter = await pump(tester);

    await tester.tap(find.byKey(const Key('profile-save')));
    await tester.pumpAndSettle();

    final patch = adapter.requests.firstWhere((r) => r.method == 'PATCH');
    expect((patch.data as Map)['phone'], '99112233');
  });

  testWidgets('refuses a short new password without asking the server',
      (tester) async {
    final adapter = await pump(tester);

    await tester.enterText(
        find.byKey(const Key('profile-current-password')), 'old-password');
    await tester.enterText(find.byKey(const Key('profile-new-password')), '123');
    // Below the fold of the test's small screen.
    await tester.drag(find.byType(ListView), const Offset(0, -200));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('profile-change-password')));
    await tester.pumpAndSettle();

    expect(find.text('At least 8 characters'), findsOneWidget);
    expect(adapter.requests.where((r) => r.path == '/auth/change-password'),
        isEmpty);
  });

  testWidgets('says so when the current password is wrong', (tester) async {
    await pump(tester, passwordStatus: 400);

    await tester.enterText(
        find.byKey(const Key('profile-current-password')), 'wrong');
    await tester.enterText(
        find.byKey(const Key('profile-new-password')), 'Secret123');
    // Below the fold of the test's small screen.
    await tester.drag(find.byType(ListView), const Offset(0, -200));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('profile-change-password')));
    await tester.pumpAndSettle();

    expect(find.text('The current password is incorrect.'), findsOneWidget);
  });

  test('keeps the new session the server answers a password change with',
      () async {
    // Every other session ends on a password change; this phone stays in.
    final (api, _, tokens) = await makeApi((request) => jsonReply(
        envelope({'access_token': 'new-access', 'refresh_token': 'new-refresh'}),
        status: 201));
    tokens.values['refresh_token'] = 'old-refresh';

    await api.changePassword('old-password', 'Secret123');

    expect(tokens.values['access_token'], 'new-access');
    expect(tokens.values['refresh_token'], 'new-refresh');
  });

  testWidgets('signs out the other devices, stays in, and goes on getting notices here', (tester) async {
    final (api, adapter, tokens) = await makeApi((request) => jsonReply(envelope(switch (request.path) {
          '/auth/me' => {'id': 'u1', 'firstName': 'Bat', 'lastName': 'Dorj'},
          '/auth/logout-others' => {'access_token': 'new-access', 'refresh_token': 'new-refresh'},
          _ => <String, dynamic>{},
        })));
    final push = _CountingPush(api);
    await tester.pumpWidget(MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: ChangeNotifierProvider(create: (_) => AuthProvider(push: push), child: ProfileScreen(api: api)),
    ));
    await tester.pumpAndSettle();
    final before = push.registered;

    await tester.scrollUntilVisible(find.byKey(const Key('profile-logout-others')), 200,
        scrollable: find.byType(Scrollable).first);
    await tester.tap(find.byKey(const Key('profile-logout-others')));
    await settleUntil(tester, () => push.registered > before);

    expect(adapter.requests.where((r) => r.path == '/auth/logout-others'), hasLength(1));
    expect(tokens.values['access_token'], 'new-access');
    expect(push.registered, before + 1);
    expect(find.text('Signed out on all other devices'), findsOneWidget);
  });
}

/// Counts the times this phone was registered for push.
class _CountingPush extends PushRegistrar {
  _CountingPush(ApiService api) : super(api, null);
  int registered = 0;

  @override
  Future<bool> signedIn() async {
    registered++;
    return true;
  }
}
