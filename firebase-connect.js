import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();
const authButton = document.getElementById("firebaseAuthButton");
const backupButton = document.getElementById("firebaseBackupButton");
const restoreButton = document.getElementById("firebaseRestoreButton");
const status = document.getElementById("firebaseStatus");
const householdStorageKey = "nest-firebase-household-v1";
const maxBackupBytes = 25 * 1024 * 1024;
const chunkBytes = 450_000;
const maxChunks = 64;

window.NEST_FIREBASE = Object.freeze({ app, auth, db });

function showStatus(message, state = "local") {
  if (!status) return;
  status.textContent = message;
  status.dataset.state = state;
}

function authErrorMessage(error) {
  if (error?.code === "auth/operation-not-allowed") return "Firebase Console에서 Google 로그인을 먼저 켜 주세요.";
  if (error?.code === "auth/unauthorized-domain") return "현재 주소를 Firebase Authentication 승인 도메인에 추가해 주세요.";
  if (error?.code === "auth/popup-blocked") return "팝업이 차단됐습니다. 브라우저에서 NEST 팝업을 허용해 주세요.";
  if (error?.code === "auth/popup-closed-by-user") return "로그인 창이 닫혔습니다. 데이터는 이 기기에 남아 있습니다.";
  return "Firebase 로그인에 실패했습니다. 네트워크와 로그인 설정을 확인해 주세요.";
}

