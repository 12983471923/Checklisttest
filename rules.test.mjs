/**
 * Firestore Security Rules — comprehensive test suite (32 scenarios)
 *
 * Run (emulator already running on port 8080):
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node rules.test.mjs
 *
 * Run (let firebase CLI start + stop the emulator):
 *   npx firebase-tools emulators:exec --only firestore "node rules.test.mjs" --project realbase-e7569
 */

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import {
  doc,
  setDoc,
  getDoc,
  collection,
  serverTimestamp,
  Timestamp,
  addDoc,
  deleteDoc,
} from 'firebase/firestore';

// ── Config ────────────────────────────────────────────────────────────────────

const PROJECT_ID  = 'realbase-e7569';
const RULES_PATH  = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'firestore.rules');

const UID = {
  reception: 'uid-reception-staff',
  manager:   'uid-manager',
  hsk:       'uid-hsk-worker',
  admin:     'uid-admin',
  stranger:  'uid-stranger',
};

const TOKEN = {
  reception: { email: 'reception@falkoner.com' },
  manager:   { email: 'manager@falkoner.com' },
  hsk:       { email: 'hsk@falkoner.com' },
  admin:     { email: 'admin@falkoner.com' },
  stranger:  { email: 'stranger@falkoner.com' },
};

// ── Setup / teardown ──────────────────────────────────────────────────────────

let testEnv;

async function setup() {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(RULES_PATH, 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    // User profiles
    await setDoc(doc(db, 'users', UID.reception), { role: 'staff',        isActive: true,  displayName: 'Reception Staff' });
    await setDoc(doc(db, 'users', UID.manager),   { role: 'manager',      isActive: true,  displayName: 'Manager' });
    await setDoc(doc(db, 'users', UID.hsk),       { role: 'housekeeping', isActive: true,  displayName: 'HSK Worker' });
    await setDoc(doc(db, 'users', UID.admin),     { role: 'admin',        isActive: true,  displayName: 'Admin' });
    // UID.stranger has no profile document

    // Announcements
    await setDoc(doc(db, 'announcements', 'ann-global'),     { title: 'Global Notice',    audience: 'all',       isActive: true,  type: 'info' });
    await setDoc(doc(db, 'announcements', 'ann-reception'),  { title: 'Reception Notice', audience: 'reception', isActive: true,  type: 'info' });
    await setDoc(doc(db, 'announcements', 'ann-hsk'),        { title: 'HSK Notice',       audience: 'hsk',       isActive: true,  type: 'info' });
    await setDoc(doc(db, 'announcements', 'ann-inactive'),   { title: 'Old Notice',       audience: 'all',       isActive: false, type: 'info' });
    // Dedicated announcements for single-use tests (ensures no write-once collision)
    await setDoc(doc(db, 'announcements', 'ann-role-test'), { title: 'Role Test',      audience: 'all', isActive: true, type: 'info' });
    await setDoc(doc(db, 'announcements', 'ann-ts-test'),   { title: 'Timestamp Test', audience: 'all', isActive: true, type: 'info' });

    // A pre-existing ack (for write-once test)
    await setDoc(doc(db, 'announcementAcks', `${UID.reception}_ann-global`), {
      userId: UID.reception, announcementId: 'ann-global', userName: 'Reception Staff',
      role: 'staff', acknowledgedAt: Timestamp.now(),
    });

    // A pre-existing appTheme document
    await setDoc(doc(db, 'appTheme', 'published'), { primaryColor: '#1a73e8', version: 1 });

    // Seed a checklist document for existing-functionality tests
    await setDoc(doc(db, 'checklists', 'test-doc'), { shift: 'morning', data: 'seed' });
  });
}

async function teardown() {
  await testEnv.cleanup();
}

// ── Test runner ───────────────────────────────────────────────────────────────

const results = [];

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, pass: true });
    console.log('  PASS  ', name);
  } catch (err) {
    results.push({ name, pass: false, err: String(err.message ?? err) });
    console.log('  FAIL  ', name, '\n         ', String(err.message ?? err).split('\n')[0]);
  }
}

