from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, StringConstraints


class Schema(BaseModel):
    """Base for API schemas.

    Responses always include fields that have defaults, so the OpenAPI output
    schemas mark them required and the generated TypeScript types match.
    """

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


_trimmed = StringConstraints(strip_whitespace=True, min_length=1)

# Trimmed, non-empty strings. Column sizes in migrations match these limits.
Title = Annotated[str, _trimmed, Field(max_length=300)]
Label = Annotated[str, _trimmed, Field(max_length=30)]
LongText = Annotated[str, _trimmed, Field(max_length=1000)]


# Exact decimal in Python, a plain number in JSON (Pydantic would emit a string).
Amount = Annotated[
    Decimal,
    Field(max_digits=12, decimal_places=2),
    PlainSerializer(float, return_type=float, when_used="json"),
]
