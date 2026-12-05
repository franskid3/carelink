-- FULafia CareLink database schema (prototype)
-- Applied automatically at server start. Every statement is idempotent.
-- Clinical tables are shaped loosely on HL7 FHIR resources:
-- Patient, Encounter, Observation, MedicationRequest (prescriptions),
-- DiagnosticReport (lab_results) and Appointment.

CREATE TABLE IF NOT EXISTS patients (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_number  text NOT NULL UNIQUE,
  first_name       text NOT NULL,
  last_name        text NOT NULL,
  other_names      text,
  sex              text NOT NULL CHECK (sex IN ('MALE','FEMALE')),
  date_of_birth    date NOT NULL,
  phone            text NOT NULL,
  email            text,
  address          text,
  blood_group      text,
  genotype         text,
  allergies        text,
  next_of_kin_name  text,
  next_of_kin_phone text,
  created_by_id    uuid,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name      text NOT NULL,
  email          text UNIQUE,
  password_hash  text NOT NULL,
  role           text NOT NULL CHECK (role IN ('ADMIN','DOCTOR','NURSE','PATIENT')),
  status         text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACTIVE','DISABLED')),
  phone          text,
  license_number text,
  room           text,
  patient_id     uuid UNIQUE REFERENCES patients(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_login_at  timestamptz
);

CREATE TABLE IF NOT EXISTS devices (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code         text NOT NULL UNIQUE,
  name         text NOT NULL,
  station      text NOT NULL,
  token_hash   text NOT NULL,
  firmware     text,
  last_seen_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS encounters (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id         uuid NOT NULL REFERENCES patients(id),
  status             text NOT NULL DEFAULT 'CHECKED_IN'
                     CHECK (status IN ('CHECKED_IN','WAITING','IN_CONSULTATION','COMPLETED','CANCELLED')),
  reason             text,
  queue_number       int,
  checked_in_at      timestamptz NOT NULL DEFAULT now(),
  checked_in_by_id   uuid NOT NULL REFERENCES users(id),
  sent_to_waiting_at timestamptz,
  called_at          timestamptz,
  doctor_id          uuid REFERENCES users(id),
  completed_at       timestamptz
);
CREATE INDEX IF NOT EXISTS encounters_status_idx ON encounters (status, checked_in_at);
CREATE INDEX IF NOT EXISTS encounters_patient_idx ON encounters (patient_id, checked_in_at);

CREATE TABLE IF NOT EXISTS vitals_sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id    uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  patient_id   uuid NOT NULL REFERENCES patients(id),
  encounter_id uuid NOT NULL REFERENCES encounters(id),
  nurse_id     uuid NOT NULL REFERENCES users(id),
  status       text NOT NULL DEFAULT 'RUNNING'
               CHECK (status IN ('RUNNING','DRAFT_READY','SAVED','DISCARDED','ABORTED','ERROR')),
  phase        text,
  draft        jsonb,
  error        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS observations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id   uuid NOT NULL REFERENCES patients(id),
  encounter_id uuid REFERENCES encounters(id),
  code         text NOT NULL,
  value        double precision NOT NULL,
  unit         text NOT NULL,
  method       text NOT NULL CHECK (method IN ('DEVICE','MANUAL')),
  device_id    uuid REFERENCES devices(id) ON DELETE SET NULL,
  session_id   uuid REFERENCES vitals_sessions(id) ON DELETE SET NULL,
  taken_by_id  uuid NOT NULL REFERENCES users(id),
  taken_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS observations_patient_idx ON observations (patient_id, code, taken_at);
CREATE INDEX IF NOT EXISTS observations_encounter_idx ON observations (encounter_id);

CREATE TABLE IF NOT EXISTS clinical_notes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  encounter_id uuid NOT NULL REFERENCES encounters(id),
  patient_id   uuid NOT NULL REFERENCES patients(id),
  author_id    uuid NOT NULL REFERENCES users(id),
  complaint    text,
  history      text,
  examination  text,
  assessment   text,
  icd_code     text,
  plan         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS prescriptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id    uuid NOT NULL REFERENCES patients(id),
  encounter_id  uuid REFERENCES encounters(id),
  prescriber_id uuid NOT NULL REFERENCES users(id),
  drug          text NOT NULL,
  dose          text NOT NULL,
  route         text NOT NULL,
  frequency     text NOT NULL,
  duration      text NOT NULL,
  instructions  text,
  status        text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISPENSED','CANCELLED')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lab_results (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      uuid NOT NULL REFERENCES patients(id),
  encounter_id    uuid REFERENCES encounters(id),
  test_name       text NOT NULL,
  status          text NOT NULL DEFAULT 'ORDERED' CHECK (status IN ('ORDERED','RESULTED')),
  result          text,
  unit            text,
  reference_range text,
  flag            text CHECK (flag IN ('NORMAL','LOW','HIGH','ABNORMAL')),
  comment         text,
  ordered_by_id   uuid REFERENCES users(id),
  reported_by_id  uuid REFERENCES users(id),
  ordered_at      timestamptz NOT NULL DEFAULT now(),
  reported_at     timestamptz
);

CREATE TABLE IF NOT EXISTS appointments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id   uuid NOT NULL REFERENCES patients(id),
  doctor_id    uuid REFERENCES users(id),
  scheduled_at timestamptz NOT NULL,
  reason       text NOT NULL,
  status       text NOT NULL DEFAULT 'SCHEDULED'
               CHECK (status IN ('SCHEDULED','COMPLETED','CANCELLED','MISSED')),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transactions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id    uuid NOT NULL REFERENCES patients(id),
  type          text NOT NULL CHECK (type IN ('CHARGE','PAYMENT','CREDIT')),
  amount_kobo   bigint NOT NULL CHECK (amount_kobo > 0),
  description   text NOT NULL,
  created_by_id uuid NOT NULL REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id),
  title      text NOT NULL,
  body       text NOT NULL,
  link       text,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, created_at);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id),
  endpoint   text NOT NULL UNIQUE,
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid REFERENCES users(id),
  action     text NOT NULL,
  entity     text,
  entity_id  text,
  details    jsonb,
  ip         text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs (created_at);
