import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';

JobApplication _job({
  ApplicationStatus status = ApplicationStatus.applied,
  String? notes,
  String? location,
  String? resumeId,
}) =>
    JobApplication(
      id: 'j1',
      companyName: 'Acme Corp',
      role: 'Flutter Engineer',
      status: status,
      appliedDate: DateTime.now().subtract(const Duration(days: 3)),
      notes: notes,
      location: location,
      resumeId: resumeId,
    );

void main() {
  test('matchesQuery searches company, role, location, and notes', () {
    final job = _job(location: 'Remote', notes: 'Referred by Ada');
    expect(job.matchesQuery('acme'), isTrue);
    expect(job.matchesQuery('flutter'), isTrue);
    expect(job.matchesQuery('remote'), isTrue);
    expect(job.matchesQuery('ada'), isTrue);
    expect(job.matchesQuery('nope'), isFalse);
    expect(job.matchesQuery('   '), isTrue);
  });

  test('nextStatus walks the pipeline and stops at terminals', () {
    expect(_job(status: ApplicationStatus.saved).nextStatus, ApplicationStatus.applied);
    expect(_job(status: ApplicationStatus.applied).nextStatus, ApplicationStatus.interview);
    expect(_job(status: ApplicationStatus.interview).nextStatus, ApplicationStatus.offer);
    expect(_job(status: ApplicationStatus.offer).nextStatus, isNull);
    expect(_job(status: ApplicationStatus.rejected).nextStatus, isNull);
  });

  test('previousStatus supports undo for active stages', () {
    expect(_job(status: ApplicationStatus.interview).previousStatus, ApplicationStatus.applied);
    expect(_job(status: ApplicationStatus.offer).previousStatus, ApplicationStatus.interview);
    expect(_job(status: ApplicationStatus.saved).previousStatus, isNull);
  });

  test('hasResume requires a non-blank id', () {
    expect(_job(resumeId: '  ').hasResume, isFalse);
    expect(_job(resumeId: 'r1').hasResume, isTrue);
  });
}
