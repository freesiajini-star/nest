import {
  LOCAL_VAULT_ITERATIONS as iterations,
  decodeVaultBase64 as toBytes,
  deriveVaultKey,
  encodeVaultBase64 as encodeBase64,
  openVaultText,
  sealVaultText,
} from "./local-vault-crypto.js";

const protectedKeys = [
  "nest-family-members",
  "nest-transactions-v1",
  "nest-view-preferences",
  "nest-custom-categories",
  "nest-classification-rules",
  "nest-fund-accounts-v1",
  "nest-recurring-bills-v1",
];
const metadataKey = "nest-vault-meta-v1";
const valuePrefix = "nest-vault:item:";
const checkKey = "__vault_check__";
const checkValue = "NEST local vault v1";
const storage = window.localStorage;
const original = {
  getItem: Storage.prototype.getItem,
  setItem: Storage.prototype.setItem,
  removeItem: Storage.prototype.removeItem,
};
const gate = document.getElementById("localVaultGate");
const shell = document.getElementById("appShell");
const form = document.getElementById("localVaultForm");
const password = document.getElementById("localVaultPassword");
const confirmPassword = document.getElementById("localVaultConfirm");
const confirmLabel = document.getElementById("localVaultConfirmLabel");
const title = document.getElementById("localVaultTitle");
const help = document.getElementById("localVaultHelp");
const submit = document.getElementById("localVaultSubmit");
const error = document.getElementById("localVaultError");
const memory = new Map();
const pending = new Map();
let key = null;
let idleTimer = null;
let hiddenAt = 0;

const seal = (value) => sealVaultText(key, value);
const open = (value) => openVaultText(key, value);

function protectedKey(name) {
  return typeof name === "string" && protectedKeys.includes(name);
}

function queuePersist(name) {
  const previous = pending.get(name) || Promise.resolve();
  const next = previous.catch(() => {}).then(async () => {
    if (!key) return;
    const encryptedName = valuePrefix + name;
    if (memory.has(name)) original.setItem.call(storage, encryptedName, await seal(memory.get(name)));
    else original.removeItem.call(storage, encryptedName);
  });
  pending.set(name, next);
  next.finally(() => { if (pending.get(name) === next) pending.delete(name); }).catch(() => {});
  return next;
}

async function flush() {
  while (pending.size) await Promise.all([...pending.values()]);
}

function installStorageBridge() {
  Storage.prototype.getItem = function (name) {
    if (this === storage && protectedKey(name)) return memory.has(name) ? memory.get(name) : null;
    return original.getItem.call(this, name);
  };
  Storage.prototype.setItem = function (name, value) {
    if (this === storage && protectedKey(name)) {
      memory.set(name, String(value));
      void queuePersist(name).catch(() => showError("기기 암호화 저장에 실패했습니다. 공간을 확인하고 새로고침 전에 다시 시도해 주세요."));
      return;
    }
    return original.setItem.call(this, name, value);
  };
  Storage.prototype.removeItem = function (name) {
    if (this === storage && protectedKey(name)) {
      memory.delete(name);
      void queuePersist(name).catch(() => showError("기기 암호화 저장에 실패했습니다."));
      return;
    }
    return original.removeItem.call(this, name);
  };
}

function showError(message) {
  error.textContent = message;
  submit.disabled = false;
}

function configureGate(isUnlock) {
  title.textContent = isUnlock ? "NEST 잠금 해제" : "이 기기의 NEST 데이터 암호화";
  help.textContent = isUnlock
    ? "이 기기에 저장한 암호를 입력하세요. 암호는 저장되지 않습니다."
    : "12자 이상 암호를 설정하세요. 거래와 자산은 이 기기에서 암호화됩니다. 암호를 잊으면 복원할 수 없습니다.";
  confirmPassword.hidden = isUnlock;
  confirmPassword.required = !isUnlock;
  confirmLabel.hidden = isUnlock;
  password.autocomplete = isUnlock ? "current-password" : "new-password";
  submit.textContent = isUnlock ? "잠금 해제" : "암호화하고 시작";
}

