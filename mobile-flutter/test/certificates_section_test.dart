// Widget test for certificates_section.dart: my certificates and whether each still holds, on the profile screen.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/certificates_section.dart';

import 'support/fake_api.dart';

Widget host(Widget child) => MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: Scaffold(body: child),
    );

void main() {
  testWidgets('shows my certificates from my own card, with the day each ends', (tester) async {
    final (api, adapter, _) = await makeApi((request) {
      if (request.path == '/auth/me') return jsonReply(envelope({'id': 'u1', 'firstName': 'Bat'}));
      return jsonReply(envelope([
        {'userId': 'u2', 'certificates': [{'name': 'Not mine', 'status': 'valid', 'expiresOn': '2030-01-01'}]},
        {
          'userId': 'u1',
          'certificates': [
            {'name': 'First aid', 'status': 'expired', 'expiresOn': '2026-05-01'},
            {'name': 'Forklift', 'status': 'expiring', 'expiresOn': '2026-12-20'},
            {'name': 'Induction', 'status': 'permanent', 'expiresOn': null},
          ],
        },
      ]));
    });
    await tester.pumpWidget(host(CertificatesSection(api: api)));
    await settleUntil(tester, () => find.text('Forklift').evaluate().isNotEmpty);

    expect(find.text('Certificates'), findsOneWidget);
    expect(find.text('ended 2026-05-01'), findsOneWidget);
    expect(find.text('ends 2026-12-20'), findsOneWidget);
    expect(find.text('no end date'), findsOneWidget);
    expect(find.text('Not mine'), findsNothing);
    expect(adapter.requests.last.path, '/people/cards');
  });

  testWidgets('is left out when I have none', (tester) async {
    final (api, _, _) = await makeApi((request) {
      if (request.path == '/auth/me') return jsonReply(envelope({'id': 'u1'}));
      return jsonReply(envelope([
        {'userId': 'u1', 'certificates': []},
      ]));
    });
    await tester.pumpWidget(host(CertificatesSection(api: api)));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('certificates-section')), findsNothing);
  });
}
