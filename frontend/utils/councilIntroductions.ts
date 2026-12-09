import { formatPastCouncilActivitiesForEditing, parsePastCouncilActivitiesForStorage } from "./pastCouncil";

export type CouncilMemberFormData = {
  name: string;
  cohort: string;
  role: string;
  image_url: string;
  intro: string;
};

export type FixedCouncilMemberProfile = {
  name: string;
  subtitle: string;
  imageUrl: string;
};

export type CouncilIntroductionContent = {
  representativeImages: string[];
  introText: string;
};

export function councilIntroductionContent({
  photoUrls,
  bannerImageUrl,
  intro,
}: {
  photoUrls: string[];
  bannerImageUrl?: string;
  intro?: string;
}): CouncilIntroductionContent {
  const gallery = photoUrls.map((url) => url.trim()).filter(Boolean);
  const banner = bannerImageUrl?.trim();
  const representativeImages = gallery.length > 0 ? gallery : banner ? [banner] : [];
  return {
    representativeImages,
    introText: intro?.trim() ?? "",
  };
}

export function fixedCouncilMemberProfile(
  member: CouncilMemberFormData,
  fallbackCohort = "",
): FixedCouncilMemberProfile {
  return {
    name: member.name.trim(),
    subtitle: [member.cohort.trim() || fallbackCohort.trim(), member.role.trim()].filter(Boolean).join(" "),
    imageUrl: member.image_url.trim(),
  };
}

export function councilListSummary(
  manualSummary: string | undefined,
  members: readonly { name: string; role: string }[],
  fallbackName: string,
): { caption?: string; name: string } {
  const summary = manualSummary?.trim();
  if (summary) return { name: summary };

  const [first] = members;
  if (!first) return { name: fallbackName };

  return {
    caption: first.role || "임원진",
    name: `${first.name || fallbackName}${members.length > 1 ? ` 외 ${members.length - 1}명` : ""}`,
  };
}

export type CurrentCouncilFormData = {
  title: string;
  greeting: string;
  intro: string;
  list_summary?: string;
  banner_image_url: string;
  photo_urls?: string[];
  members: CouncilMemberFormData[];
  readonly source?: Record<string, unknown>;
};

export type CurrentCouncilScreenState =
  | { kind: "detail"; council: CurrentCouncilFormData }
  | { kind: "empty" };

export type CohortLeaderFormData = {
  cohort: string;
  greeting: string;
  intro: string;
  list_summary?: string;
  banner_image_url: string;
  photo_urls?: string[];
  members: CouncilMemberFormData[];
  readonly source?: Record<string, unknown>;
};

export type PastCouncilFormData = {
  cohort: string;
  title?: string;
  greeting: string;
  intro: string;
  list_summary?: string;
  banner_image_url: string;
  photo_urls?: string[];
  activities: unknown[];
  members: CouncilMemberFormData[];
  readonly source?: Record<string, unknown>;
};


function photoUrlsFromValue(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((url) => {
    if (typeof url !== "string") return [];
    const normalized = url.trim();
    if (!normalized || seen.has(normalized)) return [];
    seen.add(normalized);
    return [normalized];
  });
}

export function councilGalleryFields({
  photoUrls,
  attachmentUrls,
  bannerImageUrl,
}: {
  photoUrls?: unknown;
  attachmentUrls?: unknown;
  bannerImageUrl?: unknown;
}) {
  const photos = photoUrlsFromValue(photoUrls);
  const legacyAttachments = photoUrlsFromValue(attachmentUrls);
  const banner = typeof bannerImageUrl === "string" ? bannerImageUrl.trim() : "";
  const gallery = photos.length > 0
    ? photos
    : legacyAttachments.length > 0
      ? legacyAttachments
      : banner
        ? [banner]
        : [];

  return {
    photo_urls: gallery,
    attachment_urls: [...gallery],
    banner_image_url: gallery[0] ?? "",
  };
}

type CouncilIntroductionCard = CurrentCouncilFormData | CohortLeaderFormData | PastCouncilFormData;
type CouncilIntroductionEntry<Card> = { raw: Record<string, unknown>; form: Card };

