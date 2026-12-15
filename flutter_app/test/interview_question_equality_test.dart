import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';

InterviewQuestion _question({String? answer}) => InterviewQuestion(
      id: 'q1',
      question: 'Tell me about yourself',
      category: 'behavioral',
      difficulty: 'easy',
      answer: answer,
    );

void main() {
  test('questions with identical fields are equal', () {
    expect(_question(), _question());
    expect(_question().hashCode, _question().hashCode);
  });

  test('answers change equality', () {
    expect(_question(), isNot(_question(answer: 'I build apps.')));
  });
}
