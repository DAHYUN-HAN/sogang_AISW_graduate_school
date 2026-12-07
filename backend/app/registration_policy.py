from sqlalchemy import text
from sqlalchemy.orm import Session


def lock_privacy_policy(db: Session, *, shared: bool = False) -> None:
    """Keep publication and consent in order while allowing concurrent signups."""
    if db.get_bind().dialect.name != "postgresql":
        return
    if shared:
        db.execute(text("SELECT pg_advisory_xact_lock_shared(hashtext('aisw-registration-policy-mutations'))"))
    else:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext('aisw-registration-policy-mutations'))"))
