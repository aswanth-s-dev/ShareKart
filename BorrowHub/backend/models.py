from sqlalchemy import Column, Integer, String, DateTime, func
from database import Base
from sqlalchemy import Column, Integer, String, Text, DateTime, func

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())



class Community(Base):
    __tablename__ = "communities"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), unique=True, nullable=False)
    kind = Column(String(50), nullable=False)
    description = Column(Text)
    join_mode = Column(String(20), default="open")
    created_at = Column(DateTime(timezone=True), server_default=func.now())