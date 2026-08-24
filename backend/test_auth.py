import asyncio
from ifs_auth import IFSAuthManager, IFSAuthError

CLIENT_ID = "IFS_postman"
CLIENT_SECRET = "KQ4k39p1yntmouh3gniJ8A74rzSMWs6B"
TOKEN_URL = "https://prahor4-dev2.build.ifs.cloud/auth/realms/prahor4dev2/protocol/openid-connect/token"


async def main():
    print("=" * 60)
    print("  IFS Cloud OAuth2 Authentication Test")
    print("=" * 60)
    print(f"Token URL : {TOKEN_URL}")
    print(f"Client ID : {CLIENT_ID}")
    print("=" * 60)

    try:
        auth_manager = IFSAuthManager(
            client_id=CLIENT_ID,
            client_secret=CLIENT_SECRET,
            token_url=TOKEN_URL,
        )

        print("\n Requesting access token from IFS...")
        token = await auth_manager.get_token()

        print("\n SUCCESS! Access Token retrieved successfully.")
        print("-" * 60)
        print(f"Token Type   : {auth_manager._token_type}")
        print(f"Token Preview: {token[:35]}...{token[-15:]}")
        print(f"Total Length : {len(token)} characters")
        print(f"Token Valid? : {auth_manager.is_token_valid}")
        print("-" * 60)
        print(f"Auth Header  : {auth_manager.get_auth_headers()}")
        print("=" * 60)

    except IFSAuthError as err:
        print("\n Authentication Error:")
        print(f"  Message    : {err}")
        if err.status_code:
            print(f"  Status Code: {err.status_code}")
        if err.details:
            print(f"  Details    : {err.details}")
    except Exception as exc:
        print(f"\n Unexpected Error: {exc}")


if __name__ == "__main__":
    asyncio.run(main())