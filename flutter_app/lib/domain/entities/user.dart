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
  static const empty = User._(id: '', email: '', name: '');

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
    if (parts.length == 1) return parts.first[0].toUpperCase();
    return (parts.first[0] + parts.last[0]).toUpperCase();
  }

  /// True when the user has provided any profile enrichment details.
  bool get hasCompleteProfile => bio != null && bio!.trim().isNotEmpty;
}
