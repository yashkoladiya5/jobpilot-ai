import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_state.dart';

InterviewSession _session() => InterviewSession(
      id: 's1',
      companyName: 'Acme',
      role: 'Engineer',
      status: 'in_progress',
      totalQuestions: 2,
      answeredQuestions: 0,
      questions: const [],
      createdAt: DateTime.utc(2026, 1, 1),
    );

void main() {
  test('activeSession resolves loaded, generated, and result states', () {
    final session = _session();
    expect(InterviewSessionLoaded(session).activeSession, same(session));
    expect(InterviewGenerated(session).activeSession, same(session));
    expect(InterviewInitial().activeSession, isNull);
  });

  test('isSubmitting only matches the submitting state', () {
    expect(InterviewAnswerSubmitting().isSubmitting, isTrue);
    expect(InterviewLoading().isSubmitting, isFalse);
  });
}
