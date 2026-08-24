from __future__ import annotations
import time
from typing import Optional
import httpx


class IFSAuthError(Exception):
    def __init__(self, 
                 message: str, 
                 status_code: Optional[int] = None, 
                 details: Optional[str] = None
                 ):
        
        super().__init__(message)
        self.status_code = status_code
        self.details = details


class IFSAuthManager:
    def __init__(self, client_id : str, client_secret : str, token_url: str):

        if not client_id or not client_id.strip():
            raise ValueError('Client ID is required')

        if not client_secret or not client_secret.strip():
            raise ValueError('Client secret is required')

        if not token_url or not token_url.strip():
            raise ValueError('Token URL is required')

        self.client_id = client_id.strip()
        self.client_secret = client_secret.strip()
        self.token_url = token_url.strip()

        self._access_token: Optional[str] = None
        self._token_type : str = 'Bearer'
        self._expires_at: float = 0.0

    @property
    def is_token_valid(self) -> bool:
        return bool(self._access_token and (time.time() < (self._expires_at - 60)))

    async def get_token(self, force_refresh: bool = False) -> str:
        if not force_refresh and self.is_token_valid:
            return self._access_token

        payload = {
            'grant_type' : 'client_credentials',
            'client_id' : self.client_id,
            'client_secret' : self.client_secret 
        }

        headers = {
            'Content-Type' : 'application/x-www-form-urlencoded', 
            'Accept' : 'application/json'
        }

        try:
            async with httpx.AsyncClient(timeout = 15.0) as http_client:
                response = await http_client.post(self.token_url, data = payload, headers = headers)
        except httpx.RequestError as exc:
            raise IFSAuthError(
                message=f'Network error connecting to IFS token endpoint: {exc}',
                details=str(exc)
            ) from exc


        if response.status_code != 200:
            error_description = response.text
            try:
                err_data = response.json()
                error_description = (
                    err_data.get('error_description')
                    or err_data.get('error')
                    or response.text
                )
            except Exception as e:
                print(e)
                pass

            raise IFSAuthError(
                message=f'Authentication failed (HTTP {response.status_code}) : {error_description}',
                status_code=response.status_code,
                details=error_description
            )
        
        try:
            data = response.json()
        except Exception as exc:
            raise IFSAuthError(
                message='Invalid JSON response received from IFS token endpoint',
                status_code=response.status_code,
                details=response.text
            ) from exc


        access_token = data.get('access_token')
        if not access_token:
            raise IFSAuthError(
                message='IFS token response did not contain an access token',
                status_code=response.status_code,
                details=str(data)
            )

        expires_in = data.get('expires_in', 3600)
        self._token_type = data.get('token_type', 'Bearer') 
        self._access_token = access_token
        self._expires_at = time.time() + float(expires_in)

        return self._access_token



    def get_auth_headers(self) -> dict[str, str]:
        if not self._access_token:
            raise IFSAuthError('No access token available')

        return {'Authorization' : f'{self._token_type} {self._access_token}'}
