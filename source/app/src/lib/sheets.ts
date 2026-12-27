// Sheets API client — reads and appends rows.
// All reads go through batchGet for a single round-trip.
// Auth token is the Google OAuth access token stored after sign-in.
// Firebase ID tokens are NOT accepted by the Sheets API — we need the
// Google credential that was returned by GoogleAuthProvider at sign-in time.

import { GoogleAuthProvider } from "firebase/auth";
import { auth } from "@/lib/firebase";

const SHEET_ID = import.meta.env.VITE_SHEET_ID as string;
const BASE = "https://sheets.googleapis.com/v4/spreadsheets";

// Google access tokens are valid for ~1h; cache for 55min to stay safely inside that.
const TOKEN_TTL_MS = 55 * 60 * 1000;
const TOKEN_STORAGE_KEY = "sanctuary.googleAccessToken";

interface StoredToken {
  token: string;
  expiresAt: number;
}

// Thrown when the Sheets token has expired. There's no silent way to mint
// a new one — Google access tokens can only be (re)issued via a user
// gesture (signInWithPopup), so callers should sign the user out and send
// them back to /login rather than retry automatically.
export class SheetsAuthExpiredError extends Error {
  constructor() {
    super("Google session expired — please sign in again.");
  }
}

export function setGoogleAccessToken(token: string) {
  const stored: StoredToken = { token, expiresAt: Date.now() + TOKEN_TTL_MS };
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(stored));
}

export function getGoogleAccessTokenFromResult(result: Parameters<typeof GoogleAuthProvider.credentialFromResult>[0]) {
  const credential = GoogleAuthProvider.credentialFromResult(result);
  return credential?.accessToken ?? null;
}

function readStoredToken(): string | null {
  const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (!raw) return null;
  const stored: StoredToken = JSON.parse(raw);
  if (Date.now() >= stored.expiresAt) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return null;
  }
  return stored.token;
}

async function token(): Promise<string> {
  if (!auth.currentUser) throw new Error("Not authenticated");
  const cached = readStoredToken();
  if (!cached) throw new SheetsAuthExpiredError();
  return cached;
}

async function fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const t = await token();
  const res = await fetch(url, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${t}` },
  });

  if (res.status === 401) {
    // Google rejected the cached token outright — treat same as expiry.
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    throw new SheetsAuthExpiredError();
  }

  return res;
}

export type AccessCheckResult =
  | { status: "ok" }
  | { status: "forbidden" }
  | { status: "unauthenticated" }
  | { status: "network-error" };

// Lightweight call used right after login (and on every app open) to confirm
// the signed-in user is actually shared on the sheet, before loading any data.
export async function checkAccess(): Promise<AccessCheckResult> {
  try {
    const res = await fetchWithAuth(`${BASE}/${SHEET_ID}?fields=spreadsheetId`);
    if (res.ok) return { status: "ok" };
    if (res.status === 403) return { status: "forbidden" };
    return { status: "network-error" };
  } catch (err) {
    if (err instanceof SheetsAuthExpiredError) return { status: "unauthenticated" };
    return { status: "network-error" };
  }
}

async function get(ranges: string[]): Promise<string[][][]> {
  const params = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
  const res = await fetchWithAuth(
    `${BASE}/${SHEET_ID}/values:batchGet?${params}&valueRenderOption=UNFORMATTED_VALUE`
  );
  if (!res.ok) throw new Error(`Sheets read failed: ${res.status}`);
  const json = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (json.valueRanges as any[]).map((vr) => vr.values ?? []);
}

// RAW (not USER_ENTERED) — USER_ENTERED parses date-shaped strings like
// "04/07/2026" the way a human typing into the cell would, silently
// converting them into Sheets' internal date serial number (e.g. 46119)
// instead of keeping the literal DD/MM/YYYY text this app stores and reads.
export async function appendRow(tab: string, row: (string | boolean | number)[]): Promise<void> {
  const res = await fetchWithAuth(
    `${BASE}/${SHEET_ID}/values/${encodeURIComponent(tab)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ values: [row] }),
    }
  );
  if (!res.ok) throw new Error(`Sheets append failed: ${res.status}`);
}

export async function updateRow(range: string, row: (string | boolean | number)[]): Promise<void> {
  const res = await fetchWithAuth(
    `${BASE}/${SHEET_ID}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ values: [row] }),
    }
  );
  if (!res.ok) throw new Error(`Sheets update failed: ${res.status}`);
}

// Appends several rows in one call. Returns the 1-based sheet row number of
// the first appended row, parsed from the response's `updatedRange`
// (e.g. "assignments!A12:F14" → 12), so callers can address them later.
export async function appendRows(tab: string, rows: (string | boolean | number)[][]): Promise<number> {
  const res = await fetchWithAuth(
    `${BASE}/${SHEET_ID}/values/${encodeURIComponent(tab)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ values: rows }),
    }
  );
  if (!res.ok) throw new Error(`Sheets append failed: ${res.status}`);
  const json = await res.json();
  const match = /![A-Z]+(\d+)/.exec(String(json.updates?.updatedRange ?? ""));
  if (!match) throw new Error("Sheets append returned no range");
  return Number(match[1]);
}

