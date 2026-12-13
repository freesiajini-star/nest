# 로컬 한국어 OCR 구성

- 엔진: Tesseract.js 7.0.0 및 Tesseract.js Core (Apache-2.0)
- 한국어 모델: `kor.traineddata`, `tesseract-ocr/tessdata_best` 저장소의 main 브랜치에서 받음
- 한국어 모델 라이선스는 `lang/TESSDATA-LICENSE.txt` 참조
- 웹 워커는 같은 출처의 HTTP 또는 HTTPS에서만 동작한다. `file://` 미리보기에서는 Chrome 보안 정책으로 실행할 수 없다.
- 선택한 이미지와 OCR 내용은 앱에서 외부로 전송하지 않는다.
- OCR 추출 결과는 후보로만 보여주며 사용자가 계정·방향·금액을 확인한 뒤 적용한다.
