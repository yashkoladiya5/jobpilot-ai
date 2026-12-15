import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
  static const int _maxJobUrlLength = 2048;

  static final List<TextInputFormatter> _singleLineFormatters = [
    FilteringTextInputFormatter.deny(RegExp(r'[\r\n]')),
  ];
  static final List<TextInputFormatter> _urlFormatters = [
    FilteringTextInputFormatter.deny(RegExp(r'\s')),
  ];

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
  bool _saved = false;

  bool get _hasUnsavedChanges {
    if (_saved) return false;
    final job = widget.job;
    return _companyNameController.text.trim() != job.companyName.trim() ||
        _roleController.text.trim() != job.role.trim() ||
        _jobUrlController.text.trim() != (job.jobUrl ?? '').trim() ||
        _salaryRangeController.text.trim() != (job.salaryRange ?? '').trim() ||
        _locationController.text.trim() != (job.location ?? '').trim() ||
        _notesController.text.trim() != (job.notes ?? '').trim() ||
        _status != job.status ||
        _resumeId != job.resumeId;
  }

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

  Widget? _focusedCounter(
    BuildContext context, {
    required int currentLength,
    required bool isFocused,
    required int? maxLength,
  }) {
    if (!isFocused || maxLength == null) return null;
    return Text('$currentLength/$maxLength');
  }

  Future<void> _pickResume() async {
    final id = await showResumeIdDialog(
      context,
      title: 'Attach Resume',
      initialValue: _resumeId,
    );
    if (id == null || !mounted) return;
    final error = Validators.identifier(id);
    if (error != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error)),
      );
      return;
    }
    setState(() => _resumeId = id.trim());
  }

  Future<void> _handlePop(bool didPop, Object? result) async {
    if (didPop) return;
    if (!_hasUnsavedChanges) {
      if (mounted) Navigator.of(context).pop();
      return;
    }
    final discard = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Discard changes?'),
        content: const Text('Your edits will not be saved.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Keep editing'),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Discard'),
          ),
        ],
      ),
    );
    if (!mounted || discard != true) return;
    Navigator.of(context).pop();
  }

  void _submit() {
    if (_submitRequested) return;
    if (!(_formKey.currentState?.validate() ?? false)) return;

    FocusScope.of(context).unfocus();
    setState(() => _submitRequested = true);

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
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: _handlePop,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Edit Job Application'),
        ),
        body: BlocConsumer<JobBloc, JobState>(
          listener: (context, state) {
            if (!mounted) return;
            if (state is JobOperationSuccess) {
              _saved = true;
              _submitRequested = false;
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text(state.message)),
              );
              context.pop();
            } else if (state is JobError && _submitRequested) {
              setState(() => _submitRequested = false);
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
            final isSaving = state is JobLoading || _submitRequested;
            return _buildForm(context, isLoading: isSaving);
          },
        ),
      ),
    );
  }

  Widget _buildForm(BuildContext context, {required bool isLoading}) {
    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      child: AutofillGroup(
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
                autofillHints: const [AutofillHints.organizationName],
                inputFormatters: _singleLineFormatters,
                buildCounter: _focusedCounter,
                decoration: const InputDecoration(
                  labelText: 'Company Name',
                  prefixIcon: Icon(Icons.business),
                ),
                validator: (v) => Validators.compose([
                  () => Validators.requiredField(v, 'Company name'),
                  () => Validators.maxLength(
                    v,
                    AppConstants.maxCompanyNameLength,
                    'Company name',
                  ),
                ]),
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _roleController,
                textCapitalization: TextCapitalization.words,
                textInputAction: TextInputAction.next,
                maxLength: AppConstants.maxRoleLength,
                autofillHints: const [AutofillHints.jobTitle],
                inputFormatters: _singleLineFormatters,
                buildCounter: _focusedCounter,
                decoration: const InputDecoration(
                  labelText: 'Role',
                  prefixIcon: Icon(Icons.work_outline),
                ),
                validator: (v) => Validators.compose([
                  () => Validators.requiredField(v, 'Role'),
                  () => Validators.maxLength(
                    v,
                    AppConstants.maxRoleLength,
                    'Role',
                  ),
                ]),
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _jobUrlController,
                maxLength: _maxJobUrlLength,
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
                autofillHints: const [AutofillHints.url],
                inputFormatters: _urlFormatters,
                buildCounter: _focusedCounter,
                validator: (v) => Validators.compose([
                  () => Validators.url(v),
                  () => Validators.maxLength(v, _maxJobUrlLength, 'Job URL'),
                ]),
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
                textInputAction: TextInputAction.next,
                inputFormatters: _singleLineFormatters,
                buildCounter: _focusedCounter,
                validator: (v) => Validators.compose([
                  () => Validators.salaryRange(v),
                  () => Validators.maxLength(
                    v,
                    AppConstants.maxSalaryRangeLength,
                    'Salary range',
                  ),
                ]),
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _locationController,
                textCapitalization: TextCapitalization.words,
                textInputAction: TextInputAction.next,
                maxLength: AppConstants.maxLocationLength,
                autofillHints: const [AutofillHints.addressCity],
                inputFormatters: _singleLineFormatters,
                buildCounter: _focusedCounter,
                decoration: const InputDecoration(
                  labelText: 'Location',
                  prefixIcon: Icon(Icons.location_on_outlined),
                ),
                validator: (v) => Validators.maxLength(
                  v,
                  AppConstants.maxLocationLength,
                  'Location',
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
                textInputAction: TextInputAction.newline,
                validator: (v) => Validators.multilineText(
                  v,
                  maxLength: AppConstants.maxNotesLength,
                ),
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