function withCouncilIntroductionEdits(card: CouncilIntroductionCard, source: Record<string, unknown>) {
  const gallery = councilGalleryFields({ photoUrls: card.photo_urls, bannerImageUrl: card.banner_image_url });
  const savedGallery = councilGalleryFields({
    photoUrls: source.photo_urls,
    attachmentUrls: source.attachment_urls,
    bannerImageUrl: source.banner_image_url,
  });
  const photosChanged = gallery.photo_urls.length !== savedGallery.photo_urls.length
    || gallery.photo_urls.some((url, index) => url !== savedGallery.photo_urls[index]);

  return withCouncilListSummary({
    ...source,
    ...(photosChanged ? gallery : {}),
    ...(card.greeting !== stringValue(source, "greeting") ? { greeting: card.greeting } : {}),
    ...(card.intro !== stringValue(source, "intro") ? { intro: card.intro } : {}),
  }, card.list_summary);
}

function councilIntroductionProfileKey(card: CouncilIntroductionCard) {
  return JSON.stringify({
    title: "title" in card ? card.title?.trim() : undefined,
    cohort: "activities" in card ? withoutCouncilSuffix(card.cohort) : "cohort" in card ? withoutCohortSuffix(card.cohort) : undefined,
    greeting: card.greeting.trim(),
    intro: card.intro.trim(),
    list_summary: card.list_summary?.trim() || "",
    photos: councilGalleryFields({ photoUrls: card.photo_urls, bannerImageUrl: card.banner_image_url }).photo_urls,
    activities: "activities" in card ? formatPastCouncilActivitiesForEditing(card.activities) : undefined,
  });
}

// Old introductions can lack fields that are required on new or edited cards.
// A removal can still be saved when every retained value is already stored.
function onlyRemovesCouncilMembers(cards: CouncilIntroductionCard[], saved: CouncilIntroductionCard[]) {
  if (cards.length !== saved.length) return false;
  let removed = false;
  const unchanged = cards.every((card, index) => {
    const original = saved[index];
    if (councilIntroductionProfileKey(card) !== councilIntroductionProfileKey(original)) return false;
    if (card.members.length > original.members.length) return false;

    removed ||= card.members.length < original.members.length;
    return matchingCouncilMembers(card.members, original.members) !== null;
  });
  return unchanged && removed;
}

export function canSaveCurrentCouncilCards(cards: CurrentCouncilFormData[], saved: CurrentCouncilFormData[] = []): boolean {
  return cards.length === 1 && (cards.every((card) => (
    Boolean(card.title.trim())
    && Boolean(card.intro.trim())
  )) || onlyRemovesCouncilMembers(cards, saved));
}

export function canSaveCohortLeaderCards(cards: CohortLeaderFormData[], saved: CohortLeaderFormData[] = []): boolean {
  return cards.every((card) => (
    Boolean(card.cohort.trim())
    && Boolean(card.intro.trim())
  )) || onlyRemovesCouncilMembers(cards, saved);
}

export function canSavePastCouncilCards(cards: PastCouncilFormData[], saved: PastCouncilFormData[] = []): boolean {
  return cards.every((card) => (
    Boolean(card.cohort.trim())
    && Boolean(card.intro.trim())
  )) || onlyRemovesCouncilMembers(cards, saved);
}

export function moveCouncilIntroductionItem<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  const next = [...items];
  if (
    fromIndex < 0
    || fromIndex >= next.length
    || toIndex < 0
    || toIndex >= next.length
    || fromIndex === toIndex
  ) {
    return next;
  }
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function sortCouncilCardsDescending<T extends { cohort: string }>(cards: readonly T[]): T[] {
  return cards
    .map((card, index) => ({
      card,
      index,
      cohortNumber: Number.parseInt(card.cohort.match(/\d+/)?.[0] ?? "", 10),
    }))
    .sort((left, right) => {
      const leftIsNumeric = Number.isFinite(left.cohortNumber);
      const rightIsNumeric = Number.isFinite(right.cohortNumber);
      if (leftIsNumeric && rightIsNumeric) {
        return right.cohortNumber - left.cohortNumber || left.index - right.index;
      }
      if (leftIsNumeric) return -1;
      if (rightIsNumeric) return 1;
      return left.index - right.index;
    })
    .map(({ card }) => card);
}

