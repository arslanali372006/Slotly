"""Create a platform operator account: python -m scripts.create_admin ops@example.com 'Name' 'password'.
Uses SYSTEM_DATABASE_URL. Admin accounts have no tenant and can only be created this way, never over the API."""
import sys

from common.db import system_session
from common.models import AuditLog, User
from common.security import hash_password


def main(email: str, name: str, password: str) -> None:
    if len(password) < 12:
        sys.exit("Use a password of at least 12 characters for operator accounts")
    with system_session() as db:
        user = User(tenant_id=None, email=email.lower(), password_hash=hash_password(password), role="admin", name=name)
        db.add(user)
        db.flush()
        db.add(AuditLog(actor_id=user.id, action="admin.created", detail={"email": user.email}))
        db.commit()
    print(f"Created operator {email}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
