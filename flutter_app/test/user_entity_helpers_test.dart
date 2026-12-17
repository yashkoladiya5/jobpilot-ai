import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';

void main() {
  test('isAuthenticated requires id and email', () {
    expect(const User(id: '', email: '', name: '').isAuthenticated, isFalse);
    expect(
      const User(id: 'u1', email: 'ada@example.com', name: 'Ada').isAuthenticated,
      isTrue,
    );
  });

  test('displayName falls back for blank names', () {
    expect(const User(id: 'u1', email: 'a@b.co', name: '   ').displayName,
        'JobPilot user');
  });

  test('maskedEmail hides the local part but keeps the domain', () {
    expect(
      const User(id: 'u1', email: 'ada@example.com', name: 'Ada').maskedEmail,
      'a***@example.com',
    );
    expect(
      const User(id: 'u1', email: 'not-an-email', name: 'Ada').maskedEmail,
      'not-an-email',
    );
    expect(
      const User(id: 'u1', email: '😀ada@example.com', name: 'Ada').maskedEmail,
      '😀***@example.com',
    );
  });

  test('initials handle emoji names without splitting surrogate pairs', () {
    final user = const User(id: 'u1', email: 'a@b.co', name: '🚀 Pilot');
    expect(user.initials.isNotEmpty, isTrue);
    expect(user.initials.runes.length, lessThanOrEqualTo(2));
  });
}
