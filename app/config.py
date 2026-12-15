"""Configuration helpers for Homebrew Tracker."""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


@dataclass(frozen=True)
class Settings:
    """Application runtime configuration loaded from environment variables."""

    db_path: Path
    upload_dir: Path
    max_upload_mb: int
    timezone: str
    sqlite_vfs: str = "unix-dotfile"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    def today(self) -> date:
        """Return today's date in the configured timezone."""
        try:
            return datetime.now(ZoneInfo(self.timezone)).date()
        except (ZoneInfoNotFoundError, ValueError):
            # Unknown or malformed TZ (e.g. "", "UTC0"): fall back to server local time.
            return datetime.now().date()

    def ensure_dirs(self) -> None:
        """Create database parent and upload directories if missing."""
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.upload_dir.mkdir(parents=True, exist_ok=True)


def load_settings() -> Settings:
    """Load settings from environment with local-friendly defaults."""
    base_dir = Path(__file__).resolve().parent.parent
    db_path = Path(os.environ.get("DB_PATH", str(base_dir / "data" / "homebrew.db")))
    upload_dir = Path(os.environ.get("UPLOAD_DIR", str(base_dir / "uploads")))
    try:
        max_upload_mb = max(1, int(os.environ.get("MAX_UPLOAD_MB", "15")))
    except ValueError:
        max_upload_mb = 15
    # POSIX allows a leading ":" (e.g. TZ=":America/Chicago"); ZoneInfo does not.
    timezone = os.environ.get("TZ", "").strip().lstrip(":") or "America/Los_Angeles"
    sqlite_vfs = os.environ.get("SQLITE_VFS", "unix-dotfile").strip()
    return Settings(
        db_path=db_path,
        upload_dir=upload_dir,
        max_upload_mb=max_upload_mb,
        timezone=timezone,
        sqlite_vfs=sqlite_vfs,
    )
