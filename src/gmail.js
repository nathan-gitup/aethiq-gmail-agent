/**
 * Core Gmail operations.
 *
 * trashOldUnreadEmails  — moves unread emails older than N hours to trash
 * emptyTrash            — permanently deletes every message in trash
 *
 * Both functions accept a `dryRun` flag that logs what would happen
 * without making any changes. Useful for verifying before going live.
 */

function log(msg)  { console.log(`[${new Date().toISOString()}] ${msg}`); }
function warn(msg) { console.warn(`[${new Date().toISOString()}] ⚠️  ${msg}`); }

const CONCURRENCY = 5;    // parallel trash calls — stays well inside Gmail's per-user limit
const DELAY_MS    = 200;  // ms between concurrent groups
const MAX_RETRIES = 3;    // retry on transient rate-limit errors

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Trash a single message with exponential backoff retry on 429 / rate-limit errors.
 */
async function trashWithRetry(gmail, id, attempt = 1) {
  try {
    await gmail.users.messages.trash({ userId: 'me', id });
    return true;
  } catch (err) {
    const isRateLimit = err.message?.toLowerCase().includes('too many') ||
                        err.code === 429 || err.status === 429;
    if (isRateLimit && attempt <= MAX_RETRIES) {
      const backoff = attempt * 1000;
      await sleep(backoff);
      return trashWithRetry(gmail, id, attempt + 1);
    }
    warn(`Could not trash message ${id}: ${err.message}`);
    return false;
  }
}

/**
 * Retrieve all message IDs matching a Gmail search query,
 * following pagination until every page has been read.
 */
async function getAllMessageIds(gmail, query) {
  const ids = [];
  let pageToken;

  do {
    const res = await gmail.users.messages.list({
      userId: 'me',
      q: query,
      maxResults: 500,
      ...(pageToken && { pageToken }),
    });

    const messages = res.data.messages || [];
    ids.push(...messages.map(m => m.id));
    pageToken = res.data.nextPageToken;
  } while (pageToken);

  return ids;
}

/**
 * Move every unread email older than `thresholdHours` to trash.
 *
 * Gmail search tokens used:
 *   is:unread          — only unread messages
 *   older_than:<N>d    — received more than N days ago
 *   -in:trash          — skip already-trashed messages
 *   -in:spam           — skip spam folder
 *   -in:drafts         — skip drafts
 */
async function trashOldUnreadEmails(gmail, thresholdHours = 48, dryRun = false) {
  const thresholdDays = Math.max(1, Math.floor(thresholdHours / 24));
  const query = `is:unread older_than:${thresholdDays}d -in:trash -in:spam -in:drafts`;

  log(`Searching: "${query}"`);

  const ids = await getAllMessageIds(gmail, query);

  if (ids.length === 0) {
    log('No stale unread emails found — nothing to trash.');
    return { found: 0, actioned: 0 };
  }

  log(`Found ${ids.length} email(s) older than ${thresholdHours}h unread.`);

  if (dryRun) {
    log(`[DRY RUN] Would move ${ids.length} email(s) to trash. No changes made.`);
    return { found: ids.length, actioned: 0 };
  }

  let trashed = 0;
  const showProgress = ids.length > CONCURRENCY;

  for (let i = 0; i < ids.length; i += CONCURRENCY) {
    const batch   = ids.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map(id => trashWithRetry(gmail, id)));
    trashed += results.filter(Boolean).length;

    if (showProgress) {
      log(`  Progress: ${Math.min(i + CONCURRENCY, ids.length)}/${ids.length} processed...`);
    }

    if (i + CONCURRENCY < ids.length) {
      await sleep(DELAY_MS);
    }
  }

  log(`✅ Moved ${trashed} of ${ids.length} email(s) to trash.`);
  return { found: ids.length, actioned: trashed };
}

/**
 * Permanently delete every message currently in the Gmail trash.
 *
 * Uses messages.batchDelete (max 1,000 IDs per call) which requires
 * the https://mail.google.com/ scope — already requested at auth time.
 */
async function emptyTrash(gmail, dryRun = false) {
  log('Searching for messages in trash...');

  const ids = await getAllMessageIds(gmail, 'in:trash');

  if (ids.length === 0) {
    log('Trash is already empty — nothing to delete.');
    return { found: 0, actioned: 0 };
  }

  log(`Found ${ids.length} message(s) in trash.`);

  if (dryRun) {
    log(`[DRY RUN] Would permanently delete ${ids.length} message(s). No changes made.`);
    return { found: ids.length, actioned: 0 };
  }

  const batchSize = 1000; // batchDelete hard limit
  let deleted = 0;

  for (let i = 0; i < ids.length; i += batchSize) {
    const batch = ids.slice(i, i + batchSize);

    await gmail.users.messages.batchDelete({
      userId: 'me',
      requestBody: { ids: batch },
    });

    deleted += batch.length;

    if (ids.length > batchSize) {
      log(`  Progress: ${deleted}/${ids.length} permanently deleted...`);
    }

    if (i + batchSize < ids.length) {
      await sleep(DELAY_MS);
    }
  }

  log(`✅ Permanently deleted ${deleted} message(s) from trash.`);
  return { found: ids.length, actioned: deleted };
}

module.exports = { trashOldUnreadEmails, emptyTrash };
