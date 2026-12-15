import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';

const int _maxResumeIdLength = 64;

/// Prompts for a resume identifier and returns the trimmed value, or null when
/// the user cancels. The field validates inline so a malformed id is rejected
/// before the dialog closes, instead of after a failed attach.
///
/// Shared by the add and edit job screens so both enforce identical rules.
Future<String?> showResumeIdDialog(
  BuildContext context, {
  String title = 'Enter Resume ID',
  String? initialValue,
}) {
  final controller = TextEditingController(text: initialValue ?? '');
  final formKey = GlobalKey<FormState>();
  return showDialog<String>(
    context: context,
    builder: (ctx) {
      void submit() {
        if (formKey.currentState?.validate() ?? false) {
          Navigator.of(ctx).pop(controller.text.trim());
        }
      }

      return AlertDialog(
        title: Semantics(header: true, child: Text(title)),
        content: Semantics(
          container: true,
          label: 'Resume ID entry',
          child: Form(
            key: formKey,
            child: TextFormField(
              controller: controller,
              autofocus: true,
              autovalidateMode: AutovalidateMode.onUserInteraction,
              keyboardType: TextInputType.text,
              textInputAction: TextInputAction.done,
              textCapitalization: TextCapitalization.none,
              autocorrect: false,
              enableSuggestions: false,
              smartDashesType: SmartDashesType.disabled,
              smartQuotesType: SmartQuotesType.disabled,
              maxLength: _maxResumeIdLength,
              onFieldSubmitted: (_) => submit(),
              decoration: const InputDecoration(
                labelText: 'Resume ID',
                hintText: 'Paste resume ID',
                border: OutlineInputBorder(),
              ),
              buildCounter:
                  (
                    context, {
                    required currentLength,
                    required isFocused,
                    maxLength,
                  }) => null,
              validator: (value) =>
                  Validators.identifier(value, maxLength: _maxResumeIdLength),
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: submit,
            child: const Text('Attach'),
          ),
        ],
      );
    },
  ).whenComplete(controller.dispose);
}
