"""Zero-token deterministic patent & R&D draft analyzer."""

from __future__ import annotations

import html
import re
from typing import Any

_REQUIRED_SECTIONS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Title", re.compile(r"\btitle\b", re.IGNORECASE)),
    ("Field of Invention", re.compile(r"\bfield(?:\s+of\s+(?:the\s+)?invention)?\b", re.IGNORECASE)),
    ("Background / Prior Art", re.compile(r"\b(?:background|prior\s+art)\b", re.IGNORECASE)),
    ("Summary", re.compile(r"\bsummary\b", re.IGNORECASE)),
    ("Brief Description of Drawings", re.compile(r"\b(?:brief\s+description|drawings?|fig\.)\b", re.IGNORECASE)),
    ("Detailed Description", re.compile(r"\bdetailed\s+description\b", re.IGNORECASE)),
    ("Claims", re.compile(r"\bclaims?\b", re.IGNORECASE)),
    ("Abstract", re.compile(r"\babstract\b", re.IGNORECASE)),
)

_PLACEHOLDER_RE = re.compile(r"\b(?:TBD|TODO|FIXME)\b|\[insert[^\]]*\]|\?\?\?", re.IGNORECASE)
_SECRET_RE = re.compile(r"(?:gsk_[A-Za-z0-9]{10,}|ghp_[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{16,}|-----BEGIN\s+[A-Z ]*PRIVATE\s+KEY-----)")


def strip_draft_html(raw: str | None) -> str:
    """Convert Tiptap HTML or plain text into normalized plain text."""
    if not raw:
        return ""
    text = re.sub(r"</?(?:p|div|h[1-6]|li|tr|br)[^>]*>", "\n", raw, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def analyze_draft_excerpt(raw: str | None) -> dict[str, Any] | None:
    """Run a 0-token structural and hygiene pre-check on an active editor draft."""
    text = strip_draft_html(raw)
    if not text:
        return None

    words = re.findall(r"\S+", text)
    present_sections: list[str] = []
    missing_sections: list[str] = []
    for label, pattern in _REQUIRED_SECTIONS:
        if pattern.search(text):
            present_sections.append(label)
        else:
            missing_sections.append(label)

    placeholders = sorted({m.group(0) for m in _PLACEHOLDER_RE.finditer(text)})[:5]
    has_secret_risk = bool(_SECRET_RE.search(text))
    numerals = sorted(set(re.findall(r"\b\d{3}\b", text)))[:12]

    return {
        "word_count": len(words),
        "present_sections": present_sections,
        "missing_sections": missing_sections,
        "placeholders_found": placeholders,
        "has_secret_risk": has_secret_risk,
        "reference_numerals": numerals,
        "excerpt_preview": text[:4500],
    }
