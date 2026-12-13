# NEST 가족 재무관리

현재는 브라우저에서 동작하는 프로토타입입니다. 화면의 예시 거래는 가상 데이터입니다. 거래 입력과 일부 설정은 현재 브라우저의 localStorage에만 저장되며 Firebase 계정 동기화는 아직 구현되지 않았습니다.

## 로컬 미리보기
Windows PowerShell에서 `start-preview.ps1`을 실행하고 표시되는 localhost 주소를 여세요. OCR은 file:// 미리보기에서는 브라우저 보안 제한으로 작동하지 않으므로 localhost 또는 HTTPS에서 실행해야 합니다. 이미지 OCR은 브라우저 안에서 처리하도록 구성되어 있습니다.

## Firebase 구성
Firebase 프로젝트 `nest-68983`과 웹 앱 `nest`가 등록되어 있습니다. `.firebaserc`, `firebase-config.js`, `firebase.json`은 해당 프로젝트를 가리킵니다. 기본 Firestore 데이터베이스는 Standard 에디션이며 `asia-northeast3` 리전에 있습니다. 로그인 UI와 Firestore 동기화는 아직 앱에 연결되지 않았고, 현재 거래 데이터는 이 브라우저에만 저장됩니다.

Firestore/Storage 보안 규칙 초안과 데이터 경계는 `BACKEND-SETUP.md`, `firestore.rules`, `storage.rules`를 참고하세요. 규칙을 Emulator에서 검증한 뒤 배포해야 합니다. Firebase Hosting 설정은 준비했지만 아직 사이트를 배포하지 않았습니다.

## 주의
이 저장소는 공개 저장소입니다. 실제 금융 거래 내역, 캡처, 자격증명, 비밀 키를 올리지 마세요. 앱에 포함된 예시 데이터는 가상 예시입니다.
