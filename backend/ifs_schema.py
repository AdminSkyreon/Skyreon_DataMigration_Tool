from __future__ import annotations
import xml.etree.ElementTree as ET
from typing import Any, Optional
import httpx
from ifs_auth import IFSAuthManager, IFSAuthError
from models import DataType

EDM_TO_INTERNAL_TYPE: dict[str, DataType] = {
    "Edm.String": "varchar2",
    "Edm.Int16": "number",
    "Edm.Int32": "number",
    "Edm.Int64": "number",
    "Edm.Byte": "number",
    "Edm.SByte": "number",
    "Edm.Decimal": "decimal",
    "Edm.Double": "decimal",
    "Edm.Single": "decimal",
    "Edm.Boolean": "boolean",
    "Edm.Date": "date",
    "Edm.DateTimeOffset": "date",
    "Edm.TimeOfDay": "varchar2",
    "Edm.Guid": "varchar2",
    "Edm.Binary": "varchar2",
}


def map_edm_type(edm_type : str) -> DataType:
    if edm_type in EDM_TO_INTERNAL_TYPE:
        return EDM_TO_INTERNAL_TYPE[edm_type]
    if edm_type.startswith('Edm.'):
        return 'varchar2'
    return 'enum' if 'Enum' in edm_type else 'varchar2'


def parse_edmx_metadata(xml_content: str, target_entity_set: str = 'CustomerInfoSet') -> list[dict[str,Any]]:
    try:
        root = ET.fromstring(xml_content)
    except ET.ParseError as exc:
        raise ValueError(f'Failed to parse metadata XML : {exc}') from exc

    entity_types = [elem for elem in root.iter() if elem.tag.endswith('EntityType')]

    if not entity_types:
        raise ValueError('No Entity elements found in metadata XML')

    target_entity = None
    target_name_candidate = target_entity_set.replace('Set', '').lower()

    for et in entity_types:
        name = et.attrib.get('Name', '')

        if name.lower() == target_name_candidate or name.lower() in target_entity_set.lower():
            target_entity = et
            break

    if target_entity is None:
        target_entity = entity_types[0]

    key_props = set()

    for child in target_entity:
        if child.tag.endswith('Key'):
            for prop_ref in child:
                if prop_ref.tag.endswith('PropertyRef'):
                    p_name = prop_ref.attrib.get('Name')
                    if p_name:
                        key_props.add(p_name)

    columns: list[dict[str,Any]] = []

    for prop in target_entity:
        if not prop.tag.endswith('Property'):
            continue

        name = prop.attrib.get('Name', '')
        if not name:
            continue

        edm_type = prop.attrib.get('Type', 'Edm.String')
        nullable_str = prop.attrib.get('Nullable', 'true').lower()
        nullable = nullable_str != 'false'

        max_len_str = prop.attrib.get('MaxLength')
        max_length = int(max_len_str) if max_len_str and max_len_str.isdigit() else None

        is_key = name in key_props

        columns.append({
            'target' : name,
            'type' : map_edm_type(edm_type),
            'required' : not nullable or is_key,
            'unique' : is_key,
            'is_pk' : False,
            'seed' : 1,
            'step' : 1,
            'default' : None,
            'max_length' : max_length,
            'edm_type' : edm_type,
            'is_key' : is_key
        })

    return columns


async def fetch_ifs_schema(
        auth_manager : IFSAuthManager,
        base_url : str,
        projection : str = 'CustomerHandling.svc',
        entity_set : str = 'CustomerInfoSet'
) -> list[dict[str, Any]]:
    token = await auth_manager.get_token()
    clean_base = base_url.strip().rstrip('/')
    metadata_url = f'{clean_base}/{projection}/$metadata'

    headers = {
        'Authorization' : f'Bearer {token}',
        'Accept' : 'application/xml, text/xml, */*'
    }

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(metadata_url, headers=headers)
    except httpx.RequestError as exc:
        raise ValueError(f'Network error fetching metadata from {metadata_url} : {exc}') from exc

    if response.status_code != 200:
        raise ValueError(
            f'Failed to fetch metadata from {metadata_url} (HTTP {response.status_code}) : {response.text}'
        )

    return parse_edmx_metadata(response.text, entity_set)