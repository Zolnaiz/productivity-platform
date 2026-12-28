import 'dart:convert';
import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:connectivity_plus/connectivity_plus.dart';

import '../app_version.dart';

part 'api_five_s.dart';
part 'api_people.dart';
part 'api_personal.dart';

/// No Productivity Platform API answered at an address someone typed in:
/// nothing there, something else there, or not an address at all.
class ServerUnreachable implements Exception {
  const ServerUnreachable();
}

/// Turns what someone types for a server into the API's base address.
///
/// `company.example.com`, `https://company.example.com/` and
/// `https://company.example.com/api` all become
/// `https://company.example.com/api`. A scheme that is typed is kept, so a
/// development backend at `http://10.0.2.2:3000` still works. Query and
/// fragment are dropped. Null when there is no host to go to.
String? normalizeServerAddress(String input) {
  var text = input.trim();
  if (text.isEmpty) return null;
  if (!text.contains('://')) text = 'https://$text';
  final uri = Uri.tryParse(text);
  if (uri == null ||
      uri.host.isEmpty ||
      (uri.scheme != 'https' && uri.scheme != 'http')) {
    return null;
  }
  var path = uri.path;
  while (path.endsWith('/')) {
    path = path.substring(0, path.length - 1);
  }
  if (!path.endsWith('/api')) path = '$path/api';
  return Uri(
    scheme: uri.scheme,
    host: uri.host,
    port: uri.hasPort ? uri.port : null,
    path: path,
  ).toString();
}

abstract interface class TokenStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class _SecureTokenStore implements TokenStore {
  const _SecureTokenStore();
  @override
  Future<String?> read(String key) =>
      const FlutterSecureStorage().read(key: key);
  @override
  Future<void> write(String key, String value) =>
      const FlutterSecureStorage().write(key: key, value: value);
  @override
  Future<void> delete(String key) =>
      const FlutterSecureStorage().delete(key: key);
}

/// `X-Expected`: the fields of a record as the phone saw them when a change was made, as JSON. The server
/// writes the change only if none of them has since moved to something else (P3-25).
Map<String, String> expectedHeader(Map<String, dynamic> expected) =>
    {'X-Expected': jsonEncode(expected)};

/// A kept change as it goes on the wire. A photo kept offline is stored as base64 under `_file` (outbox.dart
/// keptPhoto) and goes as the multipart upload it would have been; everything else is JSON as it was kept.
Object? keptBody(Map<String, dynamic>? data) {
  final file = data?['_file'];
  if (file is! Map) return data;
  return FormData.fromMap({
    for (final entry in data!.entries)
      if (entry.key != '_file') entry.key: entry.value,
    'file': MultipartFile.fromBytes(base64Decode(file['base64'] as String),
        filename: file['name'] as String? ?? 'photo.jpg'),
  });
}

class ApiService {
  static final ApiService _instance = ApiService._internal();
  factory ApiService() => _instance;

  ApiService.forTesting({required Dio client, required TokenStore tokenStore})
      : _instanceOverride = true,
        _tokenStore = tokenStore {
    _dio = client;
  }

  late Dio _dio;
  final TokenStore? _tokenStore;
  final bool _instanceOverride;
  TokenStore get _tokens => _tokenStore ?? const _SecureTokenStore();
  late SharedPreferences _prefs;
  final Connectivity _connectivity = Connectivity();
  Future<bool>? _refreshInFlight;

  /// Where the address chosen on the sign-in screen is kept between launches.
  static const _serverKey = 'server_url';

  /// The server this build was made for: `--dart-define=API_BASE_URL`, else
  /// `.env`, else the Android emulator's view of a backend on the computer.
  /// Used until someone picks another server on the sign-in screen.
  String get builtInBaseUrl =>
      const String.fromEnvironment('API_BASE_URL').isNotEmpty
          ? const String.fromEnvironment('API_BASE_URL')
          : dotenv.get('API_BASE_URL', fallback: 'http://10.0.2.2:3000/api');

