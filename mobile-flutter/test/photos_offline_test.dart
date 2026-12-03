// Tests for outbox.dart sendOrKeepPhoto through the providers that use it: a red tag, an audit's shortfall and an
// idea photographed with no signal are kept on the phone and sent later as the same upload, with the same key.

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/models/five_s_model.dart';
import 'package:productivity_mobile/providers/five_s_provider.dart';
import 'package:productivity_mobile/providers/idea_provider.dart';
import 'package:productivity_mobile/services/outbox.dart';

import 'support/fake_api.dart';

const photo = [0xff, 0xd8, 0xff, 0xe0];

void main() {
  test('a red-tag photo taken offline is kept, then sent to the same record with the same key', () async {
    var online = false;
    final (api, adapter, _) = await makeApi((request) {
      if (!online) throw DioException.connectionError(requestOptions: request, reason: 'offline');
      return jsonReply(envelope({'id': 'a1'}), status: 201);
    });
    final outbox = Outbox(api);
    final fiveS = FiveSProvider(api, outbox: outbox);

    final saved = await fiveS.addRedTagPhoto(const FiveSRedTag(id: 'tag-1', title: 'Broken pallet'),
        bytes: photo, fileName: 'tag.jpg');
    expect(saved, isTrue);
    expect(fiveS.photoKept, isTrue);
    expect(fiveS.error, isNull);
    expect(fiveS.photoCounts['tag-1'], 1);
    final kept = outbox.pending.single;
    expect(kept.path, '/attachments');
    expect(kept.data!['ownerType'], 'five_s_red_tag');
    expect(kept.data!['ownerId'], 'tag-1');
    expect(kept.data!['kind'], 'before');
    final firstKey = adapter.requests.single.headers['Idempotency-Key'];
    expect(kept.key, firstKey);

    online = true;
    expect(await outbox.flush(), 1);
    final upload = adapter.requests.last;
    expect(upload.path, '/attachments');
    expect(upload.headers['Idempotency-Key'], firstKey);
    final form = upload.data as FormData;
    expect(form.files.single.value.filename, 'tag.jpg');
    expect(Map.fromEntries(form.fields), {'ownerType': 'five_s_red_tag', 'ownerId': 'tag-1', 'kind': 'before'});
    expect(outbox.pending, isEmpty);
  });

  test('a shortfall photo keeps which question it explains; online, a photo is sent and not kept', () async {
    var online = false;
    final (api, _, _) = await makeApi((request) {
      if (!online) throw DioException.connectionError(requestOptions: request, reason: 'offline');
      return jsonReply(envelope({'id': 'a1'}), status: 201);
    });
    final outbox = Outbox(api);
    final fiveS = FiveSProvider(api, outbox: outbox);
    const question = AuditQuestion(id: 'q3', text: 'Aisles clear', type: 'yes_no');

    expect(await fiveS.addShortfallPhoto('run-1', question, bytes: photo, fileName: 'q3.jpg'), isTrue);
    expect(outbox.pending.single.data!['part'], 'q3');
    expect(outbox.pending.single.data!['ownerType'], 'audit_run');

    online = true;
    expect(await fiveS.addShortfallPhoto('run-1', question, bytes: photo, fileName: 'q3b.jpg'), isTrue);
    expect(fiveS.photoKept, isFalse);
    expect(outbox.pending, hasLength(1));
  });

  test('past the limit a photo is not kept: the person is told it was not saved', () async {
    final (api, _, _) = await makeApi(
        (request) => throw DioException.connectionError(requestOptions: request, reason: 'offline'));
    final outbox = Outbox(api);
    final ideas = IdeaProvider(api, outbox: outbox);
    const idea = Idea(id: 'idea-1', title: 'Shadow board');

    for (var i = 0; i < maxKeptPhotos; i++) {
      expect(await ideas.addBeforePhoto(idea, bytes: photo, fileName: 'p$i.jpg'), isTrue);
    }
    expect(outbox.keptPhotos, maxKeptPhotos);
    expect(await ideas.addBeforePhoto(idea, bytes: photo, fileName: 'one-too-many.jpg'), isFalse);
    expect(ideas.error, isA<DioException>());
    expect(outbox.keptPhotos, maxKeptPhotos);
  });

  test('a photo the server refuses is not kept: sending it again would be refused again', () async {
    final (api, _, _) = await makeApi(
        (request) => jsonReply({'success': false, 'errorCode': 'UNSUPPORTED_FILE_TYPE'}, status: 400));
    final outbox = Outbox(api);
    final fiveS = FiveSProvider(api, outbox: outbox);

    expect(await fiveS.addRedTagPhoto(const FiveSRedTag(id: 'tag-1', title: 'x'), bytes: photo, fileName: 'a.gif'),
        isFalse);
    expect(outbox.pending, isEmpty);
  });
}
