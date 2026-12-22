# MacroTracker

A responsive daily food and macro tracker. Add or edit food manually, look up a packaged product by barcode, review week/month/lifetime nutrition charts, and track estimated protein quality. Guest data stays in the browser; signed-in users can sync food logs and goals with Supabase.

Open **Settings → Appearance** for the theme collection. New users start with **Daybreak**. **Classic black**, **Black & orange** and **Girly Pop** are the three original (OG) themes. The arm and screen glow react to the daily protein goal; both reset when the total falls below the goal or a new day starts.

## Run locally

Open `index.html` in a browser, or serve this folder over HTTP:

```sh
python3 -m http.server 8000
```

Then visit `http://localhost:8000`. Camera access requires a secure context: use HTTPS in production (localhost is also treated as secure by browsers).

## Barcode scanning

Camera scanning uses a locally hosted, pinned html5-qrcode 2.3.8 release to read EAN/UPC barcodes across mobile browsers. The preview follows the camera's native shape, and continuous autofocus is requested when the browser reports support; camera focus remains device-dependent. The scanner validates the barcode check digit before lookup and requests 15 frames per second. In good light, hold the phone farther away and move slowly until the barcode looks sharp. EAN-13 is decoded generically, including GS1 Sweden prefixes (730–739); the prefix does not affect camera decoding. A barcode that scans but returns no product is a food-database lookup miss, not a country-prefix restriction. Camera access requires HTTPS and permission from the browser. If the camera is unavailable, enter the barcode digits in the lookup field. Lookups try [Open Food Facts](https://world.openfoodfacts.org/) first, then [USDA FoodData Central](https://fdc.nal.usda.gov/). Products without complete calories, protein, carbohydrate, and fat data are skipped rather than treating missing values as zero. USDA label nutrients are converted from the stated serving to 100 g/ml; its food nutrients are reported per 100 g. The USDA API uses a shared demo quota, so requests may be rate-limited. Some products may be missing, and nutrition data can differ by market and package. Camera frames are decoded in the browser and are not uploaded. The scanner library is [html5-qrcode](https://github.com/mebjas/html5-qrcode) by mebjas, licensed under Apache 2.0; its license is included in `third_party/`.

Product-name search shows products Open Food Facts lists for Sweden, with an image, name, brand, and package size when available. This listing is not a guarantee of current store availability. If Open Food Facts search returns no usable products, USDA FoodData Central is used to find candidates that are checked against Open Food Facts' Swedish listings; those checks can still fail if Open Food Facts is unavailable. USDA's shared demo quota is limited and its catalog may not contain the same products. Search terms are sent to the provider.

Name search tries the original spelling first. If no usable result comes back, it can retry once with an unambiguous correction from common foods, brands or recent search results. For example, `kyckilng` can find `kyckling`. This is not a complete spelling dictionary. Suggestions never select a product automatically. Both searches tolerate one inserted, deleted, replaced or transposed letter in words of at least four letters; barcode digits are never corrected.

