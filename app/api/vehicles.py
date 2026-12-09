import asyncio
from typing import List, Optional
from fastapi import APIRouter, File, Form, UploadFile, Depends, Response
from app.services.storage_service import upload_image_to_cloud
from app.services.ai_services import generate_marketing_copy
from app.services.social_service import broadcast_to_socials
from app.database import save_campaign, save_scheduled_post, get_campaigns, get_scheduled_posts
from app.auth import verify_token
import json
import httpx
from datetime import datetime, timedelta
from pydantic import BaseModel

# We create a "Route" which is like a mini FastAPI app just for vehicle endpoints
router = APIRouter()

# -------------------------------------------------------------
# STEP 1: Upload Images to Cloudinary
# -------------------------------------------------------------
@router.post("/upload_images")
async def upload_images(
    images: Optional[List[UploadFile]] = File(None),
    user_email: str = Depends(verify_token)
):
    """
    Receives raw images, uploads them to Cloudinary concurrently, and returns the permanent URLs.
    """
    if not images:
        return {"status": "success", "image_urls": []}
        
    print(f"[Upload] Uploading {len(images)} images to Cloudinary...")
    file_bytes_list = []
    for image in images:
        file_bytes_list.append(await image.read())

    upload_tasks = [upload_image_to_cloud(file_bytes) for file_bytes in file_bytes_list]
    image_urls = await asyncio.gather(*upload_tasks)
    
    return {
        "status": "success",
        "image_urls": image_urls
    }

# -------------------------------------------------------------
# STEP 2: Generate Marketing Copy & Strategy
# -------------------------------------------------------------
@router.post("/generate_copy")
async def generate_copy(
    client_vehicle_id: str = Form(...),
    year: str = Form(...),
    make: str = Form(...),
    model: str = Form(...),
    campaign_goals: str = Form(...),
    campaign_type: str = Form(...),
    start_date: str = Form(None),
    end_date: str = Form(None),
    frequency: int = Form(None),
    drip_time: str = Form(None),
    manual_dates: str = Form(None),
    user_email: str = Depends(verify_token)
):
    try:
        print(f"[AI] Generating AI Copy for {year} {make} {model}...")
        
        calendar_dates = []
        if campaign_type == 'auto_drip' and start_date and end_date and frequency and drip_time:
            start_dt = datetime.strptime(f"{start_date}T{drip_time}", "%Y-%m-%dT%H:%M")
            end_dt = datetime.strptime(end_date, "%Y-%m-%d").replace(hour=23, minute=59)
            
            current_dt = start_dt
            while current_dt <= end_dt:
                calendar_dates.append(current_dt.strftime("%Y-%m-%dT%H:%M"))
                current_dt += timedelta(days=frequency)
                
        elif campaign_type == 'manual_drip' and manual_dates:
            calendar_dates = json.loads(manual_dates)

        marketing_copy = await generate_marketing_copy(year, make, model, campaign_goals, campaign_type, calendar_dates)

        if marketing_copy.startswith("Error"):
            return {"status": "error", "message": marketing_copy}

        return {
            "status": "success",
            "received_data": {
                "client_vehicle_id": client_vehicle_id,
                "year": year,
                "make": make,
                "model": model,
                "campaign_goals": campaign_goals,
                "campaign_type": campaign_type,
                "calendar_dates": calendar_dates,
                "generated_copy": marketing_copy
            }
        }
    except Exception as e:
        import traceback
        error_msg = f"Internal Server Crash: {traceback.format_exc()}"
        from fastapi.responses import JSONResponse
        return JSONResponse(content={"detail": error_msg}, status_code=500)

# -------------------------------------------------------------
# STEP 3: Confirm and Publish/Schedule
# -------------------------------------------------------------
@router.post("/confirm")
async def confirm_campaign(
    year: str = Form(...),
    make: str = Form(...),
    model: str = Form(...),
    campaign_type: str = Form(...),
    marketing_copy: str = Form(...),
    campaign_goals: str = Form(...),
    campaign_group_name: Optional[str] = Form(None),
    images: Optional[List[UploadFile]] = File(None),
    user_email: str = Depends(verify_token)
):
    """
    Finalizes the campaign. Uploads images lazily to Cloudinary, then broadcasts single posts immediately, or saves drip sequences to the database.
    """
    print(f"[Confirm] Confirming campaign for {make} {model}...")
    
    # 1. Lazy Upload phase: Read bytes directly from the user's upload
    image_bytes_list = []
    if images:
        for image in images:
            image_bytes_list.append(await image.read())
            
    # Upload to Cloudinary concurrently to get persistent URLs for the DB
    image_urls = []
    if image_bytes_list:
        print(f"[Confirm] Uploading {len(image_bytes_list)} images to Cloudinary...")
        upload_tasks = [upload_image_to_cloud(fb) for fb in image_bytes_list]
        image_urls = await asyncio.gather(*upload_tasks)

    if campaign_type == 'single':
        print("Broadcasting SINGLE post to social media...")
        # Notice we reuse `image_bytes_list` straight from RAM! No need to re-download from Cloudinary!
        social_result = await broadcast_to_socials(make, model, marketing_copy, image_bytes_list)
        if social_result.get("status") == "success":
            save_campaign(year, make, model, social_result.get("post_uri"), user_email, campaign_group_name, campaign_goals)
        return social_result
            
    elif campaign_type in ['auto_drip', 'manual_drip']:
        print("Saving DRIP sequence to database...")
        try:
            cleaned_json = marketing_copy.strip()
            if cleaned_json.startswith("```json"):
                cleaned_json = cleaned_json[7:]
            if cleaned_json.endswith("```"):
                cleaned_json = cleaned_json[:-3]
                
            print(f"DEBUG: Attempting to parse JSON: {cleaned_json.strip()}")
            sequence = json.loads(cleaned_json.strip())
            for post in sequence:
                save_scheduled_post(year, make, model, post["copy"], post["date"], json.dumps(image_urls), user_email, campaign_group_name, campaign_goals)
            return {"status": "success", "message": f"Successfully scheduled {len(sequence)} drip posts!"}
        except Exception as e:
            print(f"Failed to parse Drip Sequence JSON: {e}")
            return {"status": "error", "message": f"AI returned invalid JSON format: {str(e)}"}

