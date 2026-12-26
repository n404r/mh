BEGIN;

CREATE OR REPLACE FUNCTION revoke_on_promotion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM tokens WHERE uid = new.id AND kind = 'session';
  RETURN new;
END
$$;

UPDATE users SET mfa = NULL, lastotp = NULL
WHERE mfa IS NOT NULL OR lastotp IS NOT NULL;

COMMIT;
