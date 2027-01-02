import 'package:freezed_annotation/freezed_annotation.dart';
part 'user.freezed.dart';
part 'user.g.dart';

/// Represents an authenticated user in the application.
/// Holds core identity data returned from the backend API.
@freezed
class User with _$User {
  const factory User({
    required String id,
    required String email,
    required String name,
    String? profilePictureUrl,
    String? bio,
    @Default(false) bool isEmailVerified,
    DateTime? createdAt,
  }) = _User;

  factory User.fromJson(Map<String, dynamic> json) => _$UserFromJson(json);

  /// Sentinel instance for "not logged in" states without null checks.
  static const empty = User(id: '', email: '', name: '');

  const User._();

  /// First name extracted from the full display name, falling back to it.
  String get firstName {
    final parts = name.trim().split(RegExp(r'\s+'))..removeWhere((p) => p.isEmpty);
    return parts.isEmpty ? 'there' : parts.first;
  }

  /// Uppercase initials (up to two letters) for avatar placeholders.
  String get initials {
    final parts = name.trim().split(RegExp(r'\s+'))..removeWhere((p) => p.isEmpty);
    if (parts.isEmpty) return '?';
    String firstChar(String value) => String.fromCharCodes(value.runes.take(1));
    if (parts.length == 1) return firstChar(parts.first).toUpperCase();
    return (firstChar(parts.first) + firstChar(parts.last)).toUpperCase();
  }

  /// True when the user has provided any profile enrichment details.
  bool get hasCompleteProfile => bio != null && bio!.trim().isNotEmpty;

  /// True when an actual account is loaded rather than [empty].
  bool get isAuthenticated => id.trim().isNotEmpty && email.trim().isNotEmpty;

  /// Display name with a friendly fallback when the field is blank.
  String get displayName => name.trim().isEmpty ? 'JobPilot user' : name.trim();

  /// True when the account still needs email verification.
  bool get needsEmailVerification => !isEmailVerified;

  /// Masked email for low-sensitivity surfaces, e.g. "y***@example.com".
  /// Falls back to the raw value when it is not a recognizable address, and
  /// hides the entire local part when it is a single character (revealing it
  /// would expose the whole local part).
  String get maskedEmail {
    final value = email.trim();
    final at = value.lastIndexOf('@');
    if (at <= 0 || at == value.length - 1) return value;
    final local = value.substring(0, at);
    final domain = value.substring(at);
    final localRunes = local.runes.toList(growable: false);
    if (localRunes.length < 2) return '***$domain';
    final visible = String.fromCharCodes(localRunes.take(1));
    return '$visible***$domain';
  }
}
