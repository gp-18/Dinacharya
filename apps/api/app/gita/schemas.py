import datetime as dt

from pydantic import Field

from app.core.schemas import Schema


class Shloka(Schema):
    date: dt.date
    chapter: int
    verse: int
    sanskrit: str
    transliteration: str
    meaning_en: str
    meaning_hi: str | None
    apply_en: str | None
    source: str
    number: int = Field(description="Position in the current round of all verses, from 1")
    total: int
    read: bool
    streak: int = Field(description="Days in a row with the shloka marked read")
    first_date: dt.date = Field(description="The earliest day with a shloka (the arrows stop here)")


class ReadMark(Schema):
    date: dt.date
