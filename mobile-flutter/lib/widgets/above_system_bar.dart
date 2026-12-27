import 'package:flutter/material.dart';

/// Keeps every screen above the phone's own bottom bar (gesture line or the
/// three buttons). New Android versions draw the app under that bar, and a
/// list given its own padding does not leave room for it: the last button of a
/// form lay half behind it. Around the whole app (main.dart), so no screen has
/// to remember.
class AboveSystemBar extends StatelessWidget {
  const AboveSystemBar({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => ColoredBox(
        color: Theme.of(context).scaffoldBackgroundColor,
        child: SafeArea(top: false, child: child),
      );
}
