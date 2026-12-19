# Testing Report – Shebagrid (সেবাগ্রিড)

Group 05

This document is our test plan and our test results. Every manual test case has clear steps, so anyone can repeat it on their own computer and check our results. Requirement IDs (like REP-1 or WORK-4) come from our SRS (`ShebaGrid_SRS_V1.2.docx`).

Contents:
1. Test environment
2. How to run the app and the tests
3. Test accounts and test data
4. Automated tests
5. Manual test cases
6. Bugs found
7. Known limitations

---

## 1. Test environment

| | |
|---|---|
| Code tested | `main` branch, commit `c863087` (19 Dec 2026) |
| Computer | Windows laptop, Node.js 22 |
| App | Next.js dev server on `http://localhost:3000` |
| Browser | Google Chrome (desktop). Phone size checked at 360 px wide. Dark and light theme. |
| Testing dates | Round 1: 17 Dec 2026 (commit `30dd436`). Round 2: 19 Dec 2026 (commit `c863087`) |

## 2. How to run the app and the tests

1. Install Node.js 22 and clone the repository.
2. Create a file `.env.local` in the project folder with the two Supabase values (ask the team for them):
   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   ```
3. Run:
   ```bash
   npm ci              # install packages
   npm run dev         # start the app at http://localhost:3000
   ```
4. To run the automated checks:
   ```bash
   npm run lint        # code style
   npm run typecheck   # TypeScript errors
   npx vitest run      # unit tests
   npm run build       # production build
   ```

The same checks also run automatically on **GitHub Actions** (`.github/workflows/ci.yml`) for every pull request and every push to `main`. The results are on the **Actions** tab of the repository.

## 3. Test accounts and test data

**Demo accounts.** The Sign in page has one-click demo accounts. Their complaints are saved only in the browser (localStorage), not in the database, so they are safe for testing and do not send any emails.

| Demo account | Role | Area |
|---|---|---|
| Farhana Islam | Resident | Mirpur-10, DNCC |
| Engr. N. Akter | Ward engineer | Ward 2, DNCC |
| Engr. R. Chowdhury | Ward engineer | Ward 2, DNCC |
| Engr. T. Islam | Ward engineer | Ward 15, DSCC |
| Engr. S. Rahman | Senior engineer | DNCC |
| Md. Kamal Hossain | Official (executive engineer) | DNCC |
| Engr. M. Hasan | Official (executive engineer) | DSCC |

**Real accounts** are needed only for the sign-up, Google sign-in, password reset and notification tests (marked "Real account" below).

**Test photos.** Any clear photo of a pothole works. We used the free Wikimedia Commons photo "Newport Whitepit Lane pot hole" (CC BY 3.0). For "no problem" we used a plain picture of the sky.

**Useful browser console commands** (Chrome: press F12 → Console), only for demo accounts:

- Make a demo ticket late, to test escalation without waiting days (replace `SG-0002` with the ticket number):
  ```js
  const a = JSON.parse(localStorage.getItem('shebagrid.demo'));
  a.find(c => c.id === 'SG-0002').dueAt = new Date(Date.now() - 60000).toISOString();
  localStorage.setItem('shebagrid.demo', JSON.stringify(a));
  location.reload();
  ```
- Clear all demo complaints and start again:
  ```js
  localStorage.removeItem('shebagrid.demo'); location.reload();
  ```

## 4. Automated tests

We use **Vitest**. Test files sit next to the code they test and end in `.test.ts`.

| Check | Result |
|---|---|
| Lint | Pass |
| Typecheck | Pass |
| Unit tests | **19 files, 199 tests, all passing** |
| Build | Pass (the first run may stop with a Next.js security notice; running it again works) |

| Test file | What it checks |
|---|---|
| `sla.test.ts` | Deadline from urgency (24 h for urgency 5 up to 7 days for urgency 1), time left / overdue text |
| `rules.test.ts` | Urgency score, which role may open which page, dashboard numbers |
| `classifier-rules.test.ts` | AI photo check: only a guess with at least 60% confidence picks the problem type |
| `duplicate-detection.test.ts` | Same photo, or an open report within 20 m, counts as a duplicate |
| `hotspots.test.ts` | Hotspot grouping (3 or more reports within 50 m) and the Location Risk Index |
| `queue.test.ts` | Dashboard order, which button each role sees, and that a ticket escalates only once |
| `ticket.test.ts` | Ticket numbers in the form SG-0001 |
| `wardReport.test.ts` | Building the monthly ward report rows |
| `exportreport.test.ts` *(new)* | CSV and PDF download: columns, quoting of commas and quotes, Bangla text, empty report, file name |
| `timeline.test.ts` *(new)* | Ticket progress list in the right order, also after an escalation |
| `format.test.ts` *(new)* | Dates in Dhaka time, distances in m / km |
| others | Sign-in messages, notifications, people and roles, places, demo store, complaint rows |

## 5. Manual test cases

Result: **Pass** or **Fail** (see the bug ID). Cases marked "(Real account)" and section 5.7 were run with real accounts.
Cases marked * were run in round 1 (17 Dec); all others were run in round 2 (19 Dec).

### 5.1 Visitor and page access

| ID | Test | Steps | Expected result | Actual result | Result | SRS |
|---|---|---|---|---|---|---|
| TC-01 | Home page for a visitor* | Signed out, open `/` | Map, figures, DNCC vs DSCC board, hotspot list, "Report a problem" button | All shown | Pass | MAP-1, MAP-3 |
| TC-02 | Visitor opens a staff page | Signed out, open `/dashboard` | Sent to Sign in | Sent to `/login?next=/dashboard` | Pass | AUTH-4 |
| TC-03 | Resident opens staff pages* | Sign in as Farhana Islam, open `/dashboard` and `/hotspots` | Sent to My complaints | Sent to `/complaints` | Pass | AUTH-4, ROLE-1 |
| TC-04 | Staff open resident pages* | Sign in as Md. Kamal Hossain, open `/report` and `/complaints` | Sent to Dashboard | Sent to `/dashboard` | Pass | ROLE-1 |

### 5.2 Accounts and sign-in

| ID | Test | Steps | Expected result | Actual result | Result | SRS |
|---|---|---|---|---|---|---|
| TC-05 | Demo accounts | Open Sign in | One demo account for each role | 7 demo accounts (resident, 3 ward engineers, senior engineer, 2 officials) | Pass | ROLE-3 |
| TC-06 | Wrong password | Enter `qa.test.nobody@example.com` and any password, press Sign in | Plain error, not signed in | "Wrong email or password." | Pass | AUTH-11 |
| TC-07 | Sign up with empty form | Open Sign up, press Create account | Each empty field is flagged | Name, email and password marked "Please fill out this field" | Pass | AUTH-1 |
| TC-08 | Sign up with a short password | Fill name and email, password `abc`, press Create account | Refused, at least 6 characters | Refused: "lengthen this text to 6 characters or more" | Pass | AUTH-1 |
| TC-09 | Sign up with a new email (Real account) | Sign up with a new email, open the confirmation email, sign in | Account created as a resident, can sign in | Account created as a resident; confirmation email arrived; signed in after confirming | Pass | AUTH-1, AUTH-2 |
| TC-10 | Unconfirmed email (Real account) | Sign up, do not confirm, try to sign in | Message asking to confirm the email | Sign-in refused with a message to confirm the email first | Pass | AUTH-5 |
| TC-11 | Google sign-in (Real account) | Press Continue with Google with a new Google account | After sign-in, "Choose your area" appears with only DNCC and DSCC areas | "Where do you live?" page opened after the first Google sign-in; the list has only DNCC and DSCC areas | Pass | AUTH-7 |
| TC-12 | Forgot / reset password (Real account) | Open Forgot password, enter the email, open the link **in the same browser**, set a new password, sign in | Can sign in with the new password | Reset email arrived; new password set from the link; signed in with the new password | Pass | AUTH-3 |
| TC-13 | Sign out | Press Sign out | Session cleared, staff pages need sign-in again | Signed out; `/dashboard` goes to Sign in | Pass | – |

### 5.3 Reporting a problem (resident: Farhana Islam)

| ID | Test | Steps | Expected result | Actual result | Result | SRS |
|---|---|---|---|---|---|---|
| TC-14 | Empty form | Open Report a problem, press Send complaint | Clear error messages | Errors for problem type, description and location | Pass | REP-1 |
| TC-15 | AI photo check | Add a pothole photo | AI suggests Pothole and pre-selects it | "AI result: Pothole (100% sure)", Pothole selected, in 2.8 s (first load) | Pass | PHOTO-1, PHOTO-5, PERF-3 |
| TC-16 | Hand-picked type is kept | Choose Waterlogging by hand, then add the pothole photo again | Waterlogging stays selected | Waterlogging stayed selected | Pass | PHOTO-6 |
| TC-17 | Photo with no road problem | Add a plain sky photo | AI should not claim a hazard | "AI result: Other hazard (100% sure)" | **Fail** (BUG-06) | PHOTO-4, PHOTO-5 |
| TC-18 | Large photo is shrunk | Add a 5 MB photo | Shrunk to at most 960 px | Preview is 960 × 720 | Pass | PERF-2 |
| TC-19 | Bangla description | Type `রাস্তার বাম পাশে বড় গর্ত, main road`, choose Mirpur-10, send | Accepted, Bangla shown on the ticket | Bangla shown correctly | Pass | REP-2 |
| TC-20 | Ward, urgency and deadline | Look at the confirmation after sending | Ward from location; deadline from urgency | Ward 2 DNCC, urgency 4/5, fix within 48 hours | Pass | REP-4, REP-5, SLA-1 |
| TC-21 | Report without a photo | Fill everything except the photo, send | Refused, photo is required | Complaint accepted | **Fail** (BUG-01) | REP-1 |
| TC-22 | Short description* | Write 5 characters only | Accepted (SRS says description is optional) | "Describe the problem in at least 10 characters" | **Fail** (BUG-02) | REP-1 |
| TC-23 | Duplicate: same photo | Send a report, then start a new one with the same photo | Duplicate warning, no new ticket | "Duplicate report detected", shows existing SG number, type, date, status only | Pass | DUP-1, DUP-6 |
| TC-24 | Duplicate: same spot | New report, choose the same area as an open ticket | Warning for an open report within 20 m | "…within 20 metres … 0 m from your spot" | Pass | DUP-2 |
| TC-25 | Closing the warning | Press Esc on the duplicate warning | Warning closes | Closed | Pass | DUP-8 |
| TC-26 | Nearby but not duplicate | Place the pin about 25 m away, send | Accepted, with a "nearby reports" note | "1 open report within 50 m already", accepted | Pass | DUP-2 |
| TC-27 | Real account report (Real account) | Sign in with a real resident account, send a report with a photo | Saved in the database, photo in storage, ticket page opens | Ticket saved in the database with its photo; ticket page opened | Pass | REP-6, REP-9 |

### 5.4 Tracking (resident)

| ID | Test | Steps | Expected result | Actual result | Result | SRS |
|---|---|---|---|---|---|---|
| TC-28 | My complaints tabs | Open My complaints | All / Still open / Fixed with counts, newest first | All (1), Still open (0), Fixed (1) | Pass | TRK-5 |
| TC-29 | Ticket page | Open a finished ticket | Status, deadline, completion photo, dated timeline, engineer name | All shown: Open → Assigned → In progress → Resolved → Verified with times; "Handled by Engr. R. Chowdhury" | Pass | TRK-2, ROLE-6 |

### 5.5 Engineer and official workflow

| ID | Test | Steps | Expected result | Actual result | Result | SRS |
|---|---|---|---|---|---|---|
| TC-30 | Assign engineer | As Md. Kamal Hossain, press Assign engineer on a Ward 2 ticket | Only Ward 2 engineers offered | N. Akter and R. Chowdhury only | Pass | WORK-2 |
| TC-31 | Assign in a ward with no engineer | Press Assign engineer on a Ward 18 (Banani) ticket | No engineer from another ward offered | Ward 2 engineers offered, and the assignment went through | **Fail** (BUG-04) | WORK-3 |
| TC-32 | Only the chosen engineer works on it | Assign to R. Chowdhury, sign in as N. Akter | N. Akter has nothing to do | "Nothing needs your action" | Pass | WORK-3 |
| TC-33 | Start work | As R. Chowdhury press Start work | Status In progress | In progress | Pass | WORK-1 |
| TC-34 | Resolve without completion photo | Press Mark resolved, add no photo | Not allowed | Mark resolved stays disabled | Pass | WORK-4 |
| TC-35 | Resolve with completion photo | Add a photo, press Mark resolved | Status Resolved | Resolved, moved to "Fixed, to verify" | Pass | WORK-4, SAFE-5 |
| TC-36 | Engineer of the other corporation | Sign in as T. Islam (DSCC) | No buttons on DNCC tickets | No buttons | Pass | WORK-3 |
| TC-37 | Official of the other corporation | Sign in as M. Hasan (DSCC), look at the resolved DNCC ticket | No Verify button | Verify shown and verifying worked | **Fail** (BUG-05) | WORK-3 |
| TC-38 | Verify | As Md. Kamal Hossain press Verify | Completion photo shown; must confirm the check | Photo shown; Verify disabled until the check box is ticked; ticket Verified | Pass | WORK-2, BR-5 |
| TC-39 | Missed deadline | Assign a ticket, make it late (console command in section 3), reload | Ticket becomes Escalated, message shown | "SG-0002 … missed its deadline and went to a senior engineer", status Escalated, shown in "Past deadline" | Pass | SLA-2, DASH-3 |
| TC-40 | Senior engineer takes over | As Engr. S. Rahman press Take over on the escalated ticket | Ticket In progress with the senior engineer | Round 2: became In progress, then escalated again within seconds (BUG-03). After the fix: stayed In progress with Engr. S. Rahman for over a minute, "Mark resolved" shown | Pass | SLA-3, BR-4 |
| TC-41 | Dashboard search | Type `SG-0003` in Search | Only that ticket shown | "1 of 1 shown" | Pass | DASH-2 |

### 5.6 Hotspots and ward reports

| ID | Test | Steps | Expected result | Actual result | Result | SRS |
|---|---|---|---|---|---|---|
| TC-42 | Hotspot is formed | As a resident, send 3 reports about 25 m apart in Banani | Third report says it adds to a hotspot | "Yours adds to a hotspot" | Pass | HOT-1 |
| TC-43 | Hotspot on home page | Open `/` | Hotspot listed, DNCC board updated | "Banani, DNCC – Pothole, 3 reports – 28, Low risk"; DNCC: 4 open, 1 hotspot | Pass | HOT-2, HOT-3, MAP-3 |
| TC-44 | Hotspot page | As an official open Hotspots, try Both / DNCC / DSCC, open the hotspot | Filter works, detail explains the score | DSCC: none; DNCC: the hotspot with "3 pothole reports within 26 m … Location Risk Index 28 out of 100, low risk" | Pass | HOT-6, HOT-7 |
| TC-45 | Ward report CSV | On the Dashboard press Download CSV | CSV with the right columns and rows | 6 columns (Ward / Area, Total, Resolved, Avg hours, Hotspots, Top category), one ward row and a total row | Pass | no SRS ID |
| TC-46 | Export on hotspot page | Open Hotspots as an official | Download CSV / PDF buttons | Both shown | Pass | no SRS ID |

### 5.7 Notifications (Real account)

| ID | Test | Steps | Expected result | Actual result | Result | SRS |
|---|---|---|---|---|---|---|
| TC-47 | Bell updates live | With two real accounts (resident and engineer), the engineer moves the resident's ticket | Resident's bell count goes up without reload, toast shown | Bell count went up without a reload and a toast appeared | Pass | NOTE-7 to NOTE-9 |
| TC-48 | Mark as read | Click a notification, then "Mark all as read" | Opens the ticket; count goes to 0 | Notification opened its ticket; "Mark all as read" set the count to 0 | Pass | NOTE-10 |
| TC-49 | Email notification | Move a real ticket to a new status | One email arrives within about a minute with a link to the ticket | One email arrived for the status change with a link to the ticket | Pass | NOTE-1 to NOTE-3 |

### 5.8 Screen size and theme

| ID | Test | Steps | Expected result | Actual result | Result | SRS |
|---|---|---|---|---|---|---|
| TC-50 | Phone width | Open `/`, `/report`, `/complaints`, a ticket page and `/login` at 360 px wide | No sideways scrolling | None on any page | Pass | – |
| TC-51 | Light theme | Press the sun / moon button in the header | Whole app switches, text readable | Switched to light, readable; switches back | Pass | – |

### Summary

| | Count |
|---|---|
| Test cases | 51 |
| Pass | 46 |
| Fail | 5 |

## 6. Bugs found

| ID | Bug | Steps to see it | Severity | SRS | Status |
|---|---|---|---|---|---|
| BUG-01 | A complaint can be sent without a photo. | TC-21 | Medium | REP-1 | Open |
| BUG-02 | The description must be at least 10 characters, but the SRS says it is optional. Code or SRS should be changed to match. | TC-22 | Low | REP-1 | Open |
| BUG-03 | When a senior engineer takes over an escalated ticket, it is escalated again straight away, because the old deadline is still in the past. Both the app (`escalateOverdue` in `src/lib/queue.ts`) and the database job (`escalate_overdue()`) do this. The take-over should give a new deadline, or escalated tickets taken over by a senior should not be escalated again. | TC-39, TC-40 | High | SLA-3, BR-4 | Fixed |
| BUG-04 | For a ward with no engineer, Assign engineer offers engineers from another ward. With demo accounts the assignment goes through. With real accounts the database refuses it ("That engineer works in another ward"), so the official gets an error. | TC-31 | Low | WORK-3 | Open |
| BUG-05 | An official from DSCC sees a Verify button on a DNCC ticket, and in demo mode the verify works. The database refuses it for real accounts. | TC-37 | Low | WORK-3 | Open |
| BUG-06 | A photo with no road problem is shown as "Other hazard (100% sure)". The model's "normal" label is mapped to "Other hazard". | TC-17 | Low | PHOTO-4 | Open |
| BUG-07 | Signed-in users can insert into the `tickets` table directly, which skips the duplicate check in `file_complaint`. Found by reading `20261202000000_duplicate_detection.sql`. | Code review | Medium | DUP-4 | Open |
| BUG-08 | Any signed-in user, even a resident, may run `escalate_overdue()`. It only escalates late tickets, so the risk is small. | Code review | Low | SEC-4 | Open |
| BUG-09 | The README has no setup or "how to run" steps (section 2 of this file has them). | Open `README.md` | Low | SRS 2.6 | Open |
| BUG-10 | In dev mode, Next.js shows "Hydration failed" on `/report` and `/hotspots` (from `RoleGate`). The pages still work. | Open the page in dev mode, see the red badge | Low | – | Open |

**Fixed after testing:**

| Old problem | Fixed in | Confirmed by |
|---|---|---|
| An engineer could mark a ticket resolved without a completion photo (WORK-4) | PR #18 | TC-34, TC-35 |
| The completion form uploaded to a storage bucket that did not exist | PR #18 (`CompleteWorkModal`) | TC-35 |
| No buttons for the ward report export | PR #18 | TC-45, TC-46 |
| BUG-03: a ticket taken over by a senior engineer was escalated again straight away. Now a ticket escalates only once (`needsEscalation` in `src/lib/queue.ts` and `escalate_overdue()` in `20261220000000_escalate_once.sql`) | This branch | TC-40, unit test in `queue.test.ts` |

## 7. Known limitations

- The BanglaBERT urgency service (`services/nlp`) is not connected to the web app yet. The app uses the rule-based urgency score.
- Ward boundaries are approximate (nearest of 20 ward centres).
- The PDF export uses a font without Bangla letters, so Bangla names will not show correctly in the PDF. The CSV is fine.
- Next.js 16.4.2 has a known security notice. The team decided not to upgrade before the demo.
- Database security rules (RLS) were checked by reading the SQL migrations, not by attacking the live database.
