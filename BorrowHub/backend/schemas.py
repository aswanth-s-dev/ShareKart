from pydantic import BaseModel, EmailStr, Field, ConfigDict
from typing import Literal, Optional
from datetime import datetime

class UserCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

class UserOut(BaseModel):
    id: int
    name: str
    email: EmailStr
    model_config = ConfigDict(from_attributes=True)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class PostCreate(BaseModel):
    title: str = Field(min_length=3, max_length=150)
    description: Optional[str] = Field(default=None, max_length=2000)
    terms: Literal["lend", "rent", "giveaway"]
    price: Optional[float] = Field(default=None, ge=0)


class PostOut(BaseModel):
    id: int
    kind: str
    title: str
    description: Optional[str]
    terms: Optional[str]
    price: Optional[float]
    status: str
    created_at: datetime
    author_name: str

class CommunityCreate(BaseModel):
    name: str = Field(min_length=3, max_length=150)
    kind: Literal["college", "hostel", "department", "club", "neighborhood"]
    description: Optional[str] = Field(default=None, max_length=1000)
    join_mode: Literal["open", "approval"] = "open"

class CommunityOut(BaseModel):
    id: int
    name: str
    kind: str
    description: Optional[str]
    join_mode: str
    member_count: int
    my_status: Optional[str]
    my_role: Optional[str]


class CommunityPostCreate(BaseModel):
    title: str = Field(min_length=3, max_length=150)
    description: Optional[str] = Field(default=None, max_length=2000)
    kind: Literal["offer", "request"]
    terms: Optional[Literal["lend", "rent", "giveaway"]] = None
    price: Optional[float] = Field(default=None, ge=0)


class RequestDecision(BaseModel):
    action: Literal["approve", "decline"]

class BorrowRequestCreate(BaseModel):
    message: Optional[str] = Field(default=None, max_length=500)

class BorrowAction(BaseModel):
    action: Literal["approve", "decline", "handover", "return", "cancel"]

class BorrowRequestOut(BaseModel):
    id: int
    post_id: int
    post_title: str
    terms: Optional[str]
    status: str
    message: Optional[str]
    other_name: str
    i_am_owner: bool
    created_at: datetime
