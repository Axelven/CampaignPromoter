import os
import asyncio
from atproto import Client
from dotenv import load_dotenv
import io
from PIL import Image

def compress_image_bytes(image_bytes: bytes, max_size: int = 950000) -> bytes:
    """Compresses an image to ensure it is under max_size bytes."""
    if len(image_bytes) <= max_size:
        return image_bytes
    
    print(f"[SOCIAL SERVICE] Compressing image from {len(image_bytes)} bytes...")
    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            # Convert to RGB to safely save as JPEG (e.g. if it's PNG with transparency)
            if img.mode in ("RGBA", "P"):
                img = img.convert("RGB")
            
            # Try progressively lower quality
            quality = 90
            output = io.BytesIO()
            while quality >= 20:
                output = io.BytesIO()
                img.save(output, format="JPEG", quality=quality, optimize=True)
                new_bytes = output.getvalue()
                if len(new_bytes) <= max_size:
                    print(f"[SOCIAL SERVICE] Successfully compressed to {len(new_bytes)} bytes (Quality: {quality})")
                    return new_bytes
                quality -= 10
            
            # If still too large, aggressively resize the dimensions
            print(f"[SOCIAL SERVICE] Image still too large, shrinking dimensions...")
            img.thumbnail((1200, 1200), Image.Resampling.LANCZOS)
            output = io.BytesIO()
            img.save(output, format="JPEG", quality=70, optimize=True)
            print(f"[SOCIAL SERVICE] Resized to {len(output.getvalue())} bytes")
            return output.getvalue()
            
    except Exception as e:
        print(f"[SOCIAL SERVICE] Failed to compress image: {e}")
        return image_bytes # Fallback to original bytes


async def broadcast_to_socials(make: str, model: str, copy: str, image_bytes_list: list[bytes]) -> dict:
    """
    Posts the campaign copy and images to Bluesky.
    """
    print(f"[SOCIAL SERVICE] Authenticating with Bluesky...")
    
    load_dotenv(override=True)
    
    handle = os.getenv("BLUESKY_HANDLE")
    password = os.getenv("BLUESKY_APP_PASSWORD")
    
    if not all([handle, password]):
        print("[SOCIAL SERVICE] [WARNING] Missing Bluesky credentials in .env")
        return {"status": "error", "message": "Missing Bluesky credentials"}

    try:
        # 1. Authenticate with Bluesky
        client = Client()
        # client.login is synchronous, we run it in a thread
        await asyncio.to_thread(client.login, handle, password)
        
        # 2. Upload and Post to Bluesky
        print(f"[SOCIAL SERVICE] Publishing to Bluesky with {len(image_bytes_list)} images...")
        
        # Bluesky maximum limit is 300 characters, we truncate just in case the AI generated a long one
        safe_copy = copy[:297] + "..." if len(copy) > 300 else copy
        
        # Bluesky accepts raw bytes! No need to save to disk.
        # Max 4 images allowed per post on Bluesky
        safe_images = image_bytes_list[:4]
        
        # Compress images to guarantee they fit within Bluesky's 976KB/1MB limit
        compressed_images = [compress_image_bytes(img_bytes) for img_bytes in safe_images]
        alts = [f"{make} {model} Image"] * len(compressed_images)
        
        # client.send_images is also synchronous
        post = await asyncio.to_thread(
            client.send_images,
            text=safe_copy,
            images=compressed_images,
            image_alts=alts
        )
        
        print(f"[SOCIAL SERVICE] Successfully posted to Bluesky!")
        
        # We can construct the post URL (e.g. https://bsky.app/profile/handle/post/postId)
        # post.uri looks like: at://did:plc:1234/app.bsky.feed.post/3kqxxxxxx
        post_id = post.uri.split("/")[-1]
        post_url = f"https://bsky.app/profile/{handle}/post/{post_id}"
        
        return {
            "status": "success",
            "message": "Posted to Bluesky",
            "url": post_url,
            "post_uri": post.uri
        }
    except Exception as e:
        print(f"[SOCIAL SERVICE] ERROR posting to Bluesky: {e}")
        return {"status": "error", "message": str(e)}

