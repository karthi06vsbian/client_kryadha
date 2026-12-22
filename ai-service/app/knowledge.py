"""Logical section-wise knowledge ingestion and offline hybrid retrieval for KRYADHA AI."""

from __future__ import annotations

import logging
import math
import re
from collections import Counter
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

try:
    from rank_bm25 import BM25Okapi
except ImportError:  # pragma: no cover - optional fallback
    BM25Okapi = None  # type: ignore[assignment]

try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity
except ImportError:  # pragma: no cover - optional fallback
    TfidfVectorizer = None  # type: ignore[assignment]
    cosine_similarity = None  # type: ignore[assignment]

try:
    import fitz  # PyMuPDF
except ImportError:  # pragma: no cover - optional fallback
    fitz = None  # type: ignore[assignment]

try:
    from pypdf import PdfReader
except ImportError:  # pragma: no cover - optional fallback
    PdfReader = None  # type: ignore[assignment]

logger = logging.getLogger(__name__)

VALID_MODULE_TAGS = frozenset(
    {"patent_rules", "company_policy", "client_playbook", "rd_domain", "blueprint"}
)
VALID_ACCESS_ROLES = frozenset(
    {"PUBLIC", "INTERN", "WORKER", "TEAM_LEADER", "CHIEF", "FOUNDER", "ADMIN"}
)

_FRONTMATTER_RE = re.compile(r"\A---\s*\r?\n(.*?)\r?\n---\s*(?:\r?\n|$)", re.DOTALL)
_HEADING_RE = re.compile(r"^(#{1,3})\s+(.+?)\s*$")
_INLINE_META_RE = re.compile(
    r"<!--\s*(project_id|access_role|module_tag|version_no)\s*:\s*([A-Za-z0-9_.-]+)\s*-->",
    re.IGNORECASE,
)
_TOKEN_RE = re.compile(r"[a-z0-9]+(?:[-_][a-z0-9]+)*")
_PDF_SECTION_RE = re.compile(
    r"^(?:S\s*E\s*C\s*T\s*I\s*O\s*N\s+\d+|SECTION\s+\d+|MODULE\s+\d+)\b.*$",
    re.IGNORECASE,
)
_STOP_WORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "for",
        "from",
        "has",
        "in",
        "is",
        "it",
        "of",
        "on",
        "or",
        "that",
        "the",
        "to",
        "was",
        "were",
        "what",
        "when",
        "where",
        "which",
        "who",
        "with",
    }
)


class KnowledgeChunk(BaseModel):
    """Single logically bounded section chunk stored in the KRYADHA knowledge base."""

    chunk_id: str
    module_tag: str = Field(
        ...,
        description="patent_rules | company_policy | client_playbook | rd_domain | blueprint",
    )
    document_title: str
    section_ref: str
    content_text: str
    access_role: str = Field(
        default="WORKER",
        description="PUBLIC | INTERN | WORKER | TEAM_LEADER | CHIEF | FOUNDER | ADMIN",
    )
    project_id: str | None = None
    version_no: str = "1.0"
    is_active: bool = True


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_")
    return slug or "document"


def _tokenize(text: str) -> list[str]:
    """Tokenize text while expanding hyphen/underscore compound terms."""
    tokens: list[str] = []
    for raw in _TOKEN_RE.findall(text.lower()):
        tokens.append(raw)
        if "-" in raw or "_" in raw:
            for part in re.split(r"[-_]+", raw):
                if part and part != raw:
                    tokens.append(part)
    return tokens


def _infer_module_tag(path: Path, explicit: str | None = None) -> str:
    if explicit and explicit in VALID_MODULE_TAGS:
        return explicit
    name = f"{path.parent.name}/{path.name}".lower()
    if "patent" in name or "ipr" in name:
        return "patent_rules"
    if "client" in name or "playbook" in name:
        return "client_playbook"
    if any(k in name for k in ("rd_", "project", "hydra", "mirage", "invictus", "saccade", "microcosmos")):
        return "rd_domain"
    if "blueprint" in name:
        return "blueprint"
    return "company_policy"


