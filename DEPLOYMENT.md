# Deploy Kubo

Vercel Hobby is for [personal, non-commercial projects](https://vercel.com/pricing). A commercial venue needs an eligible plan or a self-hosted server. Check [Supabase limits](https://supabase.com/pricing) and Vercel usage before events. Idle free databases can pause. Check the project in Supabase before opening a room.

## Local use

Use Node 22.16+ or 24. Run `npm ci`, then `npm start`. Open http://localhost:3000. Without cloud environment variables, the local server uses kubo.sqlite and needs no password. Existing SQLite rooms stay local. The two databases are independent.

## First deployment

1. Create a Supabase Free project. Paste [schema.sql](supabase/schema.sql) into SQL Editor and run it as the project owner. It creates a private kubo schema with row-level security. Keep it outside the exposed API schemas.
2. Open Connect and copy the [transaction pooler](https://supabase.com/docs/guides/database/connecting-to-postgres) URI on port 6543. Replace the password placeholder with the URL-encoded database password. Use the full postgres.PROJECT_REF username. The server verifies TLS and uses unnamed queries.
3. Import the repository in Vercel. Use the repository root, Express preset, Node 24 and a region near the database. Leave Output Directory at its default. The build copies fonts and icons to public. Set these server environment variables before deployment.

| Variable | Value |
| --- | --- |
| SUPABASE_DB_URL | Full transaction pooler URI from step 2 |
| KUBO_HOST_PASSWORD | A unique, strong password shared only with stage operators |
| YOUTUBE_API_KEY | Optional server key for YouTube Data API v3. Recommended if search from cloud IPs fails. Direct video links work independently. |
| PUBLIC_URL | Optional HTTPS origin for QR codes. Defaults to the incoming domain. |

4. Deploy and open the production HTTPS URL. Select Launch TV stage, enter the stage password, then scan the QR on another device. Join a table, add a song and check it appears on the stage. End the room to disconnect both devices. Guests need no password. Keep the room code private.
5. Keep production credentials out of untrusted previews and source control. For preview testing, use a separate database and password. Redeploy after changing variables.

Hosted stages poll every 2.5 seconds and guests every 5 seconds over HTTPS. Budget roughly 1,440 stage requests plus 720 per guest each hour, before searches, progress updates and commands. The host renews a 30-second lease when fewer than 20 seconds remain. Closing the tab requests a four-second grace period. Expired rooms stop accepting requests immediately and are purged on the next room creation. Rate limits are per running instance. Monitor usage and configure platform traffic controls for public links.

## Verification

Run `npm run build` and `npm test` with Chrome installed. To include the PostgreSQL suite, set KUBO_TEST_DATABASE to a disposable local PostgreSQL URI on localhost or 127.0.0.1. It creates the schema and test rooms. Leave LIVE_URL unset unless intentionally running external browser tests.