async def fetch_tractions(post_uris: list[str]) -> dict:
    """
    Fetches like, reply, and repost counts from Bluesky for a list of post URIs.
    Returns a dict mapping post_uri -> { 'likes': X, 'reposts': Y, 'replies': Z }
    """
    if not post_uris:
        return {}
        
    print(f"[SOCIAL SERVICE] Fetching traction for {len(post_uris)} posts...")
    
    load_dotenv(override=True)
    handle = os.getenv("BLUESKY_HANDLE")
    password = os.getenv("BLUESKY_APP_PASSWORD")
    
    if not all([handle, password]):
        print("[SOCIAL SERVICE] [WARNING] Missing Bluesky credentials in .env")
        return {}
        
    try:
        client = Client()
        await asyncio.to_thread(client.login, handle, password)
        
        # We can fetch multiple URIs at once
        response = await asyncio.to_thread(client.app.bsky.feed.get_posts, {'uris': post_uris})
        
        results = {}
        if hasattr(response, 'posts'):
            for p in response.posts:
                results[p.uri] = {
                    'likes': getattr(p, 'like_count', 0),
                    'reposts': getattr(p, 'repost_count', 0),
                    'replies': getattr(p, 'reply_count', 0)
                }
        return results
        
    except Exception as e:
        print(f"[SOCIAL SERVICE] ERROR fetching tractions: {e}")
        return {}

# =====================================================================
# FUTURE TWITTER INTEGRATION (Commented out until API is upgraded)
# =====================================================================
# import tweepy
# from io import BytesIO
# 
# async def broadcast_to_twitter(make: str, model: str, copy: str, image_bytes_list: list[bytes]) -> dict:
#     """
#     Posts the campaign copy and images to Twitter (X).
#     Requires an active "Free Tier" subscription linked to a Developer Portal "Project".
#     """
#     print(f"[SOCIAL SERVICE] Authenticating with Twitter...")
#     
#     load_dotenv(override=True)
#     
#     api_key = os.getenv("TWITTER_API_KEY")
#     api_secret = os.getenv("TWITTER_API_SECRET")
#     access_token = os.getenv("TWITTER_ACCESS_TOKEN")
#     access_secret = os.getenv("TWITTER_ACCESS_SECRET")
#     
#     if not all([api_key, api_secret, access_token, access_secret]):
#         print("[SOCIAL SERVICE] ⚠️ WARNING: Missing Twitter API Keys in .env")
#         return {"status": "error", "message": "Missing Twitter API Keys"}
# 
#     try:
#         # 1. Authenticate with Twitter API v1.1 for Media Uploads
#         auth = tweepy.OAuth1UserHandler(api_key, api_secret, access_token, access_secret)
#         api_v1 = tweepy.API(auth)
#         
#         # 2. Authenticate with Twitter API v2 for Tweeting
#         client_v2 = tweepy.Client(
#             consumer_key=api_key, consumer_secret=api_secret,
#             access_token=access_token, access_token_secret=access_secret
#         )
#         
#         media_ids = []
#         
#         # 3. Upload memory chunks directly to Twitter
#         print(f"[SOCIAL SERVICE] Uploading {len(image_bytes_list)} images to Twitter...")
#         for i, file_bytes in enumerate(image_bytes_list):
#             if i >= 4:
#                 break # Twitter max is 4 images per tweet
#                 
#             # Wrap bytes in a file-like object so tweepy can read it
#             file_obj = BytesIO(file_bytes)
#             fake_filename = f"image_{i}.jpg"
#             
#             media = await asyncio.to_thread(api_v1.media_upload, filename=fake_filename, file=file_obj)
#             media_ids.append(media.media_id)
# 
#         # 4. Post the Tweet
#         print(f"[SOCIAL SERVICE] Publishing Tweet...")
#         if media_ids:
#             response = await asyncio.to_thread(
#                 client_v2.create_tweet,
#                 text=copy,
#                 media_ids=media_ids
#             )
#         else:
#             response = await asyncio.to_thread(
#                 client_v2.create_tweet,
#                 text=copy
#             )
#             
#         tweet_id = response.data['id']
#         live_url = f"https://twitter.com/user/status/{tweet_id}"
#         print(f"[SOCIAL SERVICE] ✅ Successfully posted to Twitter: {live_url}")
# 
#         return {
#             "status": "success",
#             "message": "Posted to Twitter",
#             "url": live_url
#         }
#     except Exception as e:
#         print(f"[SOCIAL SERVICE] ❌ ERROR posting to Twitter: {e}")
#         return {"status": "error", "message": str(e)}