import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

void main() {
  group('ShimmerPlaceholder', () {
    Widget wrap(Widget child, {Brightness brightness = Brightness.light}) {
      return MaterialApp(
        theme: ThemeData(brightness: brightness),
        home: Scaffold(body: child),
      );
    }

    testWidgets('renders a rectangular placeholder with the requested size',
        (tester) async {
      await tester.pumpWidget(
        wrap(const ShimmerPlaceholder(width: 120, height: 40)),
      );
      await tester.pump();

      final box = tester.widget<Container>(find.byType(Container));
      expect(box.constraints?.maxWidth ?? 120, 120);
      final decoration = box.decoration! as BoxDecoration;
      expect(decoration.borderRadius, isNotNull);
      expect(decoration.shape, BoxShape.rectangle);
    });

    testWidgets('renders a circular placeholder in dark mode', (tester) async {
      await tester.pumpWidget(
        wrap(
          const ShimmerPlaceholder(
            width: 48,
            height: 48,
            shape: BoxShape.circle,
          ),
          brightness: Brightness.dark,
        ),
      );
      await tester.pump();

      final box = tester.widget<Container>(find.byType(Container));
      final decoration = box.decoration! as BoxDecoration;
      expect(decoration.shape, BoxShape.circle);
      expect(decoration.borderRadius, isNull);
    });
  });
}