type Metadata = Record<string, unknown> | null | undefined;

type CouncilDraftSnapshot<Card> = {
  boardId: number;
  metadata: Record<string, unknown> | null;
  savedCards: Card[];
};

export type CouncilDraft<Card> = CouncilDraftSnapshot<Card> & { cards: Card[] };

export function councilDraftHasChanges<Card>(draft: CouncilDraft<Card> | null): boolean {
  return Boolean(draft && draft.cards !== draft.savedCards && JSON.stringify(draft.cards) !== JSON.stringify(draft.savedCards));
}

export function rehydrateCouncilDraft<Card>(draft: CouncilDraft<Card> | null, saved: CouncilDraftSnapshot<Card>): CouncilDraft<Card> {
  if (draft?.boardId === saved.boardId && (draft.metadata === saved.metadata || councilDraftHasChanges(draft))) return draft;
  return { ...saved, cards: saved.savedCards };
}

function recordValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

function stringValue(record: Record<string, unknown>, key: string) {
  return typeof record[key] === "string" ? (record[key] as string).trim() : "";
}

function readCouncilListSummary(record: Record<string, unknown>) {
  const summary = stringValue(record, "list_summary");
  return summary ? { list_summary: summary } : {};
}

function withCouncilListSummary(entry: Record<string, unknown>, value: string | undefined) {
  if (value === undefined) return entry;

  const summary = value.trim();
  if (summary) return { ...entry, list_summary: summary };

  const updated = { ...entry };
  delete updated.list_summary;
  return updated;
}

function cohortWithSuffix(value: string) {
  const trimmed = value.trim();
  return trimmed && !trimmed.endsWith("기") ? `${trimmed}기` : trimmed;
}

function withoutCohortSuffix(value: string) {
  return value.trim().replace(/기$/, "");
}

function withoutCouncilSuffix(value: string) {
  return value.trim().replace(/[기대]$/, "");
}

function memberFromValue(value: unknown): CouncilMemberFormData | null {
  const record = recordValue(value);
  if (!record) return null;
  const member = {
    name: stringValue(record, "name"),
    cohort: stringValue(record, "cohort"),
    role: stringValue(record, "role"),
    image_url: stringValue(record, "image_url"),
    intro: stringValue(record, "intro"),
  };
  return member.name || member.cohort || member.role || member.image_url || member.intro ? member : null;
}

function membersFromValue(value: unknown): CouncilMemberFormData[] {
  return Array.isArray(value) ? value.map(memberFromValue).filter((member) => member !== null) : [];
}

function matchingCouncilMembers(members: CouncilMemberFormData[], stored: unknown): Record<string, unknown>[] | null {
  if (members.length === 0) return [];
  if (!Array.isArray(stored)) return null;

  const originals = stored.map((member) => JSON.stringify(memberFromValue(member)));
  const matches: Record<string, unknown>[] = [];
  let start = 0;
  for (const member of members) {
    const normalized = memberFromValue(member);
    if (!normalized) return null;
    const index = originals.indexOf(JSON.stringify(normalized), start);
    if (index < 0) return null;
    matches.push(stored[index]);
    start = index + 1;
  }
  return matches;
}

function savedWithoutOfficers(record: Record<string, unknown>, primaryName: string, deputyName: string) {
  return Array.isArray(record.members) && record.members.length === 0
    && record[primaryName] === "" && record[deputyName] === "";
}

function legacyMember(
  record: Record<string, unknown>,
  nameKey: string,
  cohortKey: string,
  role: string,
  imageKey: string,
  fallbackCohort = "",
): CouncilMemberFormData[] {
  const name = stringValue(record, nameKey);
  if (!name) return [];
  return [{
    name,
    cohort: cohortWithSuffix(stringValue(record, cohortKey) || fallbackCohort),
    role,
    image_url: stringValue(record, imageKey),
    intro: "",
  }];
}

