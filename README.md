# Couple Planner

A shared planner for two: calendar, to-dos, shopping list, meal plan, expenses and notes.
It is a web app you add to your iPhone Home Screen. It works offline, and syncs between
your two phones through a free Firebase database.

## Using it
1. Open the app's address in Safari on your iPhone.
2. Tap **Share**, then **Add to Home Screen**.
3. Open it from the Home Screen and enter your names.
4. In **More → Sharing and settings**, tap **Invite your partner** and send them the message.
   They open the link, add it to their Home Screen, and choose **Join with a code**.

Until Firebase is connected (below), everything stays on the phone you use it on.

## Connecting Firebase (one time, about 10 minutes, free)
1. Go to https://console.firebase.google.com and sign in with a Google account.
2. **Create a project** (any name, e.g. "couple-planner"). You can turn Google Analytics off.
3. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable.**
4. **Authentication → Settings → Authorized domains → Add domain:** the address the app is hosted at,
   for example `yourname.github.io`.
5. **Build → Firestore Database → Create database.** Pick a location near you, start in **production mode**.
6. **Firestore → Rules:** replace everything with the contents of `firestore.rules` from this repository, then **Publish**.
7. **Project settings (gear icon) → General → Your apps → Web (`</>`)**. Give it a nickname and register it.
   Copy the `firebaseConfig` values it shows into `src/lib/config.ts`.
   These values are not secret; the rules in step 6 are what protect your data.

The free Spark plan is far more than two people need.

## How sharing works
- The first person taps **Start our shared planner**. That creates a household with a 10-character invite code.
- The second person joins with that code. Each phone signs in anonymously, so nobody needs a password.
- Each phone keeps a full copy of your data, so it works with no signal. Changes sync when the phone is back online.
- If someone deletes the app, they can join again with the same invite code (find it in Sharing and settings).

## Developing
```
npm install
npm run dev      # local dev server
npm run build    # production build into dist/
```
Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`
(Settings → Pages → Source: GitHub Actions).

## To-dos for a pet
Type a pet's name in **More → Sharing and settings → Your names**. It then shows on both phones as a choice for who a to-do
is for, and as a filter. It is only used for to-dos.

## Colors
**More → Sharing and settings → Colors** sets the color for each person, both, and the pet, on both phones. The five colors
were picked as a set that stays distinct with color blindness, in light and dark. Both also has a longer dot.

## Dark mode
**More → Sharing and settings → Appearance**: Match iPhone, Light or Dark. It is saved on each phone separately.
Colors for both looks are at the top of `src/styles.css`.

## Repeating events
An event can repeat every day, week, 2 weeks, month or year, with or without a last day. It is saved once, with its rule.
Changing or deleting one asks whether you mean only that day, or that day and every later one.
With the Apple Calendar helper connected, repeating events stay in the planner only.

## Random cuisines in the meal plan
The dice next to a day picks a cuisine for it, and **Randomize empty days** fills the rest of the week from today on.
A cuisine can repeat, but not two days in a row. Dinners you chose are never replaced. The list of cuisines
starts empty: add the ones you cook at the top of the screen. You both share it.

## What a web app can't do on iPhone
- No Home Screen widgets.
- It can't read Apple Calendar directly. The free calendar helper does that instead (below). Without it, each event
  has a **+Cal** button that adds it to Apple Calendar.

## Bringing in events from Apple Calendar
**More → Bring in Apple Calendar** copies upcoming events into the planner. An iPhone shortcut you make once (steps on
that screen) copies them, and you paste them in. You can also load a calendar file (.ics) there; simple repeating
events then come in as one repeating event. It never changes Apple Calendar and needs no password. Imported
events can be edited and deleted like any other. Pasting again only adds events that weren't brought in before.
Each day of a longer event, and each date of a repeating one, becomes its own event.

## Connecting Apple Calendar
Optional. A small free helper on Cloudflare reads and writes one iCloud calendar. See [helper/README.md](helper/README.md).
