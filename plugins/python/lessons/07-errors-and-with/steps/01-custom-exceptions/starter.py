class AppError(Exception):
    pass


def parse_age(text):
    return int(text)


def find_user(users, user_id):
    return users[user_id]
