import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/widgets/loading_overlay.dart';

Widget wrapOverlay(
  Widget child, {
  bool isLoading = true,
  String? message,
  bool opaque = false,
  VoidCallback? onBarrierTap,
}) =>
    MaterialApp(
      home: Scaffold(
        body: LoadingOverlay(
          isLoading: isLoading,
          message: message,
          opaque: opaque,
          onBarrierTap: onBarrierTap,
          child: child,
        ),
      ),
    );

void main() {
  testWidgets('shows the child without a spinner when not loading',
      (tester) async {
    await tester.pumpWidget(wrapOverlay(
      const Text('content'),
      isLoading: false,
    ));
    expect(find.text('content'), findsOneWidget);
    // The overlay widget tree stays built (faded out by AnimatedOpacity),
    // but while idle it must be hidden from screen readers.
    expect(find.bySemanticsLabel('Loading'), findsNothing);
  });

  testWidgets('shows the spinner and message while loading', (tester) async {
    await tester.pumpWidget(wrapOverlay(
      const Text('content'),
      message: 'Signing out…',
    ));
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.text('Signing out…'), findsOneWidget);
  });

  testWidgets('barrier tap invokes the handler while loading',
      (tester) async {
    var taps = 0;
    await tester.pumpWidget(wrapOverlay(
      const Text('content'),
      onBarrierTap: () => taps++,
    ));
    await tester.tapAt(tester.getCenter(find.byType(LoadingOverlay)));
    await tester.pump();
    expect(taps, 1);
  });

  testWidgets('barrier taps are ignored when not loading', (tester) async {
    var taps = 0;
    await tester.pumpWidget(wrapOverlay(
      const Text('content'),
      isLoading: false,
      onBarrierTap: () => taps++,
    ));
    await tester.tapAt(tester.getCenter(find.byType(LoadingOverlay)));
    await tester.pump();
    expect(taps, 0);
    // The underlying content stays interactive when the overlay is hidden.
    expect(find.text('content'), findsOneWidget);
  });

  testWidgets('announces the message to screen readers while loading',
      (tester) async {
    await tester.pumpWidget(wrapOverlay(
      const Text('content'),
      message: 'Loading dashboard',
    ));
    expect(find.bySemanticsLabel('Loading dashboard'), findsOneWidget);
  });
}