// Writes several ranges in one call — each entry is a single-row range.
export async function batchUpdateRows(data: { range: string; row: (string | boolean | number)[] }[]): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/${SHEET_ID}/values:batchUpdate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      valueInputOption: "RAW",
      data: data.map((d) => ({ range: d.range, values: [d.row] })),
    }),
  });
  if (!res.ok) throw new Error(`Sheets batch update failed: ${res.status}`);
}

export class SheetRowNotFoundError extends Error {
  constructor(tab: string, id: string) {
    super(`${tab} row with id ${id} not found`);
  }
}

// Looks up a row's 0-based data-row index by id, reading column A fresh.
// Always use this to address an existing row: in-memory array positions drift
// from the sheet when loadAll() skips blank rows, or when another admin
// deletes or inserts a row after our last sync.
export async function findRowIndexById(tab: string, id: string): Promise<number> {
  const [idRows] = await get([`${tab}!A2:A`]);
  const index = idRows.findIndex((r) => String(r[0] ?? "") === id);
  if (index === -1) throw new SheetRowNotFoundError(tab, id);
  return index;
}

// Permanently removes the row with this id; rows below it shift up.
export async function deleteRowById(tab: string, id: string): Promise<void> {
  // Row deletion addresses tabs by numeric id rather than by name.
  const metaRes = await fetchWithAuth(`${BASE}/${SHEET_ID}?fields=sheets.properties(sheetId,title)`);
  if (!metaRes.ok) throw new Error(`Sheets read failed: ${metaRes.status}`);
  const meta: { sheets: { properties: { sheetId: number; title: string } }[] } = await metaRes.json();
  const sheet = meta.sheets.find((s) => s.properties.title === tab);
  if (!sheet) throw new Error(`Sheet tab ${tab} not found`);

  // Looked up last, so the row has the least time to move before the delete.
  const startIndex = (await findRowIndexById(tab, id)) + 1; // 0-based, +1 for header row
  const res = await fetchWithAuth(`${BASE}/${SHEET_ID}:batchUpdate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      requests: [
        {
          deleteDimension: {
            range: { sheetId: sheet.properties.sheetId, dimension: "ROWS", startIndex, endIndex: startIndex + 1 },
          },
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Sheets delete failed: ${res.status}`);
}

// --- Row parsers (row 0 is header, skip it) ---

export interface Member {
  id: string;
  full_name: string;
  date_of_birth: string;
  gender: string;
  phone: string;
  parent_phone: string;
  group: string;
  active: boolean;
  notes: string;
  email: string;
  address: string;
  whatsapp: string;
  instagram: string;
  tiktok: string;
  photo_url: string;
  registered_date: string;
  last_updated: string;
}

// Directory of admins who have logged in at least once — not access control
// (that still comes from sheet sharing). Keyed by Firebase Auth UID.
export interface Admin {
  id: string;
  email: string;
  name: string;
  photo_url: string;
  first_seen: string;
  last_seen: string;
}

// Assignment history — `to` empty means this is the member's current assignment.
// `row` is the 1-based sheet row, kept so closing a row can address it directly.
export interface Assignment {
  id: string;
  member_id: string;
  admin_id: string;
  assigned_by: string;
  from: string;
  to: string;
  row: number;
}

export interface AttendanceRecord {
  date: string;
  member_id: string;
  present: boolean;
  recorded_by: string;
  recorded_at: string;
}

export type FollowupType = "call" | "message" | "in person";
export type FollowupOutcome = "coming" | "not coming" | "no answer" | "other";

export interface FollowupRecord {
  id: string;
  member_id: string;
  date: string;
  type: FollowupType;
  outcome: FollowupOutcome;
  notes: string;
  admin_id: string;
  timestamp: string;
}

export type SessionType = "regular" | "special";
export type SessionStatus = "active" | "completed" | "archived";

export interface SessionRecord {
  id: string;
  date: string;
  type: SessionType;
  name: string;
  notes: string;
  status: SessionStatus;
}

export interface SheetData {
  admins: Admin[];
  members: Member[];
  assignments: Assignment[];
  attendance: AttendanceRecord[];
  followup: FollowupRecord[];
  sessions: SessionRecord[];
}

const FOLLOWUP_TYPES: FollowupType[] = ["call", "message", "in person"];
const FOLLOWUP_OUTCOMES: FollowupOutcome[] = ["coming", "not coming", "no answer", "other"];

