import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/interview_result.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';

void main() {
  group('InterviewSession.fromJson loose payload handling', () {
    test('parses string numbers and ignores non-list questions', () {
      final session = InterviewSession.fromJson({
        'id': 99,
        'companyName': null,
        'questions': 'broken',
        'totalQuestions': '4',
        'answeredQuestions': '2',
        'score': '72.5',
        'createdAt': 12345,
      });

      expect(session.id, '');
      expect(session.companyName, '');
      expect(session.questions, isEmpty);
      expect(session.totalQuestions, 4);
      expect(session.answeredQuestions, 2);
      expect(session.score, 72.5);
      expect(session.progress, 0.5);
    });

    test('derives counts from questions when numeric fields are malformed', () {
      final session = InterviewSession.fromJson({
        'questions': [
          {'id': 'q1', 'question': 'Why?', 'answer': 'Because'},
          {'id': 'q2', 'question': 'How?'},
        ],
        'totalQuestions': -3,
        'answeredQuestions': 'nope',
        'score': 'Infinity',
      });

      expect(session.totalQuestions, 2);
      expect(session.answeredQuestions, 1);
      expect(session.score, isNull);
      expect(session.clampedScore, isNull);
      expect(session.progress, 0.5);
    });
  });

  group('InterviewResult.fromJson loose payload handling', () {
    test('drops non-finite categories and parses string scores', () {
      final result = InterviewResult.fromJson({
        'overallScore': '88',
        'categoryScores': {
          'communication': '75',
          'technical': 80.5,
          'broken': 'high',
          'nan': double.nan,
          'infinite': double.infinity,
          42: 60,
        },
        'strengths': ['  Clear  ', '', 3, 'Structured'],
        'improvements': 'not-list',
        'summary': 123,
      });

      expect(result.overallScore, 88);
      expect(result.categoryScores.keys, containsAll(['communication', 'technical', '42']));
      expect(result.categoryScores.length, 3);
      expect(result.strengths, ['Clear', 'Structured']);
      expect(result.improvementAreas, isEmpty);
      expect(result.summary, '');
    });

    test('collapses malformed overall scores and keeps finite categories', () {
      final result = InterviewResult.fromJson({
        'overallScore': null,
        'categoryScores': {
          'communication': double.nan,
          'technical': 70,
        },
      });

      expect(result.overallScore, 0);
      expect(result.categoryScores, {'technical': 70.0});
      expect(result.averageCategoryScore, 70);
    });
  });
}
