create table invite (
    token_hash char(64) primary key,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    used_at timestamptz
);
create index invite_expires_at on invite(expires_at);