function db(uid, token) {
  return testEnv.authenticatedContext(uid, token).firestore();
}
function anonDb() {
  return testEnv.unauthenticatedContext().firestore();
}

// ── 1. Announcement reads (8 scenarios) ──────────────────────────────────────

async function runAnnouncementReadTests() {
  console.log('\n── 1. Announcement reads ──────────────────────────────────────────────────');

  await test('1a. Reception reads global announcement', async () => {
    await assertSucceeds(getDoc(doc(db(UID.reception, TOKEN.reception), 'announcements/ann-global')));
  });

  await test('1b. Reception reads reception-only announcement', async () => {
    await assertSucceeds(getDoc(doc(db(UID.reception, TOKEN.reception), 'announcements/ann-reception')));
  });

  await test('1c. Reception CANNOT read HSK-only announcement', async () => {
    await assertFails(getDoc(doc(db(UID.reception, TOKEN.reception), 'announcements/ann-hsk')));
  });

  await test('1d. HSK reads global announcement', async () => {
    await assertSucceeds(getDoc(doc(db(UID.hsk, TOKEN.hsk), 'announcements/ann-global')));
  });

  await test('1e. HSK reads HSK-only announcement', async () => {
    await assertSucceeds(getDoc(doc(db(UID.hsk, TOKEN.hsk), 'announcements/ann-hsk')));
  });

  await test('1f. HSK CANNOT read reception-only announcement', async () => {
    await assertFails(getDoc(doc(db(UID.hsk, TOKEN.hsk), 'announcements/ann-reception')));
  });

  await test('1g. Admin reads all announcement types', async () => {
    await assertSucceeds(getDoc(doc(db(UID.admin, TOKEN.admin), 'announcements/ann-global')));
    await assertSucceeds(getDoc(doc(db(UID.admin, TOKEN.admin), 'announcements/ann-reception')));
    await assertSucceeds(getDoc(doc(db(UID.admin, TOKEN.admin), 'announcements/ann-hsk')));
  });

  await test('1h. Unauthenticated user CANNOT read announcements', async () => {
    await assertFails(getDoc(doc(anonDb(), 'announcements/ann-global')));
  });
}

// ── 2. Announcement acknowledgement security (12 scenarios) ──────────────────

