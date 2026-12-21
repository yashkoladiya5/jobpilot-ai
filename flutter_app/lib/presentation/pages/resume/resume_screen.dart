import 'dart:async';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_state.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/loading_overlay.dart';
import 'package:jobpilot_ai/presentation/widgets/resume_card.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class ResumeScreen extends StatefulWidget {
  const ResumeScreen({super.key});

  @override
  State<ResumeScreen> createState() => _ResumeScreenState();
}

class _ResumeScreenState extends State<ResumeScreen> {
  static const Map<String, String> _mimeTypesByExtension = {
    'pdf': 'application/pdf',
    'doc': 'application/msword',
    'docx':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'txt': 'text/plain',
  };

  List<Resume>? _lastResumes;
  bool _isUploading = false;

  @override
  void initState() {
    super.initState();
    context.read<ResumeBloc>().add(const LoadResumes());
  }

  Future<void> _pickAndUploadFile() async {
    if (_isUploading) {
      _showSnackBar(
        'An upload is already in progress. Please wait for it to finish.',
        background: AppColors.warning,
      );
      return;
    }

    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: _mimeTypesByExtension.keys.toList(),
    );
    if (!mounted) return;

    if (result == null || result.files.isEmpty) return;

    final file = result.files.first;
    final path = file.path?.trim();
    if (path == null || path.isEmpty) {
      _showSnackBar(
        'That file could not be read. Please choose it again.',
        background: AppColors.error,
      );
      return;
    }

    final validationError = _validateFile(file);
    if (validationError != null) {
      _showSnackBar(validationError, background: AppColors.error);
      return;
    }

    if (_isDuplicate(file.name)) {
      _showSnackBar(
        '"${file.name}" is already in your resume vault.',
        background: AppColors.error,
      );
      return;
    }

    final confirmed = await _showFileConfirmation(file);
    if (confirmed != true || !mounted) return;

