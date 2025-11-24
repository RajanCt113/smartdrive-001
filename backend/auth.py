from google_auth_oauthlib.flow import InstalledAppFlow
from google.oauth2.credentials import Credentials
from google.auth.transport.requests import Request
import os
import json
from datetime import datetime, timedelta

SCOPES = [
    "https://www.googleapis.com/auth/drive.metadata.readonly",
    "https://www.googleapis.com/auth/drive",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
    "openid"
]

# File paths
CRED_PATH = os.path.join(os.path.dirname(__file__), "credentials.json")
TOKEN_PATH = os.path.join(os.path.dirname(__file__), "token.json")

# Session configuration
SESSION_SECRET = os.environ.get("SESSION_SECRET", "your-secret-key-here")
SESSION_LIFETIME = timedelta(hours=1)

def get_credentials():
    """Gets valid user credentials from storage or initiates OAuth flow."""
    creds = None
    
    # Load existing credentials if they exist
    if os.path.exists(TOKEN_PATH):
        try:
            creds = Credentials.from_authorized_user_file(TOKEN_PATH, SCOPES)
        except Exception as e:
            print(f"Error loading credentials: {e}")
            os.remove(TOKEN_PATH)  # Remove invalid token
    
    # If there are no (valid) credentials available, return None
    if not creds or not creds.valid:
        return None
        
    # Refresh token if expired and refresh token is available
    if creds and creds.expired and creds.refresh_token:
        try:
            creds.refresh(Request())
            save_credentials(creds)
        except Exception as e:
            print(f"Error refreshing token: {e}")
            return None
    
    return creds

def save_credentials(creds):
    """Saves the credentials to the token file."""
    with open(TOKEN_PATH, 'w') as token:
        token.write(creds.to_json())

def get_auth_url(redirect_uri, state=None):
    """Generates the authorization URL for OAuth flow."""
    flow = InstalledAppFlow.from_client_secrets_file(
        CRED_PATH,
        scopes=SCOPES,
        redirect_uri=redirect_uri
    )
    
    auth_url, _ = flow.authorization_url(
        access_type='offline',
        include_granted_scopes='true',
        state=state,
        prompt='consent'
    )
    
    return auth_url

def exchange_code_for_token(code, redirect_uri):
    """Exchanges an authorization code for OAuth credentials."""
    flow = InstalledAppFlow.from_client_secrets_file(
        CRED_PATH,
        scopes=SCOPES,
        redirect_uri=redirect_uri
    )
    
    try:
        flow.fetch_token(code=code)
        creds = flow.credentials
        save_credentials(creds)
        return creds
    except Exception as e:
        print(f"Error exchanging code for token: {e}")
        return None