async function runAckTests() {
  console.log('\n── 2. Acknowledgement security ───────────────────────────────────────────');

  await test('2a. Reception acks active global announcement (happy path)', async () => {
    // Use ann-reception since ann-global ack was pre-seeded and would fail write-once
    const ackId = `${UID.reception}_ann-reception`;
    await assertSucceeds(setDoc(doc(db(UID.reception, TOKEN.reception), 'announcementAcks', ackId), {
      userId: UID.reception, announcementId: 'ann-reception',
      userName: 'Reception Staff', role: 'staff', acknowledgedAt: serverTimestamp(),
    }));
  });

  await test('2b. HSK acks active HSK announcement (happy path)', async () => {
    const ackId = `${UID.hsk}_ann-hsk`;
    await assertSucceeds(setDoc(doc(db(UID.hsk, TOKEN.hsk), 'announcementAcks', ackId), {
      userId: UID.hsk, announcementId: 'ann-hsk',
      userName: 'HSK Worker', role: 'housekeeping', acknowledgedAt: serverTimestamp(),
    }));
  });

  await test('2c. Staff CANNOT ack on behalf of another user (userId mismatch)', async () => {
    const ackId = `${UID.hsk}_ann-global`;
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'announcementAcks', ackId), {
      userId: UID.hsk,  // ← body userId is not the caller's UID
      announcementId: 'ann-global', userName: 'Impersonator',
      role: 'housekeeping', acknowledgedAt: serverTimestamp(),
    }));
  });

  await test('2d. Staff CANNOT use a mismatched doc ID (wrong format)', async () => {
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'announcementAcks', 'wrong-id-format'), {
      userId: UID.reception, announcementId: 'ann-global',
      userName: 'Reception Staff', role: 'staff', acknowledgedAt: serverTimestamp(),
    }));
  });

  await test('2e. Staff CANNOT ack an inactive announcement', async () => {
    const ackId = `${UID.reception}_ann-inactive`;
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'announcementAcks', ackId), {
      userId: UID.reception, announcementId: 'ann-inactive',
      userName: 'Reception Staff', role: 'staff', acknowledgedAt: serverTimestamp(),
    }));
  });

  await test('2f. Staff CANNOT ack a non-existent announcement', async () => {
    const ackId = `${UID.reception}_ann-does-not-exist`;
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'announcementAcks', ackId), {
      userId: UID.reception, announcementId: 'ann-does-not-exist',
      userName: 'Reception Staff', role: 'staff', acknowledgedAt: serverTimestamp(),
    }));
  });

  await test('2g. HSK CANNOT ack reception-only announcement (audience mismatch)', async () => {
    const ackId = `${UID.hsk}_ann-reception`;
    await assertFails(setDoc(doc(db(UID.hsk, TOKEN.hsk), 'announcementAcks', ackId), {
      userId: UID.hsk, announcementId: 'ann-reception',
      userName: 'HSK Worker', role: 'housekeeping', acknowledgedAt: serverTimestamp(),
    }));
  });

  await test('2h. Write-once: staff CANNOT overwrite their existing ack', async () => {
    // ann-global ack for reception was seeded in setup — doc already exists
    const ackId = `${UID.reception}_ann-global`;
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'announcementAcks', ackId), {
      userId: UID.reception, announcementId: 'ann-global',
      userName: 'Reception Staff', role: 'staff', acknowledgedAt: serverTimestamp(),
    }));
  });

  await test('2i. Staff CANNOT fake their role (write admin role)', async () => {
    // ann-role-test is a fresh global announcement seeded only for this test
    const ackId = `${UID.reception}_ann-role-test`;
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'announcementAcks', ackId), {
      userId: UID.reception, announcementId: 'ann-role-test',
      userName: 'Reception Staff', role: 'admin',   // ← not their real role (should be 'staff')
      acknowledgedAt: serverTimestamp(),
    }));
  });

  await test('2j. Staff CANNOT use backdated client-side timestamp', async () => {
    // ann-ts-test is a fresh global announcement seeded only for this test
    const ackId = `${UID.reception}_ann-ts-test`;
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'announcementAcks', ackId), {
      userId: UID.reception, announcementId: 'ann-ts-test',
      userName: 'Reception Staff', role: 'staff',
      acknowledgedAt: Timestamp.fromDate(new Date('2020-01-01')),  // ← backdated client timestamp
    }));
  });

  await test('2k. Admin can read any ack record (admin receipt view)', async () => {
    const ackId = `${UID.reception}_ann-global`;
    await assertSucceeds(getDoc(doc(db(UID.admin, TOKEN.admin), 'announcementAcks', ackId)));
  });

  await test('2l. Staff CANNOT read another user\'s ack', async () => {
    // Reception tries to read HSK's ack (pre-seeded in test 2b)
    const ackId = `${UID.hsk}_ann-hsk`;
    await assertFails(getDoc(doc(db(UID.reception, TOKEN.reception), 'announcementAcks', ackId)));
  });
}

// ── 3. Admin permissions (8 scenarios) ───────────────────────────────────────

