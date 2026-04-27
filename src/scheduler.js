/**
 * Defines and starts both cron jobs.
 *
 * Job 1 — Daily at 9:00 AM (configurable via TIMEZONE env var):
 *   Trash every unread email older than UNREAD_THRESHOLD_HOURS.
 *
 * Job 2 — Every Saturday at 8:00 PM:
 *   Permanently delete every message in trash.
 */

const cron     = require('node-cron');
const { google } = require('googleapis');
const { getOAuth2Client }       = require('./auth');
const { trashOldUnreadEmails, emptyTrash } = require('./gmail');

function log(msg)  { console.log(`[${new Date().toISOString()}] ${msg}`); }
function err(msg)  { console.error(`[${new Date().toISOString()}] ❌ ${msg}`); }

/**
 * Builds a fresh Gmail client and runs `fn`.
 * Wraps everything so a single job failure never crashes the process.
 */
async function runJob(name, fn) {
  log(`▶  Starting: ${name}`);
  try {
    const auth  = getOAuth2Client();
    const gmail = google.gmail({ version: 'v1', auth });
    await fn(gmail);
    log(`■  Finished: ${name}\n`);
  } catch (e) {
    err(`${name} failed: ${e.message}\n`);
  }
}

function startScheduler(dryRun = false) {
  const timezone       = process.env.TIMEZONE || 'America/New_York';
  const thresholdHours = parseInt(process.env.UNREAD_THRESHOLD_HOURS || '48', 10);
  const modeLabel      = dryRun ? ' [DRY RUN]' : '';

  const cronOpts = { timezone };

  // ── Job 1: Daily at 09:00 — trash stale unread emails ────────────────────
  cron.schedule('0 9 * * *', () => {
    runJob(
      `Trash unread emails (>${thresholdHours}h old)${modeLabel}`,
      gmail => trashOldUnreadEmails(gmail, thresholdHours, dryRun),
    );
  }, cronOpts);

  // ── Job 2: Every Saturday at 20:00 — permanently empty trash ─────────────
  cron.schedule('0 20 * * 6', () => {
    runJob(
      `Empty trash permanently${modeLabel}`,
      gmail => emptyTrash(gmail, dryRun),
    );
  }, cronOpts);

  // ── Startup summary ───────────────────────────────────────────────────────
  const pad = s => s.padEnd(52);
  console.log('');
  console.log('┌──────────────────────────────────────────────────────┐');
  console.log(`│  ${pad('Scheduler active' + modeLabel)}│`);
  console.log('├──────────────────────────────────────────────────────┤');
  console.log(`│  ${pad(`Timezone : ${timezone}`)}│`);
  console.log(`│  ${pad(`Threshold: ${thresholdHours}h unread → trash`)}│`);
  console.log('├──────────────────────────────────────────────────────┤');
  console.log(`│  ${pad('Job 1 · Daily 09:00 AM   → trash stale unread')}│`);
  console.log(`│  ${pad('Job 2 · Saturday 08:00 PM → empty trash forever')}│`);
  console.log('└──────────────────────────────────────────────────────┘');
  console.log('\nPress Ctrl+C to stop.\n');
}

module.exports = { startScheduler };
