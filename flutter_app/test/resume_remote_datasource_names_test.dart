import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/datasources/remote/resume_remote_datasource.dart';

void main() {
  group('sanitizeUploadName', () {
    test('strips directory components and C0/C1 control characters', () {
      expect(sanitizeUploadName('/Users/me/cv.pdf'), 'cv.pdf');
      expect(sanitizeUploadName(r'C:\docs\cv.docx'), 'cv.docx');
      expect(sanitizeUploadName('/tmp/cv\u0000.pdf'), 'cv.pdf');
      expect(sanitizeUploadName('/tmp/cv\u0085.pdf'), 'cv.pdf');
      expect(sanitizeUploadName('/tmp/cv\u009b.pdf'), 'cv.pdf');
      expect(sanitizeUploadName('/tmp/cv\n.pdf'), 'cv.pdf');
    });

    test('falls back to resume when nothing remains after sanitizing', () {
      expect(sanitizeUploadName('/tmp/\u0000\u0085'), 'resume');
      expect(sanitizeUploadName('   '), 'resume');
    });

    test('preserves unicode letters and supported extension casing', () {
      expect(sanitizeUploadName('/tmp/Résumé.PDF'), 'Résumé.PDF');
    });
  });
}
