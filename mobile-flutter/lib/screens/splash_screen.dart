// Shown while the session is restored at start-up, in the phone's language
// (PhaseOneStrings 'loading'): it said "Loading..." in English to everybody.

import 'package:flutter/material.dart';

import '../utils/phase_one_strings.dart';

class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final strings = PhaseOneStrings(Localizations.localeOf(context));
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 12),
            Text(strings.text('loading')),
          ],
        ),
      ),
    );
  }
}
