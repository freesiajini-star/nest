# Firebase 백엔드 준비 초안

Firebase 프로젝트 `nest-68983`의 웹 앱 `nest`에 연결되어 있다. 브라우저 앱은 Google 로그인 후 사용자가 직접 누르는 백업·복원 흐름을 포함한다. 실제 금융 데이터는 확인 없이 업로드하지 않으며, 보안 규칙은 Emulator에서 검증한 뒤 배포해야 한다.

## 보안 경계

- 모든 사용자 데이터는 `households/{householdId}` 아래에 둔다.
- 로그인 UID가 `members/{uid}` 문서에 있고 `status == active`일 때만 가족 데이터에 접근한다.
- 역할은 `owner`, `admin`, `editor`, `viewer`로 나눈다. 구성원은 읽기, editor 이상은 거래·자산·가져오기 기록 수정, admin 이상은 구성원과 분류 관리, 삭제는 admin 이상으로 제한한다.
- `ownerId`는 `people` 문서 ID 또는 예약값 `clinic`, `family_shared`, `unassigned`를 가리킨다.
- 자산과 부채는 같은 스냅샷 문서 구조를 사용하되 `isLiability`로 구분한다. 날짜별 스냅샷을 더하지 않는다.
- 가져오기 기록에는 묶음 요약만 저장한다. 원본 금융 파일과 캡처 이미지는 Firestore/Storage에 저장하지 않는다.
- 사용자가 확인하고 12자 이상 암호를 두 번 입력하면 NEST 백업 JSON을 브라우저에서 PBKDF2-SHA256(600,000회)로 키를 만들고 AES-GCM-256으로 암호화한다. 암호와 키는 저장·전송하지 않는다. 같은 암호가 없으면 복원할 수 없다.
- 암호문만 크기 제한된 조각으로 Firestore에 저장한다. owner/admin은 클라우드 백업과 조각 전체를 명시적으로 영구 삭제할 수 있다.
- 이 기기의 거래·자산·가족 구성·분류·현금·고정비 항목은 별도 vault로 분리해 AES-GCM-256으로 브라우저에서 암호화한다. PBKDF2-SHA256 600,000회로 키를 만들고, 키와 평문을 localStorage에 기록하지 않는다. 화면 잠금·로그아웃·유휴 잠금은 앱 런타임을 새로고침해 평문 메모리를 비운다.
- 암호를 잊으면 로컬 vault를 복구할 수 없다. 복구용으로 별도 암호화 클라우드 백업을 유지하고 암호를 안전하게 보관한다.
- Storage는 기본 거부 상태다. 파일의 브라우저 미리보기만 구현되어 있고 업로드 경로는 없다.
- 웹 클라이언트는 reCAPTCHA Enterprise App Check를 Firebase Auth/Firestore 초기화 전에 시작한다. Firebase Console에서 웹 앱 등록이 완료되어야 토큰이 발급된다. 서비스 enforcement는 정상 토큰과 사용량을 확인한 뒤 별도로 켠다.

## 경로와 문서

```text
households/{householdId}
  members/{authUid}                 // personId, role, status
  people/{personId}                 // 표시명, 성인/자녀/공동/병원 구분
  categories/{categoryId}           // 영역, 수입·지출, 상위 분류
  classificationRules/{ruleId}      // 키워드 기준 분류 제안 규칙
  transactions/{transactionId}      // 날짜, 금액, 방향, 영역, 귀속, 분류
  assetSnapshots/{snapshotId}       // 기준일, 귀속, 종류, 평가액, 부채 여부
  imports/{batchId}                 // 가져오기 묶음 요약만
  syncSnapshots/{snapshotId}        // 사용자가 직접 올린 백업의 manifest
    chunks/{chunkId}                // base64 형식의 백업 조각
```

거래 금액은 0 이상의 원 단위 정수로 저장하고, 수입·지출 방향은 별도 필드로 둔다. `date`와 `asOfDate`는 `YYYY-MM-DD` 문자열이다. 월별 합계는 거래 원장에서 계산한다. 자산 화면은 선택된 기준일을 표시하고 해당 기준일의 스냅샷만 집계한다.

## 초기 설정 순서

1. Firebase Authentication에서 Google 로그인 제공자와 승인 도메인을 확인한다.
2. Firestore 규칙과 백업 스냅샷 권한을 Emulator에서 검증한다.
3. 인증 UID로 household 문서를 만들고 본인 member 문서를 owner로 등록한다.
4. people와 기본 categories를 만든다.
5. 규칙 테스트에서 비로그인, 다른 household UID, viewer 쓰기, editor 쓰기, 필드 위조, 삭제 권한을 확인한다.
6. 테스트가 통과한 뒤에만 Firestore 규칙을 Firebase 프로젝트에 배포한다.

Cloud Firestore Security Rules는 쿼리 결과에서 권한 없는 문서만 걸러내는 필터가 아니므로, 앱 쿼리는 household 경계를 따라야 한다. Admin/server SDK는 Firestore Rules를 우회하므로, 이후 서버 처리를 추가하면 Google Cloud IAM도 별도 점검해야 한다.

## 남은 보안·기능 작업

- Google 로그인 제공자와 Firebase 승인 도메인 설정
- 미리보기에서 App Check 토큰 발급을 확인했다. 운영 적용 전에는 키에 운영 도메인 추가, App Check 클라이언트의 운영 배포, 실제 요청 지표 검토, 서비스별 enforcement를 순서대로 진행한다.
- Enforcement가 켜지기 전에는 공개 미리보기로 실제 금융자료를 운영하지 않는다.
- 가족 초대 절차와 member 문서의 관리 UI
- 자동 동기화 및 가족 초대 절차
- 2인 이상 가족 초대와 권한 흐름 구현 및 테스트
- 실제 파일의 중복 판별에 사용할 원본 식별자 결정
