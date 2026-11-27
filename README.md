# VehicleAuction

VehicleAuction is a local demo of a Singapore used-car auction. Browse photos and vehicle specifications, compare price, depreciation, mileage and COE expiry, and watch bids update live. Admins manage listings and close auctions from one dashboard.

This is a present-day reconstruction of Tan Guan Yu’s shipped final-year project, built with Codex assistance. The original was delivered on a three-month deadline. The code, demo data and Git history here were created for this reconstruction.

## Run locally

Use Node.js 22.18 or later and MySQL 8.4. Docker Compose is one way to run MySQL. From this folder in PowerShell, run the following on first setup.

```powershell
npm.cmd ci
node -e "const fs = require('node:fs'); const secret = require('node:crypto').randomBytes(48).toString('hex'); fs.writeFileSync('.env', fs.readFileSync('.env.example', 'utf8').replace('JWT_SECRET=', 'JWT_SECRET=' + secret), { flag: 'wx' })"
docker compose up -d --wait mysql
npm.cmd run db:setup
npm.cmd run dev
```

Once Vite and the API are ready, open [http://localhost:5173](http://localhost:5173). Use `npm` in shells that run it directly. For an existing MySQL server, create an empty database and a user with privileges on it, then set the `DB_*` values in `.env` and skip Compose. The API creates missing schema on startup. Run `db:setup` to seed the demo or fill in missing demo specifications. Existing accounts, bids, photos and auction closing times are preserved. Use the example passwords for the local demo only.

### MySQL in this Windows workspace

This checkout was tested with portable MySQL 8.4.11 and already has an ignored `.env` and seeded database. If the portable server has stopped, run this in one PowerShell window and run `npm.cmd run dev` in another.

```powershell
$state = (Resolve-Path .local).Path
$mysql = Join-Path $state 'mysql-8.4.11-winx64'
& "$mysql/bin/mysqld.exe" --no-defaults "--basedir=$mysql" "--datadir=$state/mysql-data" "--tmpdir=$state" --port=3307 --bind-address=127.0.0.1 --mysqlx=OFF --console
```

### Try the demo

| Role | Email | Password |
| --- | --- | --- |
| Bidder | `bidder@vehicleauction.test` | `DemoBidder-2026!` |
| Admin | `admin@vehicleauction.test` | `DemoAdmin-2026!` |

1. Open the Civic auction in two tabs. Sign in or create an account in one tab and place the suggested minimum bid. The second tab updates its current price and bid history.
2. Sign in as the admin and open **Admin**. Choose a make and model, set a future Singapore closing time, and drop or choose at least one photo. You can select up to six JPEG, PNG or WebP images, up to 4 MB each. Preview them before saving.
3. Expand **Optional details** to add specifications, ownership costs, features or accessories. Save the listing and open its public gallery. Close the test auction and delete the vehicle while it has zero bids.
4. If the seeded auctions have expired, add a vehicle with a future closing time to try live bidding again.

### Google sign-in

1. In Google Cloud, configure the OAuth consent screen and add your test users if the app is in Testing. Create an OAuth client of type **Web application**.
2. Add `http://localhost:5173/api/auth/google/callback` as an authorized redirect URI. It must match `APP_ORIGIN` plus `/api/auth/google/callback` exactly.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`, restart the app, and choose **Continue with Google**. First-time Google users get bidder access. If the email already belongs to a password account, use its password to sign in.

The provider flow uses a redirect, a signed state cookie, PKCE and ID-token verification. See [Google’s OpenID Connect setup](https://developers.google.com/identity/openid-connect/openid-connect).

## Implementation

- React, TypeScript, Material UI, Redux Toolkit and RTK Query power the browser. Admin form fields are local to the dialog and read on submit.
- Express uses signed JWTs in HTTP-only cookies and looks up the account’s role in MySQL for protected routes. A seeded admin can manage auctions. Public signup creates bidders.
- Uploaded photos and specifications are stored in MySQL. The API commits listing and photo changes together and requires at least one photo. A bundled demo photo counts when editing its listing.
- Sequelize locks the vehicle row for bid, close, edit and delete transactions. A bid checks the latest minimum and MySQL’s clock after acquiring the lock. The bid and its vehicle totals commit together. Vehicles with bids keep their history.
- Socket.IO sends a vehicle ID after a change commits. Clients refetch from MySQL through the API. Polling and reconnect refresh cover missed events.

## Verification

- `npm.cmd run check` type-checks the app. `npm.cmd run build` produces the static client. To serve it with Express, stop the development server, set `APP_ORIGIN=http://localhost:3001` in `.env`, and run `npm.cmd start`.
- With the local app and seeded MySQL running, `npm.cmd run test:api` runs five integration scenarios. They cover authorization, CRUD, required and multiple photos, minimum-bid contention, Socket.IO delivery, close racing a bid and rejection after waiting past the deadline. The tests remove their own fixtures.
- The in-app browser passed signup, sign-in, sign-out, search, status filtering, two-tab bid updates and the full admin CRUD and close workflow. The built catalog, a directly loaded detail route and the admin form rendered at desktop and mobile widths.
- The browser verified linked Make and Model suggestions, the missing-photo error, saved photo previews and gallery switching. The automated file chooser stalled. The API tests verified multi-photo upload and image retrieval.
- Google’s disabled state was verified. Completing the provider flow requires OAuth credentials and a Google test account. The Docker Compose configuration was checked without starting its container.

## References

The [Sgcarmart Civic listing](https://www.sgcarmart.com/used-cars/info/honda-civic-type-r-20m-1544352) informed the photo and price layout and the Singapore vehicle fields. The [BIPJ React client](https://github.com/sorrows1/BIPJ/tree/main/client) served as a reference for a simple page-and-route structure. All listing data is fictional. The four original demo photos under [public/vehicles](./public/vehicles) were generated with ImageGen as front three-quarter studio views of the Civic, Golf, MINI and MX-5.
