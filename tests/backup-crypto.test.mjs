import { test } from "node:test";
import assert from "node:assert/strict";
import { decryptBackupBytes, encryptBackupBytes } from "../backup-crypto.js";

test("cloud backup encryption round-trips and does not expose plaintext", async () => {
  const plain = new TextEncoder().encode(JSON.stringify({ merchant: "병원 거래 예시", amount: 123456 }));
  const { ciphertext, salt, iv } = await encryptBackupBytes(plain, "가족공용-장기암호-2026");
  assert.notEqual(new TextDecoder().decode(ciphertext), new TextDecoder().decode(plain));
  assert.deepEqual(await decryptBackupBytes(ciphertext, "가족공용-장기암호-2026", salt, iv), plain);
});

test("wrong passphrases cannot decrypt a backup", async () => {
  const plain = new TextEncoder().encode("private-family-data");
  const { ciphertext, salt, iv } = await encryptBackupBytes(plain, "가족공용-장기암호-2026");
  await assert.rejects(decryptBackupBytes(ciphertext, "틀린-암호-입력-2026", salt, iv));
});