def _parse_frontmatter(raw_text: str) -> tuple[dict[str, str], str]:
    match = _FRONTMATTER_RE.match(raw_text)
    if not match:
        return {}, raw_text
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if ":" not in line:
            continue
        key, val = line.split(":", 1)
        cleaned = val.strip().strip('"').strip("'")
        if cleaned and cleaned.lower() not in {"null", "none"}:
            meta[key.strip().lower()] = cleaned
    return meta, raw_text[match.end() :]


def _extract_inline_metadata(text: str) -> tuple[dict[str, str], str]:
    found: dict[str, str] = {}

    def _collect(match: re.Match[str]) -> str:
        found[match.group(1).lower()] = match.group(2).strip()
        return ""

    cleaned = _INLINE_META_RE.sub(_collect, text)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
    return found, cleaned


def _chunk_markdown_text(
    markdown_text: str,
    source_slug: str,
    default_title: str,
    default_module: str,
    default_role: str = "WORKER",
    default_project_id: str | None = None,
    default_version: str = "1.0",
) -> list[KnowledgeChunk]:
    """Split Markdown strictly by logical ## / ### sections (never fixed word counts)."""
    meta, body = _parse_frontmatter(markdown_text)
    doc_title = meta.get("title", default_title)
    base_module = meta.get("module_tag", default_module)
    if base_module not in VALID_MODULE_TAGS:
        base_module = default_module
    base_role = meta.get("access_role", default_role).upper()
    if base_role not in VALID_ACCESS_ROLES:
        base_role = default_role
    base_project = meta.get("project_id", default_project_id)
    base_version = meta.get("version_no", default_version)

    sections: list[tuple[str, str]] = []
    h1_title: str | None = None
    h2_title: str | None = None
    current_ref: str | None = None
    buffer: list[str] = []
    in_code_fence = False

    def _flush() -> None:
        raw = "\n".join(buffer).strip()
        if not raw:
            return
        ref = current_ref or h2_title or h1_title or doc_title
        sections.append((ref, raw))

    for line in body.splitlines():
        stripped = line.strip()
        if stripped.startswith("```"):
            in_code_fence = not in_code_fence
            buffer.append(line)
            continue

        if not in_code_fence:
            heading_match = _HEADING_RE.match(line)
            if heading_match:
                level = len(heading_match.group(1))
                heading_text = heading_match.group(2).strip()
                if level == 1:
                    if not meta.get("title"):
                        doc_title = heading_text
                    h1_title = heading_text
                    continue
                if level == 2:
                    _flush()
                    buffer = []
                    h2_title = heading_text
                    current_ref = heading_text
                    continue
                if level == 3:
                    _flush()
                    buffer = []
                    current_ref = f"{h2_title} > {heading_text}" if h2_title else heading_text
                    continue

        buffer.append(line)

    _flush()

    if not sections and body.strip():
        sections.append((doc_title, body.strip()))

    chunks: list[KnowledgeChunk] = []
    for idx, (section_ref, raw_content) in enumerate(sections, start=1):
        inline_meta, cleaned_content = _extract_inline_metadata(raw_content)
        if not cleaned_content:
            continue
        sec_module = inline_meta.get("module_tag", base_module)
        if sec_module not in VALID_MODULE_TAGS:
            sec_module = base_module
        sec_role = inline_meta.get("access_role", base_role).upper()
        if sec_role not in VALID_ACCESS_ROLES:
            sec_role = base_role
        sec_project = inline_meta.get("project_id", base_project)
        sec_version = inline_meta.get("version_no", base_version)

        chunks.append(
            KnowledgeChunk(
                chunk_id=f"{sec_module}:{source_slug}:{idx:03d}",
                module_tag=sec_module,
                document_title=doc_title,
                section_ref=section_ref,
                content_text=cleaned_content,
                access_role=sec_role,
                project_id=sec_project,
                version_no=sec_version,
                is_active=True,
            )
        )
    return chunks


