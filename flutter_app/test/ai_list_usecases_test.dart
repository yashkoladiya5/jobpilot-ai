import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_history_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analyses_usecase.dart';

/// Scripted [AiRepository] covering only the four list endpoints the AI
/// history usecases consume; every other member throws if touched.
class ScriptedAiRepository implements AiRepository {
  ScriptedAiRepository({
    this.jobAnalyses = const [],
    this.resumeAnalyses = const [],
    this.careerInsight,
    this.careerInsightsHistory = const [],
    this.failure,
  });

  final List<JobAnalysis> jobAnalyses;
  final List<ResumeAnalysis> resumeAnalyses;
  final CareerInsight? careerInsight;
  final List<CareerInsight> careerInsightsHistory;
  final Failure? failure;

  int jobAnalysesCalls = 0;
  int resumeAnalysesCalls = 0;
  int careerInsightsCalls = 0;
  int careerInsightsHistoryCalls = 0;

  @override
  Future<Either<Failure, List<JobAnalysis>>> getJobAnalyses() async {
    jobAnalysesCalls++;
    if (failure != null) return Left(failure!);
    return Right(jobAnalyses);
  }

  @override
  Future<Either<Failure, List<ResumeAnalysis>>> getResumeAnalyses() async {
    resumeAnalysesCalls++;
    if (failure != null) return Left(failure!);
    return Right(resumeAnalyses);
  }

  @override
  Future<Either<Failure, CareerInsight>> getCareerInsights() async {
    careerInsightsCalls++;
    if (failure != null) return Left(failure!);
    return Right(careerInsight ?? _insight(60));
  }

  @override
  Future<Either<Failure, List<CareerInsight>>> getCareerInsightsHistory() async {
    careerInsightsHistoryCalls++;
    if (failure != null) return Left(failure!);
    return Right(careerInsightsHistory);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      throw UnimplementedError('${invocation.memberName}');
}

JobAnalysis jobAnalysis(String id, DateTime analyzedAt) => JobAnalysis(
      id: id,
      jobId: 'job-$id',
      description: 'A role',
      analyzedAt: analyzedAt,
      requiredSkills: const [],
      preferredSkills: const [],
      experienceRequired: '3 years',
      missingSkills: const [],
      matchScore: 80,
      recommendations: const [],
    );

ResumeAnalysis resumeAnalysis(String id, DateTime createdAt) => ResumeAnalysis(
      id: id,
      resumeId: 'res-$id',
      resumeFileName: '$id.pdf',
      atsScore: 75,
      strengths: const [],
      weaknesses: const [],
      missingKeywords: const [],
      suggestions: const [],
      experienceSummary: 'Experienced',
      skillsSummary: 'Flutter',
      recruiterFeedback: 'Solid',
      createdAt: createdAt,
    );

CareerInsight _insight(double score) => CareerInsight(
      careerScore: score,
      interviewReadiness: score,
      resumeStrength: score,
      jobMatchQuality: score,
      applicationSuccessRate: score,
      skillGaps: const [],
      recommendations: const [],
      history: const [],
    );

void main() {
  group('GetJobAnalysesUseCase', () {
    test('returns analyses newest-first regardless of API ordering', () async {
      final repository = ScriptedAiRepository(jobAnalyses: [
        jobAnalysis('old', DateTime(2026)),
        jobAnalysis('newest', DateTime(2026, 6)),
        jobAnalysis('middle', DateTime(2026, 3)),
      ]);

      final result = await GetJobAnalysesUseCase(repository).call();

      expect(result.isRight(), isTrue);
      final ordered = result.getOrElse(() => fail('expected success'));
      expect(ordered.map((analysis) => analysis.id), [
        'newest',
        'middle',
        'old',
      ]);
      expect(repository.jobAnalysesCalls, 1);
    });

    test('passes repository failures through untouched', () async {
      const failure = Failure.serverFailure(message: 'down');
      final repository = ScriptedAiRepository(failure: failure);

      final result = await GetJobAnalysesUseCase(repository).call();

      expect(result.isLeft(), isTrue);
      result.fold(
        (error) => expect(error, same(failure)),
        (_) => fail('expected failure'),
      );
    });

    test('keeps an empty history empty', () async {
      final repository = ScriptedAiRepository();
      final result = await GetJobAnalysesUseCase(repository).call();
      expect(result.getOrElse(() => fail('expected success')), isEmpty);
    });
  });

  group('GetResumeAnalysesUseCase', () {
    test('returns analyses newest-first for consistent list ordering',
        () async {
      final repository = ScriptedAiRepository(resumeAnalyses: [
        resumeAnalysis('old', DateTime(2026, 2)),
        resumeAnalysis('newest', DateTime(2026, 7)),
      ]);

      final result = await GetResumeAnalysesUseCase(repository).call();

      final ordered = result.getOrElse(() => fail('expected success'));
      expect(ordered.map((analysis) => analysis.id), ['newest', 'old']);
      expect(repository.resumeAnalysesCalls, 1);
    });

    test('passes repository failures through untouched', () async {
      const failure = Failure.networkFailure(message: 'offline');
      final repository = ScriptedAiRepository(failure: failure);

      final result = await GetResumeAnalysesUseCase(repository).call();

      expect(result.isLeft(), isTrue);
    });
  });

  group('GetCareerInsightsUseCase', () {
    test('delegates to the repository exactly once', () async {
      final repository = ScriptedAiRepository(careerInsight: _insight(72));

      final result = await GetCareerInsightsUseCase(repository).call();

      expect(result.isRight(), isTrue);
      expect(
        result.getOrElse(() => fail('expected success')).careerScore,
        72,
      );
      expect(repository.careerInsightsCalls, 1);
    });

    test('passes repository failures through untouched', () async {
      final repository =
          ScriptedAiRepository(failure: const Failure.serverFailure(message: 'x'));

      final result = await GetCareerInsightsUseCase(repository).call();

      expect(result.isLeft(), isTrue);
      expect(repository.careerInsightsCalls, 1);
    });
  });

  group('GetCareerInsightsHistoryUseCase', () {
    test('returns the history list from the repository', () async {
      final repository = ScriptedAiRepository(careerInsightsHistory: [
        _insight(50),
        _insight(60),
      ]);

      final result = await GetCareerInsightsHistoryUseCase(repository).call();

      final history = result.getOrElse(() => fail('expected success'));
      expect(history.length, 2);
      expect(repository.careerInsightsHistoryCalls, 1);
    });

    test('passes repository failures through untouched', () async {
      final repository =
          ScriptedAiRepository(failure: const Failure.serverFailure(message: 'x'));

      final result = await GetCareerInsightsHistoryUseCase(repository).call();

      expect(result.isLeft(), isTrue);
    });
  });
}