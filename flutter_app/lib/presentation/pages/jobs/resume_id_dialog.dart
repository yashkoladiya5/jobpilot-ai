import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';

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
        title: Text(title),
        content: Form(
          key: formKey,
          child: TextFormField(
            controller: controller,
            autofocus: true,
            textInputAction: TextInputAction.done,
            onFieldSubmitted: (_) => submit(),
            decoration: const InputDecoration(
              labelText: 'Resume ID',
              hintText: 'Paste resume ID',
              border: OutlineInputBorder(),
            ),
            validator: Validators.identifier,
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
