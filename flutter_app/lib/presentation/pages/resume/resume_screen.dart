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
  List<Resume>? _lastResumes;

  @override
  void initState() {
    super.initState();
    context.read<ResumeBloc>().add(const LoadResumes());
  }

  Future<void> _pickAndUploadFile() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf', 'doc', 'docx', 'txt'],
    );
    if (!mounted) return;

    if (result == null || result.files.isEmpty) return;

    final file = result.files.first;
    if (file.path == null) return;

    // Reject oversized files before the confirmation dialog and network call.
    if (file.size > AppConstants.maxResumeFileSizeBytes) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            '${file.name} is ${_formatFileSize(file.size)}. '
            'The maximum upload size is '
            '${AppConstants.maxResumeFileSizeBytes ~/ (1024 * 1024)} MB.',
          ),
          backgroundColor: AppColors.error,
        ),
      );
      return;
    }

    final confirmed = await _showFileConfirmation(file);
    if (confirmed == true && mounted) {
      context.read<ResumeBloc>().add(UploadResume(file.path!));
    }
  }

  Future<bool?> _showFileConfirmation(PlatformFile file) async {
    final isPdf = _isPdf(file.name);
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
                Icon(
                  isPdf ? Icons.picture_as_pdf : Icons.description_outlined,
                  color: isPdf ? AppColors.error : AppColors.primary,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    file.name,
                    style: Theme.of(ctx).textTheme.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              'Size: ${_formatFileSize(file.size)}',
              style: Theme.of(ctx).textTheme.bodySmall?.copyWith(
                color: Theme.of(
                  context,
                ).colorScheme.onSurface.withValues(alpha: 0.65),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Upload'),
          ),
        ],
      ),
    );
  }

  Future<bool> _confirmDelete(Resume resume) async {
    return await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Row(
              children: [
                Icon(Icons.warning_amber_rounded, color: AppColors.error),
                SizedBox(width: 8),
                Text('Delete Resume'),
              ],
            ),
            content: Text(
              'Are you sure you want to delete "${resume.fileName}"? '
              'This action cannot be undone.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: Text(
                  'Cancel',
                  style: TextStyle(
                    color: Theme.of(
                      context,
                    ).colorScheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
              ),
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: Theme.of(context).colorScheme.error,
                  foregroundColor: Theme.of(context).colorScheme.onError,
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
      appBar: AppBar(title: const Text('Resumes')),
      floatingActionButton: FloatingActionButton(
        onPressed: _pickAndUploadFile,
        tooltip: 'Upload Resume',
        child: const Icon(Icons.upload_file),
      ),
      body: BlocConsumer<ResumeBloc, ResumeState>(
        listener: (context, state) {
          state.maybeWhen(
            uploadSuccess: (resume) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text('${resume.fileName} uploaded successfully'),
                  backgroundColor: AppColors.success,
                ),
              );
            },
            operationSuccess: (message) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(message),
                  backgroundColor: AppColors.success,
                ),
              );
            },
            error: (message) {
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(message),
                  backgroundColor: AppColors.error,
                ),
              );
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
              initial: () => const SizedBox.shrink(),
              loading: () => _lastResumes != null
                  ? _buildResumeList(_lastResumes!)
                  : const _ResumeShimmer(),
              resumesLoaded: (resumes) {
                _lastResumes = resumes;
                return _buildResumeList(resumes);
              },
              uploadSuccess: (_) => _lastResumes != null
                  ? _buildResumeList(_lastResumes!)
                  : const SizedBox.shrink(),
              operationSuccess: (_) => _lastResumes != null
                  ? _buildResumeList(_lastResumes!)
                  : const SizedBox.shrink(),
              error: (message) => ErrorDisplay(
                message: message,
                onRetry: () =>
                    context.read<ResumeBloc>().add(const LoadResumes()),
              ),
              orElse: () => const SizedBox.shrink(),
            ),
          );
        },
      ),
    );
  }

  String _loadingMessage(ResumeLoading state) {
    return 'Updating your resume vault...';
  }

  Widget _buildResumeList(List<Resume> resumes) {
    if (resumes.isEmpty) {
      return EmptyState(
        icon: Icons.upload_file,
        message: 'Your resume vault is empty',
        subtitle:
            'Upload a PDF or Word document to unlock instant AI matching, skill extraction, and personalized cover letters.',
        actionLabel: 'Upload Resume',
        onAction: _pickAndUploadFile,
      );
    }

    return RefreshIndicator(
      onRefresh: () async {
        final bloc = context.read<ResumeBloc>();
        // Fire the reload first, then await its resulting state.
        bloc.add(const LoadResumes());
        try {
          await bloc.stream.firstWhere(
            (s) => s is ResumesLoaded || s is ResumeError,
          );
        } on StateError {
          // Bloc was closed before the refresh completed.
        }
      },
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
              onTap: () =>
                  context.read<ResumeBloc>().add(SetPrimaryResume(resume.id)),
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
    return Container(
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
                  primaryResume != null
                      ? 'Primary Resume: ${primaryResume.fileName}'
                      : 'No primary resume set',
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
    );
  }

  bool _isPdf(String fileName) {
    return fileName.toLowerCase().endsWith('.pdf');
  }

  String _formatFileSize(int bytes) {
    if (bytes <= 0) return '0 B';
    if (bytes < 1024) return '$bytes B';
    if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
    return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  }
}

class _ResumeShimmer extends StatelessWidget {
  const _ResumeShimmer();
  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.only(top: 8, bottom: 88),
      children: List.generate(
        3,
        (_) => const Padding(
          padding: EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          child: ShimmerPlaceholder(width: double.infinity, height: 72),
        ),
      ),
    );
  }
}
