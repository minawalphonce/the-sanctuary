# Google Sheets Structure

The Google Sheet is the database. This document defines every tab, every column,
and the expected data format. Keep this file updated whenever the sheet changes.

---

## Sheet ID

Found in the sheet URL:
```
https://docs.google.com/spreadsheets/d/SHEET_ID_IS_HERE/edit
```

This value goes in `.env` as `VITE_SHEET_ID`.

---

## Access Control

Access to the app is controlled via **Google Sheet sharing settings**, not a tab in the sheet.

- To **grant access**: share the sheet with the person's Google account (Editor role)
- To **revoke access**: remove them from the sheet's sharing settings
- The sheet should **not** be shared publicly or via link — only with specific Google accounts

---

## Tabs

### `admins`

Directory of admins who have logged in at least once. **Not** access control —
access still comes from sheet sharing. The app upserts the signed-in user's row
on every login; don't edit it by hand.

| Column | Header | Format | Notes |
|---|---|---|---|
| A | id | Firebase Auth UID | Unique key |
| B | email | Text | Updated on each login |
| C | name | Text | Google display name, updated on each login |
| D | photo_url | Text | Google profile photo URL, updated on each login |
| E | first_seen | ISO timestamp | Set once, on the first login |
| F | last_seen | ISO timestamp | Updated on each login |

---

### `assignments`

History of which admin is responsible for each member — the single source of
truth for assignments. Written by the app when members are assigned or
reassigned; don't edit it by hand.

| Column | Header | Format | Notes |
|---|---|---|---|
| A | id | UUID | |
| B | member_id | Matches `members.id` | |
| C | admin_id | Matches `admins.id` | The responsible admin |
| D | assigned_by | Matches `admins.id` | The admin who made the assignment |
| E | from | ISO timestamp | When this assignment started |
| F | to | ISO timestamp | When it ended. **Empty = current assignment** |

- A member has at most one row with an empty `to` — that row is their current
  assignment. A member with no such row is unassigned.
- Reassigning sets `to` on the current row and appends a new row, using the same
  timestamp for the old `to` and the new `from`.
- Rows are never deleted, so the tab is the full assignment history.

---

### `members`

All youth members.

| Column | Header | Format | Notes |
|---|---|---|---|
| A | id | UUID or row number | Unique, never reuse |
| B | full_name | Text | |
| C | date_of_birth | DD/MM/YYYY | |
| D | gender | "Male" / "Female" | Required in the app's add/edit form |
| E | phone | Text | Include country code |
| F | parent_phone | Text | Also used as the emergency contact number |
| G | group | Text | e.g. "seniors", "juniors" |
| H | active | TRUE / FALSE | |
| I | notes | Text | Free text |
| J | email | Text | |
| K | address | Text | Free text, multi-line |
| L | whatsapp | Text | Handle/number |
| M | instagram | Text | Handle |
| N | tiktok | Text | Handle |
| O | photo_url | Text | Firebase Storage download URL; blank if no photo uploaded |
| P | registered_date | ISO timestamp | Set by the app when the member is added |
| Q | last_updated | ISO timestamp | Set by the app on every add/edit |

- Deleting a member in the app permanently removes their row and photo, and sets
  `to` on their current `assignments` row. Their `attendance`, `followups` and past
  `assignments` rows stay, so those tabs can hold a `member_id` that no longer
  exists here.

---

### `attendance`

One row per member per session.

| Column | Header | Format | Notes |
|---|---|---|---|
| A | date | DD/MM/YYYY | |
| B | member_id | Matches `members.id` | |
| C | present | TRUE / FALSE | |
| D | recorded_by | Email | Admin who recorded |
| E | recorded_at | ISO timestamp | App sets this automatically |

---

### `sessions`

Defines recurring (regular) and one-off (special) attendance sessions. Sessions
apply to all members — there is no per-group/class scoping. Attendance rows link
to a session via `date` (see `attendance` above), on the assumption that a given
session occurs at most once per day.

| Column | Header | Format | Notes |
|---|---|---|---|
| A | id | UUID | Unique, never reuse |
| B | date | DD/MM/YYYY | The app defaults this to the upcoming Saturday for new "regular" rows |
| C | type | "regular" / "special" | |
| D | name | Text | Free text. The app defaults this to "Lesson" for new "regular" rows, but it's editable like any other row. For "special" rows, the user types a name (e.g. "Mountain Retreat 2024"). |
| E | notes | Text | Free text — location, time, schedule description, etc. |
| F | status | "active" / "completed" / "archived" | |

---

### `followups`

One row per logged contact with a member. Rows are append-only — the app never edits or deletes them; corrections are made directly in the sheet.

| Column | Header | Format | Notes |
|---|---|---|---|
| A | id | UUID | |
| B | member_id | Matches `members.id` | |
| C | date | DD/MM/YYYY | Date of the contact. Defaults to today; never in the future |
| D | type | "call" / "message" / "in person" | Unknown values are read as "call" |
| E | outcome | "coming" / "not coming" / "no answer" / "other" | Unknown values are read as "other" |
| F | notes | Text | Optional |
| G | admin_id | Matches `admins.id` | The admin who logged the contact |
| H | timestamp | ISO timestamp | When the row was logged |

---

## Creating the Sheet by Hand

Instead of using the template in [`setup/`](../setup/sanctuary-template.xlsx):

1. Create a new Google Sheet.
2. Add one tab for each of the six tabs above (`admins`, `members`, `assignments`,
   `attendance`, `sessions`, `followups`). Tab names must match exactly. Delete the
   default `Sheet1`.
3. In row 1 of each tab, type that tab's **Header** values, one per column, starting at
   column A and following the column order in its table.
4. Leave everything below row 1 empty. The app fills in the data.

Tip: paste a comma-separated line into A1, then use **Data → Split text to columns**.

---

## Column Rules

- Never delete columns — only add new ones to the right
- Never rename headers — the app reads by column letter, not name
- Row 1 is always the header row — do not use it for data
- IDs are permanent — never reassign an ID to a different record

---

## Backup

Download a copy periodically:
`File → Download → Microsoft Excel (.xlsx)`

Store in the same Google Drive folder as the live sheet.
