from __future__ import annotations
from typing import Any, Optional
from pydantic import BaseModel, Field
from models import DataType


class IFSConnectRequest(BaseModel):
    client_id : str = Field(..., description = "IFS IAM Client ID")
    client_secret : str = Field(..., description="IFS IAM Client Secret")
    token_url : str = Field(..., description = "OAuth2 Token URL")
    base_url : str = Field(..., description="IFS Projection Base URL")

class IFSConnectResponse(BaseModel):
    session_id : str
    connected: bool
    environment: str
    message : str = 'Connected Successfully'


class IFSSchemaRequest(BaseModel):
    session_id : str
    projection: str = Field(default='CustomerHandling.svc', description = 'projection name, eg - CustomerHandling.svc')
    entity_set : str = Field(default='CustomerInfoSet', description = 'Entity set name, eg = CustomerInfoSet')


class IFSSchemaColumn(BaseModel):
    name : str
    edm_type : str
    our_type : DataType
    nullable: bool = True
    max_length: Optional[int] = None
    is_key : bool = False


class IFSSchemaResponse(BaseModel):
    projection: str
    entity_set : str
    columns: list[IFSSchemaColumn]

