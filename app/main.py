from dotenv import load_dotenv
load_dotenv()

import uvicorn

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse, FileResponse
from app.api import vehicles, analytics

from fastapi.middleware.cors import CORSMiddleware
from app.database import init_db, DB_FILE, save_campaign
from app.services.social_service import broadcast_to_socials
from app.auth import router as auth_router, auth as firebase_auth

import httpx
import json
import sqlite3
from datetime import datetime
from contextlib import asynccontextmanager
from apscheduler.schedulers.asyncio import AsyncIOScheduler

scheduler = AsyncIOScheduler()

async def process_scheduled_drips():
    """Wakes up every minute, finds due posts, and publishes them."""
    now_str = datetime.now().strftime("%Y-%m-%dT%H:%M")
    print(f"[SCHEDULER] Waking up to process Drip Campaigns at {now_str}...")
    
    connection = sqlite3.connect(DB_FILE)
    connection.row_factory = sqlite3.Row
    cursor = connection.cursor()
    cursor.execute("SELECT * FROM scheduled_posts WHERE scheduled_date <= ? AND status = 'pending'", (now_str,))
    posts = cursor.fetchall()
    
    if not posts:
        print("[SCHEDULER] No posts scheduled for today. Going back to sleep.")
        connection.close()
        return

    print(f"[SCHEDULER] Found {len(posts)} posts to publish today!")
    
    for row in posts:
        post_id = row['id']
        make = row['make']
        model = row['model']
        copy = row['post_copy']
        image_urls_json = row['image_urls']
        user_email = row['user_email']
        
        image_bytes_list = []
        try:
            urls = json.loads(image_urls_json) if image_urls_json else []
            async with httpx.AsyncClient() as client:
                for url in urls:
                    resp = await client.get(url)
                    if resp.status_code == 200:
                        image_bytes_list.append(resp.content)
        except Exception as e:
            print(f"[SCHEDULER] Failed to download images for {make} {model}: {e}")
            
        print(f"[SCHEDULER] Broadcasting {make} {model} to social media...")
        social_result = await broadcast_to_socials(make, model, copy, image_bytes_list)
        
        if social_result.get("status") == "success":
            cursor.execute("UPDATE scheduled_posts SET status = 'published', post_uri = ? WHERE id = ?", (social_result.get("post_uri"), post_id))
            connection.commit()
            save_campaign(row['year'], make, model, social_result.get("post_uri"), user_email, row['campaign_group_name'], row['campaign_goals'])
            print(f"[SCHEDULER] Successfully published Drip Campaign for {make} {model}!")
            
    connection.close()
    print("[SCHEDULER] Finished daily tasks! Going back to sleep.")

async def update_social_tractions():
    """Background worker to fetch latest engagement metrics from Bluesky for all published posts"""
    from app.database import get_all_published_uris, update_campaign_traction_by_uri, mark_campaign_deleted_by_uri
    from app.services.social_service import fetch_tractions
    
    uris = get_all_published_uris()
    if not uris:
        return
        
    print(f"[SCHEDULER] Fetching traction updates for {len(uris)} published posts...")
    
    # Process in batches of 25 (common API limit)
    batch_size = 25
    for i in range(0, len(uris), batch_size):
        batch = uris[i:i+batch_size]
        results = await fetch_tractions(batch)
        
        for uri in batch:
            if uri in results:
                metrics = results[uri]
                update_campaign_traction_by_uri(uri, metrics.get('likes', 0), metrics.get('reposts', 0), metrics.get('replies', 0))
            else:
                mark_campaign_deleted_by_uri(uri)
            
    print("[SCHEDULER] Successfully updated tractions!")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Set to run every minute
    scheduler.add_job(process_scheduled_drips, 'interval', minutes=1)
    scheduler.add_job(update_social_tractions, 'interval', minutes=1)
    scheduler.start()
    print("[SCHEDULER] Background worker initialized. Running every minute...")

    yield

    # Clean up on shutdown
    scheduler.shutdown()
    print("[SCHEDULER] Shutdown complete.")

app = FastAPI(title="Campaign Promoter API", lifespan=lifespan)

init_db()

# Fix CORS so the React app can read the response
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins for local development
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(vehicles.router, prefix="/api/vehicles", tags=["Vehicles"])
app.include_router(analytics.router, prefix="/api/analytics", tags=["Analytics"])
app.include_router(auth_router, prefix="/api/auth", tags=["Authentication"])

from fastapi import Request

@app.get("/")
def read_root(request: Request):
    session_cookie = request.cookies.get("session")
    if session_cookie:
        try:
            firebase_auth.verify_session_cookie(session_cookie)
            return RedirectResponse(url="/dashboard")
        except:
            pass
    return RedirectResponse(url="/login/index.html")

@app.get("/dashboard")
@app.get("/campaigns")
@app.get("/media")
def serve_spa(request: Request):
    session_cookie = request.cookies.get("session")
    if not session_cookie:
        return RedirectResponse(url="/login/index.html")
    
    try:
        firebase_auth.verify_session_cookie(session_cookie)
        response = FileResponse("frontend/campaigns/index.html")
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
        return response
    except:
        return RedirectResponse(url="/login/index.html")

@app.get("/login/index.html")
@app.get("/login")
@app.get("/login/")
def serve_login(request: Request):
    session_cookie = request.cookies.get("session")
    if session_cookie:
        try:
            firebase_auth.verify_session_cookie(session_cookie)
            return RedirectResponse(url="/dashboard", status_code=303)
        except Exception as e:
            print(f"serve_login cookie verification failed: {e}")
            pass
    response = FileResponse("frontend/login/index.html")
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return response

# Serve the vanilla frontend folder as static files
app.mount("/", StaticFiles(directory="frontend", html=True), name="frontend")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
