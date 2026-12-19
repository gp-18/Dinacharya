from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.models import Base, UserOwned


class PersonRow(UserOwned, Base):
    """Friends and family (SPEC 6). Splits use them now; Family adds more in phase 10."""

    __tablename__ = "people"

    name: Mapped[str] = mapped_column(String(80))
