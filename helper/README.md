# Calendar helper

A small program that runs free on Cloudflare and connects the planner to one iCloud calendar, both ways.

## Setting it up (about 15 minutes, easiest on a computer)
1. **Make a test calendar.** On the iPhone: Calendar app → Calendars → Add Calendar. Name it `Planner Test` and keep it in iCloud.
2. **Create a free Cloudflare account** at https://dash.cloudflare.com.
3. **Add the helper.** Workers & Pages → Create application → GitHub, sign in, choose `couple-planner`.
   - Project name: `couple-planner-helper`
   - Root directory: `helper` (it may be under advanced settings)
   - Leave the build command empty and the deploy command as it is, then Save and Deploy.
4. **Make an Apple app password.** https://account.apple.com → Sign-In and Security → App-Specific Passwords. Name it `Planner`.
5. **Give the helper its settings.** In Cloudflare, open `couple-planner-helper` → Settings → Variables and Secrets.
   Add each of these with type **Secret**, then Deploy:

   | Name | Value |
   |---|---|
   | `APPLE_ID` | the Apple Account email |
   | `APPLE_APP_PASSWORD` | the app password from step 4 |
   | `CALENDAR_NAME` | `Planner Test` |
   | `HOUSEHOLD_CODE` | the invite code from the planner (More → Sharing and settings) |

6. **Connect the planner.** Open the helper's `workers.dev` address. It says whether all four settings are filled in.
   Paste that address in the planner under More → Sharing and settings → Apple Calendar → Connect. The other phone picks it up by itself.

**Switching to the real calendar:** change `CALENDAR_NAME` to its exact name and Deploy.

**Turning it off:** remove the app password at account.apple.com. The helper stops working at once.

## Who can use it
Every request must come from a phone in the household named by `HOUSEHOLD_CODE`. Firestore's rules decide that.
Anyone who joins with the invite code can also see and change the calendar, so share the code only with your partner.
The helper only touches the calendar in `CALENDAR_NAME`, and only sends the password to icloud.com.

## Limits
- Repeating events and invitations are shown but can only be changed in Apple Calendar.
- "Who it's for" is saved inside the event. Events made in Apple Calendar start as Both.
- The planner looks for changes when it opens and every 2 minutes while open.
