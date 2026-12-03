"""Process managed native push every 30 seconds and daily jobs in Asia/Seoul.

The underlying reminder and receipt jobs are idempotent. Running more than one
worker is safe, but production should keep a single scheduler replica.
"""

from datetime import datetime, timedelta
import os
from pathlib import Path
import subprocess
import sys
import time
from zoneinfo import ZoneInfo

BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

from app.monitoring import send_operational_alert

SEOUL = ZoneInfo("Asia/Seoul")
MANAGED_PUSH_INTERVAL_SECONDS = 30


def _next_run(now: datetime, hour: int, minute: int) -> datetime:
    target = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    return target if target > now else target + timedelta(days=1)


def _run_once(*args: str) -> None:
    completed = subprocess.run(
        [sys.executable, str(BACKEND_ROOT / "scripts" / "run_notification_jobs.py"), *args],
        cwd=BACKEND_ROOT,
        check=False,
    )
    if completed.returncode != 0:
        raise RuntimeError(f"notification job exited with {completed.returncode}")


def _run_guarded(*args: str) -> None:
    try:
        _run_once(*args)
    except Exception as exc:
        job = "managed_push" if args else "daily"
        print({"notification_scheduler_error": type(exc).__name__, "job": job}, flush=True)
        send_operational_alert(
            "worker.notification.failed",
            context={"error_type": type(exc).__name__, "job": job},
        )

def main() -> None:
    hour = int(os.getenv("NOTIFICATION_JOB_HOUR", "9"))
    minute = int(os.getenv("NOTIFICATION_JOB_MINUTE", "0"))
    if os.getenv("NOTIFICATION_JOB_RUN_ON_START", "false").lower() == "true":
        _run_guarded()
    target = _next_run(datetime.now(SEOUL), hour, minute)
    print({"notification_scheduler_next_run": target.isoformat()}, flush=True)
    while True:
        if datetime.now(SEOUL) >= target:
            _run_guarded()
            target = _next_run(datetime.now(SEOUL), hour, minute)
            print({"notification_scheduler_next_run": target.isoformat()}, flush=True)
        _run_guarded("--managed-push-only")
        remaining = (target - datetime.now(SEOUL)).total_seconds()
        if remaining > 0:
            time.sleep(min(remaining, MANAGED_PUSH_INTERVAL_SECONDS))


if __name__ == "__main__":
    main()
