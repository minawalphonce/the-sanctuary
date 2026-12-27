import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { X, IdCard, Contact, Share2, ShieldAlert, Save, Camera, User, Check, ChevronDown, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { formatDate } from "@/i18n/format";
import { uploadMemberPhoto } from "@/lib/firebase";
import { useDataStore } from "@/store/data";
import type { Member } from "@/lib/sheets";
import { cn } from "@/lib/utils";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command";

function isoToDdMmYyyy(iso: string): string {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
}

function ddMmYyyyToIso(value: string): string {
    if (!value) return "";
    const [d, m, y] = value.split("/");
    if (!d || !m || !y) return "";
    return `${y}-${m}-${d}`;
}

const inputClass =
    "w-full rounded-ras-lg border border-ras-outline-variant bg-ras-surface-container-low p-3 text-ras-body-md text-ras-on-surface outline-none transition-colors focus:border-ras-secondary focus:ring-1 focus:ring-ras-secondary";

const labelClass = "px-1 text-ras-label-caps text-ras-on-surface-variant";

const errorInputClass = "border-ras-error focus:border-ras-error focus:ring-ras-error";

// Accepts digits with optional leading +, spaces, dashes, parens; requires at least 7 digits.
const PHONE_PATTERN = /^\+?[0-9\s\-()]{7,20}$/;

function isValidPhone(value: string): boolean {
    const digitCount = value.replace(/\D/g, "").length;
    return PHONE_PATTERN.test(value) && digitCount >= 7;
}

interface FormErrors {
    fullName?: string;
    phone?: string;
    whatsapp?: string;
    gender?: string;
}

function ClassCombobox({
    value,
    onChange,
    classes,
}: {
    value: string;
    onChange: (value: string) => void;
    classes: string[];
}) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState("");
    const { t } = useTranslation(undefined, { keyPrefix: "members.addEdit" });

    const trimmedSearch = search.trim();
    const exactMatch = classes.some((c) => c.toLowerCase() === trimmedSearch.toLowerCase());
    const showCreateOption = trimmedSearch.length > 0 && !exactMatch;

    const select = (next: string) => {
        onChange(next);
        setSearch("");
        setOpen(false);
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    className={cn(inputClass, "flex items-center justify-between text-start")}
                >
                    <span className={value ? "" : "text-ras-on-surface-variant"}>
                        {value || t("class.select")}
                    </span>
                    <ChevronDown className="size-4 shrink-0 text-ras-on-surface-variant" />
                </button>
            </PopoverTrigger>
            <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                <Command shouldFilter={false}>
                    <CommandInput
                        value={search}
                        onValueChange={setSearch}
                        placeholder={t("class.searchPlaceholder")}
                    />
                    <CommandList>
                        <CommandGroup>
                            {classes
                                .filter((c) => c.toLowerCase().includes(trimmedSearch.toLowerCase()))
                                .map((c) => (
                                    <CommandItem key={c} value={c} onSelect={() => select(c)}>
                                        <Check className={cn("size-4", c === value ? "opacity-100" : "opacity-0")} />
                                        {c}
                                    </CommandItem>
                                ))}
                        </CommandGroup>
                        {showCreateOption && (
                            <CommandGroup>
                                <CommandItem value={`__create__${trimmedSearch}`} onSelect={() => select(trimmedSearch)}>
                                    <Plus className="size-4" />
                                    {t("class.add", { name: trimmedSearch })}
                                </CommandItem>
                            </CommandGroup>
                        )}
                        {classes.length === 0 && !showCreateOption && (
                            <CommandEmpty>{t("class.empty")}</CommandEmpty>
                        )}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}

export default function MemberAddEdit() {
    const navigate = useNavigate();
    const { t } = useTranslation(undefined, { keyPrefix: "members.addEdit" });
    const { id } = useParams<{ id: string }>();
    const isEdit = Boolean(id);
    const members = useDataStore((s) => s.members);
    const appendMember = useDataStore((s) => s.appendMember);
    const updateMember = useDataStore((s) => s.updateMember);
    const deleteMember = useDataStore((s) => s.deleteMember);
    const existingMember = useMemo(() => members.find((m) => m.id === id), [members, id]);

    const allGroups = useMemo(
        () => Array.from(new Set(members.map((m) => m.group).filter(Boolean))).sort(),
        [members]
    );

    const [photoFile, setPhotoFile] = useState<File | null>(null);
    const [photoPreview, setPhotoPreview] = useState<string | null>(null);
    const [fullName, setFullName] = useState("");
    const [group, setGroup] = useState(allGroups[0] ?? "");
    const [dateOfBirth, setDateOfBirth] = useState("");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [address, setAddress] = useState("");
    const [whatsapp, setWhatsapp] = useState("");
    const [instagram, setInstagram] = useState("");
    const [tiktok, setTiktok] = useState("");
    const [parentPhone, setParentPhone] = useState("");
    const [gender, setGender] = useState("");
    const [notes, setNotes] = useState("");
    const [saving, setSaving] = useState(false);
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<FormErrors>({});

    // Sync form fields once the member loads from the store. Members arrive
    // asynchronously (initial store state is empty), so we can't seed
    // useState directly — instead track which member we last synced and
    // reset fields during render when it changes (the documented
    // "adjusting state during render" pattern, not an effect).
    const [syncedId, setSyncedId] = useState<string | undefined>(undefined);
    if (existingMember && syncedId !== existingMember.id) {
        setSyncedId(existingMember.id);
        setPhotoPreview(existingMember.photo_url || null);
        setFullName(existingMember.full_name);
        setGroup(existingMember.group);
        setDateOfBirth(ddMmYyyyToIso(existingMember.date_of_birth));
        setPhone(existingMember.phone);
        setEmail(existingMember.email);
        setAddress(existingMember.address);
        setWhatsapp(existingMember.whatsapp);
        setInstagram(existingMember.instagram);
        setTiktok(existingMember.tiktok);
        setParentPhone(existingMember.parent_phone);
        setGender(existingMember.gender);
        setNotes(existingMember.notes);
    }

    const close = () => navigate(isEdit ? `/members/${id}/overview` : "/members");

    const onPhotoSelected = (file: File | null) => {
        setPhotoFile(file);
        setPhotoPreview(file ? URL.createObjectURL(file) : null);
    };

    const validate = (): FormErrors => {
        const errors: FormErrors = {};
        if (!fullName.trim()) {
            errors.fullName = t("errors.fullName");
        }
        if (!phone.trim()) {
            errors.phone = t("errors.phoneRequired");
        } else if (!isValidPhone(phone.trim())) {
            errors.phone = t("errors.phoneInvalid");
        }
        if (!whatsapp.trim()) {
            errors.whatsapp = t("errors.whatsappRequired");
        } else if (!isValidPhone(whatsapp.trim())) {
            errors.whatsapp = t("errors.whatsappInvalid");
        }
        if (!gender) {
            errors.gender = t("errors.gender");
        }
        return errors;
    };

    const onSave = async () => {
        const errors = validate();
        setFieldErrors(errors);
        if (Object.keys(errors).length > 0) {
            setError(t("errors.fixFields"));
            return;
        }
        setError(null);
        setSaving(true);
        try {
            const memberId = isEdit && id ? id : crypto.randomUUID();
            const photoUrl = photoFile
                ? await uploadMemberPhoto(memberId, photoFile)
                : existingMember?.photo_url ?? "";
            const member: Member = {
                id: memberId,
                full_name: fullName.trim(),
                date_of_birth: isoToDdMmYyyy(dateOfBirth),
                phone,
                parent_phone: parentPhone,
                group,
                active: existingMember?.active ?? true,
                notes,
                email,
                address,
                whatsapp,
                instagram,
                tiktok,
                photo_url: photoUrl,
                gender,
                registered_date: existingMember?.registered_date ?? "",
                last_updated: existingMember?.last_updated ?? "",
            };
            if (isEdit) {
                await updateMember(memberId, member);
            } else {
                await appendMember(member);
            }
            toast.success(t("toast.saved"), {
                description: t(isEdit ? "toast.updatedDescription" : "toast.addedDescription", {
                    name: fullName.trim() || t("toast.memberFallback"),
                }),
            });
            navigate(isEdit ? `/members/${memberId}/overview` : "/members");
        } catch {
            toast.error(t("toast.error"), {
                description: t("toast.errorDescription"),
            });
        } finally {
            setSaving(false);
        }
    };

    const onDelete = async () => {
        if (!existingMember) return;
        const { id: memberId, full_name: name } = existingMember;
        setDeleting(true);
        try {
            await deleteMember(memberId);
            toast.success(t("delete.toast.deleted"), {
                description: t("delete.toast.deletedDescription", { name }),
            });
            navigate("/members", { replace: true });
        } catch {
            toast.error(t("delete.toast.error"), {
                description: t("toast.errorDescription"),
            });
        } finally {
            setDeleting(false);
        }
    };

    return (
        <div className="flex h-full flex-col bg-ras-surface">
            {/* Header */}
            <header className="sticky top-0 z-50 flex min-h-16 w-full shrink-0 items-center justify-between border-b border-ras-outline-variant bg-ras-surface px-ras-edge pt-[env(safe-area-inset-top)]">
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={close}
                        aria-label={t("closeAria")}
                        className="flex size-10 items-center justify-center rounded-full transition-colors hover:bg-ras-surface-container-high active:opacity-80"
                    >
                        <X className="size-5 text-ras-primary" />
                    </button>
                    <h1 className="text-ras-headline-md font-extrabold text-ras-primary">
                        {isEdit ? t("titleEdit") : t("titleAdd")}
                    </h1>
                </div>
                <span className="rounded-full bg-ras-surface-container-high px-3 py-1 text-ras-label-caps text-ras-on-surface-variant">
                    {isEdit ? t("badgeEdit") : t("badgeNew")}
                </span>
            </header>

            <main className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-ras-edge pb-32 pt-ras-section">
                {/* Photo */}
                <section className="mb-10 flex flex-col items-center">
                    <div className="relative">
                        <div className="flex size-32 items-center justify-center overflow-hidden rounded-full border-4 border-ras-surface-container-highest bg-ras-surface-container-low">
                            {photoPreview ? (
                                <img src={photoPreview} alt="" className="size-full object-cover" />
                            ) : (
                                <User className="size-12 text-ras-outline" />
                            )}
                        </div>
                        <label className="absolute bottom-0 end-0 flex size-10 cursor-pointer items-center justify-center rounded-full border-2 border-ras-surface bg-ras-primary text-ras-on-primary shadow-lg transition-transform active:scale-95">
                            <Camera className="size-5" />
                            <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => onPhotoSelected(e.target.files?.[0] ?? null)}
                            />
                        </label>
                    </div>
                    <p className="mt-4 text-ras-label-caps text-ras-on-surface-variant">{t("uploadPhoto")}</p>
                </section>

                <div className="space-y-8">
                    {/* Identity Details */}
                    <div className="space-y-4">
                        <h3 className="flex items-center gap-2 border-b border-ras-outline-variant pb-2 text-ras-title-sm text-ras-secondary">
                            <IdCard className="size-4.5" />
                            {t("identity.title")}
                        </h3>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <div className="flex flex-col gap-1">
                                <label className={labelClass}>{t("identity.fullName")}</label>
                                <input
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                    placeholder={t("identity.fullNamePlaceholder")}
                                    dir="auto"
                                    className={cn(inputClass, fieldErrors.fullName && errorInputClass)}
                                    type="text"
                                />
                                {fieldErrors.fullName && (
                                    <p className="px-1 text-ras-label-caps text-ras-error">{fieldErrors.fullName}</p>
                                )}
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className={labelClass}>{t("identity.class")}</label>
                                <ClassCombobox value={group} onChange={setGroup} classes={allGroups} />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className={labelClass}>{t("identity.birthday")}</label>
                                <input
                                    value={dateOfBirth}
                                    onChange={(e) => setDateOfBirth(e.target.value)}
                                    className={inputClass}
                                    type="date"
                                />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className={labelClass}>{t("identity.gender")}</label>
                                <select
                                    value={gender}
                                    onChange={(e) => setGender(e.target.value)}
                                    className={cn(inputClass, fieldErrors.gender && errorInputClass)}
                                >
                                    <option value="" disabled>
                                        {t("identity.genderPlaceholder")}
                                    </option>
                                    <option value="Male">{t("identity.male")}</option>
                                    <option value="Female">{t("identity.female")}</option>
                                </select>
                                {fieldErrors.gender && (
                                    <p className="px-1 text-ras-label-caps text-ras-error">{fieldErrors.gender}</p>
                                )}
                            </div>
                            {isEdit && (
                                <>
                                    <div className="flex flex-col gap-1">
                                        <label className={labelClass}>{t("identity.registeredDate")}</label>
                                        <p className={cn(inputClass, "bg-ras-surface-container-high text-ras-on-surface-variant")}>
                                            {existingMember?.registered_date
                                                ? formatDate(existingMember.registered_date, { dateStyle: "medium", timeStyle: "short" })
                                                : "—"}
                                        </p>
                                    </div>
                                    <div className="flex flex-col gap-1">
                                        <label className={labelClass}>{t("identity.lastUpdated")}</label>
                                        <p className={cn(inputClass, "bg-ras-surface-container-high text-ras-on-surface-variant")}>
                                            {existingMember?.last_updated
                                                ? formatDate(existingMember.last_updated, { dateStyle: "medium", timeStyle: "short" })
                                                : "—"}
                                        </p>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Communication */}
                    <div className="space-y-4">
                        <h3 className="flex items-center gap-2 border-b border-ras-outline-variant pb-2 text-ras-title-sm text-ras-secondary">
                            <Contact className="size-4.5" />
                            {t("communication.title")}
                        </h3>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <div className="flex flex-col gap-1">
                                <label className={labelClass}>{t("communication.mobile")}</label>
                                <input
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                    placeholder="+1 (555) 000-0000"
                                    className={cn(inputClass, fieldErrors.phone && errorInputClass)}
                                    type="tel"
                                    dir="ltr"
                                />
                                {fieldErrors.phone && (
                                    <p className="px-1 text-ras-label-caps text-ras-error">{fieldErrors.phone}</p>
                                )}
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className={labelClass}>{t("communication.email")}</label>
                                <input
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="name@example.com"
                                    className={inputClass}
                                    type="email"
                                    dir="ltr"
                                />
                            </div>
                        </div>
                        <div className="flex flex-col gap-1">
                            <label className={labelClass}>{t("communication.address")}</label>
                            <textarea
                                value={address}
                                onChange={(e) => setAddress(e.target.value)}
                                placeholder={t("communication.addressPlaceholder")}
                                dir="auto"
                                rows={2}
                                className={inputClass}
                            />
                        </div>
                        <div className="flex flex-col gap-1">
                            <label className={labelClass}>{t("communication.notes")}</label>
                            <textarea
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder={t("communication.notesPlaceholder")}
                                dir="auto"
                                rows={2}
                                className={inputClass}
                            />
                        </div>
                    </div>

                    {/* Social Presence */}
                    <div className="space-y-4">
                        <h3 className="flex items-center gap-2 border-b border-ras-outline-variant pb-2 text-ras-title-sm text-ras-secondary">
                            <Share2 className="size-4.5" />
                            {t("social.title")}
                        </h3>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                            <div className="flex flex-col gap-1">
                                <label className={labelClass}>{t("social.whatsapp")}</label>
                                <input
                                    value={whatsapp}
                                    onChange={(e) => setWhatsapp(e.target.value)}
                                    placeholder="+1 (555) 000-0000"
                                    className={cn(inputClass, fieldErrors.whatsapp && errorInputClass)}
                                    type="tel"
                                    dir="ltr"
                                />
                                {fieldErrors.whatsapp && (
                                    <p className="px-1 text-ras-label-caps text-ras-error">{fieldErrors.whatsapp}</p>
                                )}
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className={labelClass}>{t("social.instagram")}</label>
                                <input
                                    value={instagram}
                                    onChange={(e) => setInstagram(e.target.value)}
                                    placeholder="@handle"
                                    className={inputClass}
                                    type="text"
                                />
                            </div>
                            <div className="flex flex-col gap-1">
                                <label className={labelClass}>{t("social.tiktok")}</label>
                                <input
                                    value={tiktok}
                                    onChange={(e) => setTiktok(e.target.value)}
                                    placeholder="@handle"
                                    className={inputClass}
                                    type="text"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Emergency Contact */}
                    <div className="space-y-4 rounded-ras-xl border border-ras-outline-variant bg-ras-surface-container p-6">
                        <h3 className="flex items-center gap-2 text-ras-title-sm text-ras-primary">
                            <ShieldAlert className="size-4.5" />
                            {t("emergency.title")}
                        </h3>
                        <div className="flex flex-col gap-1">
                            <label className={labelClass}>{t("emergency.number")}</label>
                            <input
                                value={parentPhone}
                                onChange={(e) => setParentPhone(e.target.value)}
                                placeholder="+1 (555) 000-0000"
                                className={cn(inputClass, "bg-ras-surface-container-lowest")}
                                type="tel"
                                dir="ltr"
                            />
                        </div>
                    </div>
                </div>

                {error && <p className="mt-6 text-ras-body-md text-ras-error">{error}</p>}

                {existingMember && (
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => setConfirmDeleteOpen(true)}
                        className="mt-8 flex w-full items-center justify-center gap-2 rounded-ras-xl border-2 border-ras-error py-3 text-ras-title-sm text-ras-error transition-all hover:bg-ras-error-container/20 active:scale-[0.98] disabled:opacity-60"
                    >
                        <Trash2 className="size-5" />
                        {t("delete.button")}
                    </button>
                )}
            </main>

            {/* Fixed Footer */}
            <div className="fixed bottom-0 start-0 z-50 flex w-full justify-center border-t border-ras-outline-variant bg-ras-surface-container-lowest p-4 shadow-[0px_-4px_20px_rgba(27,43,72,0.08)]">
                <button
                    type="button"
                    disabled={saving}
                    onClick={onSave}
                    className="flex w-full max-w-lg items-center justify-center gap-2 rounded-ras-full bg-ras-primary py-4 text-ras-title-sm text-ras-on-primary transition-all hover:bg-ras-primary-container hover:text-ras-on-primary-container active:scale-[0.98] disabled:opacity-60"
                >
                    <Save className="size-5" />
                    {saving ? t("saving") : isEdit ? t("saveChanges") : t("saveMember")}
                </button>
            </div>

            <Dialog open={confirmDeleteOpen} onOpenChange={(open) => !deleting && setConfirmDeleteOpen(open)}>
                <DialogContent showCloseButton={false} className="gap-ras-section rounded-ras-xl bg-ras-surface p-ras-section">
                    <DialogHeader>
                        <DialogTitle className="text-ras-headline-md text-ras-primary">
                            {t("delete.confirmTitle", { name: existingMember?.full_name })}
                        </DialogTitle>
                        <DialogDescription className="text-ras-body-md text-ras-on-surface-variant">
                            {t("delete.confirmDescription")}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="mx-0 mb-0 flex-row gap-3 border-none bg-transparent p-0">
                        <button
                            type="button"
                            disabled={deleting}
                            onClick={() => setConfirmDeleteOpen(false)}
                            className="h-12 flex-1 rounded-ras-xl border border-ras-outline-variant text-ras-body-md text-ras-on-surface transition-colors hover:bg-ras-surface-container-low disabled:opacity-60"
                        >
                            {t("delete.cancel")}
                        </button>
                        <button
                            type="button"
                            disabled={deleting}
                            onClick={onDelete}
                            className="h-12 flex-1 rounded-ras-xl bg-ras-error text-ras-title-sm text-ras-on-error transition-transform active:scale-95 disabled:opacity-60"
                        >
                            {deleting ? t("delete.deleting") : t("delete.confirm")}
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
