// Tests for P3-25 on the phone: a change made from what the phone saw says so (X-Expected), kept or sent at once,
// and a clash with somebody else's newer change (EDIT_CONFLICT) is told apart from an ordinary refusal.

import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/models/task_model.dart';
import 'package:productivity_mobile/providers/task_provider.dart';
import 'package:productivity_mobile/services/outbox.dart';
import 'package:productivity_mobile/utils/phase_one_strings.dart';
import 'package:flutter/widgets.dart';

import 'support/fake_api.dart';

const task = Task(id: 't1', title: 'Label the racks', status: 'todo', assigneeId: 'u1');

void main() {
  test('a status change says which status it was made from, sent at once or kept and sent later', () async {
    var online = false;
    final (api, adapter, _) = await makeApi((request) {
      if (!online) throw DioException.connectionError(requestOptions: request, reason: 'offline');
      return jsonReply(envelope({'id': 't1', 'title': 'Label the racks', 'status': 'done'}));
    });
    final outbox = Outbox(api);
    final tasks = TaskProvider(api, outbox: outbox)..tasks = [task];

    await tasks.changeStatus(task, 'done');
    expect(jsonDecode(adapter.requests.single.headers['X-Expected'] as String), {'status': 'todo'});
    final kept = outbox.pending.single;
    expect(kept.expected, {'status': 'todo'});
    // Kept across a restart of the app, as the change itself is.
    expect(PendingWrite.fromJson(jsonDecode(jsonEncode(kept.toJson()))).expected, {'status': 'todo'});

    online = true;
    expect(await outbox.flush(), 1);
    expect(jsonDecode(adapter.requests.last.headers['X-Expected'] as String), {'status': 'todo'});
  });

  test('a kept change that clashes is counted as a clash, and the message says to look again', () async {
    final (api, _, _) = await makeApi(
        (request) => jsonReply({'success': false, 'errorCode': 'EDIT_CONFLICT'}, status: 409));
    final outbox = Outbox(api);
    await outbox.keep(
        method: 'PATCH', path: '/tasks/t1', kind: 'task', data: {'status': 'done'}, expected: {'status': 'todo'});
    await outbox.keep(method: 'PATCH', path: '/tasks/t2', kind: 'task', data: {'status': 'done'});

    expect(await outbox.flush(), 0);
    expect(outbox.pending, isEmpty);
    expect(outbox.refused, 2);
    expect(outbox.conflicts, 2);

    final en = const PhaseOneStrings(Locale('en'));
    expect(en.keptRefused(2, conflicts: 1), contains('changed by somebody else'));
    expect(en.keptRefused(2), isNot(contains('somebody else')));
    expect(const PhaseOneStrings(Locale('mn')).keptRefused(1, conflicts: 1), contains('өөр хүн'));

    outbox.acknowledgeRefused();
    expect(outbox.conflicts, 0);
  });

  test('a live change that clashes puts the status back, reads the list again and keeps the message', () async {
    var reads = 0;
    final (api, _, _) = await makeApi((request) {
      if (request.method == 'GET') {
        reads++;
        return jsonReply(envelope([
          {'id': 't1', 'title': 'Label the racks', 'status': 'in_progress', 'assigneeId': 'u1'},
        ]));
      }
      return jsonReply({'success': false, 'errorCode': 'EDIT_CONFLICT'}, status: 409);
    });
    final tasks = TaskProvider(api);
    await tasks.load(assigneeId: 'u1');
    tasks.tasks = [task]; // what the screen showed before a manager moved it on

    await tasks.changeStatus(task, 'done');
    expect(reads, 2);
    expect(tasks.tasks.single.status, 'in_progress');
    expect(errorCodeOf(tasks.error! as DioException), 'EDIT_CONFLICT');
    expect(const PhaseOneStrings(Locale('en')).error(tasks.error!), contains('Somebody else changed this'));
  });
}
