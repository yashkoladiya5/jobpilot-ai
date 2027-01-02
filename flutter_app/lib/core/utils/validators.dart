class Validators {
  Validators._();

  /// Coarse 0–100 band for AI scores, shared by matching, analysis and
  /// interview result screens so every gauge uses the same thresholds.
  /// Returns one of `excellent`, `good`, `fair`, or `low`.
  static String scoreBand(double score) {
    if (!score.isFinite) return 'low';
    if (score >= 80) return 'excellent';
    if (score >= 60) return 'good';
    if (score >= 40) return 'fair';
    return 'low';
  }

  /// Human label for [scoreBand], ready for a badge.
  static String scoreBandLabel(double score) {
    switch (scoreBand(score)) {
      case 'excellent':
        return 'Excellent';
      case 'good':
        return 'Good';
      case 'fair':
        return 'Fair';
      default:
        return 'Needs work';
    }
  }

  /// Compiled once: `RegExp` construction is comparatively expensive and these
  /// validators run on every keystroke in form fields.
  static final RegExp _emailRegex = RegExp(
    r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?'
    r'(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)+$',
  );
  static final RegExp _letterRegex = RegExp(r'[A-Za-z]');
  static final RegExp _digitRegex = RegExp(r'[0-9]');
  static final RegExp _specialRegex = RegExp(r'[^A-Za-z0-9\s]');
  static final RegExp _phoneRegex = RegExp(r'^\+?[0-9]{7,15}$');
  static final RegExp _phoneSeparators = RegExp(r'[\s\-()]');
  static final RegExp _whitespaceRegex = RegExp(r'\s');
  static final RegExp _controlCharsRegex = RegExp(r'[\u0000-\u001F\u007F]');
  static final RegExp _multilineControlCharsRegex = RegExp(
    r'[\u0000-\u0008\u000B\u000C\u000E-\u001F]',
  );
  static final RegExp _salaryNumberRegex = RegExp(r'\d[\d,]*(?:\.\d+)?');
  static final RegExp _identifierRegex = RegExp(r'^[A-Za-z0-9_-]+$');
  static final RegExp _isoDateParts = RegExp(
    r'^(\d{4})-(\d{2})-(\d{2})'
    r'(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?'
    r'(?:Z|([+-])(\d{2}):?(\d{2}))?)?$',
  );

  static String? email(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Email is required';
    }
    final email = value.trim();
    if (email.length > 254) {
      return 'Email address is too long';
    }
    if (email.contains('..')) {
      return 'Email address cannot contain consecutive dots';
    }
    if (_whitespaceRegex.hasMatch(email)) {
      return 'Email address cannot contain spaces';
    }
    final atIndex = email.lastIndexOf('@');
    if (atIndex > 64) {
      return 'Email address is too long before the @ symbol';
    }
    if (atIndex > 0) {
      final localPart = email.substring(0, atIndex);
      if (localPart.startsWith('.') || localPart.endsWith('.')) {
        return 'Email address cannot start or end with a dot';
      }
      final domain = email.substring(atIndex + 1);
      if (domain.length > 253) {
        return 'Email address is too long';
      }
      if (domain.split('.').any((label) => label.length > 63)) {
        return 'Please enter a valid email address';
      }
    }
    if (!_emailRegex.hasMatch(email)) {
      return 'Please enter a valid email address';
    }
    return null;
  }

  static String? password(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Password is required';
    }
    if (value != value.trim()) {
      return 'Password must not start or end with spaces';
    }
    if (value.length < 8) {
      return 'Password must be at least 8 characters';
    }
    if (value.length > 128) {
      return 'Password must not exceed 128 characters';
    }
    if (_controlCharsRegex.hasMatch(value)) {
      return 'Password must not contain control characters';
    }
    if (!_letterRegex.hasMatch(value)) {
      return 'Password must contain at least one letter';
    }
    if (!_digitRegex.hasMatch(value)) {
      return 'Password must contain at least one number';
    }
    if (!_specialRegex.hasMatch(value)) {
      return 'Password must contain at least one special character';
    }
    return null;
  }

  /// Returns a 0–4 strength score for the live password strength meter:
  /// length >= 8, length >= 12, mixed letters+digits, and a special character.
  static int passwordStrength(String? value) {
    if (value == null || value.isEmpty) return 0;
    var score = 0;
    if (value.length >= 8) score++;
    if (value.length >= 12) score++;
    if (_letterRegex.hasMatch(value) && _digitRegex.hasMatch(value)) {
      score++;
    }
    if (_specialRegex.hasMatch(value)) score++;
    return score;
  }

  /// Human-readable requirements a password still fails to meet, used by the
  /// live strength meter to guide users toward a passing password. Empty when
  /// the value already satisfies every rule.
  static List<String> passwordMissingRequirements(String? value) {
    final password = value ?? '';
    return [
      if (password.length < 8) '8+ characters',
      if (password.length > 128) 'at most 128 characters',
      if (!_letterRegex.hasMatch(password)) 'a letter',
      if (!_digitRegex.hasMatch(password)) 'a number',
      if (!_specialRegex.hasMatch(password)) 'a special character',
      if (_controlCharsRegex.hasMatch(password))
        'no control characters',
      if (password != password.trim()) 'no leading or trailing spaces',
    ];
  }

  static String? name(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Name is required';
    }
    final name = value.trim();
    if (_controlCharsRegex.hasMatch(name)) {
      return 'Name contains unsupported characters';
    }
    final length = name.runes.length;
    if (length < 2) {
      return 'Name must be at least 2 characters';
    }
    if (length > 80) {
      return 'Name must not exceed 80 characters';
    }
    return null;
  }

  static String? confirmPassword(String? value, String? original) {
    // Trim the confirmation input so a whitespace-only field reports the
    // clearer "required" message instead of a confusing mismatch. The
    // original password is compared exactly — passwords are never trimmed.
    final trimmed = value?.trim();
    if (trimmed == null || trimmed.isEmpty) {
      return 'Password confirmation is required';
    }
    if (trimmed != original) {
      return 'Passwords do not match';
    }
    return null;
  }

  static String? integer(
    String? value, {
    int? min,
    int? max,
    String fieldName = 'Value',
  }) {
    if (value == null || value.trim().isEmpty) return null;
    final trimmed = value.trim();
    final parsed = int.tryParse(trimmed);
    if (parsed == null) {
      if (BigInt.tryParse(trimmed) != null) {
        return '$fieldName is out of range';
      }
      return '$fieldName must be a whole number';
    }
    if (min != null && parsed < min) {
      return '$fieldName must be at least $min';
    }
    if (max != null && parsed > max) {
      return '$fieldName must not exceed $max';
    }
    return null;
  }

  static String? url(String? value, {bool requireHttps = false}) {
    if (value == null || value.trim().isEmpty) {
      return null;
    }
    final trimmed = value.trim();
    if (trimmed.length > 2048) {
      return 'URL is too long';
    }
    if (_whitespaceRegex.hasMatch(trimmed)) {
      return 'URL must not contain spaces';
    }
    if (_controlCharsRegex.hasMatch(trimmed)) {
      return 'Please enter a valid URL';
    }
    if (trimmed.contains('\\')) {
      return 'Please enter a valid URL';
    }
    final uri = Uri.tryParse(trimmed);
    if (uri == null || !uri.hasScheme || !uri.hasAuthority) {
      return 'Please enter a valid URL';
    }
    const allowedSchemes = ['http', 'https'];
    if (!allowedSchemes.contains(uri.scheme.toLowerCase())) {
      return 'URL must start with http:// or https://';
    }
    if (requireHttps && uri.scheme.toLowerCase() != 'https') {
      return 'URL must use https://';
    }
    if (uri.userInfo.isNotEmpty) {
      return 'URL must not contain credentials';
    }
    final host = uri.host;
    if (host.isEmpty || !host.contains('.')) {
      return 'Please enter a valid URL with a domain name';
    }
    if (host.startsWith('.') ||
        host.endsWith('.') ||
        host.startsWith('-') ||
        host.endsWith('-') ||
        host.contains('..')) {
      return 'Please enter a valid URL with a domain name';
    }
    return null;
  }

  static String? requiredField(String? value, [String fieldName = 'This field']) {
    if (value == null || value.trim().isEmpty) {
      return '$fieldName is required';
    }
    return null;
  }

  static String? phone(String? value) {
    if (value == null || value.trim().isEmpty) return null;
    final normalized = value.trim().replaceAll(_phoneSeparators, '');
    if (!_phoneRegex.hasMatch(normalized)) {
      return 'Please enter a valid phone number';
    }
    return null;
  }

  static String? minLength(String? value, int min, [String fieldName = 'Field']) {
    if (value == null || value.trim().isEmpty) return null;
    if (min < 0) return null;
    if (value.trim().runes.length < min) {
      return '$fieldName must be at least $min characters';
    }
    return null;
  }

  static String? maxLength(String? value, int max, [String fieldName = 'Field']) {
    if (value == null || max < 0) return null;
    if (value.runes.length > max) {
      return '$fieldName must not exceed $max characters';
    }
    return null;
  }

  static String? number(
    String? value, {
    double? min,
    double? max,
    String fieldName = 'Value',
  }) {
    if (value == null || value.trim().isEmpty) return null;
    final parsed = double.tryParse(value.trim().replaceAll(',', ''));
    if (parsed == null || !parsed.isFinite) {
      return '$fieldName must be a valid number';
    }
    if (min != null && parsed < min) {
      return '$fieldName must be at least $min';
    }
    if (max != null && parsed > max) {
      return '$fieldName must not exceed $max';
    }
    return null;
  }

  static String? compose(List<String? Function()> validators) {
    for (final validate in validators) {
      final error = validate();
      if (error != null) return error;
    }
    return null;
  }

  /// Parses an ISO-8601 date string, rejecting rolled-over values such as
  /// `2025-02-30` that [DateTime.tryParse] would normalize into March.
  static DateTime? _parseIsoDate(String? value) {
    final trimmed = value?.trim() ?? '';
    if (trimmed.isEmpty) return null;
    final match = _isoDateParts.firstMatch(trimmed);
    if (match == null) return null;
    final year = int.parse(match.group(1)!);
    final month = int.parse(match.group(2)!);
    final day = int.parse(match.group(3)!);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    final calendar = DateTime.utc(year, month, day);
    if (calendar.year != year || calendar.month != month || calendar.day != day) {
      return null;
    }
    final hour = match.group(4);
    final minute = match.group(5);
    final second = match.group(6);
    if (hour != null && (int.parse(hour) > 23 || int.parse(minute!) > 59)) {
      return null;
    }
    if (second != null && int.parse(second) > 59) return null;
    // Validate numeric timezone offsets too: +25:00 or +05:99 are malformed.
    final offsetHour = match.group(8);
    final offsetMinute = match.group(9);
    if (offsetHour != null &&
        (int.parse(offsetHour) > 23 || int.parse(offsetMinute!) > 59)) {
      return null;
    }
    return DateTime.tryParse(trimmed);
  }

  /// Validates an optional date supplied as an ISO-8601 string.
  /// When [allowFuture] is false, dates after today are rejected.
  static String? date(
    String? value, {
    String fieldName = 'Date',
    bool allowFuture = true,
  }) {
    if (value == null || value.trim().isEmpty) return null;
    final parsed = _parseIsoDate(value);
    if (parsed == null) return '$fieldName must be a valid date';
    if (!allowFuture && parsed.isAfter(DateTime.now())) {
      return '$fieldName cannot be in the future';
    }
    return null;
  }

  /// Ensures an end date is not earlier than the paired start date.
  static String? dateRange(String? start, String? end) {
    final startDate = _parseIsoDate(start);
    final endDate = _parseIsoDate(end);
    if (startDate == null || endDate == null) return null;
    if (endDate.isBefore(startDate)) {
      return 'End date must be on or after the start date';
    }
    return null;
  }

  /// Ensures a salary range string ("80k – 120k") is short enough and, when it
  /// contains numbers, that the lower bound does not exceed the upper bound.
  static String? salaryRange(String? value) {
    if (value == null || value.trim().isEmpty) return null;
    final trimmed = value.trim();
    if (trimmed.length > 100) return 'Salary range is too long';
    final numbers = _salaryNumberRegex
        .allMatches(trimmed)
        .map((m) => num.tryParse(m.group(0)!.replaceAll(',', '')) ?? 0)
        .toList();
    if (numbers.length >= 2 && numbers.first > numbers[1]) {
      return 'Minimum salary should not exceed the maximum';
    }
    return null;
  }

  /// Validates an optional or required single-line text field: rejects control
  /// characters (including newlines) and enforces a code-point length bound.
  static String? singleLineText(
    String? value, {
    int maxLength = 120,
    String fieldName = 'Text',
    bool required = false,
  }) {
    if (value == null || value.trim().isEmpty) {
      return required ? '$fieldName is required' : null;
    }
    final trimmed = value.trim();
    if (_controlCharsRegex.hasMatch(trimmed)) {
      return '$fieldName contains unsupported characters';
    }
    if (maxLength >= 0 && trimmed.runes.length > maxLength) {
      return '$fieldName must not exceed $maxLength characters';
    }
    return null;
  }

  /// Validates a pasted resume/job identifier: non-blank, at most [maxLength]
  /// visible characters, and restricted to the URL-safe characters the backend
  /// id schema accepts so an invalid id is rejected before the request is sent.
  static String? identifier(String? value, {int maxLength = 64}) {
    if (value == null || value.trim().isEmpty) {
      return 'ID is required';
    }
    final trimmed = value.trim();
    if (trimmed.runes.length > maxLength) {
      return 'ID must not exceed $maxLength characters';
    }
    if (_controlCharsRegex.hasMatch(trimmed)) {
      return 'ID contains unsupported characters';
    }
    if (_whitespaceRegex.hasMatch(trimmed)) {
      return 'ID must not contain spaces';
    }
    if (!_identifierRegex.hasMatch(trimmed)) {
      return 'ID may only contain letters, numbers, hyphens, or underscores';
    }
    return null;
  }

  /// Ensures an optional notes/description field respects [maxLength] and does
  /// not contain control characters that break copy/paste formatting.
  static String? multilineText(
    String? value, {
    int maxLength = 2000,
    String fieldName = 'Text',
  }) {
    if (value == null || value.trim().isEmpty) return null;
    if (_multilineControlCharsRegex.hasMatch(value)) {
      return '$fieldName contains unsupported characters';
    }
    if (maxLength >= 0 && value.runes.length > maxLength) {
      return '$fieldName must not exceed $maxLength characters';
    }
    return null;
  }
}