async function initializeVault(passphrase, isUnlock) {
  const rawMetadata = original.getItem.call(storage, metadataKey);
  if (isUnlock) {
    const metadata = JSON.parse(rawMetadata);
    if (metadata.version !== 1 || metadata.iterations !== iterations) throw new Error("지원하지 않는 로컬 암호화 버전입니다.");
    key = await deriveVaultKey(passphrase, toBytes(metadata.salt));
    if (await open(original.getItem.call(storage, valuePrefix + checkKey)) !== checkValue) throw new Error("암호가 맞지 않습니다.");
    for (const name of protectedKeys) {
      const encrypted = original.getItem.call(storage, valuePrefix + name);
      if (encrypted !== null) memory.set(name, await open(encrypted));
    }
    // Finish removing plaintext left behind if the browser closed during an earlier migration.
    for (const name of protectedKeys) original.removeItem.call(storage, name);
    return;
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  key = await deriveVaultKey(passphrase, salt);
  const legacy = new Map(protectedKeys.map((name) => [name, original.getItem.call(storage, name)]).filter(([, value]) => value !== null));
  for (const [name, value] of legacy) {
    memory.set(name, value);
    original.setItem.call(storage, valuePrefix + name, await seal(value));
  }
  original.setItem.call(storage, valuePrefix + checkKey, await seal(checkValue));
  original.setItem.call(storage, metadataKey, JSON.stringify({ version: 1, iterations, salt: encodeBase64(salt) }));
  for (const name of legacy.keys()) original.removeItem.call(storage, name);
}

async function loadApp() {
  installStorageBridge();
  await loadClassicScript("./jszip.min.js");
  await loadClassicScript("./tesseract/tesseract.min.js");
  await loadClassicScript("./app.js");
  await loadClassicScript("./money-tools.js");
  await loadClassicScript("./device-lock.js?v=20261213-vault1");
  await import("./firebase-connect.js?v=20261213-vault1");
  shell.inert = false;
  shell.removeAttribute("aria-hidden");
  gate.hidden = true;
  scheduleIdleLock();
}

function loadClassicScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`NEST 구성요소를 불러오지 못했습니다: ${src}`));
    document.body.append(script);
  });
}

function scheduleIdleLock() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => void lock(), 5 * 60 * 1000);
}

async function lock() {
  try {
    await flush();
    window.location.reload();
  } catch {
    alert("암호화 저장을 마치지 못해 잠금을 보류했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

window.NEST_VAULT = Object.freeze({ lock, flush });
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  error.textContent = "";
  submit.disabled = true;
  const isUnlock = original.getItem.call(storage, metadataKey) !== null;
  try {
    if (password.value.length < 12 || password.value.length > 256) throw new Error("암호는 12~256자로 입력해 주세요.");
    if (!isUnlock && password.value !== confirmPassword.value) throw new Error("두 암호가 일치하지 않습니다.");
    await initializeVault(password.value, isUnlock);
    await loadApp();
  } catch (cause) {
    key = null;
    memory.clear();
    showError(isUnlock && /지원하지 않는|잘못된 암호화/.test(cause.message) ? cause.message : isUnlock ? "암호가 맞지 않거나 저장 데이터가 손상됐습니다." : cause.message || "기기 암호화를 설정하지 못했습니다.");
    password.select();
  }
});

document.addEventListener("pointerdown", scheduleIdleLock, { passive: true });
document.addEventListener("keydown", scheduleIdleLock);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    clearTimeout(idleTimer);
  } else {
    if (hiddenAt && Date.now() - hiddenAt >= 60_000) void lock();
    hiddenAt = 0;
    scheduleIdleLock();
  }
});
window.addEventListener("pagehide", () => { void flush(); });

configureGate(original.getItem.call(storage, metadataKey) !== null);
requestAnimationFrame(() => password.focus());

