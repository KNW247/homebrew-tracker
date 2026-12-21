# How to Use the Homebrew Competition Tracker

This guide covers day-to-day use. To install the app, see the Installing section of the README.

The tracker has three building blocks:

- **Competitions**: an event with a shipping or drop-off deadline, a judging date, fees and bottle rules.
- **Beers**: a batch you brewed. A beer is saved once and can be entered in many competitions.
- **Entries**: one beer in one competition. Scores, places and score sheets belong to the entry.

## 1. Set up your brewer profile

Click **Profile** at the top. Save your name, email, phone, mailing address, clubs, circuits, AHA member number, BJCP ID and MHP number. Each field has a ⧉ button that copies it, which saves typing when you fill in a registration form.

## 2. Add a competition

Click **+ Competition**.

- **Import**: paste a BCOE&M or Beer Awards Platform competition link and click Import. The name, deadlines, judging date, entry fee and bottles per entry are filled in for you. Check them before saving.
- **Shipping / Drop-off Deadline**: the last day entries can arrive.
- **Package/Bottle Lead Time**: how many days before the deadline you want the beer bottled. The default is 28.
- **Pack & Ship Lead Time**: how many days before the deadline you want to send it. The default is 5.
- **Entered** and **Paid**: tick these once you have registered and paid. You can also click the ○ Entered and ○ Paid buttons on the competition card.
- **Entry Fee**, **Bottles Required** and **Shipping Cost**: used for bottle counts, the Not Paid reminder and the cost figures on the Results tab.

If you decide not to enter a competition, delete it. There is no "skipped" status.

Each competition card has **+ Add Beers** and **Edit**. Everything else is under **More ▾**: Mark Shipped, Mark Judged, Auto Status, the printable lists, Remove All Beers and Delete Competition.

### Judging

- **I'm judging this comp**: tick it when you sign up to judge, then add **My Judging Days** (one box per day; **+ Add another day** for more). The first day starts as the competition's judging date.
- **Judging only (not entering beers)**: for a competition you judge but don't enter. The shipping fields are hidden, no ship date is needed, and it stays out of your competition counts, beer pickers and Results.
- The card shows your judging days, each with a **+ Google Calendar** link that opens Google Calendar with the day filled in: press Save to add it. Judging days also appear on the **Calendar** tab as **I'm judging**.

## 3. Add your beers

Click **+ Beer**, or **+ Add Beers** on a competition card.

- **Beer Status** moves through Planned, Brewing, Conditioning and Packaged. It is shared by every competition the beer is in.
- **Batch Number** must be unique. Leave it blank if you don't number batches.
- **Bottles Packaged**: how many bottles you filled. When you set a beer to Packaged without a count, the app asks for one.
- To compare batches of the same recipe on the Results tab, give them the same beer name and different batch numbers.
- **Ready Time**: days from brew day until the beer is ready to send. Leave it blank to use an estimate for the BJCP style (for example about 42 days for a lager, 21 for an American IPA).

Tick competitions under **Enter in competitions** to enter the beer straight away.

To delete a beer, open it with **Edit / Enter** and click **Delete Beer**. If it is entered in competitions, those entries (with their scores and score sheets) are deleted too. **Delete All Beers** at the top of the Beers tab deletes every beer and entry but keeps your competitions.

### Batches of the same beer

Batches with the same beer name share one row on the Beers tab. Click the row to open it and see each batch with its own competitions, bottles and score. The row shows the totals for its batches and the best score of any of them. A beer brewed once gets a plain row.

### Archived beers

A beer is archived on its own once every competition it is entered in is judged, or once all its counted bottles are gone and none are needed for a competition. You can also click **Archive** on any beer.

Archived beers are hidden from the Beers tab and from the beer pickers (**+ Add Beers** and the entry form). Their scores and medals still count on the Results tab and in the batch comparison. Tick **Show archived** above the beer list to see them, and click **Unarchive** to bring one back. Entering a beer in a new competition also brings it back.

### Bottle inventory

The top of the Beers tab shows your bottles live, and each beer shows its own:

- **In stock**: bottles packaged, less those already sent.
- **Reserved**: bottles needed by competitions the beer is entered in that haven't shipped yet (bottles per entry, from the competition).
- **Free**: in stock and not reserved, so available for another competition. A negative number means you are short.

Entering a beer in a competition reserves its bottles. Marking the entry or the competition Shipped takes them out of stock.

## 4. Follow the schedule

Each competition card shows four dates: Package/Bottle, Pack & Ship, the deadline and judging. The badge shows where it stands:

- **Upcoming**: nothing to do yet.
- **Package Soon**: the package/bottle date has arrived.
- **Pack & Ship**: time to send it.
- **Overdue**: the deadline passed and it isn't marked shipped.
- **Shipped** and **Judged**: done, waiting for or holding results.

The **Action Reminders** bar at the top lists what needs you now:

- Competitions that are due to package, due to ship or overdue.
- **Brew By** and **Brew Late**: a Planned beer must be brewed by its brew-by date to be ready for its earliest competition. The brew-by date is that competition's Pack & Ship date less the beer's ready time.
- **Bottles Short**: a beer has fewer bottles in stock than its competitions have reserved.
- **Not Paid**: a competition marked Entered but not Paid.

