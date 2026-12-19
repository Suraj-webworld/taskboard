# TaskBoard — Entity-Relationship Diagram

## Database Overview

TaskBoard uses a normalized SQLite database with strict foreign key enforcement (`PRAGMA foreign_keys = ON`).

## ER Diagram

```mermaid
erDiagram
    USERS ||--o{ EMAIL_VERIFICATION_TOKENS : "receives"
    USERS ||--o{ BOARDS : "owns (owner_id)"
    USERS ||--o{ BOARD_MEMBERS : "belongs to"
    BOARDS ||--o{ BOARD_MEMBERS : "has members"
    BOARDS ||--o{ COLUMNS : "contains"
    BOARDS ||--o{ TASKS : "contains"
    COLUMNS ||--o{ TASKS : "holds"
    USERS ||--o{ TASKS : "assigned to (assignee_id, nullable)"
    USERS ||--o{ TASKS : "created by (created_by)"
    TASKS ||--o{ COMMENTS : "has"
    USERS ||--o{ COMMENTS : "authors"
    TASKS ||--o{ ACTIVITY_LOG : "records"
    USERS ||--o{ ACTIVITY_LOG : "performs"

    USERS {
        INTEGER id PK
        TEXT name
        TEXT email UK "UNIQUE COLLATE NOCASE"
        TEXT password_hash
        INTEGER email_verified "0 | 1"
        DATETIME verified_at
        DATETIME created_at
    }

    EMAIL_VERIFICATION_TOKENS {
        INTEGER id PK
        INTEGER user_id FK "REFERENCES users(id) ON DELETE CASCADE"
        TEXT otp_hash "bcrypt hash of 6-digit OTP"
        DATETIME expires_at
        INTEGER attempts "max 5"
        DATETIME created_at
        DATETIME used_at
    }

    BOARDS {
        INTEGER id PK
        TEXT name
        TEXT description
        INTEGER owner_id FK "REFERENCES users(id) ON DELETE CASCADE"
        DATETIME created_at
    }

    BOARD_MEMBERS {
        INTEGER id PK
        INTEGER board_id FK "REFERENCES boards(id) ON DELETE CASCADE"
        INTEGER user_id FK "REFERENCES users(id) ON DELETE CASCADE"
        TEXT role "owner | member"
        DATETIME created_at
    }

    COLUMNS {
        INTEGER id PK
        INTEGER board_id FK "REFERENCES boards(id) ON DELETE CASCADE"
        TEXT name
        INTEGER position "0-indexed integer"
        DATETIME created_at
    }

    TASKS {
        INTEGER id PK
        INTEGER board_id FK "REFERENCES boards(id) ON DELETE CASCADE"
        INTEGER column_id FK "REFERENCES columns(id) ON DELETE CASCADE"
        TEXT title
        TEXT description
        TEXT priority "Low | Medium | High"
        TEXT due_date "YYYY-MM-DD, nullable"
        INTEGER assignee_id FK "REFERENCES users(id) ON DELETE SET NULL, nullable"
        INTEGER created_by FK "REFERENCES users(id) ON DELETE CASCADE"
        INTEGER position "0-indexed integer within column"
        DATETIME created_at
        DATETIME updated_at
    }

    COMMENTS {
        INTEGER id PK
        INTEGER task_id FK "REFERENCES tasks(id) ON DELETE CASCADE"
        INTEGER user_id FK "REFERENCES users(id) ON DELETE CASCADE"
        TEXT content
        DATETIME created_at
    }

    ACTIVITY_LOG {
        INTEGER id PK
        INTEGER task_id FK "REFERENCES tasks(id) ON DELETE CASCADE"
        INTEGER user_id FK "REFERENCES users(id) ON DELETE CASCADE"
        TEXT action
        DATETIME created_at
    }
```

## Key Constraints & Cascading Behavior

- **Unique User Email**: `users.email` has `UNIQUE COLLATE NOCASE` so case variations cannot duplicate accounts.
- **Unique Membership**: `board_members` enforces `UNIQUE(board_id, user_id)` to prevent duplicate memberships on the same board.
- **Board Deletion Cascade**: Deleting a row in `boards` automatically cascades to `board_members`, `columns`, `tasks`, `comments`, and `activity_log`.
- **Nullable Assignee (`ON DELETE SET NULL`)**: If an assigned user is deleted, `tasks.assignee_id` becomes `NULL` rather than deleting the task.
- **Safe Column Deletion Policy**: In application logic, deleting a column containing tasks is blocked with `400 Bad Request` until tasks are moved or deleted.
