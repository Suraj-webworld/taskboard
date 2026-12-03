# TaskBoard — Kanban Task Management System

TaskBoard is a lightweight, full-stack Kanban project and task management web application inspired by Trello and Jira. Users can register and sign in securely, create collaborative boards, organize work across customizable Kanban columns, drag and drop tasks with persistent SQLite ordering, assign tasks to board members, track overdue items, comment on tasks, and search or filter cards in real time.

---

## Features

- **Authentication & Security**: User registration and login with `bcrypt` password hashing, JWT Bearer authentication, server-side input validation, parameterized SQLite queries, XSS-safe rendering, and role-based board authorization (`owner` vs `member` vs non-member).
- **Board Management**: Create boards (auto-seeded with `To Do`, `In Progress`, `Done` columns), view owned and shared boards with task/member counts, rename or delete boards (owner only, cascading delete), and invite/remove existing users by email (owner only).
- **Column Management**: Horizontal Kanban layout, add columns, rename columns, reorder columns via drag-and-drop or accessible left/right buttons, live task counts, and safe column deletion (owner only; blocks deletion when tasks exist until tasks are moved or deleted).
- **Task Management**: Quick-add tasks directly inside any column, rich Task Details modal (title, description, priority `Low`/`Medium`/`High`, due date, member-only assignee dropdown, comments, and activity log), red overdue highlighting for past-due tasks not in the final column, and confirmation dialogs for destructive actions.
- **Native HTML5 Drag & Drop**: Drag tasks within a column or across columns with live drop indicators, backed by atomic SQLite transactions using contiguous `0..n-1` integer positions, plus an accessible `"Move to"` dropdown fallback on every card.
- **Comments & Activity Log**: Add task comments with author name and timestamp, author-only comment deletion, and automatic task activity history tracking.
- **Search & Multi-Criteria Filtering**: Filter tasks without page reloads by title/description keyword, priority, assignee, or `"My Tasks"`.

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (ES6+), Fetch API, Native HTML5 Drag and Drop API |
| **Backend** | Node.js, Express.js (RESTful JSON API) |
| **Database** | SQLite (`better-sqlite3`) with `PRAGMA foreign_keys = ON` |
| **Security** | `bcrypt`, `jsonwebtoken`, `cors`, `dotenv`, parameterized SQL, HTML escaping |
| **Testing** | Node.js Test Runner (`node:test`) & `supertest` |

---

## Dependencies

Runtime dependencies (`package.json`):
- `express` (`^4.21.2`) — HTTP server, routing, and middleware
- `better-sqlite3` (`^13.2.0`) — Synchronous SQLite driver with atomic transaction support
- `bcrypt` (`^6.0.0`) — Password hashing
- `jsonwebtoken` (`^9.0.2`) — JWT signing and verification
- `dotenv` (`^16.4.7`) — Environment configuration
- `cors` (`^2.8.5`) — Cross-Origin Resource Sharing configuration

Development dependencies:
- `supertest` (`^7.0.0`) — HTTP integration assertions

---

## Installation & Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and adjust values if needed:

```bash
cp .env.example .env
```

Default `.env` configuration:

```env
PORT=3000
NODE_ENV=development
DB_PATH=./database/taskboard.db
JWT_SECRET=change_this_to_a_long_random_secret_in_production
JWT_EXPIRES_IN=7d
CORS_ORIGIN=http://localhost:3000
```

### 3. Initialize & Seed the Database

Initialize the SQLite schema (`database/schema.sql`) and load sample data (`database/seed.sql`):

```bash
npm run db:seed
```

To wipe and re-seed from scratch at any time:

```bash
node database/init.js --reset --seed
```

### 4. Start the Server

```bash
npm start
```

For development auto-reload on Node 24+:

```bash
npm run dev
```

Open your browser at **http://localhost:3000**.

---

## Sample Login Credentials

All seeded accounts share the password **`Password123!`**:

| User | Email | Password | Role on Seeded Board |
| --- | --- | --- | --- |
| Alice Johnson | `alice@taskboard.dev` | `Password123!` | **Owner** of *Website Redesign & Launch* |
| Bob Smith | `bob@taskboard.dev` | `Password123!` | **Member** of *Website Redesign & Launch* |
| Charlie Davis | `charlie@taskboard.dev` | `Password123!` | **Non-member** (useful for testing invitations & `403` access denial) |

---

## REST API Summary

