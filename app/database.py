import sqlite3
import os

# This will create a 'campaigns.db' file in the root folder
DB_FILE = "campaigns.db"

def init_db():
    """Creates the campaigns table if it doesn't exist."""
    connection = sqlite3.connect(DB_FILE)
    cursor = connection.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS campaigns(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            year TEXT,
            make TEXT,
            model TEXT,
            post_uri TEXT,
            user_email TEXT,
            campaign_group_name TEXT,
            campaign_goals TEXT,
            last_likes INTEGER DEFAULT 0,
            last_reposts INTEGER DEFAULT 0,
            last_replies INTEGER DEFAULT 0,
            is_deleted_on_social BOOLEAN DEFAULT 0,
            deleted_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS scheduled_posts(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            year TEXT,
            make TEXT,
            model TEXT,
            post_copy TEXT,
            scheduled_date DATE,
            status TEXT DEFAULT 'pending',
            post_uri TEXT,
            image_urls TEXT,
            user_email TEXT,
            campaign_group_name TEXT,
            campaign_goals TEXT
        )
    ''')
    
    # Automatic migration to add image_urls if the table existed before we added images
    try:
        cursor.execute('ALTER TABLE scheduled_posts ADD COLUMN image_urls TEXT')
    except sqlite3.OperationalError:
        pass # Column already exists
        
    # Automatic migration to add user_email
    try:
        cursor.execute('ALTER TABLE campaigns ADD COLUMN user_email TEXT')
    except sqlite3.OperationalError:
        pass

    try:
        cursor.execute('ALTER TABLE scheduled_posts ADD COLUMN user_email TEXT')
    except sqlite3.OperationalError:
        pass
        
    # Automatic migration to add campaign_group_name
    try:
        cursor.execute('ALTER TABLE campaigns ADD COLUMN campaign_group_name TEXT')
    except sqlite3.OperationalError:
        pass
        
    try:
        cursor.execute('ALTER TABLE scheduled_posts ADD COLUMN campaign_group_name TEXT')
    except sqlite3.OperationalError:
        pass
        
    # Automatic migration for analytics caching columns
    for col, defn in [
        ('last_likes', 'INTEGER DEFAULT 0'),
        ('last_reposts', 'INTEGER DEFAULT 0'),
        ('last_replies', 'INTEGER DEFAULT 0'),
        ('is_deleted_on_social', 'BOOLEAN DEFAULT 0'),
        ('deleted_at', 'TIMESTAMP')
    ]:
        try:
            cursor.execute(f'ALTER TABLE campaigns ADD COLUMN {col} {defn}')
        except sqlite3.OperationalError:
            pass
            
    # Automatic migration for year and campaign_goals
    for col, defn in [
        ('year', 'TEXT'),
        ('campaign_goals', 'TEXT')
    ]:
        try:
            cursor.execute(f'ALTER TABLE campaigns ADD COLUMN {col} {defn}')
        except sqlite3.OperationalError:
            pass
            
    for col, defn in [
        ('year', 'TEXT'),
        ('campaign_goals', 'TEXT')
    ]:
        try:
            cursor.execute(f'ALTER TABLE scheduled_posts ADD COLUMN {col} {defn}')
        except sqlite3.OperationalError:
            pass
    
    cursor.execute('''
        CREATE INDEX IF NOT EXISTS idx_scheduled_date ON scheduled_posts(scheduled_date)
    ''')
    
    connection.commit()
    connection.close()
    print("SQLite database Initialized")

def save_campaign(year: str, make: str, model: str, post_uri: str, user_email: str, campaign_group_name: str = None, campaign_goals: str = None):
    """Saves a succesfully broadcasted campaign to the DB."""
    connection = sqlite3.connect(DB_FILE)
    cursor = connection.cursor()
    cursor.execute('''
        INSERT INTO campaigns (year, make, model, post_uri, user_email, campaign_group_name, campaign_goals)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    ''', (year, make, model, post_uri, user_email, campaign_group_name, campaign_goals))
    connection.commit()
    connection.close()

def save_scheduled_post(year: str, make: str, model: str, post_copy: str, scheduled_date: str, image_urls: str, user_email: str, campaign_group_name: str = None, campaign_goals: str = None):
    """Saves a future post into the scheduling queue."""
    connection = sqlite3.connect(DB_FILE)
    cursor = connection.cursor()
    cursor.execute('''
        INSERT INTO scheduled_posts (year, make, model, post_copy, scheduled_date, image_urls, user_email, campaign_group_name, campaign_goals)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ''', (year, make, model, post_copy, scheduled_date, image_urls, user_email, campaign_group_name, campaign_goals))
    connection.commit()
    connection.close()

def get_campaigns(user_email: str = None):
    """Returns all saved campaigns"""
    connection = sqlite3.connect(DB_FILE)
    connection.row_factory = sqlite3.Row #This allows us to access the columns by name
    cursor = connection.cursor()
    if user_email:
        cursor.execute('SELECT * FROM campaigns WHERE user_email = ? ORDER BY created_at DESC', (user_email,))
    else:
        cursor.execute('SELECT * FROM campaigns ORDER BY created_at DESC')
    rows = cursor.fetchall()
    connection.close()
    return [dict(row) for row in rows]

def get_scheduled_posts(user_email: str = None):
    """Returns all pending scheduled posts"""
    connection = sqlite3.connect(DB_FILE)
    connection.row_factory = sqlite3.Row
    cursor = connection.cursor()
    if user_email:
        cursor.execute("SELECT * FROM scheduled_posts WHERE user_email = ? AND status = 'pending' ORDER BY scheduled_date ASC", (user_email,))
    else:
        cursor.execute("SELECT * FROM scheduled_posts WHERE status = 'pending' ORDER BY scheduled_date ASC")
    rows = cursor.fetchall()
    connection.close()
    return [dict(row) for row in rows]

def update_campaign_metrics(campaign_id: int, likes: int, reposts: int, replies: int, is_deleted: bool = False):
    """Updates the cached analytics for a campaign."""
    connection = sqlite3.connect(DB_FILE)
    cursor = connection.cursor()
    cursor.execute('''
        UPDATE campaigns 
        SET last_likes = ?, last_reposts = ?, last_replies = ?, is_deleted_on_social = ?
        WHERE id = ?
    ''', (likes, reposts, replies, is_deleted, campaign_id))
    connection.commit()
    connection.close()

def get_all_published_uris():
    """Returns a list of all active post URIs to fetch traction for."""
    connection = sqlite3.connect(DB_FILE)
    cursor = connection.cursor()
    # We only care about campaigns that aren't deleted and have a post_uri
    cursor.execute('SELECT post_uri FROM campaigns WHERE is_deleted_on_social = 0 AND post_uri IS NOT NULL AND post_uri != ""')
    rows = cursor.fetchall()
    connection.close()
    return [r[0] for r in rows]

def update_campaign_traction_by_uri(post_uri: str, likes: int, reposts: int, replies: int):
    """Updates metrics by matching the Bluesky post_uri"""
    connection = sqlite3.connect(DB_FILE)
    cursor = connection.cursor()
    cursor.execute('''
        UPDATE campaigns 
        SET last_likes = ?, last_reposts = ?, last_replies = ?
        WHERE post_uri = ?
    ''', (likes, reposts, replies, post_uri))
    connection.commit()
    connection.close()

def mark_campaign_deleted_by_uri(post_uri: str):
    """Marks a campaign as deleted when the post is no longer found on social media"""
    connection = sqlite3.connect(DB_FILE)
    cursor = connection.cursor()
    cursor.execute('''
        UPDATE campaigns 
        SET is_deleted_on_social = 1, deleted_at = CURRENT_TIMESTAMP
        WHERE post_uri = ?
    ''', (post_uri,))
    connection.commit()
    connection.close()