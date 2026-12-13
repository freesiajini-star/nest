(() => {
  const settingsKey = "nest-device-lock-v1";
  const appShell = document.querySelector(".app-shell");
  const overlay = document.getElementById("deviceLockOverlay");
  const form = document.getElementById("deviceUnlockForm");
  const passwordInput = document.getElementById("deviceLockPassword");
  const error = document.getElementById("deviceLockError");
  const lockButton = document.getElementById("deviceLockButton");
  if (!appShell || !overlay || !form || !passwordInput || !lockButton) return;

  const iterations = 310_000;
  const minimumLength = 12;
  const idleLimit = 5 * 60 * 1000;
  let locked = false;
  let idleTimer;
  let hiddenAt = 0;

  const toBase64 = (bytes) => {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  };

  async function verifierFor(passphrase, salt) {
    const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, material, 256);
    return new Uint8Array(bits);
  }

  function settings() {
    try {
      const value = JSON.parse(localStorage.getItem(settingsKey) || "null");
      return value && value.iterations === iterations && typeof value.salt === "string" && typeof value.verifier === "string" ? value : null;
    } catch { return null; }
  }

  function lock() {
    if (!settings()) return;
    locked = true;
    overlay.hidden = false;
    appShell.inert = true;
    appShell.setAttribute("aria-hidden", "true");
    clearTimeout(idleTimer);
    passwordInput.value = "";
    error.textContent = "";
    requestAnimationFrame(() => passwordInput.focus());
  }

  function unlock() {
    locked = false;
    overlay.hidden = true;
    appShell.inert = false;
    appShell.removeAttribute("aria-hidden");
    error.textContent = "";
    scheduleIdleLock();
  }

  function scheduleIdleLock() {
    clearTimeout(idleTimer);
    if (!locked && settings()) idleTimer = setTimeout(lock, idleLimit);
  }

  async function configureAndLock() {
    if (!crypto?.subtle) {
      alert("이 브라우저는 보안 화면 잠금을 지원하지 않습니다. HTTPS 주소에서 이용해 주세요.");
      return;
    }
    if (!settings()) {
      const first = prompt(`화면 잠금 암호를 만드세요. ${minimumLength}자 이상이어야 합니다.`);
      if (first === null) return;
      if (first.length < minimumLength || first.length > 256) {
        alert(`잠금 암호는 ${minimumLength}~256자로 입력해 주세요.`);
        return;
      }
      const second = prompt("화면 잠금 암호를 다시 입력해 주세요.");
      if (second === null) return;
      if (first !== second) {
        alert("암호가 일치하지 않습니다.");
        return;
      }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const verifier = await verifierFor(first, salt);
      localStorage.setItem(settingsKey, JSON.stringify({ iterations, salt: toBase64(salt), verifier: toBase64(verifier) }));
    }
    lock();
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const current = settings();
    if (!current) {
      unlock();
      return;
    }
    try {
      const candidate = await verifierFor(passwordInput.value, Uint8Array.from(atob(current.salt), (c) => c.charCodeAt(0)));
      if (toBase64(candidate) !== current.verifier) {
        error.textContent = "암호가 맞지 않습니다.";
        passwordInput.select();
        return;
      }
      unlock();
    } catch {
      error.textContent = "잠금을 해제할 수 없습니다. 브라우저 설정을 확인해 주세요.";
    }
  });

  lockButton.addEventListener("click", configureAndLock);
  ["pointerdown", "keydown", "touchstart"].forEach((name) => document.addEventListener(name, scheduleIdleLock, { passive: true }));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && settings()) {
      hiddenAt = Date.now();
      clearTimeout(idleTimer);
    } else if (!document.hidden) {
      if (hiddenAt && Date.now() - hiddenAt >= 60_000) lock();
      hiddenAt = 0;
      scheduleIdleLock();
    }
  });
  window.NEST_DEVICE_LOCK = Object.freeze({ lock });

  if (settings()) lock();
  else scheduleIdleLock();
})();
