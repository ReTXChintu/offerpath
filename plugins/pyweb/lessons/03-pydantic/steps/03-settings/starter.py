import os


class Settings:
    def __init__(self):
        self.database_url = os.environ.get("TRACKER_DATABASE_URL")
        self.jwt_secret = os.environ.get("TRACKER_JWT_SECRET")
        self.token_minutes = os.environ.get("TRACKER_TOKEN_MINUTES", 30)
        self.debug = bool(os.environ.get("TRACKER_DEBUG", False))
        self.allowed_origins = os.environ.get("TRACKER_ALLOWED_ORIGINS", [])


def get_settings():
    return Settings()
