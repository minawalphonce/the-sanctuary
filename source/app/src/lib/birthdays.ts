// Birthday periods and matching — used by the Members filter and the dashboard.

import type { Member } from "@/lib/sheets";
import i18n from "@/i18n";
import { parseDdMmYyyy } from "@/lib/member";
import { regularSessionWeekday } from "@/lib/sessions";

export type BirthdayPeriod = "week" | "month" | "custom";

// `from` / `to` are yyyy-mm-dd (the <input type="date"> format), used by "custom" only.
export interface BirthdayFilter {
    period: BirthdayPeriod | null;
    from: string;
    to: string;
}

export interface DateRange {
    from: Date;
    to: Date;
}

export interface MemberBirthday {
    member: Member;
    date: Date; // the birthday's occurrence within the range
    age: number; // age reached on that date
}

export function toIsoDate(d: Date): string {
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${mm}-${dd}`;
}

function fromIsoDate(iso: string): Date | null {
    const [y, m, d] = iso.split("-").map(Number);
    return y && m && d ? new Date(y, m - 1, d) : null;
}

// From the latest regular session day (today, if it is one) through the next,
// both included — e.g. Saturday to Saturday, 8 days.
export function currentWeekRange(today: Date = new Date()): DateRange {
    const daysSinceStart = (today.getDay() - regularSessionWeekday() + 7) % 7;
    const [y, m, start] = [today.getFullYear(), today.getMonth(), today.getDate() - daysSinceStart];
    return { from: new Date(y, m, start), to: new Date(y, m, start + 7) };
}

// Null when no period is chosen, or a custom range is missing a date.
export function birthdayRange(filter: BirthdayFilter, today: Date = new Date()): DateRange | null {
    switch (filter.period) {
        case "week":
            return currentWeekRange(today);
        case "month":
            return {
                from: new Date(today.getFullYear(), today.getMonth(), 1),
                to: new Date(today.getFullYear(), today.getMonth() + 1, 0),
            };
        case "custom": {
            const from = fromIsoDate(filter.from);
            const to = fromIsoDate(filter.to);
            if (!from || !to) return null;
            return from <= to ? { from, to } : { from: to, to: from };
        }
        default:
            return null;
    }
}

// First occurrence of the birthday in the range, which may cross New Year.
// 29 February counts as 28 February in non-leap years.
function birthdayInRange(dob: { day: number; month: number }, { from, to }: DateRange): Date | null {
    for (let year = from.getFullYear(); year <= to.getFullYear(); year++) {
        const lastDay = new Date(year, dob.month, 0).getDate();
        const date = new Date(year, dob.month - 1, Math.min(dob.day, lastDay));
        if (date >= from && date <= to) return date;
    }
    return null;
}

// Members with a birthday in the range, by date then name.
export function birthdaysInRange(members: Member[], range: DateRange): MemberBirthday[] {
    return members
        .flatMap((member) => {
            const dob = parseDdMmYyyy(member.date_of_birth);
            const date = dob && birthdayInRange(dob, range);
            return date ? [{ member, date, age: date.getFullYear() - dob.year }] : [];
        })
        .sort((a, b) => a.date.getTime() - b.date.getTime() || a.member.full_name.localeCompare(b.member.full_name));
}

// "turns 14", or null when the stored birth year can't give a sensible age.
export function turnsAge(age: number): string | null {
    return age > 0 ? i18n.t("shared.memberCaption.turns", { age }) : null;
}
