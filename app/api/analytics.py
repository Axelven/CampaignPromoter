from fastapi import APIRouter, Depends
from app.database import get_campaigns, get_scheduled_posts, update_campaign_metrics
from app.auth import verify_token
import os
from atproto import Client
from dotenv import load_dotenv
import asyncio

router = APIRouter()

@router.get("/metrics")
async def get_metrics(user_email: str = Depends(verify_token)):
    """Fetches all campaigns from DB and pulls live metrics"""
    campaigns = get_campaigns(user_email)
    scheduled = get_scheduled_posts(user_email)
    
    if not campaigns:
        return {"metrics": [], "scheduled": scheduled}
    
    # Get all the URIs from our database
    uris =[c["post_uri"] for c in campaigns if c["post_uri"]]
    if not uris:
        return {"metrics": campaigns, "scheduled": scheduled}
    
    # Authenticate with Bluesky
    load_dotenv(override=True)
    client = Client()
    # We use to_thread so we don't block the async server
    await asyncio.to_thread(client.login, 
        os.getenv("BLUESKY_HANDLE"), os.getenv("BLUESKY_APP_PASSWORD"))
    
    # Fetch all posts in one single batch request!
    response = await asyncio.to_thread(client.get_posts, uris=uris)

    # Map the live Bluesky metrics back to our database campaigns
    for campaign in campaigns:
        # Find the matching post in the Bluesky response
        matching_post = next((p for p in response.posts if p.uri == campaign["post_uri"]), 
            None)
        if matching_post:
            campaign["likes"] = matching_post.like_count
            campaign["reposts"] = matching_post.repost_count
            campaign["replies"] = matching_post.reply_count
            campaign["is_deleted"] = False
            
            # Save the latest snapshot to DB
            update_campaign_metrics(campaign["id"], campaign["likes"], campaign["reposts"], campaign["replies"], False)
        else:
            # Post was deleted on Bluesky, use the last known snapshot from DB
            campaign["likes"] = campaign.get("last_likes", 0)
            campaign["reposts"] = campaign.get("last_reposts", 0)
            campaign["replies"] = campaign.get("last_replies", 0)
            campaign["is_deleted"] = True
            
            # Update DB to mark as deleted
            update_campaign_metrics(campaign["id"], campaign["likes"], campaign["reposts"], campaign["replies"], True)
    
    return {"metrics": campaigns, "scheduled": scheduled}