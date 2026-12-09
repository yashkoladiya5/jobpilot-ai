class Validators {
  Validators._();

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
    final atIndex = email.lastIndexOf('@');
    if (atIndex > 64) {
      return 'Email address is too long before the @ symbol';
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

  static String? name(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Name is required';
    }
    final name = value.trim();
    if (name.length < 2) {
      return 'Name must be at least 2 characters';
    }
    if (name.length > 80) {
      return 'Name must not exceed 80 characters';
    }
    return null;
  }

  static String? confirmPassword(String? value, String? original) {
    if (value == null || value.isEmpty) {
      return 'Password confirmation is required';
    }
    if (value != original) {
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
    final parsed = int.tryParse(value.trim());
    if (parsed == null) {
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
    if (uri.host.isEmpty || !uri.host.contains('.')) {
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
    if (value.trim().length < min) {
      return '$fieldName must be at least $min characters';
    }
    return null;
  }

  static String? maxLength(String? value, int max, [String fieldName = 'Field']) {
    if (value == null || max < 0) return null;
    if (value.length > max) {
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
    if (parsed == null) {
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

  /// Validates an optional date supplied as an ISO-8601 string.
  /// When [allowFuture] is false, dates after today are rejected.
  static String? date(
    String? value, {
    String fieldName = 'Date',
    bool allowFuture = true,
  }) {
    if (value == null || value.trim().isEmpty) return null;
    final parsed = DateTime.tryParse(value.trim());
    if (parsed == null) return '$fieldName must be a valid date';
    if (!allowFuture && parsed.isAfter(DateTime.now())) {
      return '$fieldName cannot be in the future';
    }
    return null;
  }

  /// Ensures an end date is not earlier than the paired start date.
  static String? dateRange(String? start, String? end) {
    final startDate = DateTime.tryParse(start?.trim() ?? '');
    final endDate = DateTime.tryParse(end?.trim() ?? '');
    if (startDate == null || endDate == null) return null;
    if (endDate.isBefore(startDate)) {
      return 'End date must be on or after the start date';
    }
    return null;
  }
}
