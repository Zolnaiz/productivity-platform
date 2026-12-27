// Asking the person to update the app: lib/app_version.dart and lib/widgets/app_update_gate.dart.
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/app_version.dart';
import 'package:productivity_mobile/services/api_service.dart';
import 'package:productivity_mobile/widgets/app_update_gate.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fake_api.dart';

void main() {
  test('the version sent to the server is the one the app is built with', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    expect(RegExp(r'^version: ([\d.]+)', multiLine: true).firstMatch(pubspec)!.group(1), appVersion);
  });

  test('versions are compared number by number, and nonsense never counts as newer', () {
    expect(isOlderVersion('1.9.0', '1.10.0'), isTrue);
    expect(isOlderVersion('1.1.0', '2.0.0'), isTrue);
    expect(isOlderVersion('1.1.0', '1.1.0'), isFalse);
    expect(isOlderVersion('2.0.0', '1.9.9'), isFalse);
    expect(isOlderVersion('1.1.0', 'latest'), isFalse);
    expect(isOlderVersion('1.1.0', ''), isFalse);
  });

  group('AppUpdateGate', () {
    final opened = <Uri>[];

    /// The app at 1.1.0 around one screen, with a server that answers /version with [reply].
    Future<void> pump(WidgetTester tester, Reply reply, {Locale locale = const Locale('en')}) async {
      opened.clear();
      SharedPreferences.setMockInitialValues({});
      final adapter = MockAdapter(reply);
      final client = Dio(BaseOptions(baseUrl: 'http://localhost/api'))
        ..httpClientAdapter = adapter;
      final api = ApiService.forTesting(client: client, tokenStore: MemoryTokens());
      await tester.runAsync(() => api.initialize(client: client));
      await tester.pumpWidget(MaterialApp(
        locale: locale,
        supportedLocales: const [Locale('en'), Locale('mn')],
        localizationsDelegates: testDelegates,
        builder: (_, child) => AppUpdateGate(
            api: api,
            version: '1.1.0',
            open: (page) async => opened.add(page),
            child: child!),
        home: const Scaffold(body: Text('My day')),
      ));
      await settleUntil(tester, () => adapter.requests.isNotEmpty);
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 50)));
      await tester.pumpAndSettle();
      expect(adapter.requests.single.path, '/version');
      expect(adapter.requests.single.headers['X-App-Version'], appVersion);
    }

    Reply asks(Map<String, Object?> app) =>
        (_) => jsonReply(envelope({'version': '1.0.0', 'app': app}));

    testWidgets('below the oldest version that works, shows only the update', (tester) async {
      await pump(tester, asks({'minimum': '1.2.0', 'latest': '1.2.0', 'downloadUrl': 'https://example.com/app'}));
      expect(find.text('Update the app'), findsOneWidget);
      expect(find.text('My day'), findsNothing);
      await tester.tap(find.byKey(const Key('app-update')));
      expect(opened, [Uri.parse('https://example.com/app')]);
    });

    testWidgets('below the newest, mentions it over a working app until put away', (tester) async {
      await pump(tester, asks({'minimum': '1.0.0', 'latest': '1.2.0', 'downloadUrl': 'https://example.com/app'}),
          locale: const Locale('mn'));
      expect(find.text('Аппын шинэ хувилбар гарсан байна.'), findsOneWidget);
      expect(find.text('My day'), findsOneWidget);
      await tester.tap(find.byKey(const Key('app-update-later')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('app-update')), findsNothing);
      expect(find.text('My day'), findsOneWidget);
    });

    testWidgets('leads only to an https page; without one it says whom to ask', (tester) async {
      await pump(tester, asks({'minimum': '1.2.0', 'downloadUrl': 'http://example.com/app.apk'}));
      expect(find.byKey(const Key('app-update')), findsNothing);
      expect(find.textContaining('Ask your administrator'), findsOneWidget);
    });

    testWidgets('stays out of the way when up to date, not asked, or not answered', (tester) async {
      final answers = <Reply>[
        asks({'minimum': '1.1.0', 'latest': '1.1.0'}),
        asks({'minimum': null, 'latest': null, 'downloadUrl': null}),
        (_) => jsonReply(envelope({'version': '1.0.0'})),
        (request) => throw DioException.connectionError(requestOptions: request, reason: 'offline'),
      ];
      for (final answer in answers) {
        await pump(tester, answer);
        expect(find.text('My day'), findsOneWidget);
        expect(find.byKey(const Key('app-update-later')), findsNothing);
        await tester.pumpWidget(const SizedBox());
      }
    });
  });
}
