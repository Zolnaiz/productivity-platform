// Error and usage reports (lib/services/telemetry.dart): only when the server asks, and never who or what was said.
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/services/telemetry.dart';

import 'support/fake_api.dart';

void main() {
  Future<(Telemetry, MockAdapter)> started({required bool wanted}) async {
    final (api, adapter, _) = await makeApi((request) => jsonReply(envelope(request.path == '/version'
        ? {'version': '1.0.0', 'telemetry': {'errors': wanted, 'usage': wanted}}
        : {'accepted': true})));
    return (Telemetry()..start(api), adapter);
  }

  Iterable<RequestOptions> reports(MockAdapter adapter) =>
      adapter.requests.where((request) => request.path.startsWith('/telemetry/'));

  Route<void> route(String? name) =>
      MaterialPageRoute<void>(settings: RouteSettings(name: name), builder: (_) => const SizedBox());

  test('sends nothing unless the server asks for it, nor before it is started', () async {
    await Telemetry().error(StateError('x'), StackTrace.current);
    final (telemetry, adapter) = await started(wanted: false);
    await telemetry.error(StateError('x'), StackTrace.current);
    telemetry.tab('ideas');
    await Future<void>.delayed(const Duration(milliseconds: 50));
    expect(reports(adapter), isEmpty);
  });

  test('reports an error once, by its class, place and screen, never its message', () async {
    final (telemetry, adapter) = await started(wanted: true);
    telemetry.didPush(route('notes'), null);
    final stack = StackTrace.current;
    await telemetry.error(StateError('bat@example.mn'), stack);
    await telemetry.error(StateError('bat@example.mn'), stack);
    await telemetry.error(DioException(requestOptions: RequestOptions()), stack);
    final errors = reports(adapter).where((request) => request.path == '/telemetry/errors').toList();
    expect(errors, hasLength(1));
    expect(errors.single.data, containsPair('type', 'StateError'));
    expect(errors.single.data, containsPair('screen', '/notes'));
    expect('${errors.single.data}', contains('telemetry_test.dart'));
    expect('${errors.single.data}', isNot(contains('bat@example.mn')));
  });

  test('counts tabs and named screens, not the sign-in page or a dialog', () async {
    final (telemetry, adapter) = await started(wanted: true);
    telemetry
      ..didPush(route('/login'), null)
      ..didPush(route('/dashboard'), null)
      ..tab('ideas')
      ..didPush(route('notes'), null)
      ..didPush(route(null), null);
    // Sent without being waited for: as long as a busy machine needs, then a moment for one too many.
    for (var tries = 0; reports(adapter).length < 3 && tries < 250; tries++) {
      await Future<void>.delayed(const Duration(milliseconds: 20));
    }
    await Future<void>.delayed(const Duration(milliseconds: 50));
    final screens = reports(adapter).toList();
    expect(screens.map((request) => request.data['screen']), ['/today', '/ideas', '/notes']);
    expect(screens.map((request) => request.data['visit']).toSet(), hasLength(1));
    expect(screens.first.data['visit'],
        matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')));
  });
}