All protected endpoints require header `Authorization: Bearer <JWT>`.

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a new user and return JWT |
| `POST` | `/api/auth/login` | Public | Authenticate user and return JWT |
| `GET` | `/api/auth/me` | Logged in | Return currently authenticated user |
| `GET` | `/api/boards` | Logged in | List boards owned or joined by user |
| `POST` | `/api/boards` | Logged in | Create board + 3 default columns |
| `GET` | `/api/boards/:id` | Member | Get board, members, columns, and tasks |
| `PUT` | `/api/boards/:id` | Owner | Update board name and description |
| `DELETE` | `/api/boards/:id` | Owner | Delete board (cascades columns/tasks) |
| `POST` | `/api/boards/:id/members` | Owner | Invite existing user by email |
| `DELETE` | `/api/boards/:id/members/:userId` | Owner | Remove member & unassign their board tasks |
| `POST` | `/api/boards/:id/columns` | Member | Create column on board |
| `PUT` | `/api/columns/:id` | Member | Rename and/or reorder column |
| `DELETE` | `/api/columns/:id` | Owner | Delete empty column (blocked if tasks exist) |
| `POST` | `/api/columns/:id/tasks` | Member | Create task in column |
| `GET` | `/api/tasks/:id` | Member | Get task details, comments, and activity log |
| `PUT` | `/api/tasks/:id` | Member | Update task fields |
| `PATCH` | `/api/tasks/:id/move` | Member | Atomically move/reorder `{ columnId, position }` |
| `DELETE` | `/api/tasks/:id` | Member | Delete task and renumber remaining positions |
| `GET` | `/api/boards/:id/tasks?q=&priority=&assignee=` | Member | Search and filter tasks on board |
| `POST` | `/api/tasks/:id/comments` | Member | Add comment to task |
| `DELETE` | `/api/comments/:id` | Author | Delete own comment |

A ready-to-import Postman collection is provided at [docs/postman_collection.json](docs/postman_collection.json).

---

## Design Decisions & Documentation

- **Database Schema & ER Diagram**: See [database/schema.sql](database/schema.sql) and [docs/ER-diagram.md](docs/ER-diagram.md).
- **Task & Column Ordering Logic**: Contiguous `0..n-1` integer positions inside atomic SQLite transactions — explained in [docs/ordering-logic.md](docs/ordering-logic.md).
- **Column Deletion Policy**: Deleting a column is restricted to the board owner and blocked (`400 Bad Request`) if the column contains any tasks, preventing accidental data loss.

---

## Testing

Run the automated backend REST API, authorization, performance, and task ordering test suite:

```bash
npm test
```

Test suites live in:
- `tests/api.test.js` — Auth, board permissions, columns, task validation, search/filters, comments, seed verification, and 100-task load benchmark
- `tests/ordering.test.js` — Same-column reorder, cross-column moves, deletion renumbering, and cross-board rejection

---

## Folder Structure

```text
taskboard/
├── database/
│   ├── init.js
│   ├── schema.sql
│   └── seed.sql
├── docs/
│   ├── screenshots/
│   │   ├── login.png
│   │   ├── dashboard.png
│   │   ├── board.png
│   │   ├── task-modal.png
│   │   └── board-mobile.png
│   ├── ER-diagram.md
│   ├── ordering-logic.md
│   └── postman_collection.json
├── public/
│   ├── css/
│   │   ├── style.css
│   │   ├── auth.css
│   │   ├── dashboard.css
│   │   └── board.css
│   ├── js/
│   │   ├── api.js
│   │   ├── auth.js
│   │   ├── board.js
│   │   ├── dashboard.js
│   │   ├── dragdrop.js
│   │   ├── task.js
│   │   └── utils.js
│   ├── index.html
│   ├── login.html
│   ├── register.html
│   ├── dashboard.html
│   └── board.html
├── server/
│   ├── controllers/
│   ├── middleware/
│   ├── routes/
│   ├── services/
│   ├── utils/
│   ├── validators/
│   ├── app.js
│   ├── config.js
│   └── db.js
├── tests/
│   ├── api.test.js
│   └── ordering.test.js
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

---

## Application Screenshots

### Login Page
![Login Page](docs/screenshots/login.png)

### Dashboard
![Dashboard](docs/screenshots/dashboard.png)

### Kanban Board View
![Kanban Board](docs/screenshots/board.png)

### Task Details Modal
![Task Details Modal](docs/screenshots/task-modal.png)

### Mobile Responsive Board View
![Mobile Board View](docs/screenshots/board-mobile.png)
