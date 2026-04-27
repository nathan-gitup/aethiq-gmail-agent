# Aethiq Gmail Agent

Automatically keeps a Gmail inbox clean on a schedule:

- **Every day at 9 AM** — moves any email that has been sitting **unread for more than 48 hours** to trash.
- **Every Saturday at 8 PM** — permanently empties the trash folder.

Built with Node.js · Gmail API · OAuth2 · node-cron.

---

## What you need before starting

| Requirement | How to get it |
|-------------|---------------|
| Node.js 18 or newer | https://nodejs.org → click the "LTS" download button |
| A Google account | The Gmail account you want this agent to manage |
| 10–15 minutes | For the one-time Google Cloud setup below |

---

## Setup — four steps

### Step 1 — Create a Google Cloud project

> This is free. You are just registering your automation as an "app" with Google so it is allowed to read and manage Gmail.

1. Go to **https://console.cloud.google.com**
2. Sign in with any Google account (it does not have to be the Gmail you want to manage).
3. Click the project selector dropdown at the top of the page (it might say "Select a project" or show an existing project name).
4. Click **New Project**.
5. Give it any name, e.g. `gmail-agent`. Leave the location as-is.
6. Click **Create** and wait a few seconds for it to finish.
7. Make sure the new project is selected in the top dropdown before continuing.

---

### Step 2 — Enable the Gmail API

1. In the left sidebar, click **APIs & Services → Library**.
2. In the search box, type `Gmail API` and press Enter.
3. Click the **Gmail API** result.
4. Click the blue **Enable** button.
5. Wait a moment for it to enable. You will be redirected to the Gmail API overview page.

---

### Step 3 — Create OAuth 2.0 credentials

> OAuth2 lets the agent log in to Gmail on your behalf without storing your password.

#### 3a. Configure the OAuth consent screen

1. Go to **APIs & Services → OAuth consent screen**.
2. Under "User Type", choose **External**. Click **Create**.
3. Fill in the required fields:
   - **App name**: `Gmail Agent` (or anything you like)
   - **User support email**: your email address
   - **Developer contact email**: your email address
4. Click **Save and Continue** through the remaining screens (Scopes, Test Users, Summary) without changing anything.

#### 3b. Add yourself as a test user

1. On the **OAuth consent screen** page, scroll down to the **Test users** section.
2. Click **+ Add Users**.
3. Enter the Gmail address you want the agent to manage.
4. Click **Save**.

   > ⚠️ This is required while the app is in "testing" mode. If you skip this step, Google will block authorization with an "Access denied" error.

#### 3c. Create the credential

1. Go to **APIs & Services → Credentials**.
2. Click **+ Create Credentials → OAuth client ID**.
3. For **Application type**, choose **Web application**.
4. Under **Authorized redirect URIs**, click **+ Add URI** and enter:
   ```
   http://localhost:3000/oauth2callback
   ```
5. Click **Create**.
6. A popup will show your **Client ID** and **Client Secret**. Copy them — you will need them in the next step.
   - You can also click the **Download JSON** button to keep a copy.

---

### Step 4 — Configure the agent

1. **Download or clone this project** to your computer and open a terminal inside the `gmail-agent` folder.

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Create your config file** by copying the example:
   ```bash
   cp .env.example .env
   ```

4. **Open `.env`** in any text editor (Notepad on Windows, TextEdit on Mac) and fill in your values:
   ```env
   GOOGLE_CLIENT_ID=paste_your_client_id_here
   GOOGLE_CLIENT_SECRET=paste_your_client_secret_here
   GOOGLE_REDIRECT_URI=http://localhost:3000/oauth2callback

   GMAIL_ADDRESS=the.gmail.you.want.to.manage@gmail.com

   UNREAD_THRESHOLD_HOURS=48
   TIMEZONE=America/New_York
   ```

   > Change `TIMEZONE` to your timezone if needed. Examples:  
   > `America/Los_Angeles` · `America/Chicago` · `Europe/London` · `Asia/Tokyo`  
   > Full list: https://en.wikipedia.org/wiki/List_of_tz_database_time_zones

