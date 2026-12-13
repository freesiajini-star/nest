import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js";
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
import { firebaseAppCheckSiteKey, firebaseConfig } from "./firebase-config.js";
import { BACKUP_KDF_ITERATIONS, decryptBackupBytes, encryptBackupBytes } from "./backup-crypto.js";

const app = initializeApp(firebaseConfig);
const appCheck = initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(firebaseAppCheckSiteKey),
  isTokenAutoRefreshEnabled: true,
});
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();
const authButton = document.getElementById("firebaseAuthButton");
const backupButton = document.getElementById("firebaseBackupButton");
const restoreButton = document.getElementById("firebaseRestoreButton");
const deleteButton = document.getElementById("firebaseDeleteButton");
const status = document.getElementById("firebaseStatus");
const householdStorageKey = "nest-firebase-household-v1";
const maxBackupBytes = 25 * 1024 * 1024;
const chunkBytes = 450_000;
const maxChunks = 64;

window.NEST_FIREBASE = Object.freeze({ app, appCheck, auth, db });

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

function requestPassphrase(action) {
  const dialog = document.getElementById("backupPassphraseDialog");
  const form = document.getElementById("backupPassphraseForm");
  const first = document.getElementById("backupPassphrase");
  const second = document.getElementById("backupPassphraseConfirm");
  const secondLabel = document.getElementById("backupPassphraseConfirmLabel");
  const error = document.getElementById("backupPassphraseError");
  const submit = document.getElementById("backupPassphraseSubmit");
  if (!dialog || !form || !first || !second || !error) throw new Error("암호 입력창을 불러오지 못했습니다.");
  const isCreation = action !== "복원";
  document.getElementById("backupPassphraseTitle").textContent = `${action} 암호`;
  document.getElementById("backupPassphraseHelp").textContent = isCreation
    ? "12자 이상 암호를 두 번 입력하세요. 잊으면 이 백업은 복원할 수 없습니다."
    : "백업할 때 설정한 암호를 입력하세요. 암호는 저장되거나 전송되지 않습니다.";
  second.hidden = !isCreation;
  secondLabel.hidden = !isCreation;
  second.required = isCreation;
  first.autocomplete = isCreation ? "new-password" : "current-password";
  submit.textContent = action === "백업" ? "암호화 후 백업" : action === "기기 잠금 설정" ? "암호 저장 후 잠금" : "복원 계속";
  first.value = "";
  second.value = "";
  error.textContent = "";
  return new Promise((resolve) => {
    let result = null;
    const close = () => {
      form.removeEventListener("submit", onSubmit);
      document.getElementById("backupPassphraseCancel").removeEventListener("click", onCancel);
      dialog.removeEventListener("close", onClose);
      resolve(result);
    };
    const onClose = () => close();
    const onCancel = () => dialog.close("cancel");
    const onSubmit = (event) => {
      event.preventDefault();
      if (first.value.length < 12 || first.value.length > 256) {
        error.textContent = "암호는 12~256자로 입력해 주세요.";
        first.focus();
        return;
      }
      if (isCreation && first.value !== second.value) {
        error.textContent = "두 암호가 일치하지 않습니다.";
        second.focus();
        second.select();
        return;
      }
      result = first.value;
      dialog.close("success");
    };
    form.addEventListener("submit", onSubmit);
    document.getElementById("backupPassphraseCancel").addEventListener("click", onCancel);
    dialog.addEventListener("close", onClose);
    dialog.showModal();
    first.focus();
  });
}
window.NEST_REQUEST_PASSPHRASE = requestPassphrase;

