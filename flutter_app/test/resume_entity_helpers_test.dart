import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';

Resume _resume({String fileName = 'Ada_Lovelace.pdf', int? size}) => Resume(
      id: 'r1',
      userId: 'u1',
      fileName: fileName,
      filePath: '/tmp/$fileName',
      fileSize: size,
    );

void main() {
  test('displayName strips the extension and keeps the base name', () {
    expect(_resume().displayName, 'Ada_Lovelace');
    expect(_resume(fileName: 'noext').displayName, 'noext');
  });

  test('fileName getters ignore surrounding whitespace', () {
    final padded = _resume(fileName: '  Ada_Lovelace.PDF  ');
    expect(padded.fileExtension, 'pdf');
    expect(padded.displayName, 'Ada_Lovelace');
    expect(padded.isSupportedType, isTrue);
  });

  test('isPdf and isWordDocument classify by extension', () {
    expect(_resume().isPdf, isTrue);
    expect(_resume(fileName: 'cv.docx').isWordDocument, isTrue);
    expect(_resume(fileName: 'cv.doc').isWordDocument, isTrue);
    expect(_resume(fileName: 'cv.txt').isWordDocument, isFalse);
  });

  test('size helpers round up and enforce the limit', () {
    expect(_resume(size: 2048).sizeInKb, 2);
    expect(_resume(size: 11 * 1024 * 1024).isWithinSizeLimit(), isFalse);
    expect(_resume(size: 1024).isWithinSizeLimit(), isTrue);
    expect(_resume().isWithinSizeLimit(), isTrue);
  });
}
