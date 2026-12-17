import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';

void main() {
  group('ApiResponseModel', () {
    test('hasData is true only for successful envelopes with a payload', () {
      const ok = ApiResponseModel<int>(success: true, message: '', data: 1);
      const noPayload = ApiResponseModel<int>(success: true, message: '');
      const failed = ApiResponseModel<int>(success: false, message: 'x', data: 1);

      expect(ok.hasData, isTrue);
      expect(noPayload.hasData, isFalse);
      expect(failed.hasData, isFalse);
    });

    test('messageOr falls back when the backend message is blank', () {
      const blank = ApiResponseModel<void>(success: true, message: '   ');
      const filled = ApiResponseModel<void>(success: true, message: 'Saved');

      expect(blank.messageOr('Fallback'), 'Fallback');
      expect(filled.messageOr('Fallback'), 'Saved');
    });

    test('mapData transforms the payload and preserves meta', () {
      const response = ApiResponseModel<int>(
        success: true,
        message: 'ok',
        data: 21,
        meta: {'page': 1},
      );

      final mapped = response.mapData((value) => value * 2);

      expect(mapped.data, 42);
      expect(mapped.meta, {'page': 1});
      expect(mapped.success, isTrue);
      expect(mapped.message, 'ok');
    });

    test('fromJson accepts loosely typed meta maps', () {
      final response = ApiResponseModel<int>.fromJson(
        <String, dynamic>{
          'success': true,
          'message': 'ok',
          'data': 1,
          'meta': <dynamic, dynamic>{'page': 2, 3: 'ignored'},
        },
        null,
      );

      expect(response.meta, {'page': 2});
    });

    test('mapData keeps null payloads null', () {
      const response = ApiResponseModel<int>(success: true, message: '');

      final mapped = response.mapData((value) => value.toString());

      expect(mapped.data, isNull);
    });
  });
}
