import 'package:flutter/material.dart';

import '../theme.dart';

/// The product's sign: a thing in its place, marked with tape as on a 5S
/// floor. The web app draws the same one (components/common/BrandMark.tsx).
/// Decoration: the name beside it says what it is.
class BrandMark extends StatelessWidget {
  const BrandMark({super.key, this.size = 48});
  final double size;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: CustomPaint(
            size: Size.square(size),
            painter: _BrandPainter(Theme.of(context).colorScheme.onSurface)),
      );
}

class _BrandPainter extends CustomPainter {
  const _BrandPainter(this.ink);
  final Color ink;

  @override
  void paint(Canvas canvas, Size size) {
    // Drawn on a 28 x 28 grid.
    canvas.scale(size.width / 28);
    final tape = Paint()
      ..color = tapeYellow
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3;
    canvas.drawPath(
        Path()
          ..moveTo(2, 9)..lineTo(2, 2)..lineTo(9, 2)
          ..moveTo(19, 2)..lineTo(26, 2)..lineTo(26, 9)
          ..moveTo(26, 19)..lineTo(26, 26)..lineTo(19, 26)
          ..moveTo(9, 26)..lineTo(2, 26)..lineTo(2, 19),
        tape);
    canvas.drawRRect(
        RRect.fromRectAndRadius(
            const Rect.fromLTWH(8, 8, 12, 12), const Radius.circular(1.5)),
        Paint()..color = ink);
  }

  @override
  bool shouldRepaint(_BrandPainter old) => old.ink != ink;
}