function currentCouncilEntriesFromMetadata(metadata: Metadata): CouncilIntroductionEntry<CurrentCouncilFormData>[] {
  const legacyMembers = membersFromValue(metadata?.executives);
  const configured = metadata?.council_introductions;
  if (Array.isArray(configured)) {
    const cards = configured.flatMap((item) => {
      const record = recordValue(item);
      if (!record) return [];
      const configuredMembers = membersFromValue(record.members);
      const members = configuredMembers.length > 0 ? configuredMembers : legacyMembers;
      const title = stringValue(record, "title");
      if (!title && members.length === 0) return [];
      const gallery = councilGalleryFields({
        photoUrls: record.photo_urls,
        attachmentUrls: record.attachment_urls,
        bannerImageUrl: record.banner_image_url,
      });
      const form = {
        title: title || "현재 원우회",
        greeting: stringValue(record, "greeting"),
        intro: stringValue(record, "intro"),
        ...readCouncilListSummary(record),
        banner_image_url: gallery.banner_image_url,
        photo_urls: gallery.photo_urls,
        members,
      };
      return [{ raw: record, form }];
    });
    if (cards.length > 0) return cards;
  }

  return legacyMembers.length > 0 ? [{ raw: {}, form: {
    title: "현재 원우회",
    greeting: "",
    intro: "",
    banner_image_url: "",
    photo_urls: [],
    members: legacyMembers,
  } }] : [];
}

export function currentCouncilFormsFromMetadata(metadata: Metadata): CurrentCouncilFormData[] {
  return currentCouncilEntriesFromMetadata(metadata).map(({ form }) => form);
}

export function currentCouncilEditorFormsFromMetadata(metadata: Metadata): CurrentCouncilFormData[] {
  return currentCouncilEntriesFromMetadata(metadata).map(({ raw, form }) => ({ ...form, list_summary: form.list_summary ?? "", source: raw }));
}

export function currentCouncilScreenState(metadata: Metadata): CurrentCouncilScreenState {
  const council = currentCouncilFormsFromMetadata(metadata)[0];
  return council ? { kind: "detail", council } : { kind: "empty" };
}

function cohortLeaderEntriesFromMetadata(metadata: Metadata): CouncilIntroductionEntry<CohortLeaderFormData>[] {
  const configured = metadata?.cohort_leaders;
  if (!Array.isArray(configured)) return [];
  return configured.flatMap((item) => {
    const record = recordValue(item);
    if (!record) return [];
    const cohort = withoutCohortSuffix(stringValue(record, "cohort"));
    let members = membersFromValue(record.members);
    if (members.length === 0) {
      members = [
        ...legacyMember(record, "captain_name", "captain_cohort", "기장", "captain_image_url", cohort),
        ...legacyMember(record, "vice_captain_name", "vice_captain_cohort", "부기장", "vice_captain_image_url", cohort),
      ];
    }
    if (!cohort && members.length === 0 && !savedWithoutOfficers(record, "captain_name", "vice_captain_name")) return [];
    const gallery = councilGalleryFields({
      photoUrls: record.photo_urls,
      attachmentUrls: record.attachment_urls,
      bannerImageUrl: record.banner_image_url,
    });
    const form: CohortLeaderFormData = {
      cohort,
      greeting: stringValue(record, "greeting"),
      intro: stringValue(record, "intro"),
      ...readCouncilListSummary(record),
      banner_image_url: gallery.banner_image_url,
      photo_urls: gallery.photo_urls,
      members,
    };
    return [{ raw: record, form }];
  });
}

export function cohortLeaderFormsFromMetadata(metadata: Metadata): CohortLeaderFormData[] {
  return cohortLeaderEntriesFromMetadata(metadata).map(({ form }) => form);
}

export function cohortLeaderEditorFormsFromMetadata(metadata: Metadata): CohortLeaderFormData[] {
  return cohortLeaderEntriesFromMetadata(metadata).map(({ raw, form }) => ({ ...form, list_summary: form.list_summary ?? "", source: raw }));
}

