# Update 4: 21 November – 4 December 2026

## Done
- Report form: feedback when the location cannot be found, and placing the pin on the map by hand (Meraj, PR #3, #4).
- Sign-up page, the sign-up link in the header, and real sign-up with Supabase (Meraj, PR #4, #9).
- GitHub Actions: added the build step with the Supabase settings, so every pull request now also runs the production build (Meraj).
- Urgency rules updated, and the BanglaBERT urgency service added in `services/nlp` (Meraj, PR #5, #6).
- Forgot and reset password, Google sign-in with a "choose your area" step, a server check of who may open each page, and a switch to turn the demo accounts off (Rahat, PR #11).
- Complaints moved into the database: tickets with map locations and history, ticket numbers, nearest ward, deadlines, escalation every minute, hotspot grouping and row level security (Rahat, PR #11).
- Screens for assigning engineers, uploading completion proof and verification (Meraj, PR #10).
- On-device AI photo check that suggests the problem type from the photo (Asif, 30 November).
- Duplicate report detection by photo and by location (Asif, 2 December).

## Next
- Notifications for status changes.
- Completion photos and verification by the official.
- Ward reports for meetings.
