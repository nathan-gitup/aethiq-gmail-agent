/**
 * Entry point for the Aethiq Gmail Agent.
 *
 * Usage:
 *   npm start              — start the scheduler (normal mode)
 *   npm run run-now        — run both jobs immediately, then keep scheduler alive
 *   npm run dry-run        — preview what each job would do, no changes made
 */

require('dotenv').config();

const { google }        = require('googleapis');
const { getOAuth2Client }                    = require('./auth');
const { trashOldUnreadEmails, emptyTrash }   = require('./gmail');
const { startScheduler }                     = require('./scheduler');

const RUN_NOW = process.argv.includes('--run-now');
const DRY_RUN = process.argv.includes('--dry-run');

function log(msg) { console.log(`[${new Date().toISOString()}] ${msg}`); }

function printHeader(email) {
  const account = email || process.env.GMAIL_ADDRESS || 'unknown';
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║          Aethiq Gmail Agent  v1.0            ║');
  console.log('╚══════════════════════════════════════════════╝');
  console.log(`  Account  : ${account}`);
  console.log(`  Mode     : ${DRY_RUN ? 'DRY RUN (no changes)' : RUN_NOW ? 'Run-now + scheduled' : 'Scheduled'}`);
  console.log('');
}

async function main() {
  // ── 1. Verify authentication ────────────────────────────────────────────
  let auth;
  let gmail;

  try {
    auth  = getOAuth2Client();
    gmail = google.gmail({ version: 'v1', auth });
    const profile = await gmail.users.getProfile({ userId: 'me' });
    printHeader(profile.data.emailAddress);
    log(`✅ Authenticated as: ${profile.data.emailAddress}`);
  } catch (e) {
    console.error('\n❌ Authentication error:', e.message);
    console.error('   Run "npm run auth" to authorize a Gmail account.\n');
    process.exit(1);
  }

  // ── 2. Optional immediate run (--run-now / --dry-run) ───────────────────
  if (RUN_NOW || DRY_RUN) {
    const thresholdHours = parseInt(process.env.UNREAD_THRESHOLD_HOURS || '48', 10);
    const label = DRY_RUN ? '[DRY RUN] ' : '';

    console.log(`\n${DRY_RUN ? '🔍 Dry-run' : '⚡ Running'} both jobs immediately...\n`);

    log(`${label}Job 1 — Trash stale unread emails`);
    const r1 = await trashOldUnreadEmails(gmail, thresholdHours, DRY_RUN);
    console.log('');

    log(`${label}Job 2 — Empty trash`);
    const r2 = await emptyTrash(gmail, DRY_RUN);
    console.log('');

    console.log('┌─────────────────────────────┐');
    console.log(`│  ${DRY_RUN ? 'Dry-run' : 'Immediate run'} summary         │`);
    console.log('├─────────────────────────────┤');
    console.log(`│  Emails to trash  : ${String(r1.found).padEnd(8)}│`);
    console.log(`│  Emails trashed   : ${String(r1.actioned).padEnd(8)}│`);
    console.log(`│  Trash messages   : ${String(r2.found).padEnd(8)}│`);
    console.log(`│  Permanently del  : ${String(r2.actioned).padEnd(8)}│`);
    console.log('└─────────────────────────────┘\n');
  }

  // ── 3. Start the scheduler ──────────────────────────────────────────────
  startScheduler(DRY_RUN);
}

main();
