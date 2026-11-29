-- SprintBallot schema. Plain SQL, applied in file-name order by src/migrate.ts.

CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text        NOT NULL,
  email           text        NOT NULL,
  password_hash   text        NOT NULL,
  wallet_address  text        UNIQUE,
  wallet_nonce    text,
  wallet_nonce_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
-- Emails are compared in lower case.
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE projects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  description text        NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- A user has one role per project.
CREATE TABLE project_members (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('PROJECT_MANAGER', 'TEAM_MEMBER')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

-- Only the SHA-256 hash of the invitation token is stored.
CREATE TABLE invitations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid        NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       text        NOT NULL,
  email      text        NOT NULL,
  token_hash text        NOT NULL UNIQUE,
  invited_by uuid        NOT NULL REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Stand-in for sending real email (development only).
CREATE TABLE dev_mailbox (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  to_email   text        NOT NULL,
  subject    text        NOT NULL,
  body       text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE backlog_items (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid        NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title        text        NOT NULL,
  description  text        NOT NULL DEFAULT '',
  story_points integer     NOT NULL CHECK (story_points BETWEEN 1 AND 100),
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- "item_id needs depends_on_id first"
CREATE TABLE item_dependencies (
  item_id       uuid NOT NULL REFERENCES backlog_items(id) ON DELETE CASCADE,
  depends_on_id uuid NOT NULL REFERENCES backlog_items(id) ON DELETE CASCADE,
  PRIMARY KEY (item_id, depends_on_id),
  CHECK (item_id <> depends_on_id)
);

CREATE TABLE sprints (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid        NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name       text        NOT NULL,
  capacity   integer     NOT NULL CHECK (capacity >= 1),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- status is DRAFT_DB until the chain has been read, then it copies the chain state.
-- capacity is copied from the sprint when the proposal is created, so voters
-- and the final decision always use the same number.
CREATE TABLE proposals (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      uuid        NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  sprint_id       uuid        NOT NULL REFERENCES sprints(id),
  title           text        NOT NULL,
  capacity        integer     NOT NULL,
  max_selections  integer     NOT NULL,
  quorum          integer     NOT NULL,
  start_time      timestamptz NOT NULL,
  end_time        timestamptz NOT NULL,
  status          text        NOT NULL DEFAULT 'DRAFT_DB'
                  CHECK (status IN ('DRAFT_DB', 'DRAFT', 'OPEN', 'CLOSED', 'FINALISED', 'FAILED')),
  onchain_id      bigint      UNIQUE,
  create_tx_hash  text,
  ballots         integer     NOT NULL DEFAULT 0,
  counts          jsonb,
  created_by      uuid        NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- A frozen copy of each candidate item as it was when the proposal was created.
CREATE TABLE proposal_candidates (
  proposal_id  uuid    NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
  position     integer NOT NULL,
  item_id      uuid    NOT NULL REFERENCES backlog_items(id),
  item_ref     text    NOT NULL,
  title        text    NOT NULL,
  story_points integer NOT NULL,
  depends_on   jsonb   NOT NULL DEFAULT '[]',
  PRIMARY KEY (proposal_id, position),
  UNIQUE (proposal_id, item_id)
);

CREATE TABLE proposal_voters (
  proposal_id    uuid    NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
  user_id        uuid    NOT NULL REFERENCES users(id),
  wallet_address text    NOT NULL,
  has_voted      boolean NOT NULL DEFAULT false,
  PRIMARY KEY (proposal_id, user_id)
);

CREATE TABLE decisions (
  proposal_id   uuid PRIMARY KEY REFERENCES proposals(id) ON DELETE CASCADE,
  onchain_id    bigint      NOT NULL,
  final_tx_hash text,
  result_hash   text        NOT NULL,
  counts        jsonb       NOT NULL,
  ranking       jsonb       NOT NULL,
  selected      jsonb       NOT NULL,
  skipped       jsonb       NOT NULL,
  total_points  integer     NOT NULL,
  capacity      integer     NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX proposals_project_idx ON proposals (project_id, created_at DESC);
CREATE INDEX backlog_items_project_idx ON backlog_items (project_id, created_at);
