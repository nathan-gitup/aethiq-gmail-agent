/**
 * Loads the OAuth2 client from environment variables or token.json.
 *
 * On Railway (and any cloud host): set GOOGLE_TOKEN_JSON to the full
 * contents of your local token.json. The refresh_token inside it lets
 * googleapis renew access tokens automatically with no file I/O needed.
 *
 * Locally: falls back to reading token.json from disk, same as before.
 */

require('dotenv').config();

const { google } = require('googleapis');
const fs         = require('fs');
const path       = require('path');

const TOKEN_PATH = path.join(__dirname, '..', 'token.json');

function getOAuth2Client() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, GOOGLE_TOKEN_JSON } = process.env;

  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    throw new Error(
      'GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET not found in environment.\n' +
      'Follow the README to set up credentials, then run "npm run auth".',
    );
  }

  const oAuth2Client = new google.auth.OAuth2(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI || 'http://localhost:3000/oauth2callback',
  );

  let token;
  if (GOOGLE_TOKEN_JSON) {
    // Cloud / Railway: token supplied as an environment variable
    token = JSON.parse(GOOGLE_TOKEN_JSON);
  } else if (fs.existsSync(TOKEN_PATH)) {
    // Local development: read from token.json on disk
    token = JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'));
  } else {
    throw new Error(
      'No token found. Set GOOGLE_TOKEN_JSON env var (cloud) or run "npm run auth" (local).',
    );
  }

  oAuth2Client.setCredentials(token);

  // When running locally, persist refreshed tokens so the agent never needs re-auth.
  // On Railway the filesystem is ephemeral, so we skip the write — the refresh_token
  // in GOOGLE_TOKEN_JSON is all that's needed across restarts.
  if (!GOOGLE_TOKEN_JSON) {
    oAuth2Client.on('tokens', (newTokens) => {
      const existing = JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'));
      const merged   = { ...existing, ...newTokens };
      fs.writeFileSync(TOKEN_PATH, JSON.stringify(merged, null, 2));
    });
  }

  return oAuth2Client;
}

module.exports = { getOAuth2Client };
