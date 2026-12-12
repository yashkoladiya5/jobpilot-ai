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
import 'package:jobpilot_ai/presentation/pages/jobs/resume_id_dialog.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';

class EditJobScreen extends StatefulWidget {
  final JobApplication job;

  const EditJobScreen({super.key, required this.job});

  @override
  State<EditJobScreen> createState() => _EditJobScreenState();
}

class _EditJobScreenState extends State<EditJobScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _companyNameController;
  late final TextEditingController _roleController;
  late final TextEditingController _jobUrlController;
  late final TextEditingController _salaryRangeController;
  late final TextEditingController _locationController;
  late final TextEditingController _notesController;
  late ApplicationStatus _status;
  String? _resumeId;
  bool _submitRequested = false;

  @override
  void initState() {
    super.initState();
    _companyNameController = TextEditingController(text: widget.job.companyName);
    _roleController = TextEditingController(text: widget.job.role);
    _jobUrlController = TextEditingController(text: widget.job.jobUrl ?? '');
    _salaryRangeController =
        TextEditingController(text: widget.job.salaryRange ?? '');
    _locationController = TextEditingController(text: widget.job.location ?? '');
    _notesController = TextEditingController(text: widget.job.notes ?? '');
    _status = widget.job.status;
    _resumeId = widget.job.resumeId;
  }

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
    final id = await showResumeIdDialog(
      context,
      title: 'Attach Resume',
      initialValue: _resumeId,
    );
    if (id == null || !mounted) return;
    setState(() => _resumeId = id);
  }

  void _submit() {
    if (_submitRequested) return;
    if (!_formKey.currentState!.validate()) return;

    _submitRequested = true;

    final params = UpdateJobParams(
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
    );

    context.read<JobBloc>().add(UpdateJob(widget.job.id, params));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Edit Job Application'),
      ),
      body: BlocConsumer<JobBloc, JobState>(
        listener: (context, state) {
          if (state is JobOperationSuccess) {
            _submitRequested = false;
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text(state.message)),
            );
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
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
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
                helperText: 'Optional - link to the original posting',
              ),
              keyboardType: TextInputType.url,
              textInputAction: TextInputAction.next,
              autocorrect: false,
              enableSuggestions: false,
              buildCounter: (context,
                      {required currentLength,
                      required isFocused,
                      maxLength}) =>
                  null,
              validator: Validators.url,
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _salaryRangeController,
              maxLength: AppConstants.maxSalaryRangeLength,
              decoration: const InputDecoration(
                labelText: 'Salary Range',
                hintText: r'$80k – $120k',
                prefixIcon: Icon(Icons.attach_money),
              ),
              buildCounter: (context,
                      {required currentLength,
                      required isFocused,
                      maxLength}) =>
                  null,
              validator: Validators.salaryRange,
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
              validator: Validators.multilineText,
              buildCounter: (context,
                      {required currentLength,
                      required isFocused,
                      maxLength}) =>
                  currentLength == 0 ? null : Text('$currentLength/$maxLength'),
            ),
            const SizedBox(height: 16),
            // Mirror the add screen: show an attached resume as a removable
            // chip instead of a button whose label silently swallows the id.
            if (_resumeId == null)
              OutlinedButton.icon(
                onPressed: _pickResume,
                icon: const Icon(Icons.upload_file),
                label: const Text('Attach Resume (optional)'),
              )
            else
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
                  : const Text('Update Application'),
            ),
          ],
        ),
      ),
    );
  }

  String _statusLabel(ApplicationStatus status) => status.label;

  /// Keeps long resume IDs readable inside the attachment button.
  String _shortResumeId(String id) {
    final trimmed = id.trim();
    if (trimmed.length <= 12) return trimmed;
    return '${trimmed.substring(0, 8)}…${trimmed.substring(trimmed.length - 3)}';
  }
}