    setState(() => _isUploading = true);
    context.read<ResumeBloc>().add(UploadResume(path));
  }

  String? _validateFile(PlatformFile file) {
    final extension = _extensionOf(file.name);
    final mimeType = extension == null ? null : _mimeTypesByExtension[extension];
    if (!AppConstants.isAllowedResumeMimeType(mimeType)) {
      final allowed = _mimeTypesByExtension.keys
          .map((value) => value.toUpperCase())
          .join(', ');
      return 'Unsupported file type. Upload a $allowed file.';
    }
    if (file.size <= 0) {
      return '${file.name} appears to be empty. Choose a file with content.';
    }
    if (file.size > AppConstants.maxResumeFileSizeBytes) {
      return '${file.name} is ${_formatFileSize(file.size)}. '
          'The maximum upload size is ${AppConstants.maxResumeFileSizeMb} MB.';
    }
    return null;
  }

  bool _isDuplicate(String fileName) {
    final normalized = fileName.trim().toLowerCase();
    return _lastResumes?.any(
          (resume) => resume.fileName.trim().toLowerCase() == normalized,
        ) ??
        false;
  }

  Future<bool?> _showFileConfirmation(PlatformFile file) async {
    final isPdf = _isPdf(file.name);
    final theme = Theme.of(context);
    final successColor = theme.brightness == Brightness.dark
        ? AppColors.darkSuccess
        : AppColors.success;
    return showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Upload Resume'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                ExcludeSemantics(
                  child: Icon(
                    isPdf ? Icons.picture_as_pdf : Icons.description_outlined,
                    color: isPdf ? AppColors.error : AppColors.primary,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    file.name,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(ctx).textTheme.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              '${_fileTypeLabel(file.name)} · ${_formatFileSize(file.size)}',
              style: Theme.of(ctx).textTheme.bodySmall?.copyWith(
                color: Theme.of(
                  ctx,
                ).colorScheme.onSurface.withValues(alpha: 0.65),
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                ExcludeSemantics(
                  child: Icon(
                    Icons.verified_outlined,
                    size: 16,
                    color: successColor,
                  ),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    'Format and size look good',
                    style: Theme.of(ctx).textTheme.bodySmall?.copyWith(
                      color: successColor,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
        actions: [
          TextButton(
            style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(minimumSize: const Size(0, 48)),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Upload'),
          ),
        ],
      ),
    );
  }

  Future<bool> _confirmDelete(Resume resume) async {
    final theme = Theme.of(context);
    final errorColor = theme.brightness == Brightness.dark
        ? AppColors.errorLight
        : theme.colorScheme.error;
    return await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Row(
              children: [
                ExcludeSemantics(
                  child: Icon(Icons.warning_amber_rounded, color: errorColor),
                ),
                const SizedBox(width: 8),
                const Flexible(child: Text('Delete Resume')),
              ],
            ),
            content: Text(
              'Are you sure you want to delete "${resume.fileName}"? '
              'This action cannot be undone.',
            ),
            actions: [
              TextButton(
                style: TextButton.styleFrom(minimumSize: const Size(0, 48)),
                onPressed: () => Navigator.of(ctx).pop(false),
                child: Text(
                  'Cancel',
                  style: TextStyle(
                    color: Theme.of(
                      ctx,
                    ).colorScheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
              ),
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: errorColor,
                  foregroundColor: theme.brightness == Brightness.dark
                      ? AppColors.darkBackground
                      : theme.colorScheme.onError,
                  minimumSize: const Size(0, 48),
                ),
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text('Delete Permanently'),
              ),
            ],
          ),
        ) ??
        false;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Resumes'),
        bottom: _isUploading
            ? const PreferredSize(
                preferredSize: Size.fromHeight(3),
                child: LinearProgressIndicator(
                  minHeight: 3,
                  semanticsLabel: 'Uploading resume',
                ),
              )
            : null,
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: _isUploading ? null : _pickAndUploadFile,
        tooltip: _isUploading ? 'Upload in progress' : 'Upload Resume',
        child: _isUploading
            ? const SizedBox(
                width: 22,
                height: 22,
                child: CircularProgressIndicator(strokeWidth: 2.5),
              )
            : const Icon(Icons.upload_file),
      ),
      body: BlocConsumer<ResumeBloc, ResumeState>(
        listener: (context, state) {
          state.maybeWhen(
            uploadSuccess: (resume) {
              if (_isUploading) setState(() => _isUploading = false);
              _showSnackBar(
                '${resume.fileName} uploaded successfully',
                background: AppColors.success,
              );
            },
            operationSuccess: (message) {
              _showSnackBar(message, background: AppColors.success);
            },
            resumesLoaded: (_) {
              if (_isUploading) setState(() => _isUploading = false);
            },
            error: (message) {
              if (_isUploading) setState(() => _isUploading = false);
              _showSnackBar(message, background: AppColors.error);
            },
            orElse: () {},
          );
        },
        builder: (context, state) {
          final isLoading = state is ResumeLoading;
          final showOverlay = isLoading && _lastResumes != null;
          return LoadingOverlay(
            isLoading: showOverlay,
            message: showOverlay ? _loadingMessage(state) : null,
            child: state.maybeWhen(
              initial: () => const _ResumeShimmer(),
              loading: () => _lastResumes != null
                  ? _buildResumeList(_lastResumes!)
                  : const _ResumeShimmer(),
              resumesLoaded: (resumes) {
                _lastResumes = resumes;
                return _buildResumeList(resumes);
              },
              uploadSuccess: (_) => _lastResumes != null
                  ? _buildResumeList(_lastResumes!)
                  : const _ResumeShimmer(),
              operationSuccess: (_) => _lastResumes != null
                  ? _buildResumeList(_lastResumes!)
                  : const _ResumeShimmer(),
              error: (message) => _buildErrorState(message),
              orElse: () => const SizedBox.shrink(),
            ),
          );
        },
      ),
    );
  }

  Widget _buildErrorState(String message) {
    return RefreshIndicator(
      onRefresh: _refreshResumes,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.only(top: 24, bottom: 96),
        children: [
          SizedBox(height: MediaQuery.sizeOf(context).height * 0.15),
          ErrorDisplay(
            message: message,
            onRetry: () => context.read<ResumeBloc>().add(const LoadResumes()),
          ),
        ],
      ),
    );
  }

  String _loadingMessage(ResumeLoading state) {
    return 'Updating your resume vault...';
  }

  Future<void> _refreshResumes() async {
    final bloc = context.read<ResumeBloc>();
    bloc.add(const LoadResumes());
    try {
      await bloc.stream
          .firstWhere(
            (state) => state is ResumesLoaded || state is ResumeError,
          )
          .timeout(const Duration(seconds: 20));
    } on TimeoutException {
      // Stop the refresh spinner instead of hanging if the bloc never
      // reaches a terminal state.
      return;
    } on StateError {
      return;
    }
  }

  Widget _buildResumeList(List<Resume> resumes) {
    if (resumes.isEmpty) {
      return RefreshIndicator(
        onRefresh: _refreshResumes,
        child: LayoutBuilder(
          builder: (context, constraints) {
            final minHeight = constraints.maxHeight.isFinite
                ? (constraints.maxHeight - 120).clamp(0.0, double.infinity)
                : 0.0;
            return ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.only(top: 24, bottom: 96),
              children: [
                ConstrainedBox(
                  constraints: BoxConstraints(minHeight: minHeight),
                  child: EmptyState(
                    icon: Icons.upload_file,
                    message: 'Your resume vault is empty',
                    subtitle:
                        'Upload a PDF or Word document to unlock instant AI matching, skill extraction, and personalized cover letters.',
                    actionLabel: 'Upload Resume',
                    onAction: _pickAndUploadFile,
                  ),
                ),
              ],
            );
          },
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _refreshResumes,
      child: ListView.builder(
        // Keep pull-to-refresh available when the list is short.
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.only(top: 10, bottom: 96),
        itemCount: resumes.length + 1,
        itemBuilder: (context, index) {
          if (index == 0) {
            return _buildVaultInfoBanner(resumes);
          }
          final resume = resumes[index - 1];
          return Dismissible(
            key: ValueKey(resume.id),
            direction: DismissDirection.endToStart,
            background: Container(
              alignment: Alignment.centerRight,
              padding: const EdgeInsets.only(right: 24),
              margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.error,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(
                Icons.delete_outline,
                color: Theme.of(context).colorScheme.onError,
                size: 28,
                semanticLabel: 'Delete',
              ),
            ),
            confirmDismiss: (direction) async {
              if (!mounted) return false;
              return _confirmDelete(resume);
            },
            onDismissed: (_) {
              context.read<ResumeBloc>().add(DeleteResume(resume.id));
            },
            child: ResumeCard(
              resume: resume,
              onDelete: () async {
                final bloc = context.read<ResumeBloc>();
                if (await _confirmDelete(resume) && mounted) {
                  bloc.add(DeleteResume(resume.id));
                }
              },
              onTap: resume.isPrimary == true
                  ? null
                  : () => context.read<ResumeBloc>().add(
                      SetPrimaryResume(resume.id),
                    ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildVaultInfoBanner(List<Resume> resumes) {
    final theme = Theme.of(context);
    Resume? primaryResume;
    for (final r in resumes) {
      if (r.isPrimary == true) {
        primaryResume = r;
        break;
      }
    }
    final title = primaryResume != null
        ? 'Primary Resume: ${primaryResume.fileName}'
        : 'No primary resume set';
    return Semantics(
      container: true,
      label:
          '$title. Tap any card to set it as your default for job matching and analysis.',
      excludeSemantics: true,
      child: Container(
        margin: const EdgeInsets.fromLTRB(16, 4, 16, 12),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: AppColors.primary.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.primary.withValues(alpha: 0.2)),
        ),
        child: Row(
          children: [
            const Icon(
              Icons.verified_outlined,
              color: AppColors.primary,
              size: 22,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                      color: Theme.of(context).brightness == Brightness.dark
                          ? theme.colorScheme.primary
                          : AppColors.primaryDark,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Tap any card to set it as your default for job matching & analysis',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11,
                      color: Theme.of(
                        context,
                      ).colorScheme.onSurface.withValues(alpha: 0.65),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  String? _extensionOf(String fileName) {
    final dot = fileName.lastIndexOf('.');
    if (dot <= 0 || dot == fileName.length - 1) return null;
    return fileName.substring(dot + 1).toLowerCase();
  }

  String _fileTypeLabel(String fileName) {
    return switch (_extensionOf(fileName)) {
      'pdf' => 'PDF document',
      'doc' || 'docx' => 'Word document',
      'txt' => 'Plain text file',
      _ => 'Unsupported file type',
    };
  }

  bool _isPdf(String fileName) {
    return _extensionOf(fileName) == 'pdf';
  }

  void _showSnackBar(String message, {Color? background}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message), backgroundColor: background));
  }

  String _formatFileSize(int bytes) => AppConstants.formatFileSize(bytes);
}

class _ResumeShimmer extends StatelessWidget {
  const _ResumeShimmer();
  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      liveRegion: true,
      label: 'Loading your resumes',
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.only(top: 8, bottom: 88),
        children: [
          ShimmerPlaceholder.list(
            itemHeight: 76,
            spacing: 12,
            padding: const EdgeInsets.symmetric(horizontal: 16),
          ),
        ],
      ),
    );
  }
}
