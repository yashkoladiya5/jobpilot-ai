import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_state.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_state.dart';

void main() {
  const user = User(id: 'u1', email: 'ada@example.com', name: 'Ada');

  test('auth state exposes the user only when authenticated', () {
    expect(const Authenticated(user: user).userOrNull, same(user));
    expect(const AuthInitial().userOrNull, isNull);
    expect(const Authenticated(user: user).isAuthenticated, isTrue);
    expect(const AuthLoading().isBusy, isTrue);
  });

  test('auth errors fall back to non-empty copy', () {
    expect(const AuthError(message: '  ').errorMessage,
        'Authentication failed.');
    expect(const AuthInitial().errorMessage, isNull);
  });

  test('job state exposes list and detail data safely', () {
    final job = JobApplication(
      id: 'j1',
      companyName: 'Acme',
      role: 'Dev',
      status: ApplicationStatus.applied,
      appliedDate: DateTime.utc(2026, 1, 1),
    );
    expect(JobsLoaded([job]).jobCount, 1);
    expect(JobDetailLoaded(job).jobOrNull, same(job));
    expect(const JobLoading().isBusy, isTrue);
    expect(const JobError(' ').errorMessage, 'Job request failed.');
    expect(const JobInitial().jobsOrNull, isNull);
  });
}
