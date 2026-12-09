// PushRegistrar against a fake push library and a fake server: it stays
// silent when the server has push off, registers the token (and a new one),
// forgets it on signing out, and does nothing at all without a channel.

import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/services/push_registrar.dart';

import 'support/fake_api.dart';

class FakeChannel implements PushChannel {
  FakeChannel({this.allowed = true});
  final bool allowed;
  int starts = 0;
  final _tokens = StreamController<String>.broadcast();

  @override
  Future<bool> start() async {
    starts++;
    return allowed;
  }

  @override
  Future<String?> token() async => 'phone-token-1';
  @override
  Stream<String> get tokenChanges => _tokens.stream;
  void newToken(String token) => _tokens.add(token);

  @override
  Stream<PushNotice> get arrivals => const Stream.empty();
  @override
  Stream<PushNotice> get taps => const Stream.empty();
  @override
  Future<PushNotice?> launchedBy() async => null;
  @override
  String get platform => 'android';
}

void main() {
  Future<(PushRegistrar, MockAdapter, FakeChannel)> setUp(
      {required bool enabled, bool allowed = true}) async {
    final (api, adapter, _) = await makeApi((request) {
      if (request.path == '/notifications/push-status') {
        return jsonReply(envelope({'enabled': enabled}));
      }
      return jsonReply(envelope({'registered': true}));
    });
    final channel = FakeChannel(allowed: allowed);
    return (PushRegistrar(api, channel), adapter, channel);
  }

  List<String> posted(MockAdapter adapter) => adapter.requests
      .where((r) => r.method == 'POST')
      .map((r) => '${r.path} ${jsonEncode(r.data)}')
      .toList();

  test('does not ask for permission when the server has push off', () async {
    final (push, adapter, channel) = await setUp(enabled: false);
    expect(await push.signedIn(), isFalse);
    expect(channel.starts, 0);
    expect(posted(adapter), isEmpty);
  });

  test('registers the token and a new one, and forgets it on signing out', () async {
    final (push, adapter, channel) = await setUp(enabled: true);
    expect(await push.signedIn(), isTrue);
    expect(posted(adapter), [
      '/notifications/push-devices {"token":"phone-token-1","platform":"android"}'
    ]);

    channel.newToken('phone-token-2');
    // The new token goes to the server in the background; wait for its reply.
    for (var i = 0; i < 100 && push.token != 'phone-token-2'; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 20));
    }
    expect(push.token, 'phone-token-2');

    await push.signingOut();
    expect(posted(adapter).last,
        '/notifications/push-devices/forget {"token":"phone-token-2"}');
    expect(push.token, isNull);
  });

  test('stays unregistered when the person refuses permission', () async {
    final (push, adapter, _) = await setUp(enabled: true, allowed: false);
    expect(await push.signedIn(), isFalse);
    expect(posted(adapter), isEmpty);
  });

  test('without a channel (no Firebase settings) nothing is asked or sent', () async {
    final (api, adapter, _) = await makeApi((_) => jsonReply(envelope({})));
    final push = PushRegistrar(api, null);
    expect(await push.signedIn(), isFalse);
    await push.signingOut();
    expect(adapter.requests, isEmpty);
  });
}
