import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';

class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  final _pageController = PageController();
  final _storage = const FlutterSecureStorage();
  int _currentPage = 0;

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  bool _isCompleting = false;

  Future<void> _completeOnboarding(String destination) async {
    // Guard against double taps firing navigation twice.
    if (_isCompleting) return;
    setState(() => _isCompleting = true);
    HapticFeedback.selectionClick();
    try {
      // Bound the secure-storage write so a hanging platform channel cannot
      // stall the finish button; navigation proceeds either way.
      await _storage
          .write(key: AppConstants.onboardingDoneKey, value: 'true')
          .timeout(const Duration(seconds: 3));
    } catch (_) {
      // Storage failures or timeouts must not stop the user from entering.
    }
    if (mounted) {
      context.go(destination);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            if (_currentPage < 2)
              Align(
                alignment: Alignment.topRight,
                child: TextButton(
                  onPressed: _isCompleting
                      ? null
                      : () => _completeOnboarding(AppConstants.loginRoute),
                  child: const Text('Skip'),
                ),
              ),
            Expanded(
              child: PageView(
                controller: _pageController,
                physics: const BouncingScrollPhysics(),
                onPageChanged: (page) {
                  HapticFeedback.selectionClick();
                  setState(() => _currentPage = page);
                },
                children: [
                  _buildPage(
                    icon: Icons.work_outline,
                    title: 'Track Every Application',
                    description:
                        'Keep track of jobs, resumes, and applications all in one place with powerful AI insights.',
                    color: Theme.of(context).colorScheme.primary,
                  ),
                  _buildPage(
                    icon: Icons.auto_awesome,
                    title: 'AI That Helps You Get Hired',
                    description:
                        'Analyze your resume, match with jobs, and ace your interviews with AI guidance tailored to your career goals.',
                    color: Theme.of(context).colorScheme.secondary,
                  ),
                  _buildLastPage(),
                ],
              ),
            ),
            _buildDots(),
            const SizedBox(height: 8),
            Text(
              'Swipe to explore',
              style: Theme.of(context).textTheme.labelSmall?.copyWith(
                color: Theme.of(context)
                    .colorScheme
                    .onSurface
                    .withValues(alpha: 0.45),
                letterSpacing: 0.4,
              ),
              semanticsLabel: 'Swipe left or right to explore onboarding pages',
            ),
            const SizedBox(height: 12),
            if (_currentPage < 2)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 32),
                child: SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: Tooltip(
                    message: 'Go to page ${_currentPage + 2} of 3',
                    child: ElevatedButton(
                      onPressed: () {
                        HapticFeedback.selectionClick();
                        _pageController.nextPage(
                          duration: AppTimingConstants.respectingMotion(
                            context,
                            const Duration(milliseconds: 300),
                          ),
                          curve: Curves.easeInOut,
                        );
                      },
                      style: ElevatedButton.styleFrom(
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: const Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text('Continue'),
                          SizedBox(width: 8),
                          Icon(Icons.arrow_forward, size: 18),
                        ],
                      ),
                    ),
                  ),
                ),
              )
            else
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 32),
                child: SizedBox(
                  width: double.infinity,
                  height: 48,
                  child: ElevatedButton.icon(
                    onPressed: _isCompleting
                        ? null
                        : () => _completeOnboarding(AppConstants.registerRoute),
                    icon: const Icon(Icons.rocket_launch, size: 18),
                    label: const Text('Get Started'),
                  ),
                ),
              ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  Widget _buildPage({
    required IconData icon,
    required String title,
    required String description,
    required Color color,
  }) {
    final theme = Theme.of(context);
    final Color titleColor = theme.colorScheme.onSurface;
    final Color bodyColor =
        theme.colorScheme.onSurface.withValues(alpha: 0.65);

    return LayoutBuilder(
      builder: (context, constraints) => SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 24),
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: constraints.maxHeight - 48),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 140,
                height: 140,
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(32),
                ),
                child: Icon(icon, size: 64, color: color),
              ),
              const SizedBox(height: 40),
              Text(
                title,
                textAlign: TextAlign.center,
                style: theme.textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.bold,
                  color: titleColor,
                ),
              ),
              const SizedBox(height: 16),
              Text(
                description,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyLarge?.copyWith(
                  color: bodyColor,
                  height: 1.4,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildLastPage() {
    return LayoutBuilder(
      builder: (context, constraints) => SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 40, vertical: 24),
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: constraints.maxHeight - 48),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 140,
                height: 140,
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(32),
                ),
                child: Icon(
                  Icons.rocket_launch,
                  size: 64,
                  color: Theme.of(context).colorScheme.primary,
                ),
              ),
              const SizedBox(height: 40),
              Text(
                'Ready to Land Your Dream Job?',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                  fontWeight: FontWeight.bold,
                  color: Theme.of(context).colorScheme.onSurface,
                ),
              ),
              const SizedBox(height: 16),
              Text(
                'Upload your resume, analyze job descriptions, and track your progress',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.65),
                  height: 1.4,
                ),
              ),
              const SizedBox(height: 40),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: _isCompleting
                      ? null
                      : () => _completeOnboarding(AppConstants.registerRoute),
                  child: const Text('Create Account'),
                ),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: _isCompleting
                      ? null
                      : () => _completeOnboarding(AppConstants.loginRoute),
                  child: const Text('I already have an account'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildDots() {
    final theme = Theme.of(context);
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List.generate(3, (index) {
        final isActive = _currentPage == index;
        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () {
            if (!isActive) {
              HapticFeedback.selectionClick();
              _pageController.animateToPage(
                index,
                duration: AppTimingConstants.respectingMotion(
                  context,
                  const Duration(milliseconds: 300),
                ),
                curve: Curves.easeInOut,
              );
            }
          },
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 2),
            child: Semantics(
              button: !isActive,
              label: 'Go to page ${index + 1} of 3',
              selected: isActive,
              child: AnimatedContainer(
                duration: AppTimingConstants.respectingMotion(
                  context,
                  const Duration(milliseconds: 300),
                ),
                margin: const EdgeInsets.symmetric(horizontal: 4),
                width: isActive ? 24 : 8,
                height: 8,
                decoration: BoxDecoration(
                  color: isActive
                      ? theme.colorScheme.primary
                      : theme.colorScheme.primary.withValues(alpha: 0.2),
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
            ),
          ),
        );
      }),
    );
  }
}
