import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';

void main() {
  test('isConflict and isRateLimited classify exception types', () {
    expect(
      const ConflictException(message: 'dup').isConflict,
      isTrue,
    );
    expect(
      const ServerException(message: 'boom').isConflict,
      isFalse,
    );
    expect(
      const RateLimitException(message: 'slow down').isRateLimited,
      isTrue,
    );
  });

  test('userMessage never returns blank copy', () {
    expect(const ServerException(message: '   ').userMessage,
        'Something went wrong. Please try again.');
    expect(const ServerException(message: 'Nope').userMessage, 'Nope');
  });
}
