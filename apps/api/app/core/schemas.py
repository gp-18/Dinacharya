from pydantic import BaseModel, ConfigDict


class Schema(BaseModel):
    """Base for API schemas.

    Responses always include fields that have defaults, so the OpenAPI output
    schemas mark them required and the generated TypeScript types match.
    """

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)
