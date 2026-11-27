-- Disposable local proof only. Not a migration or hosted API; no auth/grant changes.
create schema spend_proof;
create table spend_proof.allowances (
  name text primary key,
  model text not null default 'gpt-6-luna' check (model = 'gpt-6-luna'),
  ceiling_nano_usd bigint not null default 10000000 check (ceiling_nano_usd = 10000000),
  consumed_at timestamptz,
  reserved_nano_usd bigint,
  check ((consumed_at is null and reserved_nano_usd is null)
      or (consumed_at is not null and reserved_nano_usd between 1 and ceiling_nano_usd))
);
create table spend_proof.fake_calls (
  allowance_name text not null references spend_proof.allowances(name),
  worker text not null,
  observed_reservation_nano_usd bigint not null
);

-- A single conditional UPDATE is the atomic claim. No reset/refund/replay receipt.
-- Rates are the proposed synthetic test envelope, not current-price verification.
create function spend_proof.consume(p_name text, p_input integer, p_output integer)
returns bigint language sql volatile as $$
  update spend_proof.allowances
  set consumed_at = clock_timestamp(), reserved_nano_usd = p_input::bigint * 100 + p_output::bigint * 500
  where name = p_name and consumed_at is null
    and p_input between 1 and 1024 and p_output between 1 and 1024
    and p_input::bigint * 100 + p_output::bigint * 500 <= ceiling_nano_usd
  returning reserved_nano_usd;
$$;

-- Separate allowances represent separate disposable test cases, not replenishment.
insert into spend_proof.allowances(name) values ('race'), ('crash');
