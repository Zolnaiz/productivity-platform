// The real push library behind push_registrar.dart's PushChannel: Firebase
// Cloud Messaging, started from settings given at build time, so no
// google-services.json is kept in the repository:
//
//   flutter build apk --flavor production \
//     --dart-define=FIREBASE_API_KEY=... --dart-define=FIREBASE_APP_ID=... \
//     --dart-define=FIREBASE_SENDER_ID=... --dart-define=FIREBASE_PROJECT_ID=...
//
// A build without them gets no channel ([FirebasePushChannel.fromBuild]
// returns null) and push stays off; the server needs its own service account
// (backend .env.example, FCM_*) to send anything.

import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import 'push_registrar.dart';

class FirebasePushChannel implements PushChannel {
  FirebasePushChannel._(this._options);

  final FirebaseOptions _options;

  static const _apiKey = String.fromEnvironment('FIREBASE_API_KEY');
  static const _appId = String.fromEnvironment('FIREBASE_APP_ID');
  static const _senderId = String.fromEnvironment('FIREBASE_SENDER_ID');
  static const _projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');

  /// The channel when this build carries all four settings, else null.
  static FirebasePushChannel? fromBuild() {
    if ([_apiKey, _appId, _senderId, _projectId].any((value) => value.isEmpty)) {
      return null;
    }
    return FirebasePushChannel._(const FirebaseOptions(
      apiKey: _apiKey,
      appId: _appId,
      messagingSenderId: _senderId,
      projectId: _projectId,
    ));
  }

  FirebaseMessaging get _messaging => FirebaseMessaging.instance;

  static PushNotice _notice(RemoteMessage message) => PushNotice.from(
        title: message.notification?.title,
        body: message.notification?.body,
        data: message.data,
      );

  @override
  Future<bool> start() async {
    if (Firebase.apps.isEmpty) await Firebase.initializeApp(options: _options);
    // On Android 13 and later this is the system's notification permission.
    final settings = await _messaging.requestPermission();
    return settings.authorizationStatus == AuthorizationStatus.authorized ||
        settings.authorizationStatus == AuthorizationStatus.provisional;
  }

  // The registration token is what the server's FCM HTTP v1 send addresses
  // (message.token, backend push.service.ts). firebase_messaging 17 marks it
  // deprecated in favour of register()/onRegistered, which hand over an
  // installation id for a newer direct-send path the server does not use;
  // these keep working until both ends move together.
  @override
  // ignore: deprecated_member_use
  Future<String?> token() => _messaging.getToken();

  @override
  // ignore: deprecated_member_use
  Stream<String> get tokenChanges => _messaging.onTokenRefresh;

  @override
  Stream<PushNotice> get arrivals => FirebaseMessaging.onMessage.map(_notice);

  @override
  Stream<PushNotice> get taps => FirebaseMessaging.onMessageOpenedApp.map(_notice);

  @override
  Future<PushNotice?> launchedBy() async {
    if (Firebase.apps.isEmpty) return null;
    final message = await _messaging.getInitialMessage();
    return message == null ? null : _notice(message);
  }

  @override
  String get platform => switch (defaultTargetPlatform) {
        TargetPlatform.iOS => 'ios',
        _ => kIsWeb ? 'web' : 'android',
      };
}
