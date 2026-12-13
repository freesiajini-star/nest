const lockButton = document.getElementById("deviceLockButton");
const lockApp = () => window.NEST_VAULT?.lock();

lockButton?.addEventListener("click", lockApp);
window.NEST_DEVICE_LOCK = Object.freeze({ lock: lockApp });
