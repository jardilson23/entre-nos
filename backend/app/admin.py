"""Utilitários de administração (sem serviço de e-mail na v1).
Uso (a partir da pasta backend, com DATABASE_URL apontando para o banco desejado):
    python -m app.admin reset-password email@exemplo.com
"""
import getpass
import re
import sys

from sqlalchemy import select

from app.core.db import SessionLocal
from app.core.security import hash_password
from app.models import User


def reset_password(db, email: str, new_password: str) -> bool:
    if len(new_password) < 8 or not re.search(r"[A-Za-z]", new_password) or not re.search(r"\d", new_password):
        raise ValueError("A senha deve ter ao menos 8 caracteres, com letras e números.")
    user = db.scalar(select(User).where(User.email == email.lower()))
    if not user:
        return False
    user.password_hash = hash_password(new_password)
    db.commit()
    return True


def main(argv: list[str]) -> int:
    if len(argv) != 3 or argv[1] != "reset-password":
        print(__doc__)
        return 2
    pw = getpass.getpass("Nova senha: ")
    if pw != getpass.getpass("Repita a nova senha: "):
        print("As senhas não coincidem.")
        return 1
    with SessionLocal() as db:
        try:
            ok = reset_password(db, argv[2], pw)
        except ValueError as e:
            print(e)
            return 1
    print("Senha redefinida." if ok else "Usuário não encontrado.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