# -------------------------------------------------------------
# STEP 4: Fetch all campaigns for Dashboard
# -------------------------------------------------------------
import uuid

@router.get("/all")
async def get_all_campaigns(user_email: str = Depends(verify_token)):
    published = get_campaigns(user_email)
    scheduled = get_scheduled_posts(user_email)
    
    # Group by campaign_group_name (or a combination of year/make/model if none provided)
    campaigns_dict = {}
    from datetime import datetime, timedelta, timezone

    for row in published:
        grp = row.get("campaign_group_name") or f"{row.get('make')} {row.get('model')} Campaign"
        if grp not in campaigns_dict:
            campaigns_dict[grp] = {
                "id": str(uuid.uuid4()), # Frontend uses uuid right now
                "name": grp,
                "status": "ACTIVE",
                "vehicle": {
                    "year": row.get("year") or "",
                    "make": row.get("make") or "",
                    "model": row.get("model") or "",
                    "campaignGoals": row.get("campaign_goals") or "",
                    "images": []
                },
                "posts": []
            }
        
        # Add post
        # In real life we'd parse created_at into ms, for now just use current time if it fails
        try:
            dt = datetime.strptime(row["created_at"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp() * 1000
        except:
            dt = datetime.now().timestamp() * 1000
            
        # Parse deleted_at if it exists
        deleted_dt = None
        if row.get("deleted_at"):
            try:
                deleted_dt = datetime.strptime(row["deleted_at"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp() * 1000
            except:
                deleted_dt = None

        # Add the post regardless of deletion so we keep historical traction
        campaigns_dict[grp]["posts"].append({
            "isPublished": True,
            "isDeletedOnSocial": bool(row.get("is_deleted_on_social")),
            "date": dt,
            "deletedAt": deleted_dt,
            "traction": {
                "views": row.get("last_likes", 0) * 10, # Mock views based on likes
                "likes": row.get("last_likes", 0),
                "replies": row.get("last_replies", 0),
                "shares": row.get("last_reposts", 0)
            },
            "copy": "Published post (fetch from social media in future)" # We didn't save the copy in `campaigns` table directly, but it exists on social media. For now, mock or leave empty.
        })
        
    for row in scheduled:
        grp = row.get("campaign_group_name") or f"{row.get('make')} {row.get('model')} Campaign"
        if grp not in campaigns_dict:
            campaigns_dict[grp] = {
                "id": str(uuid.uuid4()),
                "name": grp,
                "status": "CAMPAIGN",
                "vehicle": {
                    "year": row.get("year") or "",
                    "make": row.get("make") or "",
                    "model": row.get("model") or "",
                    "campaignGoals": row.get("campaign_goals") or "",
                    "images": [] # we could parse image_urls here but frontend might not need them once scheduled
                },
                "posts": []
            }
            
        # Add pending post
        try:
            # Scheduled date could be ISO format
            dt = datetime.fromisoformat(row["scheduled_date"].replace('Z', '+00:00')).timestamp() * 1000
        except Exception as e:
            try:
                # If it's a simple string, parse accordingly
                dt = datetime.strptime(row["scheduled_date"], "%Y-%m-%dT%H:%M").timestamp() * 1000
            except:
                dt = datetime.now().timestamp() * 1000
                
        campaigns_dict[grp]["posts"].append({
            "isPublished": False,
            "date": dt,
            "traction": { "views": 0, "likes": 0, "replies": 0, "shares": 0 },
            "copy": row.get("post_copy", "")
        })

    # Update status logic: if no active posts remain (all were deleted and no pending posts), set status to INACTIVE
    for grp, camp in campaigns_dict.items():
        active_posts = [p for p in camp["posts"] if not p.get("isDeletedOnSocial", False)]
        if len(active_posts) == 0:
            camp["status"] = "INACTIVE"
        else:
            camp["status"] = "ACTIVE"

    # Convert dict to array
    return {"status": "success", "campaigns": list(campaigns_dict.values())}