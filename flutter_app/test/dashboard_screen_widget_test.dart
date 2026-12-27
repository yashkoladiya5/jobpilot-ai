import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/repositories/auth_repository.dart';
import 'package:jobpilot_ai/domain/repositories/dashboard_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/login_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/logout_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/register_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/dashboard/get_stats_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_state.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/dashboard/dashboard_screen.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

class FakeDashboardRepository implements DashboardRepository {
  int calls = 0;
  Future<Either<Failure, DashboardStats>> Function()? onGetStats;
  Future<Either<Failure, DashboardStats>> Function()? onRefreshStats;

  @override
  Future<Either<Failure, DashboardStats>> getStats() {
    calls++;
    return onGetStats?.call() ??
        Future.value(const Right(DashboardStats(
          totalApplications: 0,
          byStatus: [],
          recentApplications: [],
          recentActivity: 0,
          resumeCount: 0,
        )));
  }

  @override
  Future<Either<Failure, DashboardStats>> refreshStats() {
    return onRefreshStats?.call() ?? getStats();
  }
}

class FakeAuthRepository implements AuthRepository {
  @override
  Future<Either<Failure, User>> login(String email, String password) async =>
      Right(User(id: '1', email: email, name: 'Test User'));

  @override
  Future<Either<Failure, User>> register(
          String email, String password, String name) async =>
      Right(User(id: '1', email: email, name: name));

  @override
  Future<Either<Failure, Unit>> logout() async => const Right(unit);

  @override
  Future<bool> isAuthenticated() async => false;

  @override
  Future<Either<Failure, User>> getMe() async =>
      const Right(User(id: '1', email: 'me@example.com', name: 'Me'));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

CareerInsight buildInsight() => CareerInsight(
      careerScore: 82,
      interviewReadiness: 75,
      resumeStrength: 90,
      jobMatchQuality: 85,
      applicationSuccessRate: 60,
      skillGaps: const ['Kubernetes'],
      recommendations: const ['Practice system design'],
      history: const [],
    );

DashboardStats buildStats() => DashboardStats(
      totalApplications: 12,
      byStatus: const [
        StatusCount(status: 'SAVED', count: 2),
        StatusCount(status: 'APPLIED', count: 6),
        StatusCount(status: 'INTERVIEW', count: 3),
        StatusCount(status: 'OFFER', count: 1),
      ],
      recentApplications: [
        RecentApplication(
          id: 'job-1',
          companyName: 'Acme',
          role: 'Flutter Engineer',
          status: 'INTERVIEW',
          appliedDate: DateTime.utc(2026, 1, 10),
        ),
      ],
      recentActivity: 4,
      resumeCount: 1,
    );

void main() {
  late FakeDashboardRepository dashboardRepository;
  late _MockAiRepository aiRepository;
  late DashboardBloc dashboardBloc;
  late CareerInsightsBloc insightsBloc;
  late AuthBloc authBloc;

  setUp(() {
    dashboardRepository = FakeDashboardRepository();
    aiRepository = _MockAiRepository();
    when(() => aiRepository.getCareerInsights())
        .thenAnswer((_) async => Right(buildInsight()));

    dashboardBloc = DashboardBloc(
      getStatsUseCase: GetStatsUseCase(dashboardRepository),
    );
    insightsBloc = CareerInsightsBloc(
      GetCareerInsightsUseCase(aiRepository),
    );
    authBloc = AuthBloc(
      LoginUseCase(FakeAuthRepository()),
      RegisterUseCase(FakeAuthRepository()),
      LogoutUseCase(FakeAuthRepository()),
    );
  });

  tearDown(() async {
    await dashboardBloc.close();
    await insightsBloc.close();
    await authBloc.close();
  });

  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: MultiBlocProvider(
          providers: [
            BlocProvider<DashboardBloc>.value(value: dashboardBloc),
            BlocProvider<CareerInsightsBloc>.value(value: insightsBloc),
            BlocProvider<AuthBloc>.value(value: authBloc),
          ],
          child: const DashboardScreen(),
        ),
      ),
    );
    // Blocs settle on the real event loop; pump past the shimmer frames.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('shows the loading shimmer while stats are in flight',
      (tester) async {
    dashboardRepository.onGetStats =
        () => Completer<Either<Failure, DashboardStats>>().future;

    await pumpScreen(tester);

    expect(find.byType(ShimmerPlaceholder), findsWidgets);
    expect(find.text('Total Applications'), findsNothing);
  });

  testWidgets('surfaces the error message and retries the load',
      (tester) async {
    var failed = false;
    dashboardRepository.onGetStats = () async {
      if (!failed) {
        failed = true;
        return const Left(Failure.serverFailure(message: 'Dashboard offline'));
      }
      return Right(buildStats());
    };

    await pumpScreen(tester);

    expect(find.text('Dashboard offline'), findsOneWidget);

    await tester.tap(find.text('Try Again'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    expect(dashboardRepository.calls, greaterThanOrEqualTo(2));
    expect(find.text('Total Applications'), findsOneWidget);
  });

  testWidgets('shows the empty state for a fresh account', (tester) async {
    await pumpScreen(tester);

    expect(find.text('No applications tracked'), findsOneWidget);
  });

  testWidgets('renders the stats grid and recent applications', (tester) async {
    dashboardRepository.onGetStats = () async => Right(buildStats());

    await pumpScreen(tester);

    expect(find.text('Total Applications'), findsOneWidget);
    expect(find.text('12'), findsOneWidget);
    expect(find.text('Acme'), findsWidgets);
  });

  testWidgets('asks for confirmation and only logs out on confirm',
      (tester) async {
    dashboardRepository.onGetStats = () async => Right(buildStats());

    await pumpScreen(tester);

    await tester.tap(find.byTooltip('Log out'));
    await tester.pumpAndSettle();
    expect(find.text('Log out?'), findsOneWidget);

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(find.text('Log out?'), findsNothing);
    expect(authBloc.state, isNot(isA<Unauthenticated>()));

    await tester.tap(find.byTooltip('Log out'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Log Out'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    await tester.pump();

    expect(authBloc.state, isA<Unauthenticated>());
  });
}