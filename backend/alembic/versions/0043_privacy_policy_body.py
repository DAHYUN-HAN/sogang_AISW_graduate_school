"""Store the uploaded body of each published privacy policy version."""

import sqlalchemy as sa
from alembic import op

revision = "0043_privacy_policy_body"
down_revision = "0042_major_option_merge"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("privacy_policy_versions", sa.Column("body", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("privacy_policy_versions", "body")
