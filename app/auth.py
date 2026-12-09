import os
import datetime
import firebase_admin
from firebase_admin import credentials, auth
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel

router = APIRouter()

# Initialize Firebase Admin
cred_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "firebase-service-account.json")
if os.path.exists(cred_path):
    cred = credentials.Certificate(cred_path)
    try:
        firebase_admin.get_app()
    except ValueError:
        firebase_admin.initialize_app(cred)
else:
    print(f"WARNING: Firebase service account key not found at {cred_path}")

class LoginRequest(BaseModel):
    idToken: str
    rememberMe: bool

@router.post("/sessionLogin")
async def session_login(req: LoginRequest, response: Response):
    try:
        # Set session expiration to 14 days if rememberMe, otherwise 1 hour
        expires_in = datetime.timedelta(days=14) if req.rememberMe else datetime.timedelta(hours=1)
        
        # Create the session cookie
        session_cookie = auth.create_session_cookie(req.idToken, expires_in=expires_in)
        
        # Set cookie policy
        max_age = int(expires_in.total_seconds()) if req.rememberMe else None
        
        response.set_cookie(
            key="session",
            value=session_cookie,
            max_age=max_age,
            httponly=True,
            secure=False, # Set to False for local HTTP development
            samesite="lax",
            path="/"
        )
        return {"status": "success"}
    except Exception as e:
        print("Error creating session cookie:", e)
        raise HTTPException(status_code=401, detail="Invalid credentials")

@router.post("/sessionLogout")
async def session_logout(response: Response):
    response.delete_cookie("session", path="/")
    response.delete_cookie("session", path="/api/auth") # Clear legacy cookie just in case
    return {"status": "success"}

async def verify_token(request: Request):
    """Verifies the Firebase Session Cookie and returns the user's email."""
    if not os.path.exists(cred_path):
         raise HTTPException(status_code=500, detail="Firebase Admin SDK is not configured")
         
    session_cookie = request.cookies.get("session")
    if not session_cookie:
        raise HTTPException(status_code=401, detail="Missing session cookie")
        
    try:
        # Verify the session cookie. In this case an additional check is added to detect
        # if the user's Firebase session was revoked, user deleted/disabled, etc.
        decoded_claims = auth.verify_session_cookie(session_cookie, check_revoked=True)
        email = decoded_claims.get("email")
        if not email:
            raise HTTPException(status_code=401, detail="Email not found in token")
        return email
    except Exception as e:
        print(f"Firebase session verification failed: {str(e)}")
        raise HTTPException(status_code=401, detail="Invalid session cookie")
