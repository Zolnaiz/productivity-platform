// Widget test for deliverables_sheet.dart: a photo of the finished work, sent for review, and a returned review.

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/screens/checklist_sheet.dart';
import 'package:productivity_mobile/screens/deliverables_sheet.dart';
import 'package:productivity_mobile/services/api_service.dart';
import 'package:productivity_mobile/services/outbox.dart';

import 'support/fake_api.dart';

Map<String, dynamic> view(String status,
        {List<Map<String, dynamic>> files = const [], String? note}) =>
    {
      'review': {'status': status, 'note': note},
      'files': files,
    };

final photoV1 = {
  'id': 'f1',
  'fileName': 'photo-2026-11-26-101500.jpg',
  'sizeBytes': 2048,
  'version': 1,
};

Widget host(Widget child) => MaterialApp(
      locale: const Locale('en'),
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: testDelegates,
      home: Scaffold(body: child),
    );

void main() {
  testWidgets('takes a photo of the work, sends it for review, and reports the new state',
      (tester) async {
    var status = 'none';
    var files = <Map<String, dynamic>>[];
    final (api, adapter, _) = await makeApi((request) {
      if (request.method == 'POST' && request.path.endsWith('/submit')) {
        status = 'submitted';
      } else if (request.method == 'POST') {
        files = [photoV1];
      }
      return jsonReply(envelope(view(status, files: files)));
    });
    final reported = <String>[];

    await tester.pumpWidget(host(DeliverablesSheet(
      api: api,
      taskId: 't1',
      onStatus: reported.add,
      pickPhoto: () async => (bytes: [0xff, 0xd8, 0xff, 0xe0], name: 'work.jpg'),
    )));
    await settleUntil(tester, () => find.text('Not sent').evaluate().isNotEmpty);

    // Nothing to send until there is something to look at.
    expect(tester.widget<FilledButton>(find.byKey(const Key('docs-submit'))).onPressed, isNull);

    await tester.tap(find.byKey(const Key('docs-photo')));
    await settleUntil(tester, () => find.byKey(const Key('doc-f1')).evaluate().isNotEmpty);
    expect(find.text('v1'), findsOneWidget);
    expect(adapter.requests.any((r) => r.method == 'POST' && r.path == '/tasks/t1/deliverables'), isTrue);

    await tester.tap(find.byKey(const Key('docs-submit')));
    await settleUntil(tester, () => find.text('Under review').evaluate().isNotEmpty);
    expect(reported.last, 'submitted');
    // Frozen while it is being reviewed.
    expect(find.byKey(const Key('docs-photo')), findsNothing);
  });

  testWidgets('shows why the documents came back, and lets the person add a new version', (tester) async {
    final (api, _, _) = await makeApi((request) => jsonReply(
        envelope(view('returned', files: [photoV1], note: 'Show the label too'))));

    await tester.pumpWidget(host(DeliverablesSheet(api: api, taskId: 't1', onStatus: (_) {})));
    await settleUntil(tester, () => find.byKey(const Key('docs-note')).evaluate().isNotEmpty);

    expect(find.textContaining('Show the label too'), findsOneWidget);
    expect(find.byKey(const Key('docs-photo')), findsOneWidget);
  });

  testWidgets('says plainly when the server refuses a step', (tester) async {
    final (api, _, _) = await makeApi((request) => request.method == 'GET'
        ? jsonReply(envelope(view('none', files: [photoV1])))
        : jsonReply({'success': false, 'errorCode': 'DELIVERABLE_LOCKED'}, status: 409));

    await tester.pumpWidget(host(DeliverablesSheet(api: api, taskId: 't1', onStatus: (_) {})));
    await settleUntil(tester, () => find.byKey(const Key('doc-f1')).evaluate().isNotEmpty);
    await tester.tap(find.byKey(const Key('docs-submit')));
    await settleUntil(tester, () => find.byKey(const Key('docs-error')).evaluate().isNotEmpty);

    expect(find.textContaining('under review or approved'), findsOneWidget);
  });

  testWidgets('with no signal a photo is kept and goes later as the upload it would have been', (tester) async {
    var online = false;
    final (api, adapter, _) = await makeApi((request) {
      if (!online && request.method == 'POST') {
        throw DioException.connectionError(requestOptions: request, reason: 'offline');
      }
      return jsonReply(envelope(view('none', files: online ? [photoV1] : [])));
    });
    final outbox = Outbox(api);

    await tester.pumpWidget(host(DeliverablesSheet(
      api: api,
      taskId: 't1',
      outbox: outbox,
      onStatus: (_) {},
      pickPhoto: () async => (bytes: [0xff, 0xd8, 0xff, 0xe0], name: 'work.jpg'),
    )));
    await settleUntil(tester, () => find.text('Not sent').evaluate().isNotEmpty);
    await tester.tap(find.byKey(const Key('docs-photo')));
    await settleUntil(tester, () => find.byKey(const Key('docs-kept')).evaluate().isNotEmpty);

    expect(outbox.keptPhotos, 1);
    expect(find.byKey(const Key('docs-error')), findsNothing);

    // Back online: the kept photo is sent as a multipart upload to the same place.
    online = true;
    await tester.runAsync(() => outbox.flush());
    final upload = adapter.requests.last;
    expect(upload.path, '/tasks/t1/deliverables');
    expect(upload.data, isA<FormData>());
    expect(outbox.pending, isEmpty);
  });

  test('a kept photo becomes a multipart body; any other kept change stays JSON', () {
    final form = keptBody(keptPhoto([1, 2, 3], 'a.jpg'));
    expect(form, isA<FormData>());
    expect((form as FormData).files.single.value.filename, 'a.jpg');
    expect(keptBody({'status': 'done'}), {'status': 'done'});
  });

  testWidgets('a checklist tick with no signal is shown at once and kept to send', (tester) async {
    final (api, _, _) = await makeApi((request) {
      if (request.method == 'PATCH') {
        throw DioException.connectionError(requestOptions: request, reason: 'offline');
      }
      return jsonReply(envelope([
        {'id': 'l1', 'text': 'Photograph the label', 'doneAt': null},
      ]));
    });
    final outbox = Outbox(api);
    await tester.pumpWidget(host(ChecklistSheet(api: api, taskId: 't1', outbox: outbox)));
    await settleUntil(tester, () => find.text('Photograph the label').evaluate().isNotEmpty);
    expect(find.text('0/1'), findsOneWidget);

    await tester.tap(find.byKey(const Key('line-l1')));
    await settleUntil(tester, () => find.text('1/1').evaluate().isNotEmpty);

    expect(outbox.pending.single.path, '/tasks/t1/checklist/l1');
    expect(outbox.pending.single.data, {'done': true});
  });
}
