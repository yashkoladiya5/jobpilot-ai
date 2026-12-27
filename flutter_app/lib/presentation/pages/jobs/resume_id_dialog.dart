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
  return showDialog<String>(
    context: context,
    builder: (_) => _ResumeIdDialog(title: title, initialValue: initialValue),
  );
}

class _ResumeIdDialog extends StatefulWidget {
  const _ResumeIdDialog({required this.title, this.initialValue});

  final String title;
  final String? initialValue;

  @override
  State<_ResumeIdDialog> createState() => _ResumeIdDialogState();
}

class _ResumeIdDialogState extends State<_ResumeIdDialog> {
  late final TextEditingController _controller = TextEditingController(
    text: widget.initialValue ?? '',
  );
  final GlobalKey<FormState> _formKey = GlobalKey<FormState>();

  @override
  void initState() {
    super.initState();
    // Preselect an existing id so the user can paste a replacement immediately.
    if (_controller.text.isNotEmpty) {
      _controller.selection = TextSelection(
        baseOffset: 0,
        extentOffset: _controller.text.length,
      );
    }
  }

  @override
  void dispose() {
    // Disposing with the dialog state keeps the field alive for the whole
    // route teardown; disposing when the return future completes instead
    // would let a teardown rebuild hit an already-disposed controller.
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    if (_formKey.currentState?.validate() ?? false) {
      Navigator.of(context).pop(_controller.text.trim());
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Semantics(header: true, child: Text(widget.title)),
      content: Semantics(
        container: true,
        label: 'Resume ID entry',
        child: Form(
          key: _formKey,
          child: TextFormField(
            controller: _controller,
            autofocus: true,
            autovalidateMode: AutovalidateMode.onUserInteraction,
            keyboardType: TextInputType.text,
            textInputAction: TextInputAction.done,
            autocorrect: false,
            enableSuggestions: false,
            smartDashesType: SmartDashesType.disabled,
            smartQuotesType: SmartQuotesType.disabled,
            maxLength: _maxResumeIdLength,
            onFieldSubmitted: (_) => _submit(),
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
            validator: (value) => Validators.identifier(value),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        ElevatedButton(onPressed: _submit, child: const Text('Attach')),
      ],
    );
  }
}