function pastCouncilEntriesFromMetadata(metadata: Metadata): CouncilIntroductionEntry<PastCouncilFormData>[] {
  const configured = metadata?.past_councils;
  if (!Array.isArray(configured)) return [];
  return configured.flatMap((item) => {
    const record = recordValue(item);
    if (!record) return [];
    const cohort = withoutCouncilSuffix(stringValue(record, "cohort"));
    const title = stringValue(record, "title");
    let members = membersFromValue(record.members);
    if (members.length === 0) {
      members = [
        ...legacyMember(record, "president_name", "president_cohort", "회장", "president_image_url"),
        ...legacyMember(record, "vice_president_name", "vice_president_cohort", "부회장", "vice_president_image_url"),
      ];
    }
    if (!cohort && members.length === 0 && !savedWithoutOfficers(record, "president_name", "vice_president_name")) return [];
    const gallery = councilGalleryFields({
      photoUrls: record.photo_urls,
      attachmentUrls: record.attachment_urls,
      bannerImageUrl: record.banner_image_url,
    });
    const form: PastCouncilFormData = {
      cohort,
      ...(title ? { title } : {}),
      greeting: stringValue(record, "greeting"),
      intro: stringValue(record, "intro"),
      ...readCouncilListSummary(record),
      banner_image_url: gallery.banner_image_url,
      photo_urls: gallery.photo_urls,
      activities: Array.isArray(record.activities) ? record.activities : [],
      members,
    };
    return [{ raw: record, form }];
  });
}

export function pastCouncilFormsFromMetadata(metadata: Metadata): PastCouncilFormData[] {
  return pastCouncilEntriesFromMetadata(metadata).map(({ form }) => form);
}

export function pastCouncilEditorFormsFromMetadata(metadata: Metadata): PastCouncilFormData[] {
  return pastCouncilEntriesFromMetadata(metadata).map(({ raw, form }) => ({ ...form, list_summary: form.list_summary ?? "", source: raw }));
}

export function withCurrentCouncilMetadata(
  metadata: Metadata,
  cards: CurrentCouncilFormData[],
): Record<string, unknown> & { council_introductions: Record<string, unknown>[] } {
  const [first] = cards;
  if (first?.source) {
    return {
      ...(metadata ?? {}),
      council_introductions: [{
        ...withCouncilIntroductionEdits(first, first.source),
        ...(first.title !== stringValue(first.source, "title") ? { title: first.title } : {}),
      }],
    };
  }

  const stored = metadata?.council_introductions;
  const removingMembers = onlyRemovesCouncilMembers(cards, currentCouncilFormsFromMetadata(metadata));
  const original = removingMembers && Array.isArray(stored) && stored.length === 1 ? recordValue(stored[0]) : null;
  const current = cards.slice(0, 1).map((card): Record<string, unknown> & { members: unknown[] } => {
    const members = removingMembers
      ? matchingCouncilMembers(card.members, original?.members) ?? matchingCouncilMembers(card.members, metadata?.executives) ?? card.members
      : card.members;
    if (original) return { ...withCouncilListSummary(original, card.list_summary), title: stringValue(original, "title") ? original.title : card.title, members };
    const { list_summary, ...content } = card;
    return {
      ...withCouncilListSummary(content, list_summary),
      ...councilGalleryFields({ photoUrls: card.photo_urls, bannerImageUrl: card.banner_image_url }),
      members,
    };
  });
  return {
    ...(metadata ?? {}),
    council_introductions: current,
    executives: current.flatMap((card) => card.members),
  };
}

export function withCohortLeaderMetadata(metadata: Metadata, cards: CohortLeaderFormData[]) {
  const entries = cohortLeaderEntriesFromMetadata(metadata);
  const keepStoredFields = onlyRemovesCouncilMembers(cards, entries.map(({ form }) => form));
  return {
    ...(metadata ?? {}),
    cohort_leaders: cards.map((card, index) => {
      if (card.source) {
        const cohort = withoutCohortSuffix(card.cohort);
        const storedCohort = withoutCohortSuffix(stringValue(card.source, "cohort"));
        return {
          ...withCouncilIntroductionEdits(card, card.source),
          ...(cohort !== storedCohort ? { cohort } : {}),
        };
      }

      const original = keepStoredFields ? entries[index] : undefined;
      if (original && card.members.length === original.form.members.length) return original.raw;
      const captain = card.members.find((member) => member.role.trim() === "기장") ?? card.members[0];
      const viceCaptain = card.members.find((member) => member.role.trim() === "부기장");
      const gallery = councilGalleryFields({
        photoUrls: card.photo_urls,
        bannerImageUrl: card.banner_image_url,
      });
      return {
        ...withCouncilListSummary(original?.raw ?? { cohort: withoutCohortSuffix(card.cohort), greeting: card.greeting, intro: card.intro, ...gallery }, card.list_summary),
        members: matchingCouncilMembers(card.members, original?.raw.members) ?? card.members,
        captain_name: captain?.name ?? "",
        vice_captain_name: viceCaptain?.name ?? "",
        captain_image_url: captain?.image_url ?? "",
        vice_captain_image_url: viceCaptain?.image_url ?? "",
      };
    }),
  };
}

