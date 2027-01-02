import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/utils/debouncer.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';

void main() {
  group('Validators.date', () {
    test('accepts blank optional values and valid ISO dates', () {
      expect(Validators.date(null), isNull);
      expect(Validators.date('  '), isNull);
      expect(Validators.date('2024-05-01'), isNull);
    });

    test('rejects malformed dates and future dates when disallowed', () {
      expect(Validators.date('not-a-date'), contains('valid date'));
      expect(Validators.date('2025-02-30'), contains('valid date'));
      expect(Validators.date('2025-13-01'), contains('valid date'));
      expect(Validators.date('2025-01-01T25:00:00'), contains('valid date'));
      expect(Validators.date('2024-02-29'), isNull);

      final future =
          DateTime.now().add(const Duration(days: 1)).toIso8601String();
      expect(
        Validators.date(future, allowFuture: false),
        contains('cannot be in the future'),
      );
    });

    test('validates timezone offsets on ISO timestamps', () {
      expect(Validators.date('2025-01-01T10:00:00+05:30'), isNull);
      expect(Validators.date('2025-01-01T10:00:00Z'), isNull);
      expect(Validators.date('2025-01-01T10:00:00+24:00'), contains('valid date'));
      expect(Validators.date('2025-01-01T10:00:00+05:99'), contains('valid date'));
      expect(Validators.date('2025-01-01T10:00:00-25:00'), contains('valid date'));
    });
  });

  group('Validators.dateRange', () {
    test('returns null when either side is missing or unparseable', () {
      expect(Validators.dateRange(null, '2024-01-01'), isNull);
      expect(Validators.dateRange('2024-01-01', 'nope'), isNull);
    });

    test('rejects an end date before the start date', () {
      expect(
        Validators.dateRange('2024-05-10', '2024-05-01'),
        contains('on or after'),
      );
      expect(Validators.dateRange('2024-05-01', '2024-05-10'), isNull);
    });
  });

  group('Debouncer flush semantics', () {
    tearDown(() {});

    test('hasPending reflects queued work and flush reports execution', () {
      final debouncer = Debouncer(delay: const Duration(minutes: 1));
      var calls = 0;

      expect(debouncer.hasPending, isFalse);
      expect(debouncer.flush(), isFalse);

      debouncer(() => calls++);
      expect(debouncer.hasPending, isTrue);
      expect(debouncer.flush(), isTrue);
      expect(calls, 1);
      expect(debouncer.hasPending, isFalse);

      debouncer.dispose();
    });
  });

  group('Throttler reset', () {
    test('reset clears the cooldown so the next call runs immediately', () {
      final throttler = Throttler(delay: const Duration(minutes: 1));
      var calls = 0;

      throttler(() => calls++);
      throttler(() => calls++);
      expect(calls, 1);
      expect(throttler.isThrottling, isTrue);

      throttler.reset();
      expect(throttler.isThrottling, isFalse);

      throttler(() => calls++);
      expect(calls, 2);

      throttler.dispose();
    });
  });
}
