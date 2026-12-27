import { useTranslation } from "react-i18next";
import { Dumbbell, ArrowUpDown, Check, Ban, ArrowDownAZ, Cake } from "lucide-react";
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetFooter,
} from "@/components/ui/sheet";
import { useDirection } from "@/components/ui/direction";
import { FilterChip } from "@/components/FilterChip";
import { formatDateRange } from "@/i18n/format";
import { birthdayRange, toIsoDate, type BirthdayFilter, type BirthdayPeriod } from "@/lib/birthdays";
import { cn } from "@/lib/utils";

export type StatusFilter = "active" | "inactive";
export type SortOption = "name-az" | "recent";

export interface MemberFilters {
    groups: string[];
    status: StatusFilter;
    sort: SortOption;
    unassignedOnly: boolean;
    birthday: BirthdayFilter;
}

const BIRTHDAY_PERIODS: BirthdayPeriod[] = ["week", "month", "custom"];

const DEFAULT_MEMBER_FILTERS: MemberFilters = {
    groups: [],
    status: "active",
    sort: "name-az",
    unassignedOnly: false,
    birthday: { period: null, from: "", to: "" },
};

interface MemberFilterSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    allGroups: string[];
    filters: MemberFilters;
    onApply: (filters: MemberFilters) => void;
}

