# Chatbot guide

An "Ask AI" button on every page opens an assistant with two modes.

| Mode | What it does | Needs the API key? |
|---|---|---|
| **Site data (RAG)** | Finds matching content from this site, then Gemini writes an answer from it | No. Without a key or server it shows the matching content directly |
| **Gemini (API)** | Sends your question straight to Gemini | Yes |

## Run on your computer

Needs Node.js 18 or newer. There is nothing to install.

1. Get a key at https://aistudio.google.com/apikey
2. Copy `.env.example` to `.env` (Windows: `copy .env.example .env`, macOS/Linux: `cp .env.example .env`)
3. Put your key after `GEMINI_API_KEY=` in `.env`
4. Run `npm start`
5. Open http://localhost:3000

Opening `index.html` directly (double-click) or using Live Server still works, but only the
offline "Site data" answers are available, because Gemini needs the server.

## Deploy on Netlify

1. Deploy through a Git repository or the Netlify CLI (`netlify deploy --prod`).
   Drag-and-drop uploads do not build the serverless function.
2. In Netlify, add an environment variable named `GEMINI_API_KEY`.
3. Redeploy.

Never drag-and-drop a folder that contains your `.env` file.

## How it works

```
Browser (chatbot/chatbot.js)
   |  POST /api/chat  { mode, message, history }
   v
server.js (local)  or  netlify/functions/chat.js (online)
   |
server/chat-service.js
   |- rag mode: chatbot/rag.js picks the best entries from chatbot/knowledge.js
   '- calls Gemini with the API key (the key stays on the server)
```

If the server call fails in RAG mode, the browser runs the same retrieval itself.

**Retrieval method:** BM25 keyword ranking with a small synonym list. It does not use
embeddings or a vector database, so it matches words rather than meaning.

## Updating the chatbot's knowledge

After editing questions or answers in the HTML pages, run:

```
npm run build:kb
```

New pages must be added to the lists at the top of `scripts/build-knowledge.js`.

## Settings (`.env`)

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | (empty) | Your key |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Model to use. `gemini-3.5-flash-lite` is tried if it is busy, over quota or unavailable |
| `PORT` | `3000` | Local server port |

## Before sharing the site publicly

`/api/chat` has no login or rate limit, so any visitor can use up your Gemini quota.
Set usage limits on your Google project, or add rate limiting.
