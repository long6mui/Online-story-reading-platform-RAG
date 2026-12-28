# Online Story Reading Platform with an Integrated RAG-Based Q&A Assistant

*Nền tảng đọc truyện trực tuyến tích hợp trợ lý hỏi đáp RAG*

A full-stack web application for reading, publishing and managing online stories, with a chat assistant that answers questions about the library and recommends what to read next. The assistant uses retrieval-augmented generation (RAG) and runs entirely on local models through Ollama, so no paid AI API is needed.

Course project for **IT3930 – Project 2**, Hanoi University of Science and Technology (HUST). The user interface is in Vietnamese.

<p align="center">
  <img src="docs/images/ai-chat-widget.png" alt="The chat assistant recommending stories, with its sources listed under the answer" width="380">
</p>

## Features

**Readers**
- Browse, search and filter stories by category and status; sort by newest, most viewed or rating
- Read chapters with adjustable display settings, and pick up again from the reading history
- Save favourites, rate stories and comment

**Authors and administrators**
- Authors create and edit their own stories and chapters; administrators manage everything
- Import whole books from EPUB or TXT files (also inside a 7z archive) in the background, with retry and rollback
- Manage users and roles, moderate comments, view statistics

**AI assistant**
- Answers questions about stories using passages retrieved from the library, and lists its sources
- Recommends stories based on the question and the reader's own preferences
- Streams answers as they are generated and keeps the conversation history

## Architecture

```mermaid
flowchart LR
    UI["React frontend<br/>+ chat widget"] -->|"REST / SSE"| API["Express API"]
    API --> DB[("MariaDB / MySQL")]
    API --> Agent["Chat agent"]
    Agent -->|"keyword search,<br/>preferences"| DB
    Agent -->|"vector search"| Q[("Qdrant")]
    Agent -->|"embed question,<br/>generate answer"| O["Ollama"]
    IW["Import worker"] -->|"stories, chapters,<br/>index jobs"| DB
    AW["AI worker"] -->|"read index jobs"| DB
    AW -->|"embed text"| O
    AW -->|"store vectors"| Q
```

### How a question is answered

1. The question goes to two searches at once: a keyword search in the database and a vector search in Qdrant.
2. Weak vector matches are dropped, and the rest are merged with the keyword results and ranked.
3. The top passages are given to the language model as evidence.
4. The answer is streamed back to the browser together with links to the stories and chapters used.

Requests for recommendations follow a separate path that scores stories by similarity to the question, the reader's preferred categories, ratings and popularity.

## Tech stack

| Part | Technology |
|---|---|
| Frontend | React 19, React Router 7, Axios, Sass |
| Backend | Node.js, Express 4, Sequelize 6 |
| Database | MariaDB / MySQL |
| Vector database | Qdrant (Docker) |
| Local models | Ollama: `qwen3:8b` (chat), `qwen3-embedding:0.6b` (embeddings) |
| Security | JWT, bcrypt, Helmet, rate limiting, HTML sanitising |

## Getting started

### Requirements

- Node.js and npm (developed with Node.js 24)
- MariaDB or MySQL (developed with MariaDB 10.4 from XAMPP)
- Docker, for Qdrant
- [Ollama](https://ollama.com)

### 1. Get the models and start Qdrant

```bash
ollama pull qwen3:8b
ollama pull qwen3-embedding:0.6b
docker compose -f docker-compose.ai.yml up -d
```

### 2. Create the database

The script creates an empty database called `StoryDB`. In a terminal where `<` redirection works (Command Prompt, bash):

```bash
mysql -u root -p < storyDB_sql.sql
```

You can also import `storyDB_sql.sql` from phpMyAdmin.

### 3. Configure and prepare the backend

```bash
cd story_web/backend
npm install
```

Copy `.env.example` to `.env`, then set at least:

| Variable | Value |
|---|---|
| `DB_NAME` | `StoryDB` |
| `DB_USER`, `DB_PASSWORD` | your database login |
| `JWT_SECRET` | a long random string |
| `BOOTSTRAP_PASSWORD` | a password for the first accounts |

Bring the schema up to date and prepare the vector collection:

```bash
npm run db:harden
npm run db:upgrade-product
npm run db:upgrade-ai
npm run db:upgrade-library
npm run ai:setup
```

Create the first accounts (one administrator, two authors, one reader). The command prints their email addresses.

```bash
npm run db:bootstrap-main
```

> **Only run `db:bootstrap-main` on a new database.** It resets these four accounts, deactivates every other account and reassigns all stories to the two authors.

### 4. Run the application

```bash
# in story_web/backend: API, AI worker and import worker
npm run dev:all
```

Copy `story_web/frontend/.env.example` to `.env` in the same folder, then in a second terminal:

```bash
cd story_web/frontend
npm install
npm start
```

Open <http://localhost:3000>. The API listens on port 5000.

The library starts empty. Sign in as an author or administrator to add a story or import a book; the AI worker indexes new content for the assistant automatically.

## Tests

```bash
# in story_web/backend
npm test                   # unit tests
npm run test:integration   # needs a running database; resets the separate "<DB_NAME>_test" database

# in story_web/frontend
npm test
```

## Project structure

```text
├── docker-compose.ai.yml       Qdrant service
├── storyDB_sql.sql             Base database schema (no data)
└── story_web
    ├── backend
    │   ├── src                 API: routes, controllers, models, middlewares
    │   │   └── services
    │   │       ├── ai          Retrieval, chat agent, indexing
    │   │       └── imports     Book parsing and import worker
    │   ├── scripts             Database upgrades, workers, AI tools
    │   └── test
    └── frontend
        └── src                 Pages, layouts, components, services
```

## Known limitations

- The JWT is kept in `localStorage`, and there is no refresh token yet.
- Replying to comments and resetting a password by email are not implemented.
- Answers come from a small local model and can be wrong, so check the listed sources.

## Content notice

This repository contains source code only. No story text, book files or covers are included. Import only content that you have the right to use.
