// Push to this phone (PLAN_V2 §2; server side in backend operations/push.service.ts).
//
// The server sends each new notification to the phones its person signed in
// on, through Firebase Cloud Messaging. This file is the phone's half, kept
// apart from Firebase itself: [PushChannel] is what a push library has to do
// (start, give a token, report a new token, hand over messages) and
// [PushRegistrar] is what the app does with it: ask the server whether push is
// switched on at all, only then ask the person for permission, tell the server
// this phone's token, and forget it on signing out. Tests give it a fake
// channel; the app gives it firebase_push_channel.dart, or nothing when the
// build carries no Firebase settings, and then push simply stays off.

import 'dart:async';

import 'package:flutter/foundation.dart';

import 'api_service.dart';

/// One push as the app sees it: the words, and where in the app it points.
class PushNotice {
  const PushNotice({required this.title, this.body, this.link, this.id});

  final String title;
  final String? body;

  /// A path in the web app's terms (/tasks, /requests ...); the inbox when absent.
  final String? link;

  /// The notification's id on the server, so a tap can mark it read.
  final String? id;

  /// From FCM's notification and data parts (push.ts pushMessage on the server).
  factory PushNotice.from(
      {String? title, String? body, Map<String, dynamic> data = const {}}) {
    return PushNotice(
      title: title ?? '',
      body: body,
      link: data['link'] is String ? data['link'] as String : null,
      id: data['notificationId'] is String ? data['notificationId'] as String : null,
    );
  }
}

/// What a push library has to offer; firebase_push_channel.dart is the real one.
abstract class PushChannel {
  /// Starts the library and asks the person for permission; false when they refuse.
  Future<bool> start();

  /// This app's address on this phone, or null when there is none yet.
  Future<String?> token();

  /// A new address, when the library replaces the old one.
  Stream<String> get tokenChanges;

  /// Pushes that arrive while the app is on screen (the system shows none then).
  Stream<PushNotice> get arrivals;

  /// Pushes the person tapped while the app was in the background.
  Stream<PushNotice> get taps;

  /// The push the person tapped to open the app from closed, if any.
  Future<PushNotice?> launchedBy();

  /// android, ios or web (push.ts PLATFORMS on the server).
  String get platform;
}

/// Connects [PushChannel] to the server; one per app, provided in main.dart.
class PushRegistrar {
  PushRegistrar(this._api, this._channel);

  final ApiService _api;

  /// Null when this build has no Firebase settings: then every call does nothing.
  final PushChannel? _channel;

  String? _token;
  StreamSubscription<String>? _tokenChanges;

  /// The token the server was last told of, for tests and for signing out.
  String? get token => _token;

  /// After signing in (or a session read back): registers this phone when the
  /// server sends pushes. Never throws: without push the inbox still works.
  Future<bool> signedIn() async {
    final channel = _channel;
    if (channel == null) return false;
    try {
      if (!await _api.pushEnabled()) return false;
      if (!await channel.start()) return false;
      final token = await channel.token();
      if (token == null || token.isEmpty) return false;
      await _register(token);
      _tokenChanges ??= channel.tokenChanges.listen((next) {
        _register(next).catchError((Object _) {});
      });
      return true;
    } catch (error) {
      if (kDebugMode) debugPrint('Push not registered: $error');
      return false;
    }
  }

  Future<void> _register(String token) async {
    await _api.registerPushDevice(token, _channel!.platform);
    _token = token;
  }

  /// Before signing out, while the session still holds: the server forgets
  /// this phone, so the next person signed in on it does not get these pushes.
  Future<void> signingOut() async {
    final token = _token;
    await _tokenChanges?.cancel();
    _tokenChanges = null;
    _token = null;
    if (token == null) return;
    try {
      await _api.forgetPushDevice(token);
    } catch (_) {
      // Signed out offline: the server moves the token to whoever signs in next.
    }
  }

  /// Pushes while on screen; empty without a channel.
  Stream<PushNotice> get arrivals => _channel?.arrivals ?? const Stream.empty();

  /// Pushes tapped from the background; empty without a channel.
  Stream<PushNotice> get taps => _channel?.taps ?? const Stream.empty();

  /// The push that opened the app, read once by the home screen.
  Future<PushNotice?> launchedBy() async {
    try {
      return await _channel?.launchedBy();
    } catch (_) {
      return null;
    }
  }
}
