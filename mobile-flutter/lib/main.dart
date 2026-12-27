import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:provider/provider.dart';

// Routes
import 'app_router.dart';
import 'theme.dart';
// Providers
import 'providers/auth_provider.dart';
import 'providers/theme_provider.dart';
import 'providers/task_provider.dart';
import 'providers/work_log_provider.dart';
import 'providers/five_s_provider.dart';
import 'providers/inbox_provider.dart';
import 'providers/idea_provider.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'utils/phase_one_strings.dart';
// Services
import 'services/api_service.dart';
import 'services/firebase_push_channel.dart';
import 'services/outbox.dart';
import 'services/push_registrar.dart';
import 'services/read_cache.dart';
import 'services/storage_service.dart';
import 'services/telemetry.dart';
import 'widgets/above_system_bar.dart';
import 'widgets/app_update_gate.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Set preferred orientations
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
    DeviceOrientation.portraitDown,
  ]);

  // Load local environment variables when available.
  try {
    await dotenv.load(fileName: '.env');
  } catch (_) {
    await dotenv.load(fileName: '.env.example');
  }

  // Initialize services
  await StorageService().init();
  await ApiService().initialize();
  Telemetry.instance
    ..start(ApiService())
    ..watchForErrors();

  // What was done offline before the app was closed is still to be sent.
  final outbox = Outbox(ApiService());
  await outbox.restore();
  outbox.start();

  // No pending font initialization required; fonts loaded when used.

  // Push to this phone: no channel (so nothing at all) unless the build carries Firebase settings.
  final push = PushRegistrar(ApiService(), FirebasePushChannel.fromBuild());

  runApp(ProductivityApp(outbox: outbox, readCache: ReadCache(), push: push));
}

class ProductivityApp extends StatelessWidget {
  const ProductivityApp(
      {super.key, required this.outbox, required this.readCache, this.push});

  final Outbox outbox;

  /// What the tabs last read, for when the phone is offline.
  final ReadCache readCache;

  /// This phone's push registration, handed to sign-in state (push_registrar.dart).
  final PushRegistrar? push;

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => ThemeProvider()),
        ChangeNotifierProvider(
            create: (_) =>
                AuthProvider(readCache: readCache, outbox: outbox, push: push)),
        ChangeNotifierProvider.value(value: outbox),
        ChangeNotifierProvider(
            create: (_) => TaskProvider(ApiService(), outbox: outbox, cache: readCache)),
        ChangeNotifierProvider(
            create: (_) => WorkLogProvider(ApiService(), outbox: outbox, cache: readCache)),
        ChangeNotifierProvider(create: (_) => InboxProvider(ApiService(), cache: readCache)),
        ChangeNotifierProvider(
            create: (_) => IdeaProvider(ApiService(), outbox: outbox, cache: readCache)),
        ChangeNotifierProvider(
            create: (_) => FiveSProvider(ApiService(), outbox: outbox, cache: readCache)),
      ],
      child: const _AppShell(),
    );
  }
}

/// The app under the providers. The router is made once here: made inside a
/// provider's builder, it was made again on every rebuild, which would send the
/// person back to the first screen each time the theme or language changed.
class _AppShell extends StatefulWidget {
  const _AppShell();

  @override
  State<_AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<_AppShell> {
  late final _router =
      AppRouter.createRouter(Provider.of<AuthProvider>(context, listen: false));

  @override
  Widget build(BuildContext context) {
    final themeMode = context.select((ThemeProvider theme) => theme.themeMode);
    // Selected, not watched: only a change of language rebuilds the app, not
    // every change of sign-in state.
    final locale = context.select((AuthProvider auth) => auth.locale);
    return MaterialApp.router(
      // What Android shows in the recent-apps list: the same name as
      // under the launcher icon (app_name in android/app/build.gradle).
      title: 'Бүтээмж',
      supportedLocales: const [Locale('en'), Locale('mn')],
      localizationsDelegates: const [
        MongolianMaterialDelegate(),
        MongolianCupertinoDelegate(),
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      debugShowCheckedModeBanner: false,
      theme: buildLightTheme(),
      darkTheme: buildDarkTheme(),
      themeMode: themeMode,
      // The signed-in person's language (AuthProvider.locale), else null for
      // the phone's own: the web likewise shows the app in theirs.
      locale: locale,
      routerConfig: _router,
      // The phone's text size is the reader's: somebody who enlarged
      // it needs it here too. Held at twice the default, where the
      // screens are checked, so a very large setting cannot push a
      // button off the screen.
      builder: (BuildContext context, Widget? child) {
        return MediaQuery(
          data: MediaQuery.of(context).copyWith(
              textScaler: MediaQuery.textScalerOf(context)
                  .clamp(maxScaleFactor: maxTextScale)),
          child: AboveSystemBar(
              child: AppUpdateGate(api: ApiService(), child: child!)),
        );
      },
    );
  }
}
