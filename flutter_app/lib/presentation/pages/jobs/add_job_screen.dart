import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_state.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';

class AddJobScreen extends StatefulWidget {
  const AddJobScreen({super.key});

  @override
  State<AddJobScreen> createState() => _AddJobScreenState();
}

class _AddJobScreenState extends State<AddJobScreen> {
  final _formKey = GlobalKey<FormState>();
  final _companyNameController = TextEditingController();
  final _roleController = TextEditingController();
  final _jobUrlController = TextEditingController();
  final _salaryRangeController = TextEditingController();
  final _locationController = TextEditingController();
  final _notesController = TextEditingController();
  ApplicationStatus _status = ApplicationStatus.saved;
  String? _resumeId;
  bool _submitRequested = false;

  @override
  void dispose() {
    _companyNameController.dispose();
    _roleController.dispose();
    _jobUrlController.dispose();
    _salaryRangeController.dispose();
    _locationController.dispose();
    _notesController.dispose();
    super.dispose();
  }

  Future<void> _pickResume() async {
    final controller = TextEditingController();
    final id = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Enter Resume ID'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(
            hintText: 'Paste resume ID',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(ctx).pop(controller.text),
            child: const Text('Attach'),
          ),
        ],
      ),
    );
    if (id != null && id.isNotEmpty) {
      setState(() => _resumeId = id);
    }
    controller.dispose();
  }

  void _submit() {
    if (_submitRequested) return;
    if (!_formKey.currentState!.validate()) return;

    final urlText = _jobUrlController.text.trim();
    final urlError = Validators.url(urlText);
    if (urlError != null) {
      // Do not latch the in-flight flag here: the request is never sent, so
      // leaving it set would block every later submit attempt.
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(urlError),
          backgroundColor: Theme.of(context).colorScheme.error,
        ),
      );
      return;
    }
    _submitRequested = true;

    final params = CreateJobParams(
      companyName: _companyNameController.text.trim(),
      role: _roleController.text.trim(),
      jobUrl: _jobUrlController.text.trim().isEmpty
          ? null
          : _jobUrlController.text.trim(),
      salaryRange: _salaryRangeController.text.trim().isEmpty
          ? null
          : _salaryRangeController.text.trim(),
      location: _locationController.text.trim().isEmpty
          ? null
          : _locationController.text.trim(),
      status: _status,
      notes: _notesController.text.trim().isEmpty
          ? null
          : _notesController.text.trim(),
      resumeId: _resumeId,
      appliedDate: DateTime.now(),
    );

    context.read<JobBloc>().add(CreateJob(params));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Add Job Application')),
      body: BlocConsumer<JobBloc, JobState>(
        listener: (context, state) {
          if (state is JobOperationSuccess) {
            _submitRequested = false;
            ScaffoldMessenger.of(
              context,
            ).showSnackBar(SnackBar(content: Text(state.message)));
            context.pop();
          } else if (state is JobError) {
            _submitRequested = false;
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text(state.message),
                backgroundColor: Theme.of(context).colorScheme.error,
                behavior: SnackBarBehavior.floating,
              ),
            );
          }
        },
        builder: (context, state) {
          final isLoading = state is JobLoading;
          return _buildForm(context, isLoading: isLoading);
        },
      ),
    );
  }

  Widget _buildForm(BuildContext context, {required bool isLoading}) {
    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextFormField(
              controller: _companyNameController,
              textCapitalization: TextCapitalization.words,
              textInputAction: TextInputAction.next,
              maxLength: AppConstants.maxCompanyNameLength,
              decoration: const InputDecoration(
                labelText: 'Company Name',
                prefixIcon: Icon(Icons.business),
              ),
              validator: (v) => Validators.requiredField(v, 'Company name'),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _roleController,
              textCapitalization: TextCapitalization.words,
              textInputAction: TextInputAction.next,
              maxLength: AppConstants.maxRoleLength,
              decoration: const InputDecoration(
                labelText: 'Role',
                prefixIcon: Icon(Icons.work_outline),
              ),
              validator: (v) => Validators.requiredField(v, 'Role'),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _jobUrlController,
              maxLength: 2048,
              decoration: const InputDecoration(
                labelText: 'Job URL',
                hintText: 'https://careers.example.com/role',
                prefixIcon: Icon(Icons.link),
                helperText: 'Optional — link to the original posting',
              ),
              keyboardType: TextInputType.url,
              textInputAction: TextInputAction.next,
              autocorrect: false,
              enableSuggestions: false,
              buildCounter:
                  (
                    context, {
                    required currentLength,
                    required isFocused,
                    maxLength,
                  }) => null,
              validator: Validators.url,
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _salaryRangeController,
              maxLength: AppConstants.maxSalaryRangeLength,
              decoration: const InputDecoration(
                labelText: 'Salary Range',
                prefixIcon: Icon(Icons.attach_money),
              ),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _locationController,
              maxLength: AppConstants.maxLocationLength,
              decoration: const InputDecoration(
                labelText: 'Location',
                prefixIcon: Icon(Icons.location_on_outlined),
              ),
            ),
            const SizedBox(height: 16),
            DropdownButtonFormField<ApplicationStatus>(
              initialValue: _status,
              decoration: const InputDecoration(
                labelText: 'Status',
                prefixIcon: Icon(Icons.flag_outlined),
              ),
              items: ApplicationStatus.values.map((status) {
                return DropdownMenuItem(
                  value: status,
                  child: Text(_statusLabel(status)),
                );
              }).toList(),
              onChanged: (v) {
                if (v != null) setState(() => _status = v);
              },
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _notesController,
              decoration: const InputDecoration(
                labelText: 'Notes',
                prefixIcon: Icon(Icons.notes),
                alignLabelWithHint: true,
              ),
              maxLines: 4,
              maxLength: AppConstants.maxNotesLength,
              buildCounter:
                  (
                    context, {
                    required currentLength,
                    required isFocused,
                    maxLength,
                  }) => currentLength == 0
                  ? null
                  : Text('$currentLength/$maxLength'),
            ),
            const SizedBox(height: 16),
            if (_resumeId == null)
              OutlinedButton.icon(
                onPressed: _pickResume,
                icon: const Icon(Icons.upload_file),
                label: const Text('Attach Resume (optional)'),
              )
            else
              // Show the attached resume as a chip with an explicit remove
              // action; a raw ID alone is hard to verify and impossible to
              // detach once picked.
              InputChip(
                avatar: const Icon(Icons.description_outlined, size: 18),
                label: Text(
                  'Resume ${_shortResumeId(_resumeId!)}',
                  overflow: TextOverflow.ellipsis,
                ),
                onDeleted: () => setState(() => _resumeId = null),
                deleteButtonTooltipMessage: 'Detach resume',
              ),
            const SizedBox(height: 24),
            ElevatedButton(
              onPressed: isLoading ? null : _submit,
              child: isLoading
                  ? SizedBox(
                      height: 20,
                      width: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Theme.of(context).colorScheme.onPrimary,
                      ),
                    )
                  : const Text('Save Application'),
            ),
          ],
        ),
      ),
    );
  }

  String _statusLabel(ApplicationStatus status) => status.label;

  /// Keeps long resume IDs readable inside the attachment chip.
  String _shortResumeId(String id) {
    final trimmed = id.trim();
    if (trimmed.length <= 12) return trimmed;
    return '${trimmed.substring(0, 8)}…${trimmed.substring(trimmed.length - 3)}';
  }
}
