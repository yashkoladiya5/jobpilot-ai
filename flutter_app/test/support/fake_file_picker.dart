import 'package:file_picker/file_picker.dart';

/// Scripted [FilePicker] platform double: returns whatever [result] the test
/// staged and records every pick call. It extends rather than implements
/// [FilePicker] so the platform-interface token verification passes.
class FakeFilePicker extends FilePicker {
  FakeFilePicker(this.result);

  /// Returned by [pickFiles]; a null value simulates a cancelled picker.
  FilePickerResult? result;

  int pickCalls = 0;

  /// The extension whitelist the screen passed on the last pick.
  List<String>? lastAllowedExtensions;

  @override
  Future<FilePickerResult?> pickFiles({
    String? dialogTitle,
    String? initialDirectory,
    FileType type = FileType.any,
    List<String>? allowedExtensions,
    Function(FilePickerStatus)? onFileLoading,
    bool allowCompression = true,
    int compressionQuality = 30,
    bool allowMultiple = false,
    bool withData = false,
    bool withReadStream = false,
    bool lockParentWindow = false,
    bool readSequential = false,
  }) async {
    pickCalls++;
    lastAllowedExtensions = allowedExtensions;
    return result;
  }
}

/// Stages a picked file with the fields the resume screen reads.
PlatformFile pickedFile({
  required String name,
  String? path = '/tmp/picked-file',
  int size = 1024,
}) => PlatformFile(name: name, path: path, size: size);

/// Wraps [files] the way the real plugin packages a pick result.
FilePickerResult pickResult(List<PlatformFile> files) =>
    FilePickerResult(files);