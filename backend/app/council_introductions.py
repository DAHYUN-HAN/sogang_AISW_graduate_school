"""Prepare the two organization boards' metadata for an atomic council archive."""

import re
import unicodedata
from uuid import uuid4

from app.errors import AppException

CURRENT_COUNCIL_SLUG = "gsa-executives"
PAST_COUNCIL_SLUG = "gsa-past-councils"
COUNCIL_BOARD_SLUGS = (CURRENT_COUNCIL_SLUG, PAST_COUNCIL_SLUG)
COUNCIL_ARCHIVE_REVISION = "council_archive_revision"

_COUNCIL_LABEL = re.compile(r"(?:제\s*)?([0-9]+)\s*(?:[대기](?:\s*원우회)?)?")
_COUNCIL_TITLE = re.compile(r"(?:제\s*)?([0-9]+)\s*대(?=$|\s|원우회)")
_DEFAULT_CURRENT_TITLES = {"현재 원우회", "원우회 임원진 소개"}


def _metadata_changed() -> AppException:
    return AppException(
        status_code=409,
        message="This board has changed. Reload it before updating the introduction.",
        code="BOARD_METADATA_CHANGED",
    )


def _same_json_value(actual: object, expected: object) -> bool:
    if isinstance(actual, dict):
        return isinstance(expected, dict) and actual.keys() == expected.keys() and all(
            _same_json_value(value, expected[key]) for key, value in actual.items()
        )
    if isinstance(actual, list):
        return isinstance(expected, list) and len(actual) == len(expected) and all(
            _same_json_value(left, right) for left, right in zip(actual, expected)
        )
    if isinstance(actual, bool) or isinstance(expected, bool):
        return actual is expected
    return actual == expected


def require_expected_metadata(actual: dict | None, expected: dict | None) -> None:
    if not _same_json_value(actual, expected):
        raise _metadata_changed()


def require_archive_revision(actual: dict | None, supplied: dict | None) -> None:
    if isinstance(actual, dict) and COUNCIL_ARCHIVE_REVISION in actual:
        if (supplied or {}).get(COUNCIL_ARCHIVE_REVISION) != actual[COUNCIL_ARCHIVE_REVISION]:
            raise _metadata_changed()


def _current_ambiguous() -> AppException:
    return AppException(
        status_code=409,
        message="The current introduction contains conflicting entries. Review it before archiving.",
        code="COUNCIL_INTRO_AMBIGUOUS",
    )


def _has_content(value: object) -> bool:
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, dict):
        return any(_has_content(item) for item in value.values())
    if isinstance(value, list):
        return any(_has_content(item) for item in value)
    return value is not None


def _has_introduction(entry: dict) -> bool:
    title = entry.get("title")
    if isinstance(title, str) and title.strip() in _DEFAULT_CURRENT_TITLES:
        return any(_has_content(value) for key, value in entry.items() if key != "title")
    return _has_content(entry)


def _has_member(members: list) -> bool:
    return any(
        isinstance(member, dict) and any(
            isinstance(member.get(key), str) and member[key].strip()
            for key in ("name", "cohort", "role", "image_url", "intro")
        )
        for member in members
    )


def _select_current(metadata: dict) -> dict:
    configured = metadata.get("council_introductions")
    if configured is not None and not isinstance(configured, list):
        raise _current_ambiguous()

    entries = []
    for entry in configured or []:
        if not isinstance(entry, dict):
            if _has_content(entry):
                raise _current_ambiguous()
            continue
        if _has_introduction(entry) and not any(_same_json_value(entry, candidate) for candidate in entries):
            entries.append(entry)
    if len(entries) > 1:
        raise _current_ambiguous()

    legacy = metadata.get("executives")
    entry = dict(entries[0]) if entries else next(
        (dict(item) for item in configured or [] if isinstance(item, dict)), {}
    )
    members = entry.get("members")
    if not isinstance(members, list) and _has_content(members):
        raise _current_ambiguous()
    if not _has_member(members or []) and _has_content(legacy):
        if not isinstance(legacy, list):
            raise _current_ambiguous()
        retained = members or []
        entry["members"] = [*retained, *(member for member in legacy if member not in retained)]

    if not _has_introduction(entry):
        raise AppException(
            status_code=409,
            message="There is no current council introduction to archive.",
            code="COUNCIL_INTRO_EMPTY",
        )
    return entry


def _number_from_entry(entry: dict) -> str | None:
    cohort = entry.get("cohort")
    if type(cohort) is int:
        return str(cohort)
    if isinstance(cohort, str):
        match = _COUNCIL_LABEL.fullmatch(unicodedata.normalize("NFKC", cohort).strip())
        if match:
            return match[1].lstrip("0") or "0"
    title = entry.get("title")
    if isinstance(title, str):
        match = _COUNCIL_TITLE.match(unicodedata.normalize("NFKC", title).strip())
        if match:
            return match[1].lstrip("0") or "0"
    return None


def _add_legacy_aliases(entry: dict) -> None:
    members = entry.get("members")
    if not isinstance(members, list):
        return
    for prefix, roles in (
        ("president", {"회장", "원우회장"}),
        ("vice_president", {"부회장", "원우부회장", "부원우회장"}),
    ):
        member = next(
            (item for item in members if isinstance(item, dict) and isinstance(item.get("role"), str)
             and item["role"].strip() in roles),
            None,
        )
        if member:
            for key in ("name", "cohort", "image_url"):
                if key in member:
                    entry.setdefault(f"{prefix}_{key}", member[key])


def archive_council_metadata(
    current: dict | None, past: dict | None, council_number: int, expected_current: dict | None
) -> tuple[dict, dict]:
    if current is not None and not isinstance(current, dict):
        raise _current_ambiguous()
    current_data = current or {}
    past_data = {} if past is None else past
    past_entries = past_data.get("past_councils") if isinstance(past_data, dict) else None
    if not isinstance(past_data, dict) or (past_entries is not None and not isinstance(past_entries, list)):
        raise AppException(
            status_code=409,
            message="The past council collection could not be read safely.",
            code="COUNCIL_ARCHIVE_INVALID",
        )
    past_entries = past_entries or []

    number = str(council_number)
    if any(isinstance(entry, dict) and _number_from_entry(entry) == number for entry in past_entries):
        raise AppException(
            status_code=409,
            message="A past council already uses this number.",
            code="COUNCIL_ARCHIVE_EXISTS",
        )

    require_expected_metadata(current, expected_current)
    archived = _select_current(current_data)
    archived["cohort"] = number
    _add_legacy_aliases(archived)
    revision = {COUNCIL_ARCHIVE_REVISION: uuid4().hex}
    return (
        {**current_data, **revision, "council_introductions": [], "executives": []},
        {**past_data, **revision, "past_councils": [*past_entries, archived]},
    )