export function MemberFilterSheet({
    open,
    onOpenChange,
    allGroups,
    filters,
    onApply,
}: MemberFilterSheetProps) {
    const direction = useDirection();
    const { t } = useTranslation(undefined, { keyPrefix: "members.filterSheet" });
    const toggleGroup = (group: string) => {
        const groups = filters.groups.includes(group)
            ? filters.groups.filter((g) => g !== group)
            : [...filters.groups, group];
        onApply({ ...filters, groups });
    };

    const setStatus = (status: StatusFilter) => onApply({ ...filters, status });
    const setSort = (sort: SortOption) => onApply({ ...filters, sort });

    const birthday = filters.birthday;
    const birthdayDates = birthdayRange(birthday);
    const setBirthday = (next: Partial<BirthdayFilter>) =>
        onApply({ ...filters, birthday: { ...birthday, ...next } });

    // Tapping the selected period clears it. Custom starts at the next 30 days.
    const togglePeriod = (period: BirthdayPeriod) => {
        if (birthday.period === period) return setBirthday({ period: null });
        if (period !== "custom" || (birthday.from && birthday.to)) return setBirthday({ period });
        const today = new Date();
        const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);
        setBirthday({ period, from: toIsoDate(today), to: toIsoDate(end) });
    };

    const reset = () => onApply(DEFAULT_MEMBER_FILTERS);

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side={direction === "rtl" ? "left" : "right"}
                showCloseButton={false}
                className="w-[85%] max-w-[400px] gap-0 border-s border-ras-outline-variant bg-ras-surface p-0"
            >
                <SheetHeader className="h-16 flex-row items-center justify-between border-b border-ras-outline-variant px-ras-edge py-0">
                    <SheetTitle className="text-ras-headline-md font-extrabold text-ras-primary">
                        {t("title")}
                    </SheetTitle>
                </SheetHeader>

                <div className="flex-1 space-y-8 overflow-y-auto px-ras-edge py-ras-section">
                    {/* Birthdays */}
                    <section className="space-y-ras-stack">
                        <div className="mb-2 flex items-center gap-2">
                            <Cake className="size-5 text-ras-secondary" />
                            <h3 className="text-ras-label-caps text-ras-secondary">
                                {t("birthday.title")}
                            </h3>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {BIRTHDAY_PERIODS.map((period) => (
                                <FilterChip
                                    key={period}
                                    active={birthday.period === period}
                                    onClick={() => togglePeriod(period)}
                                >
                                    {t(`birthday.${period}`)}
                                </FilterChip>
                            ))}
                        </div>
                        {birthday.period === "custom" ? (
                            <div className="space-y-3">
                                {(["from", "to"] as const).map((field) => (
                                    <label key={field} className="block space-y-1">
                                        <span className="text-ras-caption text-ras-on-surface-variant">
                                            {t(`birthday.${field}`)}
                                        </span>
                                        <input
                                            type="date"
                                            value={birthday[field]}
                                            onChange={(e) => setBirthday({ [field]: e.target.value })}
                                            className="w-full rounded-ras-lg border border-ras-outline-variant bg-ras-surface-container-low p-3 text-ras-body-md text-ras-on-surface outline-none transition-colors focus:border-ras-secondary focus:ring-1 focus:ring-ras-secondary"
                                        />
                                    </label>
                                ))}
                            </div>
                        ) : (
                            birthdayDates && (
                                <p className="text-ras-caption text-ras-on-surface-variant">
                                    {formatDateRange(birthdayDates.from, birthdayDates.to)}
                                </p>
                            )
                        )}
                    </section>

                    {/* Class */}
                    <section className="space-y-ras-stack">
                        <div className="mb-2 flex items-center gap-2">
                            <Dumbbell className="size-5 text-ras-secondary" />
                            <h3 className="text-ras-label-caps text-ras-secondary">
                                {t("class")}
                            </h3>
                        </div>
                        <div className="space-y-3">
                            {allGroups.map((group) => {
                                const checked = filters.groups.includes(group);
                                return (
                                    <label
                                        key={group}
                                        className={cn(
                                            "flex items-center justify-between rounded-ras-xl border p-3 transition-colors cursor-pointer",
                                            checked
                                                ? "border-ras-primary bg-ras-primary/5"
                                                : "border-ras-outline-variant hover:bg-ras-surface-container-low"
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                "text-ras-body-md",
                                                checked
                                                    ? "font-semibold text-ras-primary"
                                                    : "text-ras-on-surface"
                                            )}
                                        >
                                            {group}
                                        </span>
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggleGroup(group)}
                                            className="size-5 rounded border-ras-outline text-ras-primary focus:ring-ras-primary focus:ring-offset-0"
                                        />
                                    </label>
                                );
                            })}
                        </div>
                    </section>

                    {/* Status */}
                    <section className="space-y-ras-stack">
                        <div className="mb-2 flex items-center gap-2">
                            <ArrowUpDown className="size-5 text-ras-secondary" />
                            <h3 className="text-ras-label-caps text-ras-secondary">
                                {t("status.title")}
                            </h3>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => setStatus("active")}
                                className={cn(
                                    "flex items-center justify-center gap-2 rounded-ras-xl py-3 text-ras-body-md transition-colors",
                                    filters.status === "active"
                                        ? "border-2 border-ras-primary bg-ras-primary text-ras-on-primary shadow-md"
                                        : "border border-ras-outline-variant bg-ras-surface-container-lowest text-ras-on-surface-variant hover:bg-ras-surface-container-low"
                                )}
                            >
                                <Check className="size-[18px]" />
                                {t("status.active")}
                            </button>
                            <button
                                type="button"
                                onClick={() => setStatus("inactive")}
                                className={cn(
                                    "flex items-center justify-center gap-2 rounded-ras-xl py-3 text-ras-body-md transition-colors",
                                    filters.status === "inactive"
                                        ? "border-2 border-ras-primary bg-ras-primary text-ras-on-primary shadow-md"
                                        : "border border-ras-outline-variant bg-ras-surface-container-lowest text-ras-on-surface-variant hover:bg-ras-surface-container-low"
                                )}
                            >
                                <Ban className="size-[18px]" />
                                {t("status.inactive")}
                            </button>
                        </div>
                    </section>

                    {/* Sort By */}
                    <section className="space-y-ras-stack">
                        <div className="mb-2 flex items-center gap-2">
                            <ArrowDownAZ className="size-5 text-ras-secondary" />
                            <h3 className="text-ras-label-caps text-ras-secondary">
                                {t("sortBy")}
                            </h3>
                        </div>
                        <div className="space-y-3">
                            {([
                                { value: "name-az", label: t("sort.nameAz") },
                            ] as { value: SortOption; label: string }[]).map(
                                ({ value, label }) => {
                                    const checked = filters.sort === value;
                                    return (
                                        <label
                                            key={value}
                                            className={cn(
                                                "flex items-center gap-3 rounded-ras-xl border p-3 transition-all cursor-pointer",
                                                checked
                                                    ? "border-ras-primary bg-ras-primary/5"
                                                    : "border-ras-outline-variant"
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    "flex size-4 items-center justify-center rounded-full border-2",
                                                    checked
                                                        ? "border-ras-primary"
                                                        : "border-ras-outline-variant"
                                                )}
                                            >
                                                {checked && (
                                                    <span className="size-2 rounded-full bg-ras-primary" />
                                                )}
                                            </span>
                                            <span
                                                className={cn(
                                                    "text-ras-body-md",
                                                    checked
                                                        ? "text-ras-primary"
                                                        : "text-ras-on-surface"
                                                )}
                                            >
                                                {label}
                                            </span>
                                            <input
                                                type="radio"
                                                name="sort"
                                                className="hidden"
                                                checked={checked}
                                                onChange={() => setSort(value)}
                                            />
                                        </label>
                                    );
                                }
                            )}
                        </div>
                    </section>
                </div>

                <SheetFooter className="space-y-3 border-t border-ras-outline-variant bg-ras-surface p-ras-edge">
                    <button
                        type="button"
                        onClick={() => onOpenChange(false)}
                        className="flex h-14 w-full items-center justify-center gap-2 rounded-ras-xl bg-ras-primary text-ras-title-sm text-ras-on-primary shadow-lg transition-all hover:opacity-90 active:scale-95"
                    >
                        {t("apply")}
                    </button>
                    <button type="button" onClick={reset} className="flex h-12 w-full items-center justify-center rounded-ras-xl border border-transparent text-ras-body-md text-ras-error transition-colors hover:bg-ras-error-container/20 active:border-ras-error/20">
                        {t("reset")}
                    </button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}
