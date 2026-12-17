import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';

InterviewSession _session({
  String status = 'in_progress',
  int answered = 1,
  double? score,
  List<InterviewQuestion>? questions,
}) =>
    InterviewSession(
      id: 's1',
      companyName: 'Acme',
      role: 'Engineer',
      status: status,
      totalQuestions: 2,
      answeredQuestions: answered,
      score: score,
      questions: questions ??
          [
            InterviewQuestion(
              id: 'q1',
              question: 'Tell me about yourself',
              category: 'behavioral',
              difficulty: 'easy',
              answer: 'I build apps.',
            ),
            InterviewQuestion(
              id: 'q2',
              question: 'Describe a hard bug',
              category: 'technical',
              difficulty: 'medium',
            ),
          ],
      createdAt: DateTime.utc(2026, 1, 1),
    );

void main() {
  test('progress and progressPercent clamp to valid ranges', () {
    final session = _session();
    expect(session.progress, 0.5);
    expect(session.progressPercent, 50);
  });

  test('nextQuestion skips answered questions', () {
    expect(_session().nextQuestion?.id, 'q2');
    final allAnswered = _session(
      answered: 2,
      questions: [
        InterviewQuestion(
          id: 'q1',
          question: 'One',
          category: 'behavioral',
          difficulty: 'easy',
          answer: 'Yes',
        ),
        InterviewQuestion(
          id: 'q2',
          question: 'Two',
          category: 'technical',
          difficulty: 'easy',
          answer: 'Yes',
        ),
      ],
    );
    expect(allAnswered.nextQuestion, isNull);
  });

  test('displayStatus title-cases underscore statuses', () {
    expect(_session(status: 'IN_PROGRESS').displayStatus, 'In progress');
    expect(_session(status: '').displayStatus, 'Unknown');
  });

  test('clampedScore bounds out-of-range scores', () {
    expect(_session(score: 140).clampedScore, 100);
    expect(_session(score: -5).clampedScore, 0);
    expect(_session().clampedScore, isNull);
    expect(_session(score: double.nan).clampedScore, isNull);
    expect(_session(score: double.infinity).clampedScore, isNull);
  });

  test('notStarted requires unanswered questions', () {
    expect(_session(answered: 0).notStarted, isTrue);
    expect(_session(answered: 1).notStarted, isFalse);
  });
}
