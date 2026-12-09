# Campaign Promoter

An automated Drip Campaign manager for social media (Bluesky). It uses AI to generate copy, caches analytics in SQLite, and automates posting.

## Setup Instructions

1. **Install Dependencies**
   ```bash
   python -m venv venv
   .\venv\Scripts\activate
   pip install -r requirements.txt
   ```

2. **Environment Variables**
   Copy `.env.example` to `.env` and fill in your keys.

3. **Firebase**
   Place your Firebase admin SDK JSON key in the root directory and name it `firebase-service-account.json`.

4. **Run the Server**
   ```bash
   python -m app.main
   ```