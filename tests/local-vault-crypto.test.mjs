import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveVaultKey, openVaultText, sealVaultText } from "../local-vault-crypto.js";

test("on-device vault encrypts and decrypts a private transaction record", async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveVaultKey("test-only-local-vault-password", salt);
  const cleartext = JSON.stringify({ merchant: "가상 거래", amount: 52000 });
  const sealed = await sealVaultText(key, cleartext);
  assert.notEqual(sealed, cleartext);
  assert.equal(await openVaultText(key, sealed), cleartext);
});

test("wrong on-device vault passwords cannot decrypt local data", async () => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveVaultKey("test-only-local-vault-password", salt);
  const sealed = await sealVaultText(key, "private local record");
  const wrongKey = await deriveVaultKey("wrong-test-local-password", salt);
  await assert.rejects(openVaultText(wrongKey, sealed));
});