export async function loadAll(): Promise<SheetData> {
  const [adminRows, memberRows, assignmentRows, attendanceRows, followupRows, sessionRows] = await get([
    "admins!A2:F",
    "members!A2:Q",
    "assignments!A2:F",
    "attendance!A2:E",
    "followups!A2:H",
    "sessions!A2:F",
  ]);

  // Keep the first row per id — two tabs logging in at the same moment can
  // each append a row for a brand-new admin.
  const admins: Admin[] = adminRows
    .filter((r) => r[0])
    .map((r) => ({
      id: String(r[0] ?? ""),
      email: String(r[1] ?? ""),
      name: String(r[2] ?? ""),
      photo_url: String(r[3] ?? ""),
      first_seen: String(r[4] ?? ""),
      last_seen: String(r[5] ?? ""),
    }))
    .filter((a, i, all) => all.findIndex((b) => b.id === a.id) === i);

  // Row number is captured before filtering so blank rows don't shift it.
  const assignments: Assignment[] = assignmentRows
    .map((r, i) => ({
      id: String(r[0] ?? ""),
      member_id: String(r[1] ?? ""),
      admin_id: String(r[2] ?? ""),
      assigned_by: String(r[3] ?? ""),
      from: String(r[4] ?? ""),
      to: String(r[5] ?? ""),
      row: i + 2, // +1 for 1-based, +1 for header row
    }))
    .filter((a) => a.id);

  const members: Member[] = memberRows
    .filter((r) => r[0])
    .map((r) => ({
      id: String(r[0] ?? ""),
      full_name: String(r[1] ?? ""),
      date_of_birth: String(r[2] ?? ""),
      gender: String(r[3] ?? ""),
      phone: String(r[4] ?? ""),
      parent_phone: String(r[5] ?? ""),
      group: String(r[6] ?? ""),
      active: String(r[7]).toUpperCase() === "TRUE",
      notes: String(r[8] ?? ""),
      email: String(r[9] ?? ""),
      address: String(r[10] ?? ""),
      whatsapp: String(r[11] ?? ""),
      instagram: String(r[12] ?? ""),
      tiktok: String(r[13] ?? ""),
      photo_url: String(r[14] ?? ""),
      registered_date: String(r[15] ?? ""),
      last_updated: String(r[16] ?? ""),
    }));

  const attendance: AttendanceRecord[] = attendanceRows
    .filter((r) => r[0])
    .map((r) => ({
      date: String(r[0] ?? ""),
      member_id: String(r[1] ?? ""),
      present: String(r[2]).toUpperCase() === "TRUE",
      recorded_by: String(r[3] ?? ""),
      recorded_at: String(r[4] ?? ""),
    }));

  const followup: FollowupRecord[] = followupRows
    .filter((r) => r[0])
    .map((r) => ({
      id: String(r[0] ?? ""),
      member_id: String(r[1] ?? ""),
      date: String(r[2] ?? ""),
      type: (FOLLOWUP_TYPES.includes(String(r[3] ?? "").toLowerCase() as FollowupType)
        ? String(r[3]).toLowerCase()
        : "call") as FollowupType,
      outcome: (FOLLOWUP_OUTCOMES.includes(String(r[4] ?? "").toLowerCase() as FollowupOutcome)
        ? String(r[4]).toLowerCase()
        : "other") as FollowupOutcome,
      notes: String(r[5] ?? ""),
      admin_id: String(r[6] ?? ""),
      timestamp: String(r[7] ?? ""),
    }));

  const sessions: SessionRecord[] = sessionRows
    .filter((r) => r[0])
    .map((r) => ({
      id: String(r[0] ?? ""),
      date: String(r[1] ?? ""),
      type: (String(r[2] ?? "").toLowerCase() === "special" ? "special" : "regular") as SessionType,
      name: String(r[3] ?? ""),
      notes: String(r[4] ?? ""),
      status: (["active", "completed", "archived"].includes(String(r[5] ?? "").toLowerCase())
        ? String(r[5]).toLowerCase()
        : "active") as SessionStatus,
    }));

  return { admins, members, assignments, attendance, followup, sessions };
}

// Records the signed-in user in the `admins` directory, keyed by Firebase UID.
// Reads column A fresh (rather than relying on loadAll) because this runs
// right after the access check, before the first sync has necessarily finished.
// Returns the row as written so the caller can patch local state.
export async function upsertAdmin(user: { uid: string; email: string | null; displayName: string | null; photoURL: string | null }): Promise<Admin> {
  const [rows] = await get(["admins!A2:E"]);
  const index = rows.findIndex((r) => String(r[0] ?? "") === user.uid);
  const now = new Date().toISOString();

  const admin: Admin = {
    id: user.uid,
    email: user.email ?? "",
    name: user.displayName ?? user.email ?? "",
    photo_url: user.photoURL ?? "",
    first_seen: index === -1 ? now : String(rows[index][4] ?? "") || now,
    last_seen: now,
  };

  if (index === -1) {
    await appendRow("admins", [admin.id, admin.email, admin.name, admin.photo_url, admin.first_seen, admin.last_seen]);
  } else {
    const sheetRow = index + 2; // +1 for 1-based, +1 for header row
    await updateRow(`admins!B${sheetRow}:F${sheetRow}`, [admin.email, admin.name, admin.photo_url, admin.first_seen, admin.last_seen]);
  }

  return admin;
}
