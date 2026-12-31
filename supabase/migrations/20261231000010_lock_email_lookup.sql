-- get_auth_user_id_by_email(email) returns the auth user id for any email. It
-- is SECURITY DEFINER and was executable by anon and authenticated, so anyone
-- with the public key could call /rest/v1/rpc/get_auth_user_id_by_email to
-- find out whether an email has an account and get its user id. Its only
-- callers are server routes using the service role (users import, contacts
-- phone import, pipeline won-deal conversion), so only the service role keeps it.

REVOKE ALL ON FUNCTION public.get_auth_user_id_by_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_auth_user_id_by_email(text) TO service_role;
