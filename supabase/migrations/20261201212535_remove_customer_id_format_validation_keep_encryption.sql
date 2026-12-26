CREATE OR REPLACE FUNCTION private.id_number_fingerprint(p_id_number text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'private', 'vault', 'extensions'
AS $function$
DECLARE
  v_normalized text;
  v_key text;
BEGIN
  v_normalized := upper(regexp_replace(btrim(coalesce(p_id_number, '')), '[^[:alnum:]]', '', 'g'));
  IF v_normalized = '' THEN
    RETURN NULL;
  END IF;
  v_key := private.id_number_secret('UMHLOMUNYE_CUSTOMER_ID_HMAC_KEY');
  IF v_key IS NULL THEN
    RAISE EXCEPTION 'Customer ID matching key is not configured.';
  END IF;
  RETURN encode(extensions.hmac(v_normalized, v_key, 'sha256'), 'hex');
END;
$function$;

CREATE OR REPLACE FUNCTION private.id_number_encrypt(p_id_number text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'private', 'vault', 'extensions'
AS $function$
DECLARE
  v_normalized text;
  v_key text;
BEGIN
  v_normalized := upper(regexp_replace(btrim(coalesce(p_id_number, '')), '[^[:alnum:]]', '', 'g'));
  IF v_normalized = '' THEN
    RAISE EXCEPTION 'ID or passport number cannot be blank.';
  END IF;
  v_key := private.id_number_secret('UMHLOMUNYE_CUSTOMER_ID_ENCRYPTION_KEY');
  IF v_key IS NULL THEN
    RAISE EXCEPTION 'Customer ID encryption key is not configured.';
  END IF;
  RETURN 'ENC:v1:' || encode(
    extensions.pgp_sym_encrypt(v_normalized, v_key, 'cipher-algo=aes256, compress-algo=0'),
    'base64'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION private.protect_id_number_column()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'vault', 'extensions'
AS $function$
DECLARE
  v_new jsonb;
  v_old jsonb;
  v_raw text;
  v_old_raw text;
  v_normalized text;
  v_fingerprint text;
  v_ciphertext text;
  v_entity_id uuid;
  v_entity_type text := TG_ARGV[1];
  v_column text := TG_ARGV[0];
  v_customer_id uuid;
BEGIN
  v_new := to_jsonb(NEW);
  v_raw := v_new ->> v_column;
  v_entity_id := (v_new ->> 'id')::uuid;

  IF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_old_raw := v_old ->> v_column;
  END IF;

  IF v_raw IS NULL OR btrim(v_raw) = '' THEN
    DELETE FROM private.id_number_fingerprints
    WHERE entity_type = v_entity_type AND entity_id = v_entity_id;
    RETURN NEW;
  END IF;

  IF left(v_raw, 7) = 'ENC:v1:' THEN
    IF v_entity_type = 'document' AND nullif(v_new ->> 'customer_id', '') IS NOT NULL THEN
      v_customer_id := (v_new ->> 'customer_id')::uuid;
      INSERT INTO private.id_number_fingerprints(entity_type, entity_id, fingerprint, updated_at)
      SELECT 'document', v_entity_id, fingerprint, now()
      FROM private.id_number_fingerprints
      WHERE entity_type = 'customer' AND entity_id = v_customer_id
      ON CONFLICT(entity_type, entity_id)
      DO UPDATE SET fingerprint = excluded.fingerprint, updated_at = now();
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND v_raw ~ '^\*+$'
     AND left(coalesce(v_old_raw, ''), 7) = 'ENC:v1:' THEN
    NEW := jsonb_populate_record(NEW, jsonb_build_object(v_column, v_old_raw));
    RETURN NEW;
  END IF;

  v_normalized := upper(regexp_replace(btrim(v_raw), '[^[:alnum:]]', '', 'g'));
  IF v_normalized = '' THEN
    DELETE FROM private.id_number_fingerprints
    WHERE entity_type = v_entity_type AND entity_id = v_entity_id;
    RETURN NEW;
  END IF;

  v_fingerprint := private.id_number_fingerprint(v_normalized);
  v_ciphertext := private.id_number_encrypt(v_normalized);

  INSERT INTO private.id_number_fingerprints(entity_type, entity_id, fingerprint, updated_at)
  VALUES(v_entity_type, v_entity_id, v_fingerprint, now())
  ON CONFLICT(entity_type, entity_id)
  DO UPDATE SET fingerprint = excluded.fingerprint, updated_at = now();

  NEW := jsonb_populate_record(NEW, jsonb_build_object(v_column, v_ciphertext));
  RETURN NEW;
END;
$function$;