  /// A fixed page that answers, as plain text, the API address the server has
  /// today: `--dart-define=SERVER_DIRECTORY_URL`, e.g. the organization's own
  /// site (https://mpo.mn/e-buteemj/?api). A quick tunnel gets a new address
  /// every time it restarts; with a directory, the app follows it by itself
  /// instead of everyone typing the new address in under Server > Change.
  static const _directoryUrl = String.fromEnvironment('SERVER_DIRECTORY_URL');

  /// The last address the directory gave, so the app knows the server in use
  /// came from it (and may follow it again) rather than from a person.
  static const _directoryServerKey = 'server_url_from_directory';

  /// The API every request goes to now, for the sign-in screen to show.
  String get serverAddress => _dio.options.baseUrl;

  /// Points the app at another organization's server.
  ///
  /// Each organization runs the platform on its own server, while the store
  /// has one app; and a server reached through a quick tunnel changes its
  /// address whenever the tunnel restarts. So the address is something the
  /// person can set, instead of one fixed into the build.
  ///
  /// The address is accepted only if a Productivity Platform API answers its
  /// `/health` with "ok". That check goes out on a bare client with no
  /// interceptors, so no token is ever sent to an address someone typed.
  /// Tokens and the stored user are dropped: a session belongs to the server
  /// that issued it. Returns the address as kept, or throws
  /// [ServerUnreachable].
  Future<String> useServer(String input) async {
    final address = normalizeServerAddress(input);
    if (address == null) throw const ServerUnreachable();

    final probe = Dio(BaseOptions(
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 10),
    ))
      ..httpClientAdapter = _dio.httpClientAdapter;
    try {
      final body = (await probe.get('$address/health')).data;
      // The API wraps every answer in {success, data}; /health's data is
      // {status: "ok", ...}.
      final health = body is Map ? (body['data'] ?? body) : null;
      if (health is! Map || health['status'] != 'ok') {
        throw const ServerUnreachable();
      }
    } on DioException {
      throw const ServerUnreachable();
    }

