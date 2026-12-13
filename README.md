# NEST 가족 재무관리

현재는 브라우저에서 동작하는 프로토타입입니다. 화면의 예시 거래는 가상 데이터입니다. 거래 입력과 설정은 기본적으로 이 브라우저에 저장됩니다. Google 로그인과 수동 Firebase 백업·복원 UI를 추가했지만, Google 로그인 제공자와 보안 규칙을 Firebase에서 활성화·검증하고 사이트를 배포해야 실제로 사용할 수 있습니다.

## 로컬 미리보기
Windows PowerShell에서 `start-preview.ps1`을 실행하고 표시되는 localhost 주소를 여세요. OCR은 file:// 미리보기에서는 브라우저 보안 제한으로 작동하지 않으므로 localhost 또는 HTTPS에서 실행해야 합니다. 이미지 OCR은 브라우저 안에서 처리하도록 구성되어 있습니다.

## Firebase 구성
Firebase 프로젝트 `nest-68983`과 웹 앱 `nest`가 등록되어 있습니다. `.firebaserc`, `firebase-config.js`, `firebase.json`은 해당 프로젝트를 가리킵니다. 기본 Firestore 데이터베이스는 Standard 에디션이며 `asia-northeast3` 리전에 있습니다.

Google 로그인 후 **클라우드 백업**을 직접 누르면 현재 화면의 NEST 백업을 Firestore에 업로드합니다. 업로드 전 확인창이 표시되고, 원본 금융 파일과 캡처 이미지는 제외됩니다. **클라우드 복원**은 최신 백업으로 현재 브라우저 데이터를 바꾸기 전에 다시 확인합니다. 자동 동기화는 아직 없으며, 두 PC에서 쓰려면 변경한 쪽에서 백업하고 다른 쪽에서 복원해야 합니다.

Firestore/Storage 보안 규칙과 데이터 경계는 `BACKEND-SETUP.md`, `firestore.rules`, `storage.rules`를 참고하세요. 규칙을 Emulator에서 검증한 뒤 배포해야 합니다. Firebase Hosting 설정은 준비했지만 아직 사이트를 배포하지 않았습니다.

## 주의
이 저장소는 공개 저장소입니다. 실제 금융 거래 내역, 캡처, 자격증명, 비밀 키를 올리지 마세요. 앱에 포함된 예시 데이터는 가상 예시입니다.
