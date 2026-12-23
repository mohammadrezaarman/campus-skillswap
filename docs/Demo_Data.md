# Campus SkillSwap demo data

The [seed](../db/init/02_seed.sql) installs synthetic records on a fresh PostgreSQL volume. The default DEU pilot shows six active lessons across programming, languages, design, and music. Draft, paused, completed, and removed listings support the history and moderation screens. The Ege-only member remains an example of an affiliation outside the default pilot.

## Prepare a rehearsal

Start a fresh development instance with the defaults from [.env.example](../.env.example). Docker initializes the demo records only when the data directory is empty. Keep any existing project volume and use a separate development instance for a clean rehearsal. The seed is intended for initialization, and applying it to a populated database can cause duplicate-key errors.

From the root of the fresh checkout, build and start the services using the [setup guide](../README.md#first-startup). Then activate the seeded logins with:

```sh
docker compose exec -T backend node scripts/activate-demo-accounts.js
```

The command prints a different temporary password for each of the five demo accounts. Keep the output private. The accounts start disabled, and these passwords are generated and stored as hashes in the selected demo database. Running the command again rotates the demo passwords. The status of pending, suspended, and other historical accounts is unaffected.

## Main walkthrough

Open a new blank tab for each account and enter the application URL in each one.
Each tab keeps its own login through reloads. A duplicated tab may copy its
original session, so check the account menu before performing an action.
Sign out in each tab when finished. After upgrading from shared login storage,
sign in again.

1. Open **Explore** as a guest. The six public listings appear. Select **Music** and **Online** for an empty result, then clear the filters.
2. Sign in as **Ayşe** (`ayse@campus-skillswap.test`). **Requests** has one pending incoming request, #18 from Selin for **Python Fundamentals for Engineers**. Accept it, select it in the scheduling form, and schedule a 60-minute individual session.
3. Confirm completion as the instructor and as **Selin** (`selin@campus-skillswap.test`). The development instance supports immediate confirmation for rehearsal. The payment transfers 60 credits. Ayşe goes from **240 to 300** and Selin from **90 to 30**.
4. As Selin, submit a review. Reload the session to verify the review is saved, then show the corresponding payment in **Wallet**.
5. As the **administrator** (`admin@campus-skillswap.test`), open **SQL Query Logs**. The log starts empty before the API receives traffic. Select **Procedure calls only** and click **Apply / Refresh**. Look for `CALL respond_to_request` and `CALL submit_review`. Filter further by user #2 or #10 to isolate one actor. **Clear** restores all statements. Times use the browser’s local time zone. Hover over a timestamp to see the UTC value.

## Optional scenes

| Scene | Starting point |
| --- | --- |
| Empty pages | **Ekin** (`ekin@campus-skillswap.test`) has no listings, requests, or sessions. The wallet has one welcome credit of 120. |
| Previously attended lesson with no review | **Zeynep** (`zeynep@campus-skillswap.test`) can review completed session #4. |
| Free cancellation | **Ayşe** can cancel session #7. It starts three days after seed installation. Check the countdown shown by the UI before confirming if the instance has been running for several days. |
| Upcoming group | Session #8 has three enrolled DEU learners. Completed session #4 shows the 60-minute group rate of 45 credits per learner. |
| Verification and disputes | The admin can verify Emre's pending affiliation (#12) or review open dispute #1. |
| Historical late cancellations | Sessions #10 and #11 demonstrate 15-credit penalties paid by a learner and an instructor, respectively. |

The seed checks validate the six public listings, actionable request, empty account, admin queues, group roster, wallet reconciliation, and initial login state before the rehearsal. See [the SQL assertions](../db/queries/04_demo_seed_tests.sql).