def _extract_pdf_pages(pdf_path: Path) -> list[tuple[int, str]]:
    """Extract (page_number, text) pairs using PyMuPDF or pypdf if available."""
    pages: list[tuple[int, str]] = []
    if fitz is not None:
        with fitz.open(pdf_path) as doc:
            for idx, page in enumerate(doc, start=1):
                text = (page.get_text("text") or "").strip()
                if text:
                    pages.append((idx, text))
        return pages

    if PdfReader is not None:
        reader = PdfReader(str(pdf_path))
        for idx, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                pages.append((idx, text))
        return pages

    logger.warning("Neither PyMuPDF (fitz) nor pypdf is installed; skipping PDF %s", pdf_path)
    return []


def _chunk_pdf_file(pdf_path: Path) -> list[KnowledgeChunk]:
    """Extract logical sections/pages from a PDF without blind fixed-word splitting."""
    pages = _extract_pdf_pages(pdf_path)
    if not pages:
        return []

    module_tag = _infer_module_tag(pdf_path, explicit="blueprint" if "blueprint" in pdf_path.stem.lower() else None)
    doc_title = pdf_path.stem.replace("_", " ").strip()
    source_slug = _slugify(pdf_path.stem)
    chunks: list[KnowledgeChunk] = []
    chunk_num = 0

    for page_num, page_text in pages:
        lines = [ln.strip() for ln in page_text.splitlines() if ln.strip()]
        sub_sections: list[tuple[str, list[str]]] = []
        current_heading = f"Page {page_num}"
        current_lines: list[str] = []

        for line in lines:
            if _PDF_SECTION_RE.match(line) and current_lines:
                sub_sections.append((current_heading, current_lines))
                normalized_hdr = re.sub(r"\s+", " ", line)
                current_heading = f"Page {page_num} — {normalized_hdr}"
                current_lines = [line]
            else:
                if _PDF_SECTION_RE.match(line) and not current_lines:
                    normalized_hdr = re.sub(r"\s+", " ", line)
                    current_heading = f"Page {page_num} — {normalized_hdr}"
                current_lines.append(line)

        if current_lines:
            sub_sections.append((current_heading, current_lines))

        for section_ref, sec_lines in sub_sections:
            chunk_num += 1
            chunks.append(
                KnowledgeChunk(
                    chunk_id=f"{module_tag}:{source_slug}:{chunk_num:03d}",
                    module_tag=module_tag,
                    document_title=doc_title,
                    section_ref=section_ref,
                    content_text="\n".join(sec_lines),
                    access_role="INTERN",
                    project_id=None,
                    version_no="1.0",
                    is_active=True,
                )
            )
    return chunks


