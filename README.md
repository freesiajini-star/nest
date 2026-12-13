# NEST 가족 재무관리

현재는 브라우저에서 동작하는 프로토타입입니다. 화면의 예시 거래는 가상 데이터입니다. 거래 입력과 설정은 기본적으로 이 브라우저에 저장됩니다. Google 로그인과 수동 Firebase 백업·복원 UI를 추가했지만, Google 로그인 제공자와 보안 규칙을 Firebase에서 활성화·검증하고 사이트를 배포해야 실제로 사용할 수 있습니다.

## 로컬 미리보기
Windows PowerShell에서 `start-preview.ps1`을 실행하고 표시되는 localhost 주소를 여세요. OCR은 file:// 미리보기에서는 브라우저 보안 제한으로 작동하지 않으므로 localhost 또는 HTTPS에서 실행해야 합니다. 이미지 OCR은 브라우저 안에서 처리하도록 구성되어 있습니다.

## Firebase 구성
Firebase 프로젝트 `nest-68983`과 웹 앱 `nest`가 등록되어 있습니다. `.firebaserc`, `firebase-config.js`, `firebase.json`은 해당 프로젝트를 가리킵니다. 기본 Firestore 데이터베이스는 Standard 에디션이며 `asia-northeast3` 리전에 있습니다. 웹 클라이언트는 reCAPTCHA Enterprise App Check를 초기화하지만 Firebase Console의 앱 등록과 enforcement 설정은 별도입니다.

Google 로그인 후 **암호화 백업**을 직접 누르면 암호를 설정하고, NEST 백업을 브라우저에서 AES-GCM으로 암호화한 뒤 Firestore에 업로드합니다. 암호는 저장하거나 업로드하지 않습니다. 잊으면 복구할 수 없으므로 안전하게 보관하세요. **백업 복원**은 같은 암호가 필요하며, 기존 브라우저 데이터를 바꾸기 전에 확인창이 표시됩니다. **클라우드 삭제**는 저장된 암호화 백업 전체를 영구 삭제합니다. 자동 동기화는 아직 없으며, 두 PC에서 쓰려면 변경한 쪽에서 백업하고 다른 쪽에서 복원해야 합니다.

사이트를 처음 열면 기기 암호를 설정합니다. 저장한 거래·자산·구성원·분류·현금·고정비 데이터는 브라우저에서 AES-GCM으로 암호화되고, 새로고침할 때 암호를 입력해야 합니다. 5분 미사용 또는 1분 이상 탭을 떠나 있으면 자동 잠금됩니다. 암호를 잊으면 로컬 데이터는 복구할 수 없습니다. Google 로그아웃은 Firebase 연결만 끊고, 암호화된 로컬 데이터는 유지합니다.

Firestore/Storage 보안 규칙과 데이터 경계는 `BACKEND-SETUP.md`, `firestore.rules`, `storage.rules`를 참고하세요. Firestore 규칙은 Emulator 테스트 후 배포합니다. Hosting 미리보기 주소는 7일간 유지됩니다.

## 주의
이 저장소는 공개 저장소입니다. 실제 금융 거래 내역, 캡처, 자격증명, 비밀 키를 올리지 마세요. 앱에 포함된 예시 데이터는 가상 예시입니다. App Check는 미리보기에서 등록과 토큰 발급을 확인했지만 Firestore/Auth enforcement는 아직 꺼져 있습니다. 운영 도메인과 운영 배포, 요청 지표 확인을 마친 뒤 enforcement를 켜기 전까지 실제 금융자료를 운영용으로 넣지 마세요.
