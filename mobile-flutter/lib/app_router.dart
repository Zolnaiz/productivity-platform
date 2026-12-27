// Routes of the mobile app (go_router): splash, login, home. Redirects to login while signed out.

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'providers/auth_provider.dart';
import 'screens/login_screen.dart';
import 'screens/splash_screen.dart';
import 'screens/home_screen.dart';
import 'services/telemetry.dart';
import 'services/zone_links.dart';

class AppRouter {
  static GoRouter createRouter(AuthProvider? authProvider) {
    return GoRouter(
      observers: [Telemetry.instance],
      routes: [
        GoRoute(
          path: '/',
          builder: (BuildContext context, GoRouterState state) =>
              const SplashScreen(),
        ),
        GoRoute(
          path: '/login',
          builder: (BuildContext context, GoRouterState state) =>
              const LoginScreen(),
        ),
        GoRoute(
          path: '/dashboard',
          builder: (BuildContext context, GoRouterState state) =>
              const HomeScreen(),
        ),
      ],
      refreshListenable: authProvider,
      redirect: (BuildContext context, GoRouterState state) {
        final location = state.uri.path;
        // Only while the saved session is read back; signing in stays on its
        // own screen so a refusal is said there.
        final isRestoring = authProvider?.isRestoring ?? true;
        final isLoggedIn = authProvider?.isAuthenticated ?? false;

        // A zone label's link (Android App Links): kept for the 5S tab, which
        // opens it once somebody is signed in; meanwhile the app goes where it
        // would have gone anyway.
        final zone = state.uri.pathSegments.firstOrNull == 'zone'
            ? zoneFromLabel(state.uri.toString())
            : null;
        if (zone != null) {
          pendingZoneLink.value = zone;
          if (isRestoring) return '/';
          return isLoggedIn ? '/dashboard' : '/login';
        }

        if (isRestoring) {
          return location == '/' ? null : '/';
        }

        if (location == '/') {
          return isLoggedIn ? '/dashboard' : '/login';
        }

        // If user is not logged in and trying to access protected routes
        if (!isLoggedIn && location != '/login') {
          return '/login';
        }

        // If user is logged in and trying to access login/register
        if (isLoggedIn && location == '/login') {
          return '/dashboard';
        }

        return null;
      },
    );
  }
}
