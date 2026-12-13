# Firebase 백엔드 준비 초안

이 폴더에는 NEST의 Firebase 경로, 보안 규칙, CLI 규칙 설정 초안을 둔다. 실제 Firebase 프로젝트 ID와 인증 설정은 아직 연결하지 않았다. 이 규칙은 Emulator에서 검증한 뒤에만 배포해야 한다.

## 보안 경계

- 모든 사용자 데이터는 `households/{householdId}` 아래에 둔다.
- 로그인 UID가 `members/{uid}` 문서에 있고 `status == active`일 때만 가족 데이터에 접근한다.
- 역할은 `owner`, `admin`, `editor`, `viewer`로 나눈다. 구성원은 읽기, editor 이상은 거래·자산·가져오기 기록 수정, admin 이상은 구성원과 분류 관리, 삭제는 admin 이상으로 제한한다.
- `ownerId`는 `people` 문서 ID 또는 예약값 `clinic`, `family_shared`, `unassigned`를 가리킨다.
- 자산과 부채는 같은 스냅샷 문서 구조를 사용하되 `isLiability`로 구분한다. 날짜별 스냅샷을 더하지 않는다.
- 가져오기 기록에는 묶음 요약만 저장한다. 원본 금융 파일과 행 전체는 Firestore/Storage에 저장하지 않는다.
- Storage는 기본 거부 상태다. 파일의 브라우저 미리보기만 구현되어 있고 업로드 경로는 없다.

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
```

거래 금액은 0 이상의 원 단위 정수로 저장하고, 수입·지출 방향은 별도 필드로 둔다. `date`와 `asOfDate`는 `YYYY-MM-DD` 문자열이다. 월별 합계는 거래 원장에서 계산한다. 자산 화면은 선택된 기준일을 표시하고 해당 기준일의 스냅샷만 집계한다.

## 초기 설정 순서

1. Firebase 프로젝트와 Authentication 제공자를 결정한다.
2. Firestore를 잠금 모드로 만들고 이 폴더의 규칙을 Emulator에서 검증한다.
3. 인증 UID로 household 문서를 만들고 본인 member 문서를 owner로 등록한다.
4. people와 기본 categories를 만든다.
5. 규칙 테스트에서 비로그인, 다른 household UID, viewer 쓰기, editor 쓰기, 필드 위조, 삭제 권한을 확인한다.
6. 테스트가 통과한 뒤에만 Firebase 프로젝트 ID를 별도 로컬 설정에 추가한다.

Cloud Firestore Security Rules는 쿼리 결과에서 권한 없는 문서만 걸러내는 필터가 아니므로, 앱 쿼리는 household 경계를 따라야 한다. Admin/server SDK는 Firestore Rules를 우회하므로, 이후 서버 처리를 추가하면 Google Cloud IAM도 별도 점검해야 한다.

## 미완료

- Firebase 프로젝트/지역/Authentication 제공자 선택
- 규칙 Emulator 테스트 및 인덱스 정의
- 가족 초대 절차와 member 문서의 관리 UI
- 웹앱의 Firebase SDK 연결
- 배포 환경별 config 관리
- 실제 파일의 중복 판별에 사용할 원본 식별자 결정