**Fast food** searches a bundled selection of Swedish menu items by name, without network requests or barcodes. Items use per-portion nutrition. `restaurant-menus.js` contains values from the linked Swedish chain tables, with Big Mac and Whopper values cross-referenced against [Snabbmatskollen's Big Mac listing](https://snabbmatskollen.se/ratt/mcdonalds-big-mac) and [Burger King table](https://snabbmatskollen.se/kedjor/burger-king). MAX chicken nuggets come in 4-, 6- and 9-piece portions and are also found as `kycklingnuggets`. Mister York's published product information does not provide the necessary macro values for the included dishes, so those require manual input. This is a starter catalog, not live menus; check current serving sizes, nutrition and allergens at the restaurant.

Under **Goals**, set current weight, a target weight and training frequency to estimate daily targets. Strength training uses up to 2.0 g protein per kg of current weight. **Analytics → Weight goals** shows zero-based weigh-in bars, an arrow pointing to the first weigh-in, and a dashed line for the target. Scroll the chart to see longer histories, or open **View weigh-ins** for exact dates and weights. The calorie comparison uses the last 30 completed days with logged food and your current calorie goal. Weigh-ins are stored with the profile, one per day, and sync for signed-in users. Previous weights without a recorded date are not backfilled into the chart.

## Favorites, recipes and meal planning

The **Meals** tab saves foods from today's log as favorites, stores private barcode products, calculates recipes from saved foods or today's entries, plans recipes for the next seven days, and creates a shopping checklist from planned ingredients. Product contributions stay private to the current guest device or signed-in account; they are not added to a shared public catalog. Recipes and meal tools are stored in the user's profile and follow the existing guest storage/account sync behavior. Shopping quantities with different units are kept separate rather than guessed or converted.

Analytics includes a 7-day calorie chart and compares logged-day averages with the previous seven days. The footer's **How calculations work** page documents the current formulas for logging, personalized calories and macros, recipes, trends, DRI, weight statistics and reward qualification.

Settings → Account includes **Private data backup** for guests and signed-in users. Import first previews a JSON backup; **Merge backup** adds missing entries and saved meal tools while retaining current goals/profile settings, and **Replace current data** requires a confirmation and restores the complete backup. Invalid, oversized, or conflicting backups are rejected without changing saved data.

For a clearly identified single drink of up to 500 ml, lookup suggests the package size, including a size stated in the product name. If the size is unavailable or ambiguous, enter the amount manually. Volume used with per-100 g nutrition is estimated at 1 g per ml; actual density may differ. Check the amount and label before adding the food.

## Deploy with GitHub Pages

The workflow in `.github/workflows/pages.yml` deploys the site on every push to `main`. Update the local asset version query strings in `index.html` when publishing changes so browsers request matching files. If an old page remains open after an update, reload it; do not clear browser data, which may contain unsynced logs. In the repository's **Settings → Pages**, choose **GitHub Actions** as the build and deployment source if Pages is not already enabled. GitHub Pages availability for private repositories depends on the account plan.

## Data and privacy

Guest food entries, goals, allergy selections, and any personalized profile details are kept in local browser storage and are not synced between devices. Signed-in account data, including sensitive allergy selections, is stored in Supabase behind user-specific row-level security and cached locally. Barcode lookups send the barcode to Open Food Facts and, if no match is found there, USDA FoodData Central; allergy selections are not sent to these providers.

Repeated barcode foods are stored with shared product snapshots and individual amounts when this is smaller, while preserving historical nutrition values and custom foods. The previous device cache is retained as a safety backup, so existing devices may not immediately use less space. Database disk savings depend on PostgreSQL's own compression and the foods logged.

If the same guest or account cache changes in another tab, the stale tab warns instead of replacing that cache. Download any unsaved data from the stale tab before reloading it.

In **Settings → Account**, optionally save the country you live in; start typing for suggestions and use **Change country** to edit it later. It is stored with your profile and synced when signed in. Selecting Sweden (or Sverige/SE) switches the interface to Swedish; other countries use English. Name search currently remains limited to Sweden regardless of this setting.

In **Add a food**, choose **Find product by name** to search and select a matching product, **Fast food** to search a restaurant's public listings, or **Choose custom product** to enter its details and nutrition yourself. Amount is always editable. Search and barcode lookups suggest a small package or serving of up to 500 g/ml when available; larger packages and unknown sizes default to 100 g/ml. A volume used with per-100 g nutrition is an approximation of 1 g/ml. Product information may be incorrect or incomplete, so check the label, especially drained weights and allergens.

Older versions used shared device storage whose owner cannot be identified. To recover it, sign out and open **Settings → Account → Review old device data** on the same browser and device. Review the examples before confirming ownership and restoring to the guest log; never restore another person's data. Existing guest entries with matching IDs are kept, and goals and profile are replaced only if explicitly selected. The original old data remains untouched. Signing in later may merge restored guest entries into that account. Invalid or conflicting old records cannot be restored automatically.

Select common allergies in Goals to display warnings when scanned or manually entered food matches declared allergens, possible traces, or ingredient text. Adding a matching food also opens an alert identifying the match. Ingredient matching includes common English and Swedish names, but is not exhaustive. Product information may be incomplete, outdated, or in a language not recognized by the matching rules; a missing warning does not mean a product is safe. Always check the package and consult a health professional if unsure. Products remain addable after a warning.

Logged foods show **Allergic** only for a matching declared allergen and **Possible allergen** for trace or ingredient-text matches. The absence of a label does not mean the food is safe. These labels reflect the currently selected allergies and are not a safety determination. Available product allergen and trace tags are saved with the entry, including through edits and account sync; older and manually entered foods may lack them.

## Theme boxes and roles

After setting up accounts below, run **`supabase/rewards.sql`** in the project's Supabase SQL Editor before publishing the new client. It works with either food storage format. It creates separate account, completed-day and box tables plus a signup trigger and an authenticated RPC. It does not modify existing food logs. Accounts present at installation keep every OG theme; later registrations start with Daybreak. Rerunning the migration preserves roles and unlocks. A guest's old appearance preference stays local, never granting account ownership. Appearance choices are per device and account.

**Free** includes all nutrition features and weekly rewards. **Goat** adds temporary previews of locked themes. **Ultra instinkt** is the developer role for testing themes without adding them to the collection. These are cosmetic features, not access to other users' data. To change a role, verify the intended account UUID under Authentication → Users, then run the following as project owner in SQL Editor, replacing the placeholder. Use `goat` or `free` to change or revert the role. Reload the account afterward.

```sql
update public.macromate_rewards
set account_role = 'ultra_instinkt'
where user_id = 'YOUR-VERIFIED-ACCOUNT-UUID'::uuid
returning user_id, account_role;
```

The gift button shows closed days, today's provisional status, boxes and current odds. Opening a box displays an animated gift reveal before showing the winning theme; reduced-motion settings disable the animation. The first successful signed-in reward check activates the account's calendar and fixes its time zone. Signed-in entries include calorie/protein goals and weight direction so offline logs can count after sync. Imported guest entries and older logs without snapshots do not count. The server checks the saved log on sync or opening rewards, not via a scheduled job. Days close at midnight in the account zone. The first reconciliation after closing locks that day's goals. Late meals may fill gaps; already credited days and prizes are retained. Logs and goals are self-reported, not independently verified.

Earn a box per seven consecutive completed days meeting the protein goal and the inclusive calorie range: loss 90–100%, gain 100–110%, maintenance or no goal 90–110%. A missing or missed day breaks the run. Each draw chooses a category on the server (12 Common: 62.5%, 5 Rare: 25%, 3 Legendary: 10%, 3 OG: 2.5%), then an unowned theme within it. Completed categories are excluded and the remaining weights are proportional. A complete collection keeps unopened boxes for future additions. Only the server records the prize; retrying the same box returns the same result.

## Accounts and cross-device sync

The Account tab lets users register with a username, email, and password, then sign in using only their username and password. Email is retained for verification and password recovery. Usernames are case-insensitive, 3–24 characters, and may contain letters, numbers, periods, underscores, and hyphens. To enable accounts:

1. Create a Supabase project.
2. In the Supabase SQL Editor, run `supabase-schema.sql`. It creates per-user data and username profile tables with row-level security, plus private rate-limit storage for username sign-in. Existing installations must run the updated schema to add the `revision` column before using sync.
3. In **Authentication → URL Configuration**, set the Site URL to `https://n01zh.github.io/macro-tracker/` (including `https://`) and allow that URL as a redirect URL. If you host the site elsewhere, use that site's URL instead. The requested redirect includes an `mm_auth_state` query parameter; it must survive in the returned redirect. Use Supabase's `{{ .ConfirmationURL }}` in confirmation and recovery email templates rather than a hard-coded redirect. Enable email confirmation if you want signups verified before first sign-in.
4. Deploy the username lookup Edge Function with the Supabase CLI. It keeps Supabase's default JWT verification enabled; use the project's legacy anon JWT key for the Edge Function client key:

   ```sh
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
   supabase functions deploy sign-in-with-username
   ```

   Supabase provides `SUPABASE_URL` and `SUPABASE_ANON_KEY` to Edge Functions. Check the deployed function's settings and add `SUPABASE_SERVICE_ROLE_KEY` as a secret if it is not already provided.
5. Copy the project URL and the same legacy anon JWT key from **Project Settings → API** into `supabase-config.js`, then publish the site. Do not use the newer opaque publishable key for this function while JWT verification is enabled.

To enable compact account storage on an existing installation, first back up device data on each device and publish the updated client. Close old tabs on every device. Then run `supabase/compact-storage.sql` in the Supabase SQL Editor and reload the site on every device. This migration protects the data from older clients by blocking their account sync; they must reload to use the new endpoints. Existing records are preserved and are compacted when the updated client syncs them if doing so reduces their JSON size. Rerunning `supabase-schema.sql` does not remove this protection. The compact migration itself can be rerun safely.

The legacy anon JWT key is intended for browser use; access to personal account data is restricted by row-level security. The Edge Function resolves a username to its auth account server-side, returns generic credential errors, and rate-limits attempts to 8 per username/IP and 30 per IP per 15-minute window. It does not disclose an email during username lookup. Password recovery asks for the account email and sends Supabase's recovery link. Never put a service-role key in browser code or in the repository. Guest mode remains available, and local foods are merged into an account on sign-in without duplicating entries. Existing account goals take precedence.

For account confirmation and password recovery, open the email link in the same browser where you requested it, within 24 hours; Supabase may expire it sooner. Links not tied to a request in that browser are rejected to prevent unauthorized session switching. If links omit the callback state or point to a misspelled site URL, check Supabase URL Configuration and email templates, then request a new link.

While a signed-in tab is visible, it checks for account updates every 15 seconds and when it regains focus. Refresh waits while Settings is open so it cannot overwrite an unfinished edit. If syncing fails, **Retry sync** retries it. When another device changed the same entry, sync pauses to avoid overwriting either version; reconcile the entries before retrying. Other changes may merge by entry ID, with goals/profile from the remote copy unless changed locally. A deletion on one device can still reappear after a merge. If device storage fails, a persistent warning explains that changes may be lost on reload, and sign-out is blocked until they can be saved. Use **Account → Download device data** to save a private JSON backup of this device's logs, goals, and profile (including allergies), and reconcile local changes with the account data before clearing local browser data. The backup is not uploaded and does not contain login tokens; keep it private. There is currently no automatic import. Signing out does not delete the account's cached changes. Each sync still sends the complete food history, which can require substantial bandwidth.

Personalized goals are available in the Goals tab in guest or signed-in mode. Users can set up once using date of birth, sex, height, weight, training frequency, training type, and target weight. After setup, the automatic-goals form moves below allergies and current and target weight are available at the top. Age is derived from the birthdate and goals are recalculated when age changes; sex, height, and birthdate stay tucked away until **Change profile details** is selected. The calorie estimate uses the Mifflin–St Jeor resting-energy equation, activity multipliers, and a modest 250 kcal goal adjustment. Protein is estimated at 1.2 g/kg for no structured training, 1.4 g/kg for endurance, 1.6 g/kg for sports, and 2.0 g/kg for strength training; fat is set to 30% of calories and carbohydrate fills the remaining energy. These are general estimates, not medical advice. Personalized estimates are not offered to users under 18; they can skip setup and enter goals manually.

Daily goals are read-only until **Change daily goals** is selected. A saved profile displays a quick weight editor; saving changes recalculates personalized estimates and replaces manual goals. Appearance is saved on the current device and is independent of the sex selected for the estimate.

The weight history chart zooms its vertical axis around logged weights and connects consecutive weigh-ins. A target outside that range remains visible in the legend instead of stretching the scale. Expand **View weigh-ins** for exact dates and values.

Nutrition analytics compare logged days with the current goals. The weekly view covers the last seven days including today. Daily charts show intake as a percentage of the full-day goal; today's goal line, average comparisons and the advice card use the same estimated 07:00–22:00 pace as the daily bars. Advice flags nutrients more than 8% of their full-day goal behind that pace; the schedule is a rough guide, not a medical recommendation. Account charts begin on the account creation day; if that date is unavailable, they begin with the earliest recorded log. Guest charts also begin with their earliest log. Missing days are omitted from averages; the lifetime chart groups averages by month against full-day goals. Protein quality is a rough estimate based on product names, brand text, ingredient statements, and a small set of known barcodes for signals such as collagen, gelatin, and added amino acids. Wave Pear & Lime (7350160440028) and Lemon/Lime (7350160440035) protein waters are flagged based on their listed free amino acids even if the food database omits ingredients; check the current label, as products may change. Other products without enough information remain unverified. These estimates can be overridden while adding or editing a food.

**Ultra macro** in Analytics shows today's logged macros and additional nutrients, including vitamins B5 and B7 (biotin), when available from Open Food Facts or USDA FoodData Central when a product is added. Expand a nutrient to see foods with a known positive amount. Open Food Facts values are normalized from the product's per-100 g, per-100 ml (including its normalized `_100g` fields for liquids), or explicitly sized serving fields. If an exact USDA barcode match lacks tracked vitamins, the app requests its detailed record once to look for more reported nutrients; USDA's shared `DEMO_KEY` has a low request quota. These details are saved with newly added foods and remain available offline; existing logs are not refreshed automatically. Custom or edited foods may lack product data. Unavailable nutrients and partial coverage are shown rather than treated as zero.

Use **ChatGPT** to preview and edit a summary of your saved profile, allergies and goals. Select food logs for the last seven days (including today), **Today Ultra macros**, an inclusive custom date range, or lifetime aggregate totals without individual foods to show the preview and copy button. Today Ultra macros uses the same saved nutrient details and coverage as Analytics. Date ranges omit entries with no valid date; lifetime totals include them. Totals with missing values are marked partial. Changing the selection or today's Ultra food log replaces edits to the preview. It excludes account details and credentials, but can include sensitive health information. **Copy & open ChatGPT** copies the preview and opens ChatGPT separately; no summary is sent automatically. Paste and send it there only if you choose to share it with OpenAI. If clipboard access is blocked, copy the preview manually. A phone may open the ChatGPT app if it handles the link; otherwise it opens in a browser.

**% DRI** in Ultra macro and its summary is an app comparison, not an official combined recommendation. It divides the known daily amount by the arithmetic mean of [EU Annex XIII](https://www.legislation.gov.uk/eur/2011/1169/annex/XIII) and [NNR 2023 adult RI/AI](https://pub.norden.org/nord2023-003/overview-of-nnr2023-tables.html) in the same unit. Expand a nutrient to see the amount that equals 100% DRI; percentages based on incomplete food data are marked partial. B1 and B3 use [age-group daily conversions](https://matdata.se/en/reference-values/). Vitamin D increases at age 75. The default for missing age is 25–50; unspecified sex uses the midpoint of Nordic values. No percentage is shown for known minors, missing amounts or nutrients without paired references. Pregnancy, lactation and individual medical needs are not modelled.

## Tests

Run the focused tests with `node --test tests/*.test.js`.

`tests/rewards.sql` is for an isolated PostgreSQL test database only, with a mock `auth.users`, `auth.uid()` reading `request.jwt.claim.sub`, and the schema and rewards migration installed. It rolls back its synthetic fixture. Do not run the fixture in a real project.
