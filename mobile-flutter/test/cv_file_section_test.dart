// Widget test for cv_file_section.dart: my CV file on the profile screen - shown, added, replaced and removed.

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/cv_file_section.dart';

import 'support/fake_api.dart';

Widget host(Widget child) => MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: Scaffold(body: child),
    );

const file = {'id': 'f1', 'fileName': 'cv.pdf', 'mimeType': 'application/pdf', 'sizeBytes': 2048, 'createdAt': '2026-12-01T08:00:00Z'};

void main() {
  test('says a size as people read it', () {
    expect(cvSize(2048), '2 KB');
    expect(cvSize(3 * 1024 * 1024), '3.0 MB');
  });

  testWidgets('adds a chosen file, then removes it once I say so', (tester) async {
    final (api, adapter, _) = await makeApi((request) {
      if (request.path == '/auth/me') return jsonReply(envelope({'id': 'u1'}));
      if (request.method == 'POST') return jsonReply(envelope({'file': file, 'canChange': true}));
      return jsonReply(envelope({'file': null, 'canChange': true}));
    });
    await tester.pumpWidget(host(CvFileSection(api: api, pick: () async => (name: 'cv.pdf', bytes: [37, 80, 68, 70]))));
    await settleUntil(tester, () => find.text('No CV file yet.').evaluate().isNotEmpty);
    expect(adapter.requests.last.path, '/people/u1/cv-file');

    await tester.tap(find.text('Add a CV file'));
    await settleUntil(tester, () => find.text('cv.pdf').evaluate().isNotEmpty);
    expect(adapter.requests.last.path, '/people/cv-file');
    expect(find.text('2 KB · 2026-12-01'), findsOneWidget);
    expect(find.text('Replace the CV file'), findsOneWidget);

    // Asked first; nothing goes until I confirm.
    await tester.tap(find.byKey(const Key('cv-remove')));
    await tester.pumpAndSettle();
    expect(find.text('Remove your CV file? This cannot be undone.'), findsOneWidget);
    await tester.tap(find.byKey(const Key('cv-remove-confirm')));
    await settleUntil(tester, () => find.text('No CV file yet.').evaluate().isNotEmpty);
    expect(adapter.requests.last.method, 'DELETE');
    expect(adapter.requests.last.path, '/people/cv-file/f1');
  });

  testWidgets('opens my file in the phone\'s app, and says when none can', (tester) async {
    final opened = <String>[];
    var canOpen = true;
    final (api, adapter, _) = await makeApi((request) {
      if (request.path == '/auth/me') return jsonReply(envelope({'id': 'u1'}));
      if (request.path == '/people/u1/cv-file/f1') {
        return ResponseBody.fromBytes([37, 80, 68, 70], 200, headers: {'content-type': ['application/pdf']});
      }
      return jsonReply(envelope({'file': file, 'canChange': true}));
    });
    await tester.pumpWidget(host(CvFileSection(
      api: api,
      pick: () async => null,
      open: (name, mimeType, bytes) async {
        opened.add('$name $mimeType ${bytes.length}');
        return canOpen;
      },
    )));
    await settleUntil(tester, () => find.text('cv.pdf').evaluate().isNotEmpty);

    await tester.tap(find.byKey(const Key('cv-open')));
    await settleUntil(tester, () => opened.isNotEmpty);
    expect(opened.single, 'cv.pdf application/pdf 4');
    expect(adapter.requests.last.path, '/people/u1/cv-file/f1');

    canOpen = false;
    await tester.tap(find.byKey(const Key('cv-open')));
    await settleUntil(tester, () => find.text('No app on this phone opens this file.').evaluate().isNotEmpty);
  });

  testWidgets('sends nothing when no file is chosen', (tester) async {
    final (api, adapter, _) = await makeApi((request) {
      if (request.path == '/auth/me') return jsonReply(envelope({'id': 'u1'}));
      return jsonReply(envelope({'file': null, 'canChange': true}));
    });
    await tester.pumpWidget(host(CvFileSection(api: api, pick: () async => null)));
    await settleUntil(tester, () => find.text('Add a CV file').evaluate().isNotEmpty);
    final sent = adapter.requests.length;
    await tester.tap(find.text('Add a CV file'));
    await tester.pumpAndSettle();
    expect(adapter.requests.length, sent);
  });
}