class KnowledgeStore:
    """In-memory hybrid BM25 + TF-IDF knowledge store backed by section-chunked files."""

    def __init__(self, knowledge_dir: Path | str | None = None, auto_load: bool = False) -> None:
        self.knowledge_dir: Path | None = Path(knowledge_dir) if knowledge_dir else None
        self._extra_pdf_paths: list[Path] = []
        self.chunks: list[KnowledgeChunk] = []
        self._active_chunks: list[KnowledgeChunk] = []
        self._bm25: Any = None
        self._tokenized_docs: list[list[str]] = []
        self._tfidf_vectorizer: Any = None
        self._tfidf_matrix: Any = None
        if auto_load and self.knowledge_dir and self.knowledge_dir.exists():
            self.load_from_dir(self.knowledge_dir)

    def load_from_dir(
        self,
        knowledge_dir: Path | str,
        extra_pdf_paths: list[Path | str] | None = None,
    ) -> int:
        """Load Markdown & optional PDF documents using logical section-wise chunking."""
        root = Path(knowledge_dir)
        self.knowledge_dir = root
        self._extra_pdf_paths = [Path(p) for p in extra_pdf_paths] if extra_pdf_paths else []

        loaded: list[KnowledgeChunk] = []
        if root.exists():
            for md_path in sorted(root.rglob("*.md")):
                text = md_path.read_text(encoding="utf-8")
                inferred_module = _infer_module_tag(md_path)
                default_title = md_path.stem.replace("_", " ").strip()
                loaded.extend(
                    _chunk_markdown_text(
                        markdown_text=text,
                        source_slug=_slugify(md_path.stem),
                        default_title=default_title,
                        default_module=inferred_module,
                    )
                )

            for pdf_path in sorted(root.rglob("*.pdf")):
                loaded.extend(_chunk_pdf_file(pdf_path))
        else:
            logger.warning("Knowledge directory does not exist: %s", root)

        for extra_pdf in self._extra_pdf_paths:
            if extra_pdf.exists():
                loaded.extend(_chunk_pdf_file(extra_pdf))
            else:
                logger.warning("Extra PDF path does not exist: %s", extra_pdf)

        self.chunks = loaded
        self._rebuild_index()
        logger.info("Loaded %d active knowledge chunks from %s", len(self._active_chunks), root)
        return len(self._active_chunks)

    def _rebuild_index(self) -> None:
        self._active_chunks = [c for c in self.chunks if c.is_active]
        if not self._active_chunks:
            self._bm25 = None
            self._tokenized_docs = []
            self._tfidf_vectorizer = None
            self._tfidf_matrix = None
            return

        corpus_texts = [
            f"{c.document_title}\n{c.section_ref}\n{c.project_id or ''}\n{c.module_tag}\n{c.content_text}"
            for c in self._active_chunks
        ]
        self._tokenized_docs = [_tokenize(txt) for txt in corpus_texts]

        if BM25Okapi is not None:
            self._bm25 = BM25Okapi(self._tokenized_docs)
        else:
            self._bm25 = None

        if TfidfVectorizer is not None:
            try:
                self._tfidf_vectorizer = TfidfVectorizer(
                    ngram_range=(1, 2),
                    stop_words="english",
                    sublinear_tf=True,
                )
                self._tfidf_matrix = self._tfidf_vectorizer.fit_transform(corpus_texts)
            except ValueError:
                self._tfidf_vectorizer = None
                self._tfidf_matrix = None
        else:
            self._tfidf_vectorizer = None
            self._tfidf_matrix = None

    def _fallback_bm25_scores(self, query_tokens: list[str]) -> list[float]:
        if not query_tokens or not self._tokenized_docs:
            return [0.0] * len(self._tokenized_docs)
        doc_count = len(self._tokenized_docs)
        df: Counter[str] = Counter()
        for doc in self._tokenized_docs:
            for tok in set(doc):
                df[tok] += 1
        scores: list[float] = []
        for doc in self._tokenized_docs:
            tf = Counter(doc)
            doc_len = max(len(doc), 1)
            avg_len = max(sum(len(d) for d in self._tokenized_docs) / doc_count, 1.0)
            score = 0.0
            for q in query_tokens:
                if tf[q] == 0:
                    continue
                idf = math.log((doc_count - df[q] + 0.5) / (df[q] + 0.5) + 1.0)
                num = tf[q] * 2.5
                den = tf[q] + 1.5 * (0.25 + 0.75 * (doc_len / avg_len))
                score += idf * (num / den)
            scores.append(score)
        return scores

    def search(
        self,
        query: str,
        module_tag: str | None = None,
        allowed_modules: set[str] | None = None,
        project_id: str | None = None,
        top_k: int = 5,
    ) -> list[dict[str, Any]]:
        """Run offline hybrid BM25 + TF-IDF cosine search with RBAC & project scoping."""
        if not self._active_chunks or top_k <= 0 or not query.strip():
            return []
        if allowed_modules is not None and len(allowed_modules) == 0:
            return []

        query_tokens = _tokenize(query)
        meaningful_tokens = [t for t in query_tokens if t not in _STOP_WORDS]
        if not meaningful_tokens:
            meaningful_tokens = query_tokens
        if not meaningful_tokens:
            return []

        if self._bm25 is not None:
            raw_bm25 = [float(s) for s in self._bm25.get_scores(meaningful_tokens)]
        else:
            raw_bm25 = self._fallback_bm25_scores(meaningful_tokens)
        max_bm25 = max((s for s in raw_bm25 if s > 0.0), default=0.0)

        if self._tfidf_vectorizer is not None and self._tfidf_matrix is not None and cosine_similarity is not None:
            q_vec = self._tfidf_vectorizer.transform([query])
            raw_tfidf = [float(s) for s in cosine_similarity(q_vec, self._tfidf_matrix).ravel()]
        else:
            q_set = set(meaningful_tokens)
            raw_tfidf = [
                len(q_set & set(doc_toks)) / max(len(q_set), 1)
                for doc_toks in self._tokenized_docs
            ]

        target_project = project_id.strip().upper() if project_id else None
        q_set = set(meaningful_tokens)

        scored: list[tuple[float, KnowledgeChunk]] = []
        for idx, chunk in enumerate(self._active_chunks):
            if module_tag and chunk.module_tag != module_tag:
                continue
            if allowed_modules is not None and chunk.module_tag not in allowed_modules:
                continue
            if target_project and chunk.project_id and chunk.project_id.upper() != target_project:
                continue

            bm25_raw = max(raw_bm25[idx], 0.0)
            tfidf_val = max(raw_tfidf[idx], 0.0)
            if bm25_raw <= 0.0 and tfidf_val <= 0.0:
                continue

            norm_bm25 = (bm25_raw / max_bm25) if max_bm25 > 0.0 else 0.0
            hybrid = 0.55 * norm_bm25 + 0.45 * tfidf_val

            sec_tokens = set(_tokenize(chunk.section_ref))
            if q_set & sec_tokens:
                hybrid += 0.12
            if target_project and chunk.project_id and chunk.project_id.upper() == target_project:
                hybrid += 0.15

            scored.append((hybrid, chunk))

        scored.sort(key=lambda item: (-item[0], item[1].chunk_id))
        return [
            {
                "chunk_id": chunk.chunk_id,
                "module_tag": chunk.module_tag,
                "document_title": chunk.document_title,
                "section_ref": chunk.section_ref,
                "content_text": chunk.content_text,
                "project_id": chunk.project_id,
                "version_no": chunk.version_no,
                "score": round(score, 4),
            }
            for score, chunk in scored[:top_k]
        ]

    def ingest_markdown(
        self,
        title: str,
        module_tag: str,
        markdown_text: str,
        access_role: str = "WORKER",
        project_id: str | None = None,
    ) -> int:
        """Persist curated Markdown into knowledge/ and re-index all active chunks."""
        norm_module = module_tag if module_tag in VALID_MODULE_TAGS else "company_policy"
        norm_role = access_role.upper() if access_role.upper() in VALID_ACCESS_ROLES else "WORKER"

        target_dir = self.knowledge_dir or (Path(__file__).resolve().parent.parent / "knowledge")
        target_dir.mkdir(parents=True, exist_ok=True)
        self.knowledge_dir = target_dir

        slug = _slugify(title)
        file_path = target_dir / f"ingested_{slug}.md"
        safe_title = title.replace('"', "'").strip()
        project_line = f'project_id: "{project_id}"\n' if project_id else ""
        frontmatter = (
            "---\n"
            f'title: "{safe_title}"\n'
            f"module_tag: {norm_module}\n"
            f"access_role: {norm_role}\n"
            f"{project_line}"
            'version_no: "1.0"\n'
            "---\n\n"
        )
        # Strip any caller-supplied frontmatter so canonical metadata wins cleanly
        _, clean_body = _parse_frontmatter(markdown_text)
        full_doc = frontmatter + clean_body.lstrip()
        file_path.write_text(full_doc, encoding="utf-8")

        new_chunks = _chunk_markdown_text(
            markdown_text=full_doc,
            source_slug=_slugify(file_path.stem),
            default_title=title,
            default_module=norm_module,
            default_role=norm_role,
            default_project_id=project_id,
        )
        self.load_from_dir(target_dir, extra_pdf_paths=self._extra_pdf_paths)
        logger.info("Ingested markdown '%s' (%d chunks) -> %s", title, len(new_chunks), file_path.name)
        return len(new_chunks)

    def stats(self) -> dict[str, Any]:
        """Return active chunk count, module distribution, and source titles."""
        modules: dict[str, int] = {}
        sources: set[str] = set()
        for chunk in self._active_chunks:
            modules[chunk.module_tag] = modules.get(chunk.module_tag, 0) + 1
            sources.add(chunk.document_title)
        return {
            "total_chunks": len(self._active_chunks),
            "modules": dict(sorted(modules.items())),
            "sources": sorted(sources),
        }
