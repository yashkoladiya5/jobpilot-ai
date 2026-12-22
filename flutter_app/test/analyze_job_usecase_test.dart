import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_job_usecase.dart';

class _FakeAiRepository implements AiRepository {
  int analyzeCalls = 0;
  String? lastDescription;
  String? lastJobId;

  @override
  Future<Either<Failure, JobAnalysis>> analyzeJobDescription(
    String jobDescription, {
    String? jobId,
  }) async {
    analyzeCalls++;
    lastDescription = jobDescription;
    lastJobId = jobId;
    return const Left(Failure.serverFailure(message: 'not used'));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('blank descriptions are rejected before the network call', () async {
    final repository = _FakeAiRepository();
    final result = await AnalyzeJobUseCase(repository).call('   ');
    expect(result.isLeft(), isTrue);
    expect(repository.analyzeCalls, 0);
  });

  test('oversized descriptions are rejected', () async {
    final repository = _FakeAiRepository();
    final result = await AnalyzeJobUseCase(repository).call('x' * 20001);
    expect(result.isLeft(), isTrue);
    expect(repository.analyzeCalls, 0);
  });

  test('blank job ids are normalized to null', () async {
    final repository = _FakeAiRepository();
    await AnalyzeJobUseCase(repository).call('A valid description', jobId: '  ');
    expect(repository.analyzeCalls, 1);
    expect(repository.lastJobId, isNull);
    expect(repository.lastDescription, 'A valid description');
  });
}
