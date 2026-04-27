/**
 * Run once to authorize a Gmail account.
 *
 *   npm run auth
 *
 * Opens a browser, guides the user through Google OAuth2 consent,
 * and saves the token to token.json so the main agent can run.
 */

require('dotenv').config();

const { google } = require('googleapis');
const express    = require('express');
const http       = require('http');
const fs         = require('fs');
const path       = require('path');
const readline   = require('readline');
const { exec }   = require('child_process');

const TOKEN_PATH = path.join(__dirname, 'token.json');
const SCOPES     = ['https://mail.google.com/'];
const PORT       = 3000;

// ── Helpers ──────────────────────────────────────────────────────────────────

function openBrowser(url) {
  const cmd =
    process.platform === 'darwin'  ? `open "${url}"` :
    process.platform === 'win32'   ? `start "" "${url}"` :
                                     `xdg-open "${url}"`;
  exec(cmd, (err) => {
    if (err) {
      console.log('\nCould not open browser automatically.');
      console.log('Please visit this URL manually:\n');
      console.log(`  ${url}\n`);
    }
  });
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => rl.question(question, answer => { rl.close(); resolve(answer.trim()); }));
}

function printBanner() {
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║       Aethiq Gmail Agent — Authorization     ║');
  console.log('╚══════════════════════════════════════════════╝\n');
}

// ── Main auth flow ────────────────────────────────────────────────────────────

async function authorize() {
  printBanner();

  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = process.env;

  if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID === 'your_client_id_here') {
    console.error('❌  GOOGLE_CLIENT_ID is not set in your .env file.');
    console.error('    Follow the README — Step 3 — to create OAuth credentials.\n');
    process.exit(1);
  }
  if (!GOOGLE_CLIENT_SECRET || GOOGLE_CLIENT_SECRET === 'your_client_secret_here') {
    console.error('❌  GOOGLE_CLIENT_SECRET is not set in your .env file.');
    console.error('    Follow the README — Step 3 — to create OAuth credentials.\n');
    process.exit(1);
  }

  const redirectUri = GOOGLE_REDIRECT_URI || `http://localhost:${PORT}/oauth2callback`;

  const oAuth2Client = new google.auth.OAuth2(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    redirectUri,
  );

  // If a token already exists, ask before overwriting
  if (fs.existsSync(TOKEN_PATH)) {
    const answer = await ask('⚠️  A token.json already exists. Re-authorize and overwrite it? (y/N): ');
    if (!['y', 'yes'].includes(answer.toLowerCase())) {
      console.log('\nAuthorization skipped. Your existing token is unchanged.');
      console.log('Run "npm start" to start the agent.\n');
      process.exit(0);
    }
    console.log('');
  }

  const authUrl = oAuth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
    prompt: 'consent', // forces refresh_token to be returned every time
  });

  return new Promise((resolve, reject) => {
    const app    = express();
    const server = http.createServer(app);

    // Catch the OAuth2 callback
    app.get('/oauth2callback', async (req, res) => {
      const { code, error } = req.query;

      if (error || !code) {
        res.send(htmlPage('❌ Authorization denied', 'You denied access or something went wrong. Return to your terminal and try again.', '#DC2626'));
        server.close();
        reject(new Error(error || 'No authorization code received'));
        return;
      }

      try {
        const { tokens } = await oAuth2Client.getToken(code);
        fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2));

        // Verify by fetching the account profile
        oAuth2Client.setCredentials(tokens);
        const gmail   = google.gmail({ version: 'v1', auth: oAuth2Client });
        const profile = await gmail.users.getProfile({ userId: 'me' });
        const email   = profile.data.emailAddress;

        res.send(htmlPage(
          '✅ Authorization successful!',
          `Gmail agent is now authorized to manage <strong>${email}</strong>.<br><br>You can close this tab and return to your terminal.`,
          '#4F46E5',
        ));

        console.log(`\n✅ Authorization complete!`);
        console.log(`   Account : ${email}`);
        console.log(`   Token   : token.json (saved)\n`);
        console.log('Run "npm start" to start the scheduled agent.');
        console.log('Run "npm run run-now" to test both jobs immediately.\n');

        server.close();
        resolve();
      } catch (err) {
        res.send(htmlPage('❌ Token exchange failed', err.message, '#DC2626'));
        server.close();
        reject(err);
      }
    });

    server.listen(PORT, () => {
      console.log(`Opening your browser to authorize Gmail access...`);
      console.log(`(If the browser does not open, visit the URL printed below)\n`);
      console.log(`  ${authUrl}\n`);
      openBrowser(authUrl);
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`\n❌  Port ${PORT} is already in use.`);
        console.error(`    Stop whatever is using port ${PORT} and try again.\n`);
      }
      reject(err);
    });
  });
}

function htmlPage(title, body, color) {
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<style>
  body{font-family:-apple-system,Arial,sans-serif;display:flex;align-items:center;
       justify-content:center;height:100vh;margin:0;background:#F9FAFB}
  .card{background:#fff;border-radius:12px;padding:48px 56px;box-shadow:0 4px 24px rgba(0,0,0,.08);
        text-align:center;max-width:460px}
  h1{color:${color};font-size:24px;margin:0 0 16px}
  p{color:#374151;font-size:15px;line-height:1.6;margin:0}
</style></head>
<body><div class="card"><h1>${title}</h1><p>${body}</p></div></body></html>`;
}

authorize().catch((err) => {
  console.error('\n❌ Authorization failed:', err.message, '\n');
  process.exit(1);
});
