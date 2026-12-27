// Widget test: the last button of a scrolled form ends above the phone's bottom bar.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:productivity_mobile/widgets/above_system_bar.dart';

void main() {
  testWidgets('a list with its own padding ends above the system bar',
      (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(360, 640);
    tester.view.padding = const FakeViewPadding(bottom: 48);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      builder: (context, child) => AboveSystemBar(child: child!),
      home: Scaffold(
        body: ListView(padding: const EdgeInsets.all(16), children: [
          const SizedBox(height: 900),
          FilledButton(onPressed: () {}, child: const Text('Save')),
        ]),
      ),
    ));
    await tester.drag(find.byType(ListView), const Offset(0, -2000));
    await tester.pumpAndSettle();
    expect(tester.getBottomLeft(find.byType(FilledButton)).dy,
        lessThanOrEqualTo(640 - 48));
  });
}