async function uploadCloudBackup() {
  const user = auth.currentUser;
  if (!user || !window.NEST_APP?.exportBackup) throw new Error("먼저 Google 로그인을 해 주세요.");
  if (!window.confirm("이 브라우저의 NEST 백업 전체를 암호화한 뒤 Firebase에 업로드할까요? 거래, 자산·부채, 보험·연금, 현금·상품권, 고정비, 분류 규칙이 포함됩니다. 원본 금융 파일과 캡처 이미지는 포함되지 않습니다.")) return;

  const passphrase = await requestPassphrase("백업");
  if (!passphrase) return;
  const backup = window.NEST_APP.exportBackup();
  const plainBytes = new TextEncoder().encode(JSON.stringify(backup));
  if (!plainBytes.length || plainBytes.length > maxBackupBytes) throw new Error("백업이 25MB를 넘습니다. 앱에서 백업 파일로 나누어 보관해 주세요.");
  if (!crypto?.subtle) throw new Error("이 브라우저에서 보안 암호화를 사용할 수 없습니다. HTTPS 주소에서 다시 시도해 주세요.");
  const { ciphertext: bytes, salt, iv } = await encryptBackupBytes(plainBytes, passphrase);
  const householdId = await ensureHousehold(user);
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
    format: "nest-encrypted-data-v1",
    encryption: "AES-GCM-256",
    kdf: "PBKDF2-SHA256",
    kdfIterations: BACKUP_KDF_ITERATIONS,
    salt,
    iv,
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
  if (metadata.format !== "nest-encrypted-data-v1" || metadata.encryption !== "AES-GCM-256"
      || metadata.kdf !== "PBKDF2-SHA256" || metadata.kdfIterations !== BACKUP_KDF_ITERATIONS
      || metadata.complete !== true
      || !Number.isInteger(metadata.chunkCount) || metadata.chunkCount < 1 || metadata.chunkCount > maxChunks
      || !Number.isInteger(metadata.byteLength) || metadata.byteLength < 17 || metadata.byteLength > maxBackupBytes + 16
      || typeof metadata.salt !== "string" || typeof metadata.iv !== "string") {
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
  const passphrase = await requestPassphrase("복원");
  if (!passphrase) return;
  let plainBytes;
  try {
    plainBytes = await decryptBackupBytes(restoredBytes, passphrase, metadata.salt, metadata.iv);
  } catch {
    throw new Error("암호가 틀렸거나 백업이 손상됐습니다. 암호를 확인해 주세요.");
  }
  const backup = JSON.parse(new TextDecoder().decode(plainBytes));
  if (backup.format !== "nest-data-v1") throw new Error("지원하지 않는 NEST 백업 형식입니다.");
  if (await window.NEST_APP.restoreBackup(backup)) showStatus("클라우드 백업을 이 기기에 복원했습니다.", "signed-in");
}

async function deleteAllCloudBackups() {
  const user = auth.currentUser;
  if (!user) throw new Error("먼저 Google 로그인을 해 주세요.");
  const householdId = await ensureHousehold(user);
  const snapshotQuery = query(collection(db, "households", householdId, "syncSnapshots"), orderBy("createdAt", "desc"));
  const snapshots = await getDocs(snapshotQuery);
  if (snapshots.empty) {
    showStatus("삭제할 클라우드 백업이 없습니다.", "signed-in");
    return;
  }
  if (!window.confirm(`클라우드 백업 ${snapshots.size}개와 각 암호화 조각을 모두 영구 삭제할까요? 이 작업은 되돌릴 수 없습니다.`)) return;
  for (const snapshot of snapshots.docs) {
    const chunkSnapshot = await getDocs(collection(db, "households", householdId, "syncSnapshots", snapshot.id, "chunks"));
    const refs = [...chunkSnapshot.docs.map((item) => item.ref), snapshot.ref];
    for (let start = 0; start < refs.length; start += 400) {
      const batch = writeBatch(db);
      refs.slice(start, start + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
  }
  showStatus("클라우드 백업을 모두 삭제했습니다.", "signed-in");
}

onAuthStateChanged(auth, (user) => {
  if (authButton) authButton.textContent = user ? "로그아웃" : "Google 로그인";
  if (backupButton) backupButton.hidden = !user;
  if (restoreButton) restoreButton.hidden = !user;
  if (deleteButton) deleteButton.hidden = !user;
  if (user) showStatus("로그인됨 · 자동 동기화 전, 백업은 직접 실행", "signed-in");
  else showStatus("이 기기에 저장 중 · 클라우드 연결 전", "local");
});

authButton?.addEventListener("click", async () => {
  if (authButton.disabled) return;
  authButton.disabled = true;
  try {
    if (auth.currentUser) {
      if (!window.confirm("Firebase에서 로그아웃할까요? 이 브라우저의 로컬 NEST 데이터는 그대로 남습니다.")) return;
      await signOut(auth);
      window.NEST_DEVICE_LOCK?.lock();
      return;
    }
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

deleteButton?.addEventListener("click", async () => {
  deleteButton.disabled = true;
  showStatus("클라우드 백업을 확인 중…", "signed-in");
  try { await deleteAllCloudBackups(); }
  catch (error) { showStatus(error?.message || "클라우드 백업 삭제에 실패했습니다.", "error"); }
  finally { deleteButton.disabled = false; }
});