async function ensureHousehold(user) {
  const householdId = localStorage.getItem(householdStorageKey) || user.uid;
  const memberRef = doc(db, "households", householdId, "members", user.uid);
  try {
    const memberSnapshot = await getDoc(memberRef);
    if (memberSnapshot.exists()) {
      if (memberSnapshot.data().status !== "active") throw new Error("이 가족 공간의 구성원 권한이 비활성 상태입니다.");
      localStorage.setItem(householdStorageKey, householdId);
      return householdId;
    }
  } catch (error) {
    if (error?.code !== "permission-denied" && error?.code !== "firestore/permission-denied") throw error;
  }

  try {
    await setDoc(doc(db, "households", householdId), {
      name: (user.displayName || "우리 가족") + "의 NEST",
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // A prior attempt may have created the household and stopped before its owner member.
    if (error?.code !== "permission-denied" && error?.code !== "firestore/permission-denied") throw error;
  }
  await setDoc(memberRef, {
    personId: "family_shared",
    role: "owner",
    status: "active",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  localStorage.setItem(householdStorageKey, householdId);
  return householdId;
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function uploadCloudBackup() {
  const user = auth.currentUser;
  if (!user || !window.NEST_APP?.exportBackup) throw new Error("먼저 Google 로그인을 해 주세요.");
  if (!window.confirm("이 브라우저의 NEST 백업 전체를 Firebase 프로젝트 nest에 업로드할까요? 거래, 자산·부채, 보험·연금, 현금·상품권, 고정비, 분류 규칙이 포함됩니다. 원본 금융 파일과 캡처 이미지는 포함되지 않습니다.")) return;

  const householdId = await ensureHousehold(user);
  const backup = window.NEST_APP.exportBackup();
  const bytes = new TextEncoder().encode(JSON.stringify(backup));
  if (!bytes.length || bytes.length > maxBackupBytes) throw new Error("백업이 25MB를 넘습니다. 앱에서 백업 파일로 나누어 보관해 주세요.");
  const chunks = [];
  for (let offset = 0; offset < bytes.length; offset += chunkBytes) chunks.push(bytesToBase64(bytes.subarray(offset, offset + chunkBytes)));
  if (chunks.length > maxChunks) throw new Error("백업 조각 수가 허용 범위를 넘었습니다.");

  const snapshotRef = doc(collection(db, "households", householdId, "syncSnapshots"));
  const chunkCollection = collection(db, "households", householdId, "syncSnapshots", snapshotRef.id, "chunks");
  for (let start = 0; start < chunks.length; start += 8) {
    const batch = writeBatch(db);
    chunks.slice(start, start + 8).forEach((payload, relativeIndex) => {
      const chunkIndex = start + relativeIndex;
      const chunkRef = doc(chunkCollection, String(chunkIndex).padStart(3, "0"));
      batch.set(chunkRef, { snapshotId: snapshotRef.id, chunkIndex, payload, createdAt: serverTimestamp() });
    });
    await batch.commit();
  }

  await setDoc(snapshotRef, {
    format: "nest-data-v1",
    chunkCount: chunks.length,
    byteLength: bytes.length,
    createdBy: user.uid,
    createdAt: serverTimestamp(),
    complete: true,
  });
  showStatus("클라우드 백업 완료 · 다른 기기에서 복원 가능", "signed-in");
}

async function restoreLatestBackup() {
  const user = auth.currentUser;
  if (!user || !window.NEST_APP?.restoreBackup) throw new Error("먼저 Google 로그인을 해 주세요.");
  const householdId = await ensureHousehold(user);
  const snapshotQuery = query(collection(db, "households", householdId, "syncSnapshots"), orderBy("createdAt", "desc"), limit(1));
  const snapshots = await getDocs(snapshotQuery);
  if (snapshots.empty) {
    showStatus("아직 클라우드 백업이 없습니다.", "signed-in");
    return;
  }
  const snapshot = snapshots.docs[0];
  const metadata = snapshot.data();
  if (metadata.format !== "nest-data-v1" || metadata.complete !== true
      || !Number.isInteger(metadata.chunkCount) || metadata.chunkCount < 1 || metadata.chunkCount > maxChunks
      || !Number.isInteger(metadata.byteLength) || metadata.byteLength < 1 || metadata.byteLength > maxBackupBytes) {
    throw new Error("클라우드 백업 정보가 올바르지 않습니다.");
  }
  const chunkSnapshot = await getDocs(collection(db, "households", householdId, "syncSnapshots", snapshot.id, "chunks"));
  const chunks = chunkSnapshot.docs.map((item) => item.data()).sort((a, b) => a.chunkIndex - b.chunkIndex);
  if (chunks.length !== metadata.chunkCount || chunks.some((chunk, index) => chunk.snapshotId !== snapshot.id || chunk.chunkIndex !== index)) {
    throw new Error("백업 파일 일부가 누락되어 복원할 수 없습니다.");
  }
  const parts = chunks.map((chunk) => base64ToBytes(chunk.payload));
  const restoredBytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    restoredBytes.set(part, offset);
    offset += part.length;
  }
  if (restoredBytes.length !== metadata.byteLength) throw new Error("백업 크기 검증에 실패했습니다.");
  const backup = JSON.parse(new TextDecoder().decode(restoredBytes));
  if (backup.format !== "nest-data-v1") throw new Error("지원하지 않는 NEST 백업 형식입니다.");
  if (await window.NEST_APP.restoreBackup(backup)) showStatus("클라우드 백업을 이 기기에 복원했습니다.", "signed-in");
}

onAuthStateChanged(auth, (user) => {
  if (authButton) authButton.textContent = user ? "로그아웃" : "Google 로그인";
  if (backupButton) backupButton.hidden = !user;
  if (restoreButton) restoreButton.hidden = !user;
  if (user) showStatus("로그인됨 · 자동 동기화 전, 백업은 직접 실행", "signed-in");
  else showStatus("이 기기에 저장 중 · 클라우드 연결 전", "local");
});

authButton?.addEventListener("click", async () => {
  if (authButton.disabled) return;
  authButton.disabled = true;
  try {
    if (auth.currentUser) return await signOut(auth);
    await setPersistence(auth, browserLocalPersistence);
    await signInWithPopup(auth, provider);
  } catch (error) {
    showStatus(authErrorMessage(error), "error");
  } finally {
    authButton.disabled = false;
  }
});

backupButton?.addEventListener("click", async () => {
  backupButton.disabled = true;
  showStatus("Firebase에 백업 중…", "signed-in");
  try { await uploadCloudBackup(); }
  catch (error) { showStatus(error?.message || "클라우드 백업에 실패했습니다.", "error"); }
  finally { backupButton.disabled = false; }
});

restoreButton?.addEventListener("click", async () => {
  restoreButton.disabled = true;
  showStatus("최신 클라우드 백업을 확인 중…", "signed-in");
  try { await restoreLatestBackup(); }
  catch (error) { showStatus(error?.message || "클라우드 복원에 실패했습니다.", "error"); }
  finally { restoreButton.disabled = false; }
});