function pastCouncilEditorKey(card: PastCouncilFormData) {
  const gallery = councilGalleryFields({ photoUrls: card.photo_urls, bannerImageUrl: card.banner_image_url });
  return JSON.stringify({
    cohort: withoutCouncilSuffix(card.cohort),
    title: card.title?.trim() ?? "",
    greeting: card.greeting.trim(),
    intro: card.intro.trim(),
    list_summary: card.list_summary?.trim() || "",
    photo_urls: gallery.photo_urls,
    activities: parsePastCouncilActivitiesForStorage(formatPastCouncilActivitiesForEditing(card.activities)),
    members: membersFromValue(card.members),
  });
}

export function withPastCouncilMetadata(metadata: Metadata, cards: PastCouncilFormData[]) {
  const entries = pastCouncilEntriesFromMetadata(metadata);
  const removingMembers = onlyRemovesCouncilMembers(cards, entries.map(({ form }) => form));
  const originals = new Map<string, Record<string, unknown>[]>();
  for (const { raw, form } of entries) {
    const key = pastCouncilEditorKey(form);
    const matches = originals.get(key);
    if (matches) matches.push(raw);
    else originals.set(key, [raw]);
  }

  return {
    ...(metadata ?? {}),
    past_councils: cards.map((card, index) => {
      if (card.source) {
        const cohort = withoutCouncilSuffix(card.cohort);
        const storedCohort = withoutCouncilSuffix(stringValue(card.source, "cohort"));
        const storedActivities = Array.isArray(card.source.activities) ? card.source.activities : [];
        const activitiesChanged = formatPastCouncilActivitiesForEditing(card.activities)
          !== formatPastCouncilActivitiesForEditing(storedActivities);
        return {
          ...withCouncilIntroductionEdits(card, card.source),
          ...(cohort !== storedCohort ? { cohort } : {}),
          ...(activitiesChanged ? { activities: card.activities } : {}),
        };
      }

      // Keep fields the editor does not expose when the visible values stayed the same.
      const original = removingMembers ? entries[index] : undefined;
      if (original && card.members.length === original.form.members.length) return original.raw;
      const unchanged = !removingMembers ? originals.get(pastCouncilEditorKey(card))?.shift() : undefined;
      if (unchanged) return unchanged;

      const president = card.members.find((member) => member.role.trim() === "회장") ?? card.members[0];
      const vicePresident = card.members.find((member) => member.role.trim() === "부회장");
      const gallery = councilGalleryFields({
        photoUrls: card.photo_urls,
        bannerImageUrl: card.banner_image_url,
      });
      return {
        ...withCouncilListSummary(original?.raw ?? {
          cohort: withoutCouncilSuffix(card.cohort),
          ...(card.title ? { title: card.title } : {}),
          greeting: card.greeting,
          intro: card.intro,
          ...gallery,
          activities: card.activities,
        }, card.list_summary),
        members: matchingCouncilMembers(card.members, original?.raw.members) ?? card.members,
        president_name: president?.name ?? "",
        president_cohort: withoutCohortSuffix(president?.cohort ?? ""),
        vice_president_name: vicePresident?.name ?? "",
        vice_president_cohort: withoutCohortSuffix(vicePresident?.cohort ?? ""),
        president_image_url: president?.image_url ?? "",
        vice_president_image_url: vicePresident?.image_url ?? "",
      };
    }),
  };
}
