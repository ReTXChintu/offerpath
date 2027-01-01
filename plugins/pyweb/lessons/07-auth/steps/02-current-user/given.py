# ==== file: accounts.py ====
import hashlib
from dataclasses import dataclass

SECRET = "lab-signing-key-0123456789-0123456789"


@dataclass
class User:
    username: str
    role: str
    password_hash: str
    active: bool = True


def hash_password(password: str, salt: str) -> str:
    digest = hashlib.scrypt(password.encode(), salt=salt.encode(), n=1024, r=8, p=1).hex()
    return f"{salt}${digest}"


def verify_password(password: str, password_hash: str) -> bool:
    salt, _, _ = password_hash.partition("$")
    return hash_password(password, salt) == password_hash


DUMMY_HASH = hash_password("nobody knows this one", "dummy")
USERS = {
    "asha": User("asha", "user", hash_password("monsoon-42", "s1")),
    "ravi": User("ravi", "user", hash_password("filter-coffee", "s2")),
    "meera": User("meera", "admin", hash_password("root-and-branch", "s3")),
    "old": User("old", "user", hash_password("gone", "s4"), active=False),
}


def find_user(username: str) -> User | None:
    return USERS.get(username)
