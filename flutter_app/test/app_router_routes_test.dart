import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/router/app_router.dart';
import 'package:jobpilot_ai/router/auth_guard.dart';

/// Walks the go_router tree and maps every named route to its full path.
Map<String, String> _collectRoutes(List<RouteBase> routes, [String prefix = '']) {
  final result = <String, String>{};

  String join(String base, String path) {
    if (path.startsWith('/')) return path;
    return base.endsWith('/') ? '$base$path' : '$base/$path';
  }

  for (final route in routes) {
    if (route is GoRoute) {
      final fullPath = join(prefix, route.path);
      if (route.name != null) result[route.name!] = fullPath;
      result.addAll(_collectRoutes(route.routes, fullPath));
    } else if (route is StatefulShellRoute) {
      for (final branch in route.branches) {
        result.addAll(_collectRoutes(branch.routes, prefix));
      }
    } else if (route is ShellRoute) {
      result.addAll(_collectRoutes(route.routes, prefix));
    }
  }
  return result;
}

void main() {
  late Map<String, String> routes;

  setUp(() {
    final appRouter = AppRouter(authGuard: AuthGuard());
    routes = _collectRoutes(appRouter.router.configuration.routes);
  });

  test('declares every named route with its full path', () {
    const expected = <String, String>{
      'onboarding': '/onboarding',
      'splash': '/splash',
      'login': '/login',
      'register': '/register',
      'dashboard': '/dashboard',
      'jobs': '/jobs',
      'jobCreate': '/jobs/create',
      'jobDetail': '/jobs/:id',
      'jobEdit': '/jobs/:id/edit',
      'resumes': '/resumes',
      'aiHub': '/ai',
      'resumeAnalyses': '/ai/resume/analyses',
      'resumeAnalysis': '/ai/resume/:resumeId/analysis',
      'jobAnalyze': '/ai/job/analyze',
      'jobAnalysisDetail': '/ai/job/analysis/:analysisId',
      'jobAnalyses': '/ai/job/analyses',
      'aiMatch': '/ai/match',
      'interviewSessions': '/ai/interview/sessions',
      'interviewSession': '/ai/interview/session/:sessionId',
      'interviewResult': '/ai/interview/result/:sessionId',
      'careerInsights': '/ai/insights',
      'coverLetter': '/ai/cover-letter',
      'coverLetters': '/ai/cover-letters',
      'pipelineAnalytics': '/ai/pipeline',
    };

    expect(routes, expected);
  });

  test('route names are unique across groups and branches', () {
    final names = routes.keys.toList();
    expect(names.toSet().length, names.length);
  });

  test('path constants used by navigation resolve to declared routes', () {
    // The three AI path constants that screens pass to context.go() must
    // match the router table exactly.
    expect(routes.containsValue(AppConstants.aiCoverLetterRoute), isTrue);
    expect(routes.containsValue(AppConstants.aiInterviewSessionsRoute), isTrue);
    expect(routes.containsValue(AppConstants.aiPipelineRoute), isTrue);
  });
}