    _dio.options.baseUrl = address;
    _prefs = await SharedPreferences.getInstance();
    await _prefs.setString(_serverKey, address);
    // Picked by a person: the directory no longer moves this app.
    await _prefs.remove(_directoryServerKey);
    await _clearAuth();
    return address;
  }

  /// Asks the directory ([_directoryUrl]) for today's API address and moves
  /// there when it changed. Only while the server in use is the built-in one
  /// or one the directory gave before: an address a person picked stays.
  ///
  /// The directory is a web page anyone in its path could tamper with, so an
  /// address from it must be HTTPS (an http:// one is ignored; addresses set
  /// in the build or typed by a person may still be http for development),
  /// and a move to another host drops the session: tokens never go to a host
  /// they were not issued by. Any failure (no network, no directory, an
  /// address that does not answer /health) leaves things as they are, so this
  /// can never make the app worse than without it. [directoryUrl] is for tests.
  Future<void> followServerDirectory({
    Duration timeout = const Duration(seconds: 6),
    String directoryUrl = _directoryUrl,
  }) async {
    if (directoryUrl.isEmpty) return;
    final picked = _prefs.getString(_serverKey);
    final fromDirectory = _prefs.getString(_directoryServerKey);
    if (picked != null && picked != fromDirectory) return;

    final bare = Dio(BaseOptions(
      connectTimeout: timeout,
      receiveTimeout: timeout,
      responseType: ResponseType.plain,
    ))
      ..httpClientAdapter = _dio.httpClientAdapter;
    try {
      final answer = (await bare.get<String>(directoryUrl)).data?.trim() ?? '';
      final address = normalizeServerAddress(answer);
      if (address == null || address == _dio.options.baseUrl) return;
      if (Uri.parse(address).scheme != 'https') return;

      final health = (await bare.get<String>('$address/health')).data ?? '';
      if (!health.contains('"ok"')) return;

      final hostChanged =
          Uri.parse(address).host != Uri.parse(_dio.options.baseUrl).host;
      _dio.options.baseUrl = address;
      await _prefs.setString(_serverKey, address);
      await _prefs.setString(_directoryServerKey, address);
      if (hostChanged) await _clearAuth();
    } catch (_) {
      // Directory unreachable or garbled: keep the current server.
    }
  }

  /// Which versions of this app the server works with, or null when it does not say (offline, an older server).
  Future<AppRequirements?> appRequirements() async {
    try {
      final body = (await _dio.get('/version')).data;
      final app = body is Map ? body['app'] : null;
      return app is Map ? AppRequirements.fromJson(app) : null;
    } on DioException {
      return null;
    }
  }

  /// Which reports the server wants (telemetry.dart); neither from a server that does not say.
  Future<({bool errors, bool usage})> telemetryWants() async {
    final body = (await _dio.get('/version')).data;
    final wants = body is Map ? body['telemetry'] : null;
    return (errors: wants is Map && wants['errors'] == true, usage: wants is Map && wants['usage'] == true);
  }

  Future<void> sendTelemetry(String path, Map<String, Object> report) =>
      _dio.post<void>('/telemetry/$path', data: report);

  bool get isDebug => kDebugMode;

  ApiService._internal()
      : _instanceOverride = false,
        _tokenStore = null;

  Future<String?> _readToken(String key) => _tokens.read(key);
  Future<void> _writeToken(String key, String value) =>
      _tokens.write(key, value);
  Future<void> _deleteToken(String key) => _tokens.delete(key);

  Future<void> initialize({Dio? client}) async {
    _prefs = await SharedPreferences.getInstance();

    _dio = client ??
        Dio(BaseOptions(
          baseUrl: builtInBaseUrl,
          connectTimeout: const Duration(seconds: 30),
          receiveTimeout: const Duration(seconds: 30),
          sendTimeout: const Duration(seconds: 30),
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
        ));

    // A server picked on the sign-in screen wins over the built-in one.
    final chosenServer = _prefs.getString(_serverKey);
    if (chosenServer != null) _dio.options.baseUrl = chosenServer;

    // A tunnel that restarted has a new address; the directory knows it.
    if (client == null) await followServerDirectory();

    // Add request interceptor
    _dio.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) async {
        // Check internet connection. The plugin answers with every network
        // the phone is on; compared with a single value, as it was, the
        // check never matched and an offline request went out to fail.
        final connections = _instanceOverride
            ? const [ConnectivityResult.wifi]
            : await _connectivity.checkConnectivity();
        if (connections.every((result) => result == ConnectivityResult.none)) {
          return handler.reject(DioException(
            requestOptions: options,
            error: 'No internet connection',
            type: DioExceptionType.connectionError,
          ));
        }

        // Add authorization token
        final isPublicAuthCall = options.path.endsWith('/auth/login') ||
            options.path.endsWith('/auth/refresh');
        final token =
            isPublicAuthCall ? null : await _readToken('access_token');
        if (token != null) {
          options.headers['Authorization'] = 'Bearer $token';
        }

        // Add device info headers
        options.headers['X-Device-Id'] = await _getDeviceId();
        options.headers['X-App-Version'] = appVersion;
        options.headers['X-Platform'] = Platform.isAndroid
            ? 'android'
            : Platform.isIOS
                ? 'ios'
                : 'web';

        if (isDebug) {
          debugPrint('🌐 API Request: ${options.method} ${options.path}');
        }

        return handler.next(options);
      },
      onResponse: (response, handler) {
        if (isDebug) {
          debugPrint(
              '✅ API Response: ${response.statusCode} ${response.requestOptions.path}');
        }

        final responseData = response.data;
        if (responseData is Map<String, dynamic> &&
            responseData.containsKey('data') &&
            (responseData.containsKey('success') ||
                responseData.containsKey('statusCode'))) {
          response.data = responseData['data'];
        }

        return handler.next(response);
      },
      onError: (error, handler) async {
        if (isDebug) {
          debugPrint(
              '❌ API Error: ${error.response?.statusCode} ${error.requestOptions.path}');
          final responseBody = error.response?.data;
          final code = responseBody is Map ? responseBody['errorCode'] : null;
          if (code is String) debugPrint('API error code: $code');
        }

        // Handle 401 Unauthorized (Token expired)
        if (error.response?.statusCode == 401) {
          if (error.requestOptions.extra['retriedAfterRefresh'] == true) {
            // A refreshed credential that the server still rejects cannot
            // recover this session; retaining it would replay the same 401.
            await _clearAuth();
            return handler.next(error);
          }
          if (error.requestOptions.path.endsWith('/auth/login') ||
              error.requestOptions.path.endsWith('/auth/refresh')) {
            return handler.next(error);
          }
          final bool refreshed;
          try {
            refreshed = await _refreshToken();
          } on DioException catch (unanswered) {
            // Restarting or out of reach: the caller hears that, not "signed out".
            return handler.next(unanswered);
          }
          if (refreshed) {
            // Retry the original request
            final options = error.requestOptions;
            options.extra['retriedAfterRefresh'] = true;
            final token = await _readToken('access_token');
            options.headers['Authorization'] = 'Bearer $token';

            if (isDebug) {
              debugPrint('🔄 Retrying request with new token');
            }

            try {
              final response = await _dio.fetch(options);
              return handler.resolve(response);
            } catch (retryError) {
              if (retryError is DioException) {
                return handler.next(retryError);
              }
              return handler.reject(
                DioException(
                  requestOptions: options,
                  error: retryError,
                ),
              );
            }
          } else {
            // Clear auth data if refresh fails
            await _clearAuth();
          }
        }

        return handler.next(error);
      },
    ));

    // Auth responses contain tokens and user data, so debug traces keep only
    // request metadata rather than recording credentials or personal details.
    if (isDebug) {
      _dio.interceptors.add(LogInterceptor(
        request: true,
        requestHeader: false,
        requestBody: false,
        responseHeader: false,
        responseBody: false,
        error: true,
        logPrint: (object) => debugPrint(object.toString()),
      ));
    }
  }

  Future<String> _getDeviceId() async {
    String? deviceId = await _readToken('device_id');
    if (deviceId == null) {
      deviceId = 'device_${DateTime.now().millisecondsSinceEpoch}';
      await _writeToken('device_id', deviceId);
    }
    return deviceId;
  }

  Future<bool> _refreshToken() async {
    final ongoingRefresh = _refreshInFlight;
    if (ongoingRefresh != null) return ongoingRefresh;

    final refresh = _performRefresh();
    _refreshInFlight = refresh;
    try {
      return await refresh;
    } finally {
      if (identical(_refreshInFlight, refresh)) _refreshInFlight = null;
    }
  }

  Future<bool> _performRefresh() async {
    try {
      final refreshToken = await _readToken('refresh_token');
      if (refreshToken == null) {
        if (isDebug) debugPrint('❌ No refresh token available');
        return false;
      }

      if (isDebug) debugPrint('🔄 Refreshing access token');

      final response = await _dio.post('/auth/refresh',
          data: {
            'refreshToken': refreshToken,
          },
          options: Options(headers: {'Authorization': null}));

      final newAccessToken = response.data['access_token'];
      final newRefreshToken = response.data['refresh_token'];

      await _writeToken('access_token', newAccessToken as String);

      if (newRefreshToken != null) {
        await _writeToken('refresh_token', newRefreshToken as String);
      }

      if (isDebug) debugPrint('✅ Token refreshed successfully');
      return true;
    } on DioException catch (e) {
      if (isDebug) debugPrint('❌ Token refresh failed: $e');
      if (!_isSessionOver(e)) rethrow;
      return false;
    } catch (e) {
      if (isDebug) debugPrint('❌ Token refresh failed: $e');
      return false;
    }
  }

  /// Whether the server refused the session itself. A dropped connection, a
  /// restart or "too many requests" is waited out; the web does the same (isSessionOver).
  static bool _isSessionOver(DioException error) {
    final status = error.response?.statusCode;
    return status != null &&
        status >= 400 &&
        status < 500 &&
        !const {408, 425, 429}.contains(status);
  }

  Future<void> _clearAuth() async {
    await _deleteToken('access_token');
    await _deleteToken('refresh_token');
    await _prefs.remove('user');

    if (isDebug) debugPrint('🧹 Auth data cleared');
  }

  // ========== AUTH METHODS ==========

  Future<Map<String, dynamic>> login(String email, String password) async {
    try {
      final response = await _dio.post('/auth/login', data: {
        'email': email,
        'password': password,
      });

      final data = response.data;

      await _writeToken('access_token', data['access_token'] as String);

      await _writeToken('refresh_token', data['refresh_token'] as String);

      await _prefs.setString('user', json.encode(data['user']));

      if (isDebug) {
        debugPrint('✅ Login successful');
      }

      return data;
    } catch (e) {
      if (isDebug) debugPrint('❌ Login failed: $e');
      rethrow;
    }
  }

  /// Creates a task (backend operations.controller.ts POST /tasks): `{title, dueDate?, assigneeId?, description?}`.
  /// Who may give work to whom is the server's to decide; a refusal comes back as a DioException.
  Future<Map<String, dynamic>> createTask(Map<String, dynamic> task) async {
    final response = await _dio.post('/tasks', data: task);
    final data = response.data;
    return data is Map ? data.cast<String, dynamic>() : <String, dynamic>{};
  }

  Future<List<Map<String, dynamic>>> getTasks() async {
    final response = await _dio.get('/tasks');
    return (response.data as List).cast<Map<String, dynamic>>();
  }

  Future<List<Map<String, dynamic>>> getProjects() async {
    final response = await _dio.get('/projects');
    return (response.data as List).cast<Map<String, dynamic>>();
  }

  /// [expected]: the fields as the phone last saw them; the server refuses with EDIT_CONFLICT if somebody else has
  /// changed them to something else since (see [expectedHeader]).
  Future<Map<String, dynamic>> updateTask(
      String id, Map<String, dynamic> changes,
      {Map<String, dynamic>? expected}) async {
    final response =
        await _dio.patch('/tasks/$id', data: changes, options: _seen(expected));
    return (response.data as Map).cast<String, dynamic>();
  }

  /// The signed-in person's work logs. The server sends an employee only
  /// their own.
  Future<List<Map<String, dynamic>>> getWorkLogs() async {
    final response = await _dio.get('/work-logs');
    return (response.data as List).cast<Map<String, dynamic>>();
  }

  /// The header that has the server write a POST once, however many times
  /// it arrives (the server's IdempotencyInterceptor). Every write the outbox
  /// can keep sends one from its first try, so the copy sent after a lost
  /// answer is recognised as the same write.
  static Options? _once(String? idempotencyKey) => idempotencyKey == null
      ? null
      : Options(headers: {'Idempotency-Key': idempotencyKey});

  /// The header that says what a change was made from (backend shared/concurrency/expected.ts).
  static Options? _seen(Map<String, dynamic>? expected) =>
      expected == null ? null : Options(headers: expectedHeader(expected));

  /// Records a day's work and the time it took, as one act: the server saves
  /// the note and its clock entry together, so the hours are counted once.
  Future<Map<String, dynamic>> createDailyWorkLog(Map<String, dynamic> entry,
      {String? idempotencyKey}) async {
    final response = await _dio.post('/work-logs/daily',
        data: entry, options: _once(idempotencyKey));
    return (response.data as Map).cast<String, dynamic>();
  }

  Future<void> logout() async {
    try {
      await _dio.post('/auth/logout');
    } catch (e) {
      if (isDebug) debugPrint('⚠️ Logout API call failed: $e');
    } finally {
      await _clearAuth();
      if (isDebug) debugPrint('✅ User logged out');
    }
  }

  /// Edits the signed-in person's own name, phone and language.
  Future<void> updateProfile(
      {String? firstName,
      String? lastName,
      String? phone,
      String? language}) async {
    await _dio.patch('/users/profile/me', data: {
      if (firstName != null) 'firstName': firstName,
      if (lastName != null) 'lastName': lastName,
      if (phone != null) 'phone': phone,
      if (language != null) 'language': language,
    });
    await getCurrentUser();
  }

  /// Changes the password. The server ends every other session and answers
  /// this one with new tokens, which are kept so the phone stays signed in.
  Future<void> changePassword(
      String currentPassword, String newPassword) async {
    final response = await _dio.post('/auth/change-password', data: {
      'currentPassword': currentPassword,
      'newPassword': newPassword,
    });
    await _adoptSession(response.data);
  }

  /// Signs the person out on every other device, for a lost phone or a computer left signed in.
  Future<void> logoutOthers() async {
    final response = await _dio.post('/auth/logout-others');
    await _adoptSession(response.data);
  }

  /// Goes on with the session the server answered with: it has just ended every other, this phone's old one too.
  Future<void> _adoptSession(Object? data) async {
    if (data is Map && data['access_token'] is String) {
      await _writeToken('access_token', data['access_token'] as String);
      if (data['refresh_token'] is String) {
        await _writeToken('refresh_token', data['refresh_token'] as String);
      }
    }
  }

  Future<Map<String, dynamic>> getCurrentUser() async {
    try {
      final response = await _dio.get('/auth/me');
      await _prefs.setString('user', json.encode(response.data));
      return response.data;
    } catch (e) {
      if (isDebug) debugPrint('❌ Failed to get current user: $e');
      rethrow;
    }
  }

  List<Map<String, dynamic>> _lines(dynamic data) => ((data as List?) ?? [])
      .cast<Map>()
      .map((line) => line.cast<String, dynamic>())
      .toList();

  /// Sends a change kept on the phone while it was offline, as it was made.
  Future<dynamic> send(String method, String path, Map<String, dynamic>? data,
      {String? idempotencyKey, Map<String, dynamic>? expected}) async {
    final response = await _dio.request(path,
        data: keptBody(data),
        options: Options(method: method, headers: {
          if (idempotencyKey != null) 'Idempotency-Key': idempotencyKey,
          if (expected != null) ...expectedHeader(expected),
        }));
    return response.data;
  }

  Future<List<dynamic>> getNotifications() async {
    try {
      final response = await _dio.get('/notifications');
      return response.data;
    } catch (e) {
      if (isDebug) debugPrint('❌ Failed to get notifications: $e');
      rethrow;
    }
  }

  Future<void> markNotificationAsRead(String id) async {
    try {
      await _dio.patch('/notifications/$id/read');
    } catch (e) {
      if (isDebug) debugPrint('❌ Failed to mark notification as read: $e');
      rethrow;
    }
  }

  Future<void> markAllNotificationsRead() async {
    try {
      await _dio.patch('/notifications/read-all');
    } catch (e) {
      if (isDebug) debugPrint('❌ Failed to mark notifications as read: $e');
      rethrow;
    }
  }
}

/// What the server asks of this app (GET /version, `app`); see widgets/app_update_gate.dart.
class AppRequirements {
  const AppRequirements({this.minimum, this.latest, this.downloadPage});

  final String? minimum;
  final String? latest;

  /// Where to get the update. HTTPS only: it ends in installing something.
  final Uri? downloadPage;

  factory AppRequirements.fromJson(Map<dynamic, dynamic> json) {
    final page = Uri.tryParse('${json['downloadUrl'] ?? ''}');
    return AppRequirements(
      minimum: json['minimum'] as String?,
      latest: json['latest'] as String?,
      downloadPage: page != null && page.isScheme('https') ? page : null,
    );
  }
}
