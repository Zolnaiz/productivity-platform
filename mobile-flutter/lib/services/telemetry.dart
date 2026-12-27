// Tells the organization's own server that the app broke or a screen was opened (backend shared/telemetry), which
// passes it on to Sentry and PostHog if the operator set them up. The phone never talks to those services, and what is
// sent names no person: an error's class and place in the code, a screen's name, and an id made anew on each start.
// Nothing is sent until the server says it wants it (GET /version). Started in main.dart.
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';

import '../app_version.dart';
import 'api_service.dart';

/// Errors reported per start at most, each once: a screen that fails on every frame is one trouble.
const _maxErrors = 10;

/// The route to a screen, named after its class for the counts: MyRequestsScreen is "my-requests".
MaterialPageRoute<T> screenRoute<T>(Widget screen) => MaterialPageRoute<T>(
      settings: RouteSettings(
          name: '${screen.runtimeType}'
              .replaceFirst(RegExp(r'Screen$'), '')
              .replaceAllMapped(RegExp('(?<=[a-z0-9])[A-Z]'), (match) => '-${match[0]}')
              .toLowerCase()),
      builder: (_) => screen,
    );

class Telemetry extends NavigatorObserver {
  /// The app's own. Does nothing until [start], so a screen tested alone sends nothing.
  static final instance = Telemetry();

  ApiService? _api;
  Future<({bool errors, bool usage})>? _wants;
  final _visit = _randomUuid();
  final _reported = <String>{};
  String _tab = 'today';
  String _screen = 'start';

  void start(ApiService api) {
    _api = api;
    _wants = null;
  }

  /// Hears what nothing in the app caught. The usual handling (the log) goes on as before.
  void watchForErrors() {
    final present = FlutterError.onError;
    FlutterError.onError = (details) {
      present?.call(details);
      error(details.exception, details.stack);
    };
    WidgetsBinding.instance.platformDispatcher.onError = (exception, stack) {
      error(exception, stack);
      return false;
    };
  }

  /// A request that failed is left out: the server reports its own failures, and being offline is not one.
  Future<void> error(Object exception, StackTrace? stack) async {
    if (exception is DioException) return;
    final type = exception.runtimeType.toString().replaceAll(RegExp(r'[^\w.$<>]'), '');
    final frames = '${stack ?? ''}'.split('\n').where((line) => line.startsWith('#')).take(50).join('\n');
    if (_reported.length >= _maxErrors || !_reported.add('$type\n$frames')) return;
    await _send('errors', (wants) => wants.errors, {
      'type': type.isEmpty ? 'Error' : type.substring(0, min(80, type.length)),
      'stack': frames.substring(0, min(10000, frames.length)),
      'screen': '/$_screen',
    });
  }

  /// A tab of the home screen, which is no route of its own.
  void tab(String name) {
    _tab = name;
    _opened(name);
  }

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) {
    final name = _nameOf(route);
    if (name != null) _opened(name);
  }

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) {
    if (previousRoute != null) _screen = _nameOf(previousRoute) ?? _screen;
  }

  /// The routes named in the code; the router's own (app_router.dart) start with a slash.
  String? _nameOf(Route<dynamic> route) {
    final name = route.settings.name;
    if (name == null || name == '/') return null;
    return name == '/dashboard' ? _tab : name.replaceFirst('/', '');
  }

  void _opened(String name) {
    _screen = name;
    // Counted for people signed in only, which the sign-in screen is not.
    if (name != 'login') _send('screens', (wants) => wants.usage, {'screen': '/$name', 'visit': _visit});
  }

  Future<void> _send(String path, bool Function(({bool errors, bool usage})) wanted, Map<String, Object> body) async {
    final api = _api;
    if (api == null) return;
    try {
      final wants = await (_wants ??= api.telemetryWants());
      if (wanted(wants)) await api.sendTelemetry(path, {'platform': 'phone', 'version': appVersion, ...body});
    } catch (_) {
      // Offline or refused: a report is not worth a second try, and the next one asks again.
      _wants = null;
    }
  }
}

String _randomUuid() {
  final random = Random.secure();
  return '10000000-1000-4000-8000-100000000000'.replaceAllMapped(RegExp('[018]'), (match) {
    final digit = int.parse(match[0]!);
    return (digit ^ (random.nextInt(16) & (15 >> (digit ~/ 4)))).toRadixString(16);
  });
}