Click a reminder to jump to it.

### Past judging

When the judging date has passed and a competition was never marked shipped, it leaves the overdue reminders and shows under **Past judging, never marked shipped**. Choose **Mark Shipped**, **Mark Judged**, or **Delete** if you never entered it. Without a judging date this happens 14 days after the deadline.

## 5. Ship your entries

Two printable checklists help on bottling and shipping day. Open **More ▾** on the competition card and choose **Bottling list** or **Packing list**, then click **Print**.

- The **bottling list** shows each beer with its batch number, style, bottles to fill (from Bottles Required) and bottles in stock, with the package and ship dates.
- The **packing list** (a drop-off list for drop-off competitions) has a Packed and a Labeled box for each beer, the deadline, whether you've entered and paid, and steps such as the tracking number. Your profile name and address print as the return address.

To plan several competitions at once, click **Print Lists…** on the **Beers** tab. Tick the competitions to include (ones marked Entered or Paid are ticked for you; shipped and judged ones are left out), then choose:

- **Bottling List**: every beer to bottle across those competitions, with its earliest bottle-by date, the bottles each competition needs, the bottles in stock and how many are left to fill.
- **Shipping List**: each competition's beers with a box per bottle to tick as you pack, plus the total number of bottles.

When it's sent, choose **Mark Shipped** under **More ▾**. If any of its beers aren't marked Shipped yet, the tracker asks whether to mark them too (OK marks the beers, Cancel marks only the competition). **Mark Judged** asks the same way. You can also set **In This Competition** to Shipped on each entry. Once an entry or its competition is marked shipped, its bottles leave stock and are no longer reserved.

## 6. Record results

Open an entry with **Edit**.

- **Score**: the final (consensus) score out of 50.
- **Category Place**: 1st, 2nd or 3rd.
- **Best of Show Place**: 1st, 2nd, 3rd, or HM 1st to 3rd. A Best of Show beer has usually won 1st in its category, so set both.
- **Judge Score Sheets**: click **+ Judge sheet** once per judge and fill in aroma (out of 12), appearance (3), flavor (20), mouthfeel (5) and overall impression (10). The total adds up as you type. **Use average as score** copies the judges' average into Score.
- **Score Sheets**: attach the scanned sheets as PDF, PNG or JPG.

### Archived competitions

A judged competition is archived on its own 14 days after its judging date once every beer in it has a score or a placing. A competition still missing results stays on the tab until its results are in, or until you archive it. Days count from the shipping deadline when there is no judging date. You can also choose **Archive** from a competition's **More ▾** menu at any time.

Archived competitions are hidden from the Competitions tab and from the competition pickers (the entry form and **Enter in competitions** on a beer). Their scores and medals still count on the Results tab. Tick **Show archived** above the competition list to see them. They are listed after your open competitions, under a heading for each year (the year of judging), newest first. Click a year to fold it shut or open it again. Choose **Unarchive** from **More ▾** to bring one back. Adding a beer to a competition also brings it back.

## 7. See your results

The **Results** tab shows:

- Medals, medal rate, average score, money spent and cost per medal. Medals are 1st to 3rd in a category or a Best of Show place. Spending counts competitions marked Entered or Paid, or with a beer shipped.
- A score trend over time. Hover a point to see the beer and competition.
- Most medals by beer, by style and by competition.
- Average score by style, and how your judge sheets score in each section.
- **Batch comparison**: each beer name brewed as more than one batch, batch by batch.
- Every result, newest first. The search box and the award filter work here too.

## 8. Calendar

The **Calendar** tab shows every date by month, including brew-by dates and the days you're judging. Click an event to open its competition or beer.

To see the dates in your own calendar app, open **Export / Backup** and copy the **Calendar Feed** link. Add it as a subscribed calendar (in Google Calendar: Other calendars, From URL). Your calendar app must be able to reach the tracker's address. Events update as you change the tracker. Shipped and judged competitions keep only their judging date.

## 9. Back up and export

**Export / Backup** offers a full ZIP backup (database, JSON and score sheets), a JSON export and a CSV of all entries. Download a ZIP backup before updating the app.

To restore, open **Export / Backup**, choose a .zip backup or a .json export under **Restore**, and click **Restore**. Everything in the tracker is replaced by the backup. Your data from just before is kept in the data folder as `before-restore-<date>-<time>.db`, so a restore by mistake can be undone. A ZIP brings back score sheet files too; a JSON export has no files, so its score sheets come back only if their files are still in the uploads folder.

## Tips

- Use the search box and filters to narrow any tab. **Clear** resets them.
- The − / + button left of a competition's name minimizes its card. The browser remembers it.
- ◐ switches between dark and light themes.
- Money amounts (fees, shipping, money spent, cost per medal) are hidden behind grey spoiler boxes. Click any of them to show all costs, and click one again to hide them. They're hidden again each time you open the app.

## Version, help and feedback

The footer at the bottom of every page shows which version of the tracker you're running. Click the version number to read that release's notes on GitHub. The footer also links to:

- **Source on GitHub**: the project's code, README and install instructions.
- **Report a bug or request a feature**: the GitHub issue tracker. Saying which version you run helps.
- **What's new**: the changelog, with every version's changes.
- **Help**: this guide.

The tracker is free software under the GPL-3.0 license.