async function runAdminPermissionTests() {
  console.log('\n── 3. Admin permissions ──────────────────────────────────────────────────');

  await test('3a. Reception CANNOT create an announcement', async () => {
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'announcements', 'fake-ann'), {
      title: 'Fake', audience: 'all', isActive: true, type: 'info',
    }));
  });

  await test('3b. Manager CANNOT create an announcement', async () => {
    await assertFails(setDoc(doc(db(UID.manager, TOKEN.manager), 'announcements', 'fake-ann-mgr'), {
      title: 'Fake', audience: 'all', isActive: true, type: 'info',
    }));
  });

  await test('3c. HSK CANNOT create an announcement', async () => {
    await assertFails(setDoc(doc(db(UID.hsk, TOKEN.hsk), 'announcements', 'fake-ann-hsk'), {
      title: 'Fake', audience: 'all', isActive: true, type: 'info',
    }));
  });

  await test('3d. Admin CAN create an announcement', async () => {
    await assertSucceeds(setDoc(doc(db(UID.admin, TOKEN.admin), 'announcements', 'admin-ann'), {
      title: 'Admin Created', audience: 'all', isActive: true, type: 'info',
    }));
  });

  await test('3e. Admin can write to appTheme', async () => {
    await assertSucceeds(setDoc(doc(db(UID.admin, TOKEN.admin), 'appTheme', 'published'), {
      primaryColor: '#1a73e8', version: 2,
    }));
  });

  await test('3f. Reception CANNOT write to appTheme', async () => {
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'appTheme', 'published'), {
      primaryColor: '#ff0000',
    }));
  });

  await test('3g. HSK CANNOT write to appTheme', async () => {
    await assertFails(setDoc(doc(db(UID.hsk, TOKEN.hsk), 'appTheme', 'published'), {
      primaryColor: '#00ff00',
    }));
  });

  await test('3h. Admin can delete an ack record', async () => {
    // Seed an ack to delete
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'announcementAcks', `${UID.manager}_ann-global`), {
        userId: UID.manager, announcementId: 'ann-global', role: 'manager',
        userName: 'Manager', acknowledgedAt: Timestamp.now(),
      });
    });
    await assertSucceeds(deleteDoc(doc(db(UID.admin, TOKEN.admin), 'announcementAcks', `${UID.manager}_ann-global`)));
  });
}

// ── 4. Existing functionality (4 scenarios) ──────────────────────────────────

async function runExistingFunctionalityTests() {
  console.log('\n── 4. Existing functionality ─────────────────────────────────────────────');

  await test('4a. All active staff can read appTheme', async () => {
    await assertSucceeds(getDoc(doc(db(UID.hsk, TOKEN.hsk), 'appTheme/published')));
    await assertSucceeds(getDoc(doc(db(UID.reception, TOKEN.reception), 'appTheme/published')));
  });

  await test('4b. Unauthenticated user CANNOT read appTheme', async () => {
    await assertFails(getDoc(doc(anonDb(), 'appTheme/published')));
  });

  await test('4c. Active staff can read and write checklists', async () => {
    await assertSucceeds(getDoc(doc(db(UID.reception, TOKEN.reception), 'checklists/test-doc')));
    await assertSucceeds(setDoc(doc(db(UID.reception, TOKEN.reception), 'checklists/test-doc'), {
      shift: 'morning', data: 'updated',
    }));
  });

  await test('4d. Catch-all: unknown collection denied for authenticated user', async () => {
    await assertFails(getDoc(doc(db(UID.reception, TOKEN.reception), 'unknownCollection/someDoc')));
    await assertFails(setDoc(doc(db(UID.reception, TOKEN.reception), 'unknownCollection/someDoc'), {
      data: 'should fail',
    }));
  });
}

// ── Entry point ───────────────────────────────────────────────────────────────

await setup();

await runAnnouncementReadTests();
await runAckTests();
await runAdminPermissionTests();
await runExistingFunctionalityTests();

await teardown();

// ── Summary ───────────────────────────────────────────────────────────────────

const passed = results.filter(r => r.pass).length;
const failed = results.filter(r => !r.pass);

console.log(`\n${'─'.repeat(70)}`);
console.log(`RESULTS: ${passed}/${results.length} passed`);
if (failed.length > 0) {
  console.log('\nFailed tests:');
  failed.forEach(r => console.log(`  ✗ ${r.name}\n    ${r.err}`));
  process.exitCode = 1;
} else {
  console.log('All tests passed. Rules are ready for deployment.');
}
