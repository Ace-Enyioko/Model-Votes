# Modeling Vote

An editorial voting experience with separate male and female divisions.

## Run

```bash
npm start
```

The public experience is available at `/male` and `/female`. The admin control room is at `/admin`.

## Admin voting window

Set the `ADMIN_KEY` Replit Secret, open `/admin`, and enter that key. The admin can:

- Open voting for a chosen lock period, from 1 minute to 7 days
- Close the public voting routes immediately
- See division totals and the total vote count

Votes are accepted only while the server-side window is active. Each vote is protected by:

- A signed, HTTP-only device cookie
- A database uniqueness constraint
- A server-side device-signal lock ledger that still catches the usual cookie-clearing retry
- Same-origin and request-intent checks
- Request rate limiting

Device signals are deliberately privacy-limited and are not an identity system. If the competition needs an absolute one-person guarantee across different browsers or networks, add account login or email/phone OTP on top of the device lock.