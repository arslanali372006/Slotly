# Demo script (about 6 minutes)

Start the stack (`docker compose -f docker-compose.yml -f docker-compose.frontend.yml up --build`), then open
http://localhost:3000 on a laptop, with the same address on a phone if you can (or use the browser's phone view).

1. **Landing page.** Slotly, plans from PKR 3,000, first month free. Switch to Urdu to show right-to-left.
2. **Sign up as a salon (3 steps).** Salon name suggests the booking link. Pick a plan. Land on the dashboard with
   the trial banner, setup checklist and the QR code.
3. **Set up.** Services: add Haircut. Team: add a stylist, set weekly hours (copy Monday to all days), add a front-desk login.
4. **Customer on a phone.** Open the booking link, register, choose service, stylist, time, confirm. Add to calendar.
5. **Owner.** Calendar shows the booking. Check in, then Mark completed. Add a walk-in.
6. **Numbers.** Dashboard: bookings, revenue, no-show rate, utilisation. The figures lag a few seconds (eventual
   consistency by design). Billing: invoices and message usage.
7. **No double booking.** Book the same slot from two browsers at once: one succeeds, the other is told the time was just taken.
8. **Operator console.** `/admin/login`: salons, queue health, dead letters, issue invoices.
9. **Data ownership.** Settings: export everything, then delete the salon (type the address to confirm).

Create the operator account first: see `docs/DEPLOY.md` step 4, or for local Docker
`SYSTEM_DATABASE_URL=postgresql+psycopg://salon_system:salon_system@localhost:5432/salon python -m scripts.create_admin ops@example.com "Ops" "a-long-password-123"`.

`npm run seed` creates a ready-made demo salon with a week of bookings (it prints the logins).