5. **Save `.env`** and close it.

---

## Authorize your Gmail account (run once)

```bash
npm run auth
```

This will:
1. Open your browser to a Google sign-in page.
2. Ask you to choose the Gmail account you want to manage.
3. Show a permissions screen — click **Continue** (you may need to click "Advanced → Go to Gmail Agent" if Google shows a warning, since the app is in testing mode).
4. Redirect you to a local success page.
5. Save a `token.json` file that the agent uses to stay logged in.

You only need to do this once. The token refreshes itself automatically and never expires unless you revoke it.

---

## Run the agent

### Normal mode (keeps running on schedule)
```bash
npm start
```

The agent will run in the background and execute jobs at their scheduled times. Keep the terminal window open, or set it up as a background service (see below).

### Test mode — run both jobs right now
```bash
npm run run-now
```

Runs the trash job and the empty-trash job immediately, then stays alive for the schedule. Use this to verify everything is working the first time.

### Dry-run — preview without making changes
```bash
npm run dry-run
```

Shows exactly how many emails would be trashed and deleted, without touching anything. Run this first if you are nervous about what the agent will do.

---

## Keep it running in the background (optional)

If you want the agent to survive terminal restarts, install PM2:

```bash
npm install -g pm2
pm2 start src/index.js --name gmail-agent
pm2 save
pm2 startup   # follow the printed instructions to auto-start on reboot
```

To check logs: `pm2 logs gmail-agent`  
To stop it: `pm2 stop gmail-agent`

---

## Switching to a different Gmail account

1. Open `.env` and update `GMAIL_ADDRESS` to the new email (for logging only).
2. Delete `token.json`.
3. Run `npm run auth` — this will authorize the new account.
4. Run `npm start`.

The client credentials (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) stay the same. Only `token.json` changes per account.

---

## Scheduled jobs reference

| Job | Schedule | What it does |
|-----|----------|--------------|
| Trash stale unread | Daily at 9:00 AM | Finds every unread email older than `UNREAD_THRESHOLD_HOURS` (default 48h) outside of trash/spam/drafts and moves it to trash |
| Empty trash | Every Saturday at 8:00 PM | Permanently deletes every message currently in trash |

Both schedules use the `TIMEZONE` value in `.env`.

---

## Troubleshooting

**"Access blocked: Gmail Agent has not completed the Google verification process"**  
→ You skipped Step 3b. Go back to the OAuth consent screen in Google Cloud Console, scroll to Test Users, and add the Gmail address you are trying to authorize.

**"GOOGLE_CLIENT_ID is not set"**  
→ Your `.env` file is missing or the values are still the placeholder text. Open `.env` and paste your real Client ID and Client Secret.

**"token.json not found. Run npm run auth"**  
→ You have not authorized a Gmail account yet. Run `npm run auth`.

**"Port 3000 is already in use"**  
→ Something else on your computer is using port 3000. Change `GOOGLE_REDIRECT_URI` in `.env` to `http://localhost:3001/oauth2callback`, update the same URI in Google Cloud Console (Credentials → your OAuth client → Authorized redirect URIs), and run `npm run auth` again.

**Jobs run at the wrong time**  
→ Check `TIMEZONE` in `.env`. It must be a valid IANA timezone string, e.g. `America/New_York`, not `EST` or `UTC-5`.

**Nothing is being trashed even though old unread emails exist**  
→ Run `npm run dry-run` and check the log output. The search excludes emails already in trash, spam, and drafts. If those folders contain old unread messages and you want them included, remove the relevant `-in:` clause from `gmail.js`.

---

## Security notes

- `token.json` contains your OAuth refresh token. **Keep it private.** It is already in `.gitignore`.
- `.env` contains your client secret. **Keep it private.** It is already in `.gitignore`.
- Never commit either file to a public repository.
- To revoke access at any time, visit https://myaccount.google.com/permissions and remove "Gmail Agent".
