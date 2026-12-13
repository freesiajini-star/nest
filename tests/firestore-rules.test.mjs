import { readFile } from "node:fs/promises";
import { test, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from "firebase/firestore";

const projectId = "demo-nest-rules";
let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8") },
  });
});

afterEach(async () => testEnv.clearFirestore());
after(async () => testEnv.cleanup());

async function seedHousehold(roles = { owner: "owner", editor: "editor", viewer: "viewer" }) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const now = Timestamp.now();
    await setDoc(doc(db, "households/h1"), {
      name: "NEST 테스트",
      createdBy: "owner",
      createdAt: now,
      updatedAt: now,
    });
    for (const [uid, role] of Object.entries(roles)) {
      await setDoc(doc(db, `households/h1/members/${uid}`), {
        personId: "family_shared",
        role,
        status: "active",
        createdAt: now,
        updatedAt: now,
      });
    }
  });
}

function manifest(createdBy = "owner") {
  return {
    format: "nest-encrypted-data-v1",
    encryption: "AES-GCM-256",
    kdf: "PBKDF2-SHA256",
    kdfIterations: 600000,
    salt: "AAAAAAAAAAAAAAAAAAAAAA==",
    iv: "AAAAAAAAAAAAAAAA",
    chunkCount: 1,
    byteLength: 2,
    createdBy,
    createdAt: Timestamp.now(),
    complete: true,
  };
}

function chunk(snapshotId = "s1") {
  return {
    snapshotId,
    chunkIndex: 0,
    payload: "e30=",
    createdAt: Timestamp.now(),
  };
}

test("a signed-in user can create a household and become its first owner", async () => {
  const db = testEnv.authenticatedContext("new-owner").firestore();
  const now = Timestamp.now();
  await assertSucceeds(setDoc(doc(db, "households/new-owner"), {
    name: "새 NEST",
    createdBy: "new-owner",
    createdAt: now,
    updatedAt: now,
  }));
  await assertSucceeds(setDoc(doc(db, "households/new-owner/members/new-owner"), {
    personId: "family_shared",
    role: "owner",
    status: "active",
    createdAt: now,
    updatedAt: now,
  }));
  await assertSucceeds(getDoc(doc(db, "households/new-owner")));
});

test("anonymous and other-household users cannot read family data", async () => {
  await seedHousehold();
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), "households/h1")));
  await assertFails(getDoc(doc(testEnv.authenticatedContext("outsider").firestore(), "households/h1")));
});

test("members can read snapshots while viewers cannot upload them", async () => {
  await seedHousehold();
  const ownerDb = testEnv.authenticatedContext("owner").firestore();
  const viewerDb = testEnv.authenticatedContext("viewer").firestore();
  const manifestRef = doc(ownerDb, "households/h1/syncSnapshots/s1");
  await assertSucceeds(setDoc(manifestRef, manifest()));
  await assertSucceeds(setDoc(doc(ownerDb, "households/h1/syncSnapshots/s1/chunks/000"), chunk()));
  await assertSucceeds(getDoc(doc(viewerDb, "households/h1/syncSnapshots/s1")));
  await assertFails(setDoc(doc(viewerDb, "households/h1/syncSnapshots/s2"), manifest("viewer")));
});

test("editors may create valid append-only snapshots, but cannot alter them", async () => {
  await seedHousehold();
  const db = testEnv.authenticatedContext("editor").firestore();
  const manifestRef = doc(db, "households/h1/syncSnapshots/s1");
  await assertSucceeds(setDoc(manifestRef, manifest("editor")));
  const chunkRef = doc(db, "households/h1/syncSnapshots/s1/chunks/000");
  await assertSucceeds(setDoc(chunkRef, chunk()));
  await assertFails(updateDoc(manifestRef, { byteLength: 999 }));
  await assertFails(updateDoc(chunkRef, { payload: "e30=" }));
  await assertFails(deleteDoc(chunkRef));
  await assertFails(deleteDoc(manifestRef));
});

test("owners can permanently delete encrypted cloud backup chunks and manifests", async () => {
  await seedHousehold();
  const db = testEnv.authenticatedContext("owner").firestore();
  const manifestRef = doc(db, "households/h1/syncSnapshots/s1");
  const chunkRef = doc(db, "households/h1/syncSnapshots/s1/chunks/000");
  await assertSucceeds(setDoc(manifestRef, manifest()));
  await assertSucceeds(setDoc(chunkRef, chunk()));
  await assertSucceeds(deleteDoc(chunkRef));
  await assertSucceeds(deleteDoc(manifestRef));
});

test("invalid manifest fields, oversized payloads, and forged owner membership are denied", async () => {
  await seedHousehold();
  const ownerDb = testEnv.authenticatedContext("owner").firestore();
  const attackerDb = testEnv.authenticatedContext("outsider").firestore();
  await assertFails(setDoc(doc(ownerDb, "households/h1/syncSnapshots/bad"), { ...manifest(), privateData: true }));
  await assertFails(setDoc(doc(ownerDb, "households/h1/syncSnapshots/bad-salt"), { ...manifest(), salt: "short" }));
  await assertFails(setDoc(doc(ownerDb, "households/h1/syncSnapshots/s2/chunks/000"), {
    ...chunk("s2"), payload: "A".repeat(610001),
  }));
  await assertFails(setDoc(doc(attackerDb, "households/h1/members/outsider"), {
    personId: "family_shared",
    role: "owner",
    status: "active",
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  }));
});
