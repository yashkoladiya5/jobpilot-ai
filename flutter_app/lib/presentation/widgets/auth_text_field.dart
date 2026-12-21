import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class AuthTextField extends StatelessWidget {
  final TextEditingController controller;
  final String label;
  final String hint;
  final IconData? prefixIcon;
  final Widget? suffixIcon;
  final bool obscureText;
  final TextInputType? keyboardType;
  final String? Function(String?)? validator;
  final TextInputAction? textInputAction;
  final void Function(String)? onSubmitted;
  final void Function(String)? onChanged;
  final int? maxLines;
  final int? maxLength;
  final bool enabled;
  final AutovalidateMode? autovalidateMode;
  final TextCapitalization textCapitalization;
  final Iterable<String>? autofillHints;
  final String? helperText;
  final FocusNode? focusNode;
  final List<TextInputFormatter>? inputFormatters;
  final bool autofocus;
  final bool enableSuggestions;
  final bool autocorrect;
  final bool readOnly;
  final VoidCallback? onTap;
  final TextAlign textAlign;
  final EdgeInsets scrollPadding;
  final bool showCursor;
  final TextDirection? textDirection;
  final String? errorText;

  /// When true, appends a trailing clear button while the field has text.
  final bool showClearButton;

  /// Screen-reader label; when null the visible [label] is used by the
  /// underlying decoration instead.
  final String? semanticsLabel;

  /// Extra screen-reader hint, e.g. password visibility instructions.
  final String? semanticsHint;

  /// When true and [maxLength] is set, shows Flutter's live character counter
  /// (including its semantics) instead of hiding it.
  final bool showCounter;

  /// Optional enforcement policy for [maxLength]; platform default when null.
  final MaxLengthEnforcement? maxLengthEnforcement;

  /// Stable semantics identifier for automation/testing frameworks. When set,
  /// it is attached to the field so UI drivers can target this exact input.
  final String? identifier;

  const AuthTextField({
    super.key,
    required this.controller,
    required this.label,
    required this.hint,
    this.prefixIcon,
    this.suffixIcon,
    this.obscureText = false,
    this.keyboardType,
    this.validator,
    this.textInputAction,
    this.onSubmitted,
    this.onChanged,
    this.maxLines = 1,
    this.maxLength,
    this.enabled = true,
    this.autovalidateMode,
    this.textCapitalization = TextCapitalization.none,
    this.autofillHints,
    this.helperText,
    this.focusNode,
    this.inputFormatters,
    this.autofocus = false,
    this.enableSuggestions = true,
    this.autocorrect = true,
    this.readOnly = false,
    this.onTap,
    this.textAlign = TextAlign.start,
    this.scrollPadding = const EdgeInsets.only(bottom: 120),
    this.showCursor = true,
    this.textDirection,
    this.errorText,
    this.showClearButton = false,
    this.semanticsLabel,
    this.semanticsHint,
    this.showCounter = false,
    this.maxLengthEnforcement,
    this.identifier,
  });

  /// Combines an explicit [suffixIcon] with an optional clear button so a
  /// password reveal toggle and a clear affordance can coexist. The clear
  /// button only renders while the field actually has text, avoiding a dead
  /// control on empty forms.
  Widget? _buildSuffixIcon(bool hasText) {
    final clear = showClearButton && enabled && !readOnly && hasText
        ? IconButton(
            icon: const Icon(Icons.close, size: 18),
            tooltip: 'Clear',
            onPressed: () {
              controller.clear();
              onChanged?.call('');
            },
          )
        : null;
    if (suffixIcon == null) return clear;
    if (clear == null) return suffixIcon;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [clear, suffixIcon!],
    );
  }

  @override
  Widget build(BuildContext context) {
    final field = showClearButton && enabled && !readOnly
        ? ValueListenableBuilder<TextEditingValue>(
            valueListenable: controller,
            builder: (context, value, _) => _buildField(context, value.text.isNotEmpty),
          )
        : _buildField(context, controller.text.isNotEmpty);
    if (semanticsLabel == null &&
        semanticsHint == null &&
        identifier == null) {
      return field;
    }
    return Semantics(
      label: semanticsLabel,
      hint: semanticsHint,
      identifier: identifier,
      child: field,
    );
  }

  Widget _buildField(BuildContext context, bool hasText) {
    final sensitiveInput =
        obscureText || keyboardType == TextInputType.emailAddress;
    return TextFormField(
      controller: controller,
      focusNode: focusNode,
      autofocus: autofocus,
      obscureText: obscureText,
      keyboardType: keyboardType,
      validator: validator,
      textInputAction: textInputAction,
      onFieldSubmitted: onSubmitted,
      onChanged: onChanged,
      maxLines: maxLines,
      maxLength: maxLength,
      maxLengthEnforcement: maxLengthEnforcement,
      enabled: enabled,
      readOnly: readOnly,
      onTap: onTap,
      textAlign: textAlign,
      scrollPadding: scrollPadding,
      autovalidateMode: autovalidateMode,
      textCapitalization: textCapitalization,
      autofillHints: autofillHints,
      inputFormatters: inputFormatters,
      enableSuggestions: enableSuggestions && !obscureText,
      autocorrect: autocorrect && !obscureText,
      smartDashesType: sensitiveInput
          ? SmartDashesType.disabled
          : SmartDashesType.enabled,
      smartQuotesType: sensitiveInput
          ? SmartQuotesType.disabled
          : SmartQuotesType.enabled,
      // Do not feed password/email keystrokes into the on-device learning
      // model; only enable personalization for non-sensitive fields.
      enableIMEPersonalizedLearning: !sensitiveInput,
      // Tapping anywhere outside the field dismisses the keyboard, which is
      // what users expect on long auth forms.
      onTapOutside: readOnly ? null : (_) => FocusScope.of(context).unfocus(),
      buildCounter: maxLength == null || showCounter
          ? null
          : (
              context, {
              required currentLength,
              required isFocused,
              required maxLength,
            }) => null,
      textDirection: textDirection,
      showCursor: showCursor,
      decoration: InputDecoration(
        labelText: label,
        hintText: hint,
        helperText: helperText,
        errorText: errorText,
        // Validation messages can wrap to two lines instead of being clipped
        // on narrow phones.
        errorMaxLines: 2,
        prefixIcon: prefixIcon != null ? Icon(prefixIcon) : null,
        suffixIcon: _buildSuffixIcon(hasText),
      ),
    );
  }
}
