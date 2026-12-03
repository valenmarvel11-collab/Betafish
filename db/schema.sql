-- Beta Fish: skema database.
-- Idempotent: aman dijalankan berulang kali. Jalankan dengan: npm run db:migrate
-- gen_random_uuid() bawaan Postgres 13+, tidak perlu ekstensi.

CREATE TABLE IF NOT EXISTS todos (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  title       text        NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  note        text        NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  priority    text        NOT NULL DEFAULT 'Sedang' CHECK (priority IN ('Tinggi', 'Sedang', 'Rendah')),
  is_today    boolean     NOT NULL DEFAULT false,
  done        boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS todos_is_today_idx ON todos (is_today);

CREATE TABLE IF NOT EXISTS projects (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  description text        NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  start_date  date        NULL,
  deadline    date        NOT NULL,
  progress    integer     NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT projects_dates_chk CHECK (start_date IS NULL OR start_date <= deadline)
);
CREATE INDEX IF NOT EXISTS projects_deadline_idx ON projects (deadline);

CREATE TABLE IF NOT EXISTS expenses (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  item        text        NOT NULL CHECK (length(btrim(item)) BETWEEN 1 AND 200),
  amount      bigint      NOT NULL CHECK (amount >= 0 AND amount <= 1000000000000),
  category    text        NOT NULL CHECK (category IN ('Makan', 'Transport', 'Kebutuhan', 'Kuliah', 'Lainnya')),
  spent_on    date        NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS expenses_spent_on_idx ON expenses (spent_on);

CREATE TABLE IF NOT EXISTS materi (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  course      text        NOT NULL CHECK (length(btrim(course)) BETWEEN 1 AND 120),
  topic       text        NOT NULL CHECK (length(btrim(topic)) BETWEEN 1 AND 200),
  status      smallint    NOT NULL DEFAULT 0 CHECK (status IN (0, 1, 2)),
  due_date    date        NULL,
  note        text        NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS materi_status_idx ON materi (status);

-- Catatan login gagal untuk rate limit (5 kali per 15 menit per IP).
CREATE TABLE IF NOT EXISTS login_attempts (
  id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip           text        NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_ip_time_idx ON login_attempts (ip, attempted_at);
