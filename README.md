# Career Guidance Portal

A placement and career preparation website for students, with aptitude practice, interview questions, resume resources, mock interviews, quizzes and a built-in chatbot.

## Features

| Section | What's inside |
|---|---|
| **Aptitude** | Question banks for quantitative aptitude, logical reasoning, verbal ability and technical basics |
| **Interview prep** | 50 HR, behavioral, situational and technical questions with sample answers |
| **Company-wise sets** | Questions for Google, Amazon, Microsoft, Infosys, TCS, Wipro and Accenture |
| **Resume** | Canva templates, an in-browser resume review tool and a guide to reviewing resumes with Claude |
| **Presentations** | Interview guides and deck creation with Gamma AI |
| **Mock interviews** | Embedded videos and playlists |
| **Quizzes** | Links to Wayground quizzes |
| **Chatbot** | An "Ask AI" assistant on every page |

## Chatbot

| Mode | How it works |
|---|---|
| **Site data (RAG)** | Retrieves matching content from this website, then Gemini writes an answer from it. If Gemini is unavailable, the matching content is shown directly |
| **Gemini (API)** | Sends the question to the Gemini API |

Retrieval uses **BM25 keyword ranking** over a knowledge base generated from the site's HTML pages. The API key stays on the server and is never sent to the browser.

```
Browser (chatbot widget)
        |  POST /api/chat
        v
Local server  or  Netlify Function
        |-- retrieves site content (RAG mode)
        '-- calls the Gemini API
```

## Tech stack

- HTML, CSS and JavaScript
- Node.js for the local server
- Netlify Functions for the hosted chatbot API
- Google Gemini API
- No npm dependencies

## Run locally

You need [Node.js](https://nodejs.org) 18 or newer.

1. Clone this repository and open its folder.
2. Create the settings file:

   ```bash
   # macOS / Linux
   cp .env.example .env

   # Windows
   copy .env.example .env
   ```

3. Add a [Gemini API key](https://aistudio.google.com/apikey) to `.env`:

   ```
   GEMINI_API_KEY=your_key_here
   ```

4. Start the server:

   ```bash
   npm start
   ```

5. Open <http://localhost:3000>.

Without a key, **Site data (RAG)** mode still shows matching content from the site.

## Deploy on Netlify

1. In Netlify, import this repository. Build settings are read from `netlify.toml`.
2. Add the environment variable `GEMINI_API_KEY`.
3. Redeploy.

## Project structure

```
.
├── index.html            Home page
├── styles.css            Site styles
├── aptitude/             Aptitude question banks
├── interview/            Interview questions and company sets
├── resume/               Templates, guides and review tool
├── presentations/        Company and interview guides
├── mock-interviews/      Videos and tips
├── quizzes/              Quiz links
├── chatbot/              Chat widget, retrieval engine and knowledge base
├── server/               Gemini request logic
├── netlify/functions/    Serverless chat endpoint
├── scripts/              Knowledge base builder
└── server.js             Local development server
```

## Updating the chatbot's knowledge

After editing questions or answers, run:

```bash
npm run build:kb
```

New pages must also be added to the lists in `scripts/build-knowledge.js`. See [README-CHATBOT.md](README-CHATBOT.md) for settings and more detail.

## Limitations

- Retrieval matches keywords, not meaning (no embeddings).
- Aptitude questions do not include written answers.
- The chat endpoint has no rate limiting, so public visitors share the API key's quota.

> Never commit your `.env` file or API key.


 Team Member Names :
 Harshit Bijalwan.
 Maulik Jain.
 Arnav Tulsian.
 Siddhi Choudhary